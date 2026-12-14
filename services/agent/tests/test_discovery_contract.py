"""TDD contract tests for CD-01 offline discovery research standards and policies."""

import hashlib
import json
import socket
from datetime import UTC, date, datetime
from pathlib import Path
from unittest.mock import patch

import pytest
from polymatik_agent.discovery import (
    CATALOG_KINDS,
    CATALOG_SUBJECTS,
    HELD_CANONICAL_IDS,
    PERSISTED_SUBJECTS,
    POLICY_VERSION,
    RUBRIC_MAX_SCORES,
    RUBRIC_VERSION,
    ActionLoggingError,
    CandidateMetadata,
    CatalogIdentityIndex,
    DiscoveryCandidate,
    EvaluationRecord,
    RightsAssessment,
    RubricScores,
    SourceActionRecorder,
    SourceIdentity,
    VerificationRecord,
    evaluate_candidate_gates,
    export_run_package,
    extract_youtube_video_id,
    normalize_doi,
    normalize_isbn,
    normalize_url_for_comparison,
    validate_run_package,
    validate_safe_public_url,
)
from pydantic import ValidationError

REPO_ROOT = Path(__file__).resolve().parents[3]


def _make_scores(
    *,
    credibility: int = 18,
    rigor: int = 18,
    depth: int = 17,
    learning: int = 13,
    interdisciplinary: int = 13,
    currency: int = 9,
    rationales: dict[str, str] | None = None,
) -> RubricScores:
    return RubricScores(
        credibility=credibility,
        rigor=rigor,
        depth=depth,
        learning=learning,
        interdisciplinary=interdisciplinary,
        currency=currency,
        rationales=rationales
        or {
            "credibility": "University department course page with named faculty authors.",
            "rigor": "Explicit assumptions and complete derivations verified in sampled sections.",
            "depth": "Develops conceptual framework and worked edge cases beyond summary.",
            "learning": "Includes guided exercises and concrete problem-solving examples.",
            "interdisciplinary": "Single-discipline work with honest scope and no forced links.",
            "currency": "Foundational principles remain valid and version context is stated.",
        },
    )


def _make_action(
    recorder: SourceActionRecorder,
    *,
    candidate_id: str | None = "fixture-math-01",
    action_type: str = "source.inspect",
    target: str = "https://example.edu/math/linear-systems",
    section: str = "Sections 1.1-1.3 and worked examples",
    observation: str = "Inspected definitions, matrix elimination derivation, and exercises.",
    outcome: str = "ok",
    limitations: str = "Sampled chapter text only; later problem sets not audited.",
):
    now = datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)
    return recorder.record(
        candidate_id=candidate_id,
        provider="fixture",
        action_type=action_type,
        sanitized_target=target,
        inspected_section=section,
        observation=observation,
        outcome=outcome,
        limitations=limitations,
        attempted_at_utc=now,
        recorded_at_utc=now,
        duration_ms=42.0,
    )


