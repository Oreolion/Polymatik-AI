"""Deterministic editorial rubric gates and run-package validation (CD-01)."""

from __future__ import annotations

import hashlib
import json
import statistics
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from polymatik_agent.discovery.identity import (
    CatalogIdentityIndex,
    normalize_url_for_comparison,
)
from polymatik_agent.discovery.models import (
    CATALOG_KINDS,
    DESCRIPTION_GUIDE_MAX,
    DESCRIPTION_GUIDE_MIN,
    HELD_CANONICAL_IDS,
    QUALIFYING_SCORE_THRESHOLD,
    DiscoveryCandidate,
    RunCounts,
    RunSummary,
    SourceActionRecord,
)


@dataclass(frozen=True)
class ValidationFailure:
    code: str
    candidate_id: str | None
    detail: str


@dataclass(frozen=True)
class RunValidationReport:
    passed: bool
    failures: tuple[ValidationFailure, ...]
    summary: RunSummary
    normalized_digest: str


def is_rejection_csv_row(candidate: DiscoveryCandidate) -> bool:
    """Return True if a lead belongs in rejected_candidates.csv (rejected OR blocked)."""
    return (
        candidate.agent_decision == "rejected"
        or candidate.verification.status == "blocked"
        or candidate.verification.access_status == "blocked"
    )


def evaluate_candidate_gates(
    candidate: DiscoveryCandidate,
    known_actions: Mapping[str, SourceActionRecord] | None = None,
    *,
    require_action_links: bool = True,
) -> list[ValidationFailure]:
    """Deterministically enforce rubric, verification, rights, duplicate, and evidence gates."""
    failures: list[ValidationFailure] = []
    cid = candidate.candidate_id

    if candidate.owner_review_status != "pending":
        failures.append(
            ValidationFailure(
                "OWNER_REVIEW_NOT_PENDING",
                cid,
                "Agent output must retain owner_review_status='pending'.",
            )
        )
    if candidate.synthetic and candidate.owner_review_status == "approved":
        failures.append(
            ValidationFailure(
                "SYNTHETIC_APPROVAL_FORBIDDEN",
                cid,
                "Synthetic candidates may never be approved for publication.",
            )
        )

    action_ids = candidate.verification.evidence_action_ids
    if require_action_links and known_actions is not None:
        if not action_ids:
            failures.append(
                ValidationFailure(
                    "NO_EVIDENCE_ACTIONS",
                    cid,
                    "Every evaluated lead must reference at least one persisted action ID.",
                )
            )
        for aid in action_ids:
            action = known_actions.get(aid)
            if action is None:
                failures.append(
                    ValidationFailure(
                        "DANGLING_ACTION_REF",
                        cid,
                        f"Referenced action ID '{aid}' does not exist in the run action ledger.",
                    )
                )
            elif action.candidate_id is not None and action.candidate_id != cid:
                failures.append(
                    ValidationFailure(
                        "ACTION_CANDIDATE_MISMATCH",
                        cid,
                        f"Action ID '{aid}' belongs to '{action.candidate_id}', not '{cid}'.",
                    )
                )

    if candidate.duplicate_status == "held_overlap" and candidate.agent_decision == "candidate":
        failures.append(
            ValidationFailure(
                "HELD_OVERLAP_CANNOT_QUALIFY",
                cid,
                "Overlaps with held catalog records cannot qualify as candidates.",
            )
        )

    if (
        candidate.verification.status == "blocked"
        or candidate.verification.access_status == "blocked"
    ) and candidate.agent_decision == "candidate":
        failures.append(
            ValidationFailure(
                "BLOCKED_CANNOT_QUALIFY",
                cid,
                "Blocked leads cannot qualify as candidates.",
            )
        )

    if candidate.agent_decision == "candidate":
        scores = candidate.evaluation.scores
        if scores is None or scores.total < QUALIFYING_SCORE_THRESHOLD:
            failures.append(
                ValidationFailure(
                    "BELOW_THRESHOLD",
                    cid,
                    f"Qualifying candidates require score >= {QUALIFYING_SCORE_THRESHOLD}.",
                )
            )
        if candidate.verification.status != "verified_original":
            failures.append(
                ValidationFailure(
                    "NOT_VERIFIED_ORIGINAL",
                    cid,
                    "Qualifying candidates must have verification_status='verified_original'.",
                )
            )
        if candidate.verification.accuracy_issue_flagged:
            failures.append(
                ValidationFailure(
                    "ACCURACY_GATE_FAILED",
                    cid,
                    "Material factual or technical error blocks qualification regardless of score.",
                )
            )
        if candidate.verification.access_status != "public":
            failures.append(
                ValidationFailure(
                    "ACCESS_NOT_PUBLIC",
                    cid,
                    "Qualifying candidates must have public original access.",
                )
            )
        if candidate.verification.corroboration_status not in {
            "not_needed",
            "verified_independent",
        }:
            failures.append(
                ValidationFailure(
                    "CORROBORATION_UNRESOLVED",
                    cid,
                    "Corroboration must be justified 'not_needed' or 'verified_independent'.",
                )
            )
        if candidate.rights.summary_status == "not_checked":
            failures.append(
                ValidationFailure(
                    "RIGHTS_NOT_ASSESSED",
                    cid,
                    "Rights status cannot remain 'not_checked' for qualifying candidates.",
                )
            )
        if candidate.duplicate_status != "unique":
            failures.append(
                ValidationFailure(
                    "DUPLICATE_OR_UNRESOLVED_BLOCKED",
                    cid,
                    (
                        "Qualifying candidates require duplicate_status='unique', "
                        f"got '{candidate.duplicate_status}'."
                    ),
                )
            )
        if candidate.metadata.difficulty == "unknown":
            failures.append(
                ValidationFailure(
                    "DIFFICULTY_UNKNOWN",
                    cid,
                    "Qualifying candidates must specify a verified difficulty level.",
                )
            )
        if candidate.representation_status == "not_assessed":
            failures.append(
                ValidationFailure(
                    "REPRESENTATION_NOT_ASSESSED",
                    cid,
                    (
                        "Qualifying candidates must record catalog_v2_representable "
                        "or schema_review_required."
                    ),
                )
            )
        elif candidate.representation_status == "catalog_v2_representable":
            if candidate.metadata.kind not in CATALOG_KINDS:
                failures.append(
                    ValidationFailure(
                        "KIND_REQUIRED_FOR_REPRESENTABLE",
                        cid,
                        "Representable candidates must carry one of the 7 supported catalog kinds.",
                    )
                )
        elif candidate.representation_status == "schema_review_required":
            if candidate.metadata.kind is not None:
                failures.append(
                    ValidationFailure(
                        "SCHEMA_REVIEW_KIND_MUST_BE_EMPTY",
                        cid,
                        (
                            "Schema-review candidates must leave kind empty "
                            "rather than mislabel format."
                        ),
                    )
                )

    return failures


