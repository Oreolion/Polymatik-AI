"""TDD tests for CD-04a offline human-review queue and digest-bound publication planner."""

from __future__ import annotations

import json
import socket
from datetime import UTC, date, datetime
from pathlib import Path
from unittest.mock import patch

import pytest
from polymatik_agent.discovery import (
    RUBRIC_VERSION,
    CandidateMetadata,
    CatalogIdentityIndex,
    CoverApprovalRef,
    DiscoveryCandidate,
    EvaluationRecord,
    PublicationPlan,
    ReviewDecisionRecord,
    RightsAssessment,
    RubricScores,
    SourceActionRecorder,
    SourceIdentity,
    VerificationRecord,
    build_publication_plan,
    compute_candidate_digest,
    export_run_package,
    load_review_manifest,
    write_publication_plan,
)
from polymatik_agent.discovery.review_cli import review_cli_main
from pydantic import ValidationError

REPO_ROOT = Path(__file__).resolve().parents[3]


def _scores() -> RubricScores:
    return RubricScores(
        credibility=18,
        rigor=18,
        depth=17,
        learning=14,
        interdisciplinary=13,
        currency=9,
        rationales={
            "credibility": "University department host with named faculty author.",
            "rigor": "Explicit assumptions and derivations checked directly.",
            "depth": "Develops conceptual framework and worked edge cases.",
            "learning": "Includes concrete worked examples and structured exercises.",
            "interdisciplinary": "Focused single-discipline scope with no forced tags.",
            "currency": "Foundational principles remain valid and versioned.",
        },
    )


def _candidate(
    *,
    candidate_id: str = "rev-math-ode",
    url: str = "https://example.edu/ode/phase-lines",
    title: str = "Autonomous First-Order ODEs and Phase Lines",
    topic: str = "Mathematics",
    kind: str | None = "Chapter",
    synthetic: bool = False,
    representation_status: str = "catalog_v2_representable",
    agent_decision: str = "candidate",
    action_id: str = "ACT-0001",
) -> DiscoveryCandidate:
    return DiscoveryCandidate(
        candidate_id=candidate_id,
        run_id="run-review-001",
        proposed_title=title,
        source_identity=SourceIdentity(canonical_url=url, provider="review-fixture"),
        metadata=CandidateMetadata(
            title=title,
            source="Open Differential Equations",
            publisher="Example Mathematics Department",
            author_or_creator="Dr. Clara Review",
            kind=kind,
            observed_format="Textbook chapter",
            topic=topic,
            secondary_subjects=(),
            topic_assignment_evidence="Primary Mathematics ODE chapter verified directly.",
            description=(
                "Introduces autonomous first-order differential equations, equilibria, stability "
                "classification, and phase-line diagrams with worked examples and exercises."
            ),
            note="Open textbook chapter; sections 1.1-1.4 sampled.",
            difficulty="intermediate",
            learning_value="Builds qualitative stability analysis intuition.",
            language="English",
            date_checked=date(2026, 12, 15),
        ),
        verification=VerificationRecord(
            status="verified_original",
            access_status="public",
            access_limitations="Sampled sections 1.1-1.4; later exercises not solved.",
            evidence_action_ids=(action_id,),
            source_evidence_url=url,
            verification_evidence="Inspected phase-line proofs and three worked examples directly.",
            corroboration_status="not_needed",
            corroboration_evidence="Standard calculus derivations checked directly.",
            accuracy_issue_flagged=False,
            limitations=("Sampled sections only.",),
        ),
        rights=RightsAssessment(
            summary_status="restricted",
            link_metadata="permitted",
            cover_display="pending",
            source_ingestion="denied",
            model_embedding="denied",
            evidence_url="https://example.edu/ode/terms",
            limitations="Link-only proposal; full-text ingestion not permitted.",
        ),
        evaluation=EvaluationRecord(
            rubric_version=RUBRIC_VERSION,
            scores=_scores(),
            interdisciplinary_connection_type="none",
            unassessed_reason=None,
        ),
        duplicate_status="unique",
        duplicate_match_id=None,
        representation_status=representation_status,
        agent_decision=agent_decision,
        decision_reason="Provisional candidate pending independent human review.",
        owner_review_status="pending",
        asset_status="pending",
        synthetic=synthetic,
    )