def _make_candidate(
    *,
    candidate_id: str = "fixture-math-01",
    url: str = "https://example.edu/math/linear-systems",
    title: str = "Linear Systems and Matrix Geometry",
    topic: str = "Mathematics",
    secondary_subjects: tuple[str, ...] = (),
    kind: str | None = "Chapter",
    observed_format: str = "Textbook chapter",
    description: str = (
        "Introduces systems of linear equations through geometric row and column pictures, "
        "Gaussian elimination, and rank conditions. Includes worked 2D/3D examples and "
        "exercises; assumes basic algebra."
    ),
    difficulty: str = "foundational",
    verification_status: str = "verified_original",
    access_status: str = "public",
    corroboration_status: str = "not_needed",
    corroboration_evidence: str = (
        "Algebraic derivations and worked examples are self-contained and checked directly."
    ),
    accuracy_issue_flagged: bool = False,
    evidence_action_ids: tuple[str, ...] = ("ACT-0001",),
    rights_summary: str = "restricted",
    rights_url: str | None = "https://example.edu/terms",
    source_ingestion: str = "denied",
    model_embedding: str = "denied",
    scores: RubricScores | None = None,
    unassessed_reason: str | None = None,
    connection_type: str = "none",
    duplicate_status: str = "unique",
    duplicate_match_id: str | None = None,
    representation_status: str = "catalog_v2_representable",
    agent_decision: str = "candidate",
    owner_review_status: str = "pending",
    synthetic: bool = True,
) -> DiscoveryCandidate:
    if scores is None and unassessed_reason is None:
        scores = _make_scores()
    return DiscoveryCandidate(
        candidate_id=candidate_id,
        run_id="run-fixture-001",
        proposed_title=title,
        source_identity=SourceIdentity(
            canonical_url=url,
            provider="fixture",
        ),
        metadata=CandidateMetadata(
            title=title,
            source="Open Mathematics Notes",
            publisher="Example University Press",
            author_or_creator="Ada Sample",
            kind=kind,
            observed_format=observed_format,
            topic=topic,
            secondary_subjects=secondary_subjects,
            topic_assignment_evidence="Primary subject supported by inspected linear-algebra core.",
            description=description,
            note="Open textbook chapter; exercises sampled.",
            difficulty=difficulty,
            learning_value="Builds geometric intuition for linear equations and matrix rank.",
            language="English",
            date_checked=date(2026, 12, 8),
        ),
        verification=VerificationRecord(
            status=verification_status,
            access_status=access_status,
            access_limitations="Sampled chapter sections; video companion untested.",
            evidence_action_ids=evidence_action_ids,
            source_evidence_url=url,
            verification_evidence="Inspected sections 1.1-1.3 and worked examples directly.",
            corroboration_status=corroboration_status,
            corroboration_evidence=corroboration_evidence,
            accuracy_issue_flagged=accuracy_issue_flagged,
            limitations=("Sampled sections only.",),
        ),
        rights=RightsAssessment(
            summary_status=rights_summary,
            link_metadata="permitted",
            cover_display="pending",
            source_ingestion=source_ingestion,
            model_embedding=model_embedding,
            evidence_url=rights_url,
            limitations="Link-only proposal; full-text reproduction and ingestion not permitted.",
        ),
        evaluation=EvaluationRecord(
            rubric_version=RUBRIC_VERSION,
            scores=scores,
            interdisciplinary_connection_type=connection_type,
            unassessed_reason=unassessed_reason,
        ),
        duplicate_status=duplicate_status,
        duplicate_match_id=duplicate_match_id,
        representation_status=representation_status,
        agent_decision=agent_decision,
        decision_reason="Provisional fixture candidate pending independent human review.",
        owner_review_status=owner_review_status,
        synthetic=synthetic,
    )


def test_taxonomy_and_rubric_constants_match_polymatik_v2_and_capstone() -> None:
    assert POLICY_VERSION == "discovery-policy-v1"
    assert RUBRIC_VERSION == "discovery-rubric-v1"
    assert len(PERSISTED_SUBJECTS) == 14
    assert len(CATALOG_SUBJECTS) == 15
    assert "Engineering" in CATALOG_SUBJECTS
    assert "Engineering" not in PERSISTED_SUBJECTS
    assert CATALOG_KINDS == (
        "Chapter",
        "Interactive",
        "Article",
        "Course",
        "Video",
        "Book",
        "Poem",
    )
    assert RUBRIC_MAX_SCORES == {
        "credibility": 20,
        "rigor": 20,
        "depth": 20,
        "learning": 15,
        "interdisciplinary": 15,
        "currency": 10,
    }
    assert sum(RUBRIC_MAX_SCORES.values()) == 100
    assert HELD_CANONICAL_IDS == frozenset(
        {"p-quantum", "p-doppler", "m-euler", "c-raft", "b-transcriptome", "y-designs"}
    )


def test_rubric_score_bounds_rationales_and_unassessed_separation() -> None:
    scores = _make_scores()
    assert scores.total == 88

    with pytest.raises(ValidationError):
        _make_scores(credibility=21)

    with pytest.raises(ValidationError):
        _make_scores(currency=-1)

    with pytest.raises(ValidationError):
        _make_scores(
            rationales={
                "credibility": "credible source",
                "rigor": "Explicit assumptions and complete derivations verified.",
                "depth": "Develops conceptual framework and worked edge cases.",
                "learning": "Includes guided exercises and worked examples.",
                "interdisciplinary": "Single-discipline work with honest scope.",
                "currency": "Foundational principles remain valid.",
            }
        )

    with pytest.raises(ValidationError):
        EvaluationRecord(
            rubric_version=RUBRIC_VERSION,
            scores=None,
            interdisciplinary_connection_type="none",
            unassessed_reason=None,
        )