def validate_run_package(
    candidates: Sequence[DiscoveryCandidate],
    actions: Sequence[SourceActionRecord],
    *,
    run_id: str | None = None,
    identity_index: CatalogIdentityIndex | None = None,
    logging_compromised: bool = False,
) -> RunValidationReport:
    """Validate all leads, action ledger links, identity collisions, and cross-file counts."""
    failures: list[ValidationFailure] = []
    effective_run_id = run_id or (candidates[0].run_id if candidates else "run-empty-000")

    if logging_compromised:
        failures.append(
            ValidationFailure(
                "ACTION_LOGGING_COMPROMISED",
                None,
                "Action persistence failed during run; candidate acceptance is blocked.",
            )
        )

    action_map: dict[str, SourceActionRecord] = {}
    for action in actions:
        if action.action_id in action_map:
            failures.append(
                ValidationFailure(
                    "DUPLICATE_ACTION_ID",
                    action.candidate_id,
                    f"Duplicate action ID '{action.action_id}' in action sequence.",
                )
            )
        action_map[action.action_id] = action

    seen_ids: set[str] = set()
    seen_candidate_urls: set[str] = set()
    for candidate in candidates:
        cid = candidate.candidate_id
        if cid in seen_ids:
            failures.append(
                ValidationFailure("DUPLICATE_CANDIDATE_ID", cid, f"Duplicate candidate ID '{cid}'.")
            )
        seen_ids.add(cid)

        if cid in HELD_CANONICAL_IDS and candidate.agent_decision == "candidate":
            failures.append(
                ValidationFailure(
                    "HELD_ID_COLLISION",
                    cid,
                    f"Candidate ID '{cid}' collides with a held canonical catalog ID.",
                )
            )

        norm_url = normalize_url_for_comparison(candidate.source_identity.canonical_url)
        if candidate.agent_decision == "candidate":
            if norm_url in seen_candidate_urls:
                failures.append(
                    ValidationFailure(
                        "DUPLICATE_CANDIDATE_URL",
                        cid,
                        "Normalized URL duplicates another qualifying candidate in the same run.",
                    )
                )
            seen_candidate_urls.add(norm_url)

        if identity_index is not None and candidate.agent_decision == "candidate":
            check = identity_index.check(
                proposed_id=cid,
                canonical_url=candidate.source_identity.canonical_url,
                title=candidate.metadata.title,
                doi=candidate.source_identity.doi,
                isbn=candidate.source_identity.isbn,
            )
            if check.status == "held_overlap":
                failures.append(ValidationFailure("HELD_OVERLAP_DETECTED", cid, check.reason))
            elif check.status == "duplicate":
                failures.append(ValidationFailure("CATALOG_DUPLICATE_DETECTED", cid, check.reason))
            elif check.status == "unresolved":
                failures.append(ValidationFailure("CATALOG_TITLE_UNRESOLVED", cid, check.reason))

        failures.extend(
            evaluate_candidate_gates(
                candidate,
                action_map,
                require_action_links=bool(actions) or candidate.agent_decision == "candidate",
            )
        )

    verified = [c for c in candidates if c.agent_decision == "candidate"]
    representable = [c for c in verified if c.representation_status == "catalog_v2_representable"]
    schema_review = [c for c in verified if c.representation_status == "schema_review_required"]
    needs_review = [c for c in candidates if c.agent_decision == "needs_review"]
    rejected = [c for c in candidates if c.agent_decision == "rejected"]
    blocked = [
        c
        for c in candidates
        if c.verification.status == "blocked" or c.verification.access_status == "blocked"
    ]
    blocked_and_rejected = [c for c in blocked if c.agent_decision == "rejected"]
    rejection_rows = [c for c in candidates if is_rejection_csv_row(c)]
    scored = [c for c in candidates if c.evaluation.scores is not None]
    unscored = [c for c in candidates if c.evaluation.scores is None]

    counts = RunCounts(
        screened=len(candidates),
        verified_candidates=len(verified),
        representable_candidates=len(representable),
        schema_review_candidates=len(schema_review),
        needs_review=len(needs_review),
        rejected=len(rejected),
        blocked=len(blocked),
        blocked_and_rejected=len(blocked_and_rejected),
        rejection_csv_rows=len(rejection_rows),
        scored=len(scored),
        unscored=len(unscored),
        source_actions=len(actions),
        publisher_labels=len({c.metadata.publisher for c in verified}),
    )

    if counts.screened != counts.verified_candidates + counts.needs_review + counts.rejected:
        failures.append(
            ValidationFailure("COUNT_RECONCILIATION_ERROR", None, "Status counts do not sum.")
        )
    if counts.verified_candidates != (
        counts.representable_candidates + counts.schema_review_candidates
    ):
        failures.append(
            ValidationFailure(
                "REPRESENTATION_COUNT_MISMATCH",
                None,
                "Verified candidates must equal representable + schema_review.",
            )
        )

    desc_lengths = [len(c.metadata.description) for c in representable]
    score_values = [c.evaluation.scores.total for c in verified if c.evaluation.scores is not None]

    summary = RunSummary(
        run_id=effective_run_id,
        counts=counts,
        subject_coverage=dict(sorted(Counter(c.metadata.topic for c in verified).items())),
        kind_coverage=dict(
            sorted(Counter(c.metadata.kind for c in representable if c.metadata.kind).items())
        ),
        description_guide_in_range=sum(
            DESCRIPTION_GUIDE_MIN <= n <= DESCRIPTION_GUIDE_MAX for n in desc_lengths
        ),
        description_length_min=min(desc_lengths) if desc_lengths else None,
        description_length_max=max(desc_lengths) if desc_lengths else None,
        score_min=min(score_values) if score_values else None,
        score_max=max(score_values) if score_values else None,
        score_median=float(statistics.median(score_values)) if score_values else None,
        limitations=(
            (
                "Deterministic policy and structural validation only; "
                "does not establish live factual truth or human approval."
            ),
        ),
    )

    digest_payload = {
        "summary": summary.model_dump(mode="json"),
        "candidates": [
            c.model_dump(mode="json") for c in sorted(candidates, key=lambda x: x.candidate_id)
        ],
        "actions": [
            a.model_dump(mode="json")
            for a in sorted(actions, key=lambda x: (x.sequence, x.action_id))
        ],
    }
    normalized_digest = hashlib.sha256(
        json.dumps(digest_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()

    return RunValidationReport(
        passed=not failures,
        failures=tuple(failures),
        summary=summary,
        normalized_digest=normalized_digest,
    )