def _export_manifest(tmp_path: Path, candidates: list[DiscoveryCandidate]) -> Path:
    recorder = SourceActionRecorder(
        tmp_path / "source_actions.jsonl",
        run_id="run-review-001",
        id_prefix="ACT",
    )
    recorder.preflight()
    now = datetime(2026, 12, 15, 12, 0, 0, tzinfo=UTC)
    for cand in candidates:
        recorder.record(
            action_id=cand.verification.evidence_action_ids[0],
            candidate_id=cand.candidate_id,
            provider="review-fixture",
            action_type="source.inspect",
            sanitized_target=cand.source_identity.canonical_url,
            inspected_section="Sampled sections",
            observation="Verified original source metadata and content.",
            outcome="ok",
            limitations="Sampled text only.",
            attempted_at_utc=now,
            recorded_at_utc=now,
            duration_ms=10.0,
        )
    out_dir = tmp_path / "staging"
    export_run_package(
        out_dir,
        run_id="run-review-001",
        candidates=candidates,
        actions=recorder.records,
    )
    return out_dir / "candidate_review_manifest.json"


def test_review_decision_requires_cover_or_explicit_coverless_approval() -> None:
    now = datetime(2026, 12, 15, 12, 0, 0, tzinfo=UTC)
    valid_digest = "a" * 64

    # Approve without cover or coverless_approved=True must fail closed
    with pytest.raises(ValidationError, match="APPROVAL_REQUIRES_COVER_OR_COVERLESS"):
        ReviewDecisionRecord(
            decision_id="dec-001",
            candidate_id="rev-math-ode",
            candidate_sha256=valid_digest,
            action="approve",
            reviewer="owner",
            reviewed_at_utc=now,
            reason="Reviewed source and metadata.",
            cover=None,
            coverless_approved=False,
        )

    # Bad aspect ratio cover rejected (must preserve 3:2 convention)
    with pytest.raises(ValidationError, match="COVER_ASPECT_RATIO_INVALID"):
        CoverApprovalRef(
            version=1,
            storage_key="resource-covers/rev-math-ode/cover-v1.webp",
            sha256="b" * 64,
            alt="Phase line arrows converging to equilibrium.",
            width=1000,
            height=1000,
            reviewed_by="owner",
            reviewed_at_utc=now,
        )

    # Explicit coverless approval passes
    dec = ReviewDecisionRecord(
        decision_id="dec-002",
        candidate_id="rev-math-ode",
        candidate_sha256=valid_digest,
        action="approve",
        reviewer="owner",
        reviewed_at_utc=now,
        reason="Reviewed source; intentional cover-free presentation approved.",
        cover=None,
        coverless_approved=True,
    )
    assert dec.coverless_approved is True