def test_secondary_subjects_enforced_canonical_distinct_and_bounded() -> None:
    # Out-of-order secondary subjects rejected (must follow CATALOG_SUBJECTS order)
    with pytest.raises(ValidationError):
        _make_candidate(topic="Mathematics", secondary_subjects=("Computing", "Physics"))

    # Primary subject duplicated in secondary rejected
    with pytest.raises(ValidationError):
        _make_candidate(topic="Physics", secondary_subjects=("Physics",))

    # More than 2 secondary subjects rejected
    with pytest.raises(ValidationError):
        _make_candidate(
            topic="Mathematics",
            secondary_subjects=("Physics", "Computing", "Biology"),
        )

    # Valid canonical ordering passes
    valid = _make_candidate(
        topic="Mathematics",
        secondary_subjects=("Physics", "Computing"),
        connection_type="conceptual",
    )
    assert valid.metadata.secondary_subjects == ("Physics", "Computing")


def test_rights_and_public_access_remain_independent() -> None:
    # Cannot claim source_ingestion=permitted when summary_status is unknown/restricted
    with pytest.raises(ValidationError):
        RightsAssessment(
            summary_status="unknown",
            link_metadata="permitted",
            cover_display="pending",
            source_ingestion="permitted",
            model_embedding="denied",
            evidence_url="https://example.edu/terms",
            limitations="Publicly readable page without explicit reuse license.",
        )

    # Link-only candidate with unknown reuse rights is still valid
    link_only = RightsAssessment(
        summary_status="unknown",
        link_metadata="permitted",
        cover_display="pending",
        source_ingestion="unknown",
        model_embedding="unknown",
        evidence_url="https://example.edu/about",
        limitations="Public page; no broad reuse or ingestion permission established.",
    )
    assert link_only.source_ingestion == "unknown"


def test_eligibility_gates_enforce_verification_accuracy_corroboration_and_evidence(
    tmp_path: Path,
) -> None:
    recorder = SourceActionRecorder(tmp_path / "source_actions.jsonl", run_id="run-fixture-001")
    recorder.preflight()
    action = _make_action(recorder, candidate_id="fixture-math-01")
    actions = {action.action_id: action}

    # Happy path passes all gates
    good = _make_candidate(evidence_action_ids=(action.action_id,))
    assert evaluate_candidate_gates(good, actions) == []

    # Score below 80 blocks candidate status even when verified
    below = _make_candidate(
        evidence_action_ids=(action.action_id,),
        scores=_make_scores(
            credibility=15, rigor=15, depth=15, learning=12, interdisciplinary=12, currency=10
        ),
    )
    assert below.evaluation.scores is not None and below.evaluation.scores.total == 79
    codes = {f.code for f in evaluate_candidate_gates(below, actions)}
    assert "BELOW_THRESHOLD" in codes

    # High score cannot bypass factual accuracy flag (e.g., AMS 27! catch)
    inaccurate = _make_candidate(
        evidence_action_ids=(action.action_id,),
        accuracy_issue_flagged=True,
    )
    assert "ACCURACY_GATE_FAILED" in {f.code for f in evaluate_candidate_gates(inaccurate, actions)}

    # High score cannot bypass partially_verified / blocked / unresolved corroboration / rights
    partial = _make_candidate(
        evidence_action_ids=(action.action_id,),
        verification_status="partially_verified",
    )
    assert "NOT_VERIFIED_ORIGINAL" in {f.code for f in evaluate_candidate_gates(partial, actions)}

    uncorroborated = _make_candidate(
        evidence_action_ids=(action.action_id,),
        corroboration_status="unresolved",
    )
    assert "CORROBORATION_UNRESOLVED" in {
        f.code for f in evaluate_candidate_gates(uncorroborated, actions)
    }

    unchecked_rights = _make_candidate(
        evidence_action_ids=(action.action_id,),
        rights_summary="not_checked",
        rights_url=None,
    )
    assert "RIGHTS_NOT_ASSESSED" in {
        f.code for f in evaluate_candidate_gates(unchecked_rights, actions)
    }

    # Dangling or wrong-candidate action reference fails closed
    dangling = _make_candidate(evidence_action_ids=("ACT-DOES-NOT-EXIST",))
    assert "DANGLING_ACTION_REF" in {f.code for f in evaluate_candidate_gates(dangling, actions)}

    # Schema-review candidate requires empty kind and verified_original
    schema_ok = _make_candidate(
        candidate_id="fixture-math-01",
        evidence_action_ids=(action.action_id,),
        kind=None,
        observed_format="Interactive simulation archive",
        representation_status="schema_review_required",
    )
    assert evaluate_candidate_gates(schema_ok, actions) == []

    schema_bad_kind = _make_candidate(
        candidate_id="fixture-math-01",
        evidence_action_ids=(action.action_id,),
        kind="Article",
        representation_status="schema_review_required",
    )
    assert "SCHEMA_REVIEW_KIND_MUST_BE_EMPTY" in {
        f.code for f in evaluate_candidate_gates(schema_bad_kind, actions)
    }

    # Held overlap cannot qualify
    held_cand = _make_candidate(
        evidence_action_ids=(action.action_id,),
        duplicate_status="held_overlap",
        duplicate_match_id="p-quantum",
    )
    assert "HELD_OVERLAP_CANNOT_QUALIFY" in {
        f.code for f in evaluate_candidate_gates(held_cand, actions)
    }


def test_ssrf_safe_url_normalization_and_identifier_extractors() -> None:
    for unsafe in (
        "http://example.org/lesson",
        "https://127.0.0.1/admin",
        "https://169.254.169.254/latest/meta-data/",
        "https://10.0.0.5/internal",
        "https://localhost/secret",
        "https://service.internal/doc",
        "https://user:pass@example.org/doc",
        "https://example.org:8443/doc",
        "file:///etc/passwd",
        "javascript:alert(1)",
    ):
        with pytest.raises(ValueError, match="UNSAFE_PUBLIC_URL"):
            validate_safe_public_url(unsafe)

    # Strips only reviewed tracking params while preserving meaningful query/fragment
    clean = normalize_url_for_comparison(
        "https://WWW.YouTube.com/watch?v=WUvTyaaNkzM&utm_source=newsletter&fbclid=abc123"
    )
    assert clean == "https://youtube.com/watch?v=WUvTyaaNkzM"

    with_fragment = normalize_url_for_comparison(
        "https://example.org/book/ch1/?utm_campaign=fall#theorem-2"
    )
    assert with_fragment == "https://example.org/book/ch1#theorem-2"

    assert extract_youtube_video_id("https://www.youtube.com/watch?v=WUvTyaaNkzM") == "WUvTyaaNkzM"
    assert extract_youtube_video_id("https://youtu.be/WUvTyaaNkzM") == "WUvTyaaNkzM"
    assert extract_youtube_video_id("https://notyoutube.com/watch?v=WUvTyaaNkzM") is None
    assert extract_youtube_video_id("https://www.youtube.com/watch?v=bad") is None
    assert normalize_doi("https://doi.org/10.1145/359545.359563") == "10.1145/359545.359563"
    assert normalize_isbn("978-0-262-03384-8") == "9780262033848"