def test_publication_plan_handles_approve_hold_reject_withdraw_and_is_deterministic(
    tmp_path: Path,
) -> None:
    c1 = _candidate(
        candidate_id="rev-math-ode",
        url="https://example.edu/ode/phase-lines",
        action_id="ACT-0001",
    )
    c2 = _candidate(
        candidate_id="rev-phy-waves",
        url="https://example.edu/physics/wave-dispersion",
        title="Wave Dispersion and Group Velocity",
        topic="Physics",
        action_id="ACT-0002",
    )
    c3 = _candidate(
        candidate_id="rev-bio-cells",
        url="https://example.edu/biology/membrane-transport",
        title="Active Membrane Transport",
        topic="Biology",
        action_id="ACT-0003",
    )
    manifest_path = _export_manifest(tmp_path, [c1, c2, c3])
    manifest_sha, loaded = load_review_manifest(manifest_path)
    assert len(loaded) == 3
    assert len(manifest_sha) == 64

    now = datetime(2026, 12, 15, 12, 5, 0, tzinfo=UTC)
    decisions = [
        ReviewDecisionRecord(
            decision_id="dec-approve-covered",
            candidate_id=c1.candidate_id,
            candidate_sha256=compute_candidate_digest(c1),
            action="approve",
            reviewer="owner",
            reviewed_at_utc=now,
            reason="Reviewed source content and 3:2 editorial cover.",
            cover=CoverApprovalRef(
                version=1,
                storage_key="resource-covers/rev-math-ode/cover-v1.webp",
                sha256="c" * 64,
                alt="Phase line arrows showing stable and unstable equilibria.",
                width=1200,
                height=800,
                reviewed_by="owner",
                reviewed_at_utc=now,
            ),
            coverless_approved=False,
        ),
        ReviewDecisionRecord(
            decision_id="dec-hold-c2",
            candidate_id=c2.candidate_id,
            candidate_sha256=compute_candidate_digest(c2),
            action="hold",
            reviewer="owner",
            reviewed_at_utc=now,
            reason="Hold pending illustration review.",
        ),
        ReviewDecisionRecord(
            decision_id="dec-reject-c3",
            candidate_id=c3.candidate_id,
            candidate_sha256=compute_candidate_digest(c3),
            action="reject",
            reviewer="owner",
            reviewed_at_utc=now,
            reason="Redundant with existing cell-signaling chapter.",
        ),
        ReviewDecisionRecord(
            decision_id="dec-withdraw-old",
            candidate_id="old-retired-entry",
            candidate_sha256="d" * 64,
            action="withdraw",
            reviewer="owner",
            reviewed_at_utc=now,
            reason="Source publisher retracted page; hide while preserving user saves.",
        ),
    ]

    index = CatalogIdentityIndex.from_repo_files(REPO_ROOT)
    plan1: PublicationPlan = build_publication_plan(
        manifest_path,
        decisions,
        identity_index=index,
    )
    plan2: PublicationPlan = build_publication_plan(
        manifest_path,
        decisions,
        identity_index=index,
    )

    assert plan1.ready_for_apply is True
    assert plan1.conflicts == ()
    assert len(plan1.approved_entries) == 1
    assert plan1.approved_entries[0].id == "rev-math-ode"
    assert plan1.approved_entries[0].cover is not None
    assert len(plan1.held_entries) == 1
    assert len(plan1.rejected_entries) == 1
    assert len(plan1.withdrawn_entries) == 1
    assert plan1.plan_sha256 == plan2.plan_sha256

    # Re-planning with same already-published digest is an idempotent no-op
    plan_noop = build_publication_plan(
        manifest_path,
        decisions,
        identity_index=index,
        existing_published_digests={c1.candidate_id: compute_candidate_digest(c1)},
    )
    assert plan_noop.ready_for_apply is True
    assert plan_noop.approved_entries == ()
    assert plan_noop.skipped_existing == ("rev-math-ode",)

    # Re-planning with a different already-published digest flags a revision conflict
    plan_conflict = build_publication_plan(
        manifest_path,
        decisions,
        identity_index=index,
        existing_published_digests={c1.candidate_id: "f" * 64},
    )
    assert plan_conflict.ready_for_apply is False
    assert "PUBLISHED_REVISION_CONFLICT" in {c.code for c in plan_conflict.conflicts}

    out_file = tmp_path / "publication-plan.json"
    written_sha = write_publication_plan(plan1, out_file)
    assert out_file.is_file()
    assert len(written_sha) == 64