def test_catalog_identity_index_detects_existing_duplicates_aliases_and_holds() -> None:
    index = CatalogIdentityIndex.from_repo_files(REPO_ROOT)
    assert index.canonical_count == 155
    assert index.held_count == 6

    # Existing public preview URL match
    atoms_check = index.check(
        proposed_id="new-feynman-atoms",
        canonical_url="https://www.feynmanlectures.caltech.edu/I_01.html?utm_source=test",
        title="Atoms in Motion",
    )
    assert atoms_check.status == "duplicate"
    assert atoms_check.matched_id == "atoms"
    assert not atoms_check.is_held

    # Existing held canonical URL match must return held_overlap (never silent merge/reactivation)
    held_check = index.check(
        proposed_id="new-quantum-behavior",
        canonical_url="https://www.feynmanlectures.caltech.edu/III_01.html",
        title="Quantum Behavior",
    )
    assert held_check.status == "held_overlap"
    assert held_check.matched_id == "p-quantum"
    assert held_check.is_held

    # Existing YouTube video ID match (from integrated Run 3 candidate catalog)
    yt_check = index.check(
        proposed_id="new-3b1b-calc",
        canonical_url="https://youtu.be/WUvTyaaNkzM",
        title="The Essence of Calculus",
    )
    assert yt_check.status == "duplicate"
    assert yt_check.matched_id == "math-calculus"

    # Existing alias ID collision
    alias_check = index.check(
        proposed_id="b-cell-cycle",
        canonical_url="https://example.org/brand-new-cell-cycle",
        title="Brand New Cell Cycle Lesson",
    )
    assert alias_check.status == "duplicate"
    assert alias_check.matched_id == "b-cell-control"

    # Same title alone with distinct URL cannot auto-merge: must route to unresolved review
    title_only = index.check(
        proposed_id="new-quantum-different-host",
        canonical_url="https://example.edu/lectures/quantum-behavior-intro",
        title="Quantum Behavior",
    )
    assert title_only.status == "unresolved"
    assert title_only.matched_id == "p-quantum"


def test_source_action_recorder_preflight_readback_safety_and_failure_mode(tmp_path: Path) -> None:
    ledger_path = tmp_path / "evidence" / "source_actions.jsonl"
    recorder = SourceActionRecorder(ledger_path, run_id="run-fixture-001")
    recorder.preflight()

    first = _make_action(recorder, candidate_id="fixture-math-01")
    second = _make_action(
        recorder,
        candidate_id="fixture-math-02",
        target="https://example.edu/physics/waves",
        outcome="blocked",
        observation="Original host returned HTTP 403; no body inspected.",
    )
    assert first.sequence == 1
    assert second.sequence == 2
    assert first.action_id != second.action_id

    check = recorder.verify_ledger()
    assert check.valid
    assert check.record_count == 2
    assert check.distinct_candidates == 2

    # Rejects raw HTML or secret-like payloads in observations
    with pytest.raises(ValidationError):
        _make_action(
            recorder,
            observation="<!DOCTYPE html><html><body>full copyrighted page</body></html>",
        )
    with pytest.raises(ValidationError):
        _make_action(
            recorder,
            observation="Authorization: Bearer sk-secret-token-value-123456",
        )

    # Simulate write failure: recorder marks compromised and run validation refuses acceptance
    with patch.object(Path, "open", side_effect=OSError("disk full")):
        with pytest.raises(ActionLoggingError):
            _make_action(recorder, candidate_id="fixture-math-03")
    assert recorder.write_failed is True

    good = _make_candidate(evidence_action_ids=(first.action_id,))
    report = validate_run_package(
        [good],
        [first],
        logging_compromised=recorder.write_failed,
    )
    assert not report.passed
    assert "ACTION_LOGGING_COMPROMISED" in {f.code for f in report.failures}