def test_publication_plan_rejects_digest_mismatch_synthetic_held_overlap_and_duplicates(
    tmp_path: Path,
) -> None:
    c_synth = _candidate(
        candidate_id="rev-synth-01",
        url="https://example.edu/synth/lesson",
        synthetic=True,
        action_id="ACT-0001",
    )
    c_held = _candidate(
        candidate_id="rev-held-quantum",
        url="https://www.feynmanlectures.caltech.edu/III_01.html",
        title="Quantum Behavior",
        topic="Physics",
        synthetic=False,
        action_id="ACT-0002",
    )
    c_dup = _candidate(
        candidate_id="rev-dup-calc",
        url="https://youtu.be/WUvTyaaNkzM",
        title="The Essence of Calculus",
        topic="Mathematics",
        kind="Video",
        synthetic=False,
        action_id="ACT-0003",
    )
    c_stale = _candidate(
        candidate_id="rev-stale-digest",
        url="https://example.edu/math/stale",
        title="Stale Digest Example",
        topic="Mathematics",
        synthetic=False,
        action_id="ACT-0004",
    )
    manifest_path = _export_manifest(tmp_path, [c_synth, c_held, c_dup, c_stale])
    now = datetime(2026, 12, 15, 12, 10, 0, tzinfo=UTC)

    decisions = [
        ReviewDecisionRecord(
            decision_id="dec-synth",
            candidate_id=c_synth.candidate_id,
            candidate_sha256=compute_candidate_digest(c_synth),
            action="approve",
            reviewer="owner",
            reviewed_at_utc=now,
            reason="Attempt to approve synthetic fixture.",
            coverless_approved=True,
        ),
        ReviewDecisionRecord(
            decision_id="dec-held",
            candidate_id=c_held.candidate_id,
            candidate_sha256=compute_candidate_digest(c_held),
            action="approve",
            reviewer="owner",
            reviewed_at_utc=now,
            reason="Attempt to approve held overlap p-quantum.",
            coverless_approved=True,
        ),
        ReviewDecisionRecord(
            decision_id="dec-dup",
            candidate_id=c_dup.candidate_id,
            candidate_sha256=compute_candidate_digest(c_dup),
            action="approve",
            reviewer="owner",
            reviewed_at_utc=now,
            reason="Attempt to approve existing YouTube catalog entry.",
            coverless_approved=True,
        ),
        ReviewDecisionRecord(
            decision_id="dec-stale",
            candidate_id=c_stale.candidate_id,
            candidate_sha256="0" * 64,  # Wrong digest
            action="approve",
            reviewer="owner",
            reviewed_at_utc=now,
            reason="Attempt to approve with mismatched digest.",
            coverless_approved=True,
        ),
    ]

    index = CatalogIdentityIndex.from_repo_files(REPO_ROOT)
    plan = build_publication_plan(manifest_path, decisions, identity_index=index)
    assert plan.ready_for_apply is False
    assert plan.approved_entries == ()
    codes = {c.code for c in plan.conflicts}
    assert "SYNTHETIC_APPROVAL_FORBIDDEN" in codes
    assert "HELD_OVERLAP_CONFLICT" in codes
    assert "EXISTING_DUPLICATE_CONFLICT" in codes
    assert "DIGEST_MISMATCH" in codes


def test_review_cli_plan_mode_is_file_only_offline_and_deterministic(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    c1 = _candidate(candidate_id="rev-cli-math", action_id="ACT-0001")
    manifest_path = _export_manifest(tmp_path, [c1])
    decisions_path = tmp_path / "decisions.json"
    decisions_path.write_text(
        json.dumps(
            [
                {
                    "decision_id": "dec-cli-1",
                    "candidate_id": c1.candidate_id,
                    "candidate_sha256": compute_candidate_digest(c1),
                    "action": "approve",
                    "reviewer": "owner",
                    "reviewed_at_utc": "2026-12-15T12:15:00Z",
                    "reason": "Reviewed source; cover-free approval recorded.",
                    "cover": None,
                    "coverless_approved": True,
                }
            ],
            indent=2,
        ),
        encoding="utf-8",
    )
    out_plan = tmp_path / "plan.json"

    def deny_network(*args, **kwargs):
        raise AssertionError("network forbidden in offline CD-04a review CLI")

    with patch.object(socket.socket, "connect", deny_network):
        exit_code = review_cli_main(
            [
                "--plan",
                "--manifest",
                str(manifest_path),
                "--decisions",
                str(decisions_path),
                "--output",
                str(out_plan),
            ]
        )

    assert exit_code == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["ready_for_apply"] is True
    assert payload["approved_count"] == 1
    assert payload["conflict_count"] == 0
    assert out_plan.is_file()