def test_export_run_package_is_deterministic_offline_and_reconciles_counts(tmp_path: Path) -> None:
    def deny_network(*args, **kwargs):
        raise AssertionError("network forbidden during offline CD-01 tests")

    def run_once(target_dir: Path):
        recorder = SourceActionRecorder(
            target_dir / "source_actions.jsonl",
            run_id="run-repeat-001",
            id_prefix="FIX",
        )
        recorder.preflight()
        a1 = _make_action(recorder, candidate_id="fixture-math-01")
        a2 = _make_action(
            recorder,
            candidate_id="fixture-bio-02",
            target="https://example.edu/bio/interactive-sim",
        )
        a3 = _make_action(
            recorder,
            candidate_id="fixture-soc-03",
            target="https://example.edu/soc/methods",
            observation="Below threshold due to conflated experiment terminology.",
        )
        a4 = _make_action(
            recorder,
            candidate_id="fixture-phy-04",
            target="https://example.edu/phy/blocked",
            outcome="blocked",
            observation="Original host returned HTTP 403; no educational body inspected.",
        )
        actions = [a1, a2, a3, a4]
        candidates = [
            _make_candidate(
                candidate_id="fixture-math-01",
                evidence_action_ids=(a1.action_id,),
            ),
            _make_candidate(
                candidate_id="fixture-bio-02",
                url="https://example.edu/bio/interactive-sim",
                title="Interactive Population Dynamics Sandbox",
                topic="Biology",
                kind=None,
                observed_format="Downloadable NetLogo simulation",
                representation_status="schema_review_required",
                evidence_action_ids=(a2.action_id,),
            ),
            _make_candidate(
                candidate_id="fixture-soc-03",
                url="https://example.edu/soc/methods",
                title="Introductory Social Survey Notes",
                topic="Sociology",
                verification_status="partially_verified",
                scores=_make_scores(
                    credibility=15,
                    rigor=14,
                    depth=14,
                    learning=12,
                    interdisciplinary=12,
                    currency=8,
                ),
                representation_status="not_assessed",
                agent_decision="rejected",
                evidence_action_ids=(a3.action_id,),
            ),
            _make_candidate(
                candidate_id="fixture-phy-04",
                url="https://example.edu/phy/blocked",
                title="Blocked Optics Chapter",
                topic="Physics",
                kind=None,
                difficulty="unknown",
                verification_status="blocked",
                access_status="blocked",
                corroboration_status="not_checked",
                corroboration_evidence="Original source blocked; no substantive claims verified.",
                rights_summary="not_checked",
                rights_url=None,
                scores=None,
                unassessed_reason="Unassessed: original host returned HTTP 403.",
                representation_status="not_assessed",
                agent_decision="needs_review",
                evidence_action_ids=(a4.action_id,),
            ),
        ]
        return export_run_package(
            target_dir / "out",
            run_id="run-repeat-001",
            candidates=candidates,
            actions=actions,
        )

    with patch.object(socket.socket, "connect", deny_network):
        r1 = run_once(tmp_path / "run1")
        r2 = run_once(tmp_path / "run2")

    assert r1.summary.counts.screened == 4
    assert r1.summary.counts.verified_candidates == 2
    assert r1.summary.counts.representable_candidates == 1
    assert r1.summary.counts.schema_review_candidates == 1
    assert r1.summary.counts.needs_review == 1
    assert r1.summary.counts.rejected == 1
    assert r1.summary.counts.blocked == 1
    assert r1.summary.counts.blocked_and_rejected == 0
    assert r1.summary.counts.rejection_csv_rows == 2
    assert r1.summary.counts.scored == 3
    assert r1.summary.counts.unscored == 1
    assert r1.normalized_digest == r2.normalized_digest

    manifest = json.loads(
        (tmp_path / "run1" / "out" / "candidate_review_manifest.json").read_text()
    )
    assert len(manifest["candidates"]) == 1
    assert manifest["candidates"][0]["candidate_id"] == "fixture-math-01"
    assert manifest["policy_version"] == POLICY_VERSION
    assert (
        hashlib.sha256(
            (tmp_path / "run1" / "out" / "candidate_review_manifest.json").read_bytes()
        ).hexdigest()
        == r1.artifact_hashes["candidate_review_manifest.json"]
    )


def test_offline_fixture_evaluation_harness_passes_calibration_holdout_and_repeatability() -> None:
    import importlib.util

    harness_path = REPO_ROOT / "tests" / "evaluation" / "run_discovery_contract.py"
    spec = importlib.util.spec_from_file_location("run_discovery_contract", harness_path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    result = module.evaluate()
    assert result["decision"] == "pass"
    assert result["sample_count"] == 24
    assert result["metrics"]["cases_passed"] == 24
    assert result["metrics"]["calibration_passed"] == 16
    assert result["metrics"]["holdout_passed"] == 8
    assert result["metrics"]["ledger_valid"] is True
    assert result["metrics"]["repeat_run_digest_identical"] is True
    assert result["metrics"]["repeat_run_artifacts_identical"] is True
    assert result["cost"] == {"external_model_calls": 0, "tool_calls": 0, "paid_usage": 0}
