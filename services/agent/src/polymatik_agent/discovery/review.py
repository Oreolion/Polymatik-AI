"""Offline digest-bound editorial review queue and publication planner (CD-04a).

Strictly file-only: validates human approve/hold/reject/withdraw decisions against
immutable candidate digests, existing 155-identity catalog registries, 6 held covers,
and v2 cover/coverless constraints. Never executes SQL or mutates catalog files.
"""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Mapping, Sequence
from datetime import datetime
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from polymatik_agent.discovery.identity import (
    CatalogIdentityIndex,
    normalize_url_for_comparison,
    validate_safe_public_url,
)
from polymatik_agent.discovery.models import (
    CATALOG_KINDS,
    POLICY_VERSION,
    RUBRIC_VERSION,
    CandidateId,
    CatalogKind,
    CatalogSubject,
    Digest,
    DiscoveryCandidate,
)
from polymatik_agent.json_input import strict_json

PUBLICATION_PLAN_SCHEMA_VERSION = "discovery-publication-plan-v1"
MAX_MANIFEST_BYTES = 4_194_304
ReviewAction = Literal["approve", "hold", "reject", "withdraw"]

_COVER_KEY_RE = re.compile(
    r"^resource-covers/([a-z][a-z0-9-]{0,47})/cover-v([1-9][0-9]{0,5})\.webp$"
)


class _StrictReviewModel(BaseModel):
    model_config = ConfigDict(strict=True, frozen=True, extra="forbid")


class CoverApprovalRef(_StrictReviewModel):
    version: Annotated[int, Field(ge=1, le=999999)]
    storage_key: Annotated[str, Field(min_length=1, max_length=256)]
    sha256: Digest
    alt: Annotated[str, Field(min_length=1, max_length=300)]
    width: Annotated[int, Field(ge=1, le=8192)]
    height: Annotated[int, Field(ge=1, le=8192)]
    media_type: Literal["image/webp"] = "image/webp"
    reviewed_by: Annotated[str, Field(min_length=1, max_length=128)]
    reviewed_at_utc: datetime

    @model_validator(mode="after")
    def check_cover_constraints(self) -> CoverApprovalRef:
        if self.width * 2 != self.height * 3:
            raise ValueError("COVER_ASPECT_RATIO_INVALID")
        match = _COVER_KEY_RE.fullmatch(self.storage_key)
        if not match or int(match.group(2)) != self.version:
            raise ValueError("COVER_STORAGE_KEY_INVALID")
        if self.reviewed_at_utc.tzinfo is None:
            raise ValueError("TIMESTAMPS_MUST_BE_TZ_AWARE")
        return self


class ReviewDecisionRecord(_StrictReviewModel):
    decision_id: Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$")]
    candidate_id: CandidateId
    candidate_sha256: Digest
    action: ReviewAction
    reviewer: Annotated[str, Field(min_length=1, max_length=128)]
    reviewed_at_utc: datetime
    reason: Annotated[str, Field(min_length=1, max_length=1000)]
    cover: CoverApprovalRef | None = None
    coverless_approved: bool = False

    @model_validator(mode="after")
    def check_decision_constraints(self) -> ReviewDecisionRecord:
        if self.reviewed_at_utc.tzinfo is None:
            raise ValueError("TIMESTAMPS_MUST_BE_TZ_AWARE")
        if self.action == "approve":
            if self.cover is None and not self.coverless_approved:
                raise ValueError("APPROVAL_REQUIRES_COVER_OR_COVERLESS")
            if self.cover is not None and self.coverless_approved:
                raise ValueError("APPROVAL_CANNOT_SET_BOTH_COVER_AND_COVERLESS")
            if self.cover is not None:
                expected_key = (
                    f"resource-covers/{self.candidate_id}/cover-v{self.cover.version}.webp"
                )
                if self.cover.storage_key != expected_key:
                    raise ValueError("COVER_KEY_CANDIDATE_MISMATCH")
        return self


class PlanConflict(_StrictReviewModel):
    code: Annotated[str, Field(min_length=1, max_length=64)]
    candidate_id: CandidateId
    decision_id: Annotated[str, Field(min_length=1, max_length=64)]
    detail: Annotated[str, Field(min_length=1, max_length=500)]


class PlannedCatalogEntry(_StrictReviewModel):
    id: CandidateId
    title: Annotated[str, Field(min_length=1, max_length=240)]
    source: Annotated[str, Field(min_length=1, max_length=200)]
    publisher: Annotated[str, Field(min_length=1, max_length=200)]
    kind: CatalogKind
    topic: CatalogSubject
    url: Annotated[str, Field(min_length=1, max_length=2048)]
    description: Annotated[str, Field(min_length=1, max_length=1000)]
    note: Annotated[str, Field(min_length=1, max_length=200)]
    secondary_subjects: tuple[CatalogSubject, ...]
    cover: CoverApprovalRef | None = None
    coverless_approved: bool
    candidate_sha256: Digest
    decision_id: Annotated[str, Field(min_length=1, max_length=64)]
    reviewer: Annotated[str, Field(min_length=1, max_length=128)]

    @field_validator("url")
    @classmethod
    def check_url(cls, value: str) -> str:
        return validate_safe_public_url(value)


class PlannedDecisionSummary(_StrictReviewModel):
    candidate_id: CandidateId
    candidate_sha256: Digest
    decision_id: Annotated[str, Field(min_length=1, max_length=64)]
    action: ReviewAction
    reviewer: Annotated[str, Field(min_length=1, max_length=128)]
    reason: Annotated[str, Field(min_length=1, max_length=1000)]


class PublicationPlan(_StrictReviewModel):
    schema_version: Literal["discovery-publication-plan-v1"] = PUBLICATION_PLAN_SCHEMA_VERSION
    policy_version: Literal["discovery-policy-v1"] = POLICY_VERSION
    rubric_version: Literal["discovery-rubric-v1"] = RUBRIC_VERSION
    manifest_sha256: Digest
    plan_sha256: Digest
    ready_for_apply: bool
    approved_entries: tuple[PlannedCatalogEntry, ...]
    held_entries: tuple[PlannedDecisionSummary, ...]
    rejected_entries: tuple[PlannedDecisionSummary, ...]
    withdrawn_entries: tuple[PlannedDecisionSummary, ...]
    skipped_existing: tuple[CandidateId, ...]
    conflicts: tuple[PlanConflict, ...]
    limitations: tuple[str, ...]


def compute_candidate_digest(candidate: DiscoveryCandidate) -> str:
    """Compute canonical SHA-256 over immutable candidate review fields."""
    payload = {
        "schema_version": candidate.schema_version,
        "candidate_id": candidate.candidate_id,
        "proposed_title": candidate.proposed_title,
        "source_identity": candidate.source_identity.model_dump(mode="json"),
        "metadata": candidate.metadata.model_dump(mode="json"),
        "verification": candidate.verification.model_dump(mode="json"),
        "rights": candidate.rights.model_dump(mode="json"),
        "evaluation": candidate.evaluation.model_dump(mode="json"),
        "duplicate_status": candidate.duplicate_status,
        "representation_status": candidate.representation_status,
        "agent_decision": candidate.agent_decision,
        "synthetic": candidate.synthetic,
    }
    return hashlib.sha256(
        json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


def load_review_manifest(manifest_path: Path) -> tuple[str, tuple[DiscoveryCandidate, ...]]:
    """Read and strictly validate a file-only discovery review manifest."""
    if not manifest_path.is_file():
        raise ValueError("MANIFEST_NOT_FOUND")
    with manifest_path.open("rb") as stream:
        raw = stream.read(MAX_MANIFEST_BYTES + 1)
    if len(raw) > MAX_MANIFEST_BYTES:
        raise ValueError("MANIFEST_TOO_LARGE")
    data = strict_json(raw)
    if (
        not isinstance(data, dict)
        or data.get("schema_version") != "discovery-review-manifest-v1"
        or not isinstance(data.get("candidates"), list)
    ):
        raise ValueError("MANIFEST_SCHEMA_INVALID")
    candidates = tuple(
        DiscoveryCandidate.model_validate_json(json.dumps(item)) for item in data["candidates"]
    )
    return hashlib.sha256(raw).hexdigest(), candidates


def build_publication_plan(
    manifest_path: Path,
    decisions: Sequence[ReviewDecisionRecord],
    *,
    identity_index: CatalogIdentityIndex,
    existing_published_digests: Mapping[str, str] | None = None,
) -> PublicationPlan:
    """Build a deterministic, digest-bound, file-only publication plan (zero DB writes)."""
    manifest_sha, candidates = load_review_manifest(manifest_path)
    by_id = {c.candidate_id: c for c in candidates}
    published_map = dict(existing_published_digests or {})

    approved: list[PlannedCatalogEntry] = []
    held: list[PlannedDecisionSummary] = []
    rejected: list[PlannedDecisionSummary] = []
    withdrawn: list[PlannedDecisionSummary] = []
    skipped: list[str] = []
    conflicts: list[PlanConflict] = []

    seen_decision_ids: set[str] = set()
    seen_candidates: set[str] = set()
    seen_approved_urls: set[str] = set()

    for dec in sorted(decisions, key=lambda d: (d.candidate_id, d.decision_id)):
        cid = dec.candidate_id
        if dec.decision_id in seen_decision_ids:
            conflicts.append(
                PlanConflict(
                    code="DUPLICATE_DECISION_ID",
                    candidate_id=cid,
                    decision_id=dec.decision_id,
                    detail=f"Duplicate decision_id '{dec.decision_id}'.",
                )
            )
            continue
        seen_decision_ids.add(dec.decision_id)

        if cid in seen_candidates:
            conflicts.append(
                PlanConflict(
                    code="DUPLICATE_CANDIDATE_DECISION",
                    candidate_id=cid,
                    decision_id=dec.decision_id,
                    detail=f"Multiple review decisions supplied for '{cid}'.",
                )
            )
            continue
        seen_candidates.add(cid)

        if dec.action == "withdraw":
            withdrawn.append(
                PlannedDecisionSummary(
                    candidate_id=cid,
                    candidate_sha256=dec.candidate_sha256,
                    decision_id=dec.decision_id,
                    action="withdraw",
                    reviewer=dec.reviewer,
                    reason=dec.reason,
                )
            )
            continue

        cand = by_id.get(cid)
        if cand is None:
            conflicts.append(
                PlanConflict(
                    code="CANDIDATE_NOT_IN_MANIFEST",
                    candidate_id=cid,
                    decision_id=dec.decision_id,
                    detail=f"Candidate '{cid}' is not present in the supplied manifest.",
                )
            )
            continue

        actual_digest = compute_candidate_digest(cand)
        if actual_digest != dec.candidate_sha256:
            conflicts.append(
                PlanConflict(
                    code="DIGEST_MISMATCH",
                    candidate_id=cid,
                    decision_id=dec.decision_id,
                    detail=(
                        "Decision digest does not match manifest candidate digest; "
                        "fresh review is required."
                    ),
                )
            )
            continue

        if dec.action == "hold":
            held.append(
                PlannedDecisionSummary(
                    candidate_id=cid,
                    candidate_sha256=actual_digest,
                    decision_id=dec.decision_id,
                    action="hold",
                    reviewer=dec.reviewer,
                    reason=dec.reason,
                )
            )
            continue

        if dec.action == "reject":
            rejected.append(
                PlannedDecisionSummary(
                    candidate_id=cid,
                    candidate_sha256=actual_digest,
                    decision_id=dec.decision_id,
                    action="reject",
                    reviewer=dec.reviewer,
                    reason=dec.reason,
                )
            )
            continue

        # Action == "approve": enforce every publication guard fail-closed.
        if cand.synthetic:
            conflicts.append(
                PlanConflict(
                    code="SYNTHETIC_APPROVAL_FORBIDDEN",
                    candidate_id=cid,
                    decision_id=dec.decision_id,
                    detail="Synthetic fixture candidates may never enter a publication plan.",
                )
            )
            continue

        if (
            cand.agent_decision != "candidate"
            or cand.representation_status != "catalog_v2_representable"
            or cand.verification.status != "verified_original"
            or cand.rights.summary_status == "not_checked"
            or cand.rights.link_metadata != "permitted"
            or cand.metadata.kind not in CATALOG_KINDS
        ):
            conflicts.append(
                PlanConflict(
                    code="CANDIDATE_NOT_ELIGIBLE",
                    candidate_id=cid,
                    decision_id=dec.decision_id,
                    detail=(
                        "Candidate failed eligibility, verification, kind, or link-rights checks."
                    ),
                )
            )
            continue

        if cid in published_map:
            if published_map[cid] == actual_digest:
                skipped.append(cid)
            else:
                conflicts.append(
                    PlanConflict(
                        code="PUBLISHED_REVISION_CONFLICT",
                        candidate_id=cid,
                        decision_id=dec.decision_id,
                        detail=(
                            f"Candidate '{cid}' is already published with a different digest; "
                            "cannot overwrite silently."
                        ),
                    )
                )
            continue

        id_check = identity_index.check(
            proposed_id=cid,
            canonical_url=cand.source_identity.canonical_url,
            title=cand.metadata.title,
            doi=cand.source_identity.doi,
            isbn=cand.source_identity.isbn,
        )
        if id_check.status == "held_overlap":
            conflicts.append(
                PlanConflict(
                    code="HELD_OVERLAP_CONFLICT",
                    candidate_id=cid,
                    decision_id=dec.decision_id,
                    detail=id_check.reason,
                )
            )
            continue
        if id_check.status == "duplicate":
            conflicts.append(
                PlanConflict(
                    code="EXISTING_DUPLICATE_CONFLICT",
                    candidate_id=cid,
                    decision_id=dec.decision_id,
                    detail=id_check.reason,
                )
            )
            continue
        if id_check.status == "unresolved":
            conflicts.append(
                PlanConflict(
                    code="TITLE_COLLISION_CONFLICT",
                    candidate_id=cid,
                    decision_id=dec.decision_id,
                    detail=id_check.reason,
                )
            )
            continue

        norm_url = normalize_url_for_comparison(cand.source_identity.canonical_url)
        if norm_url in seen_approved_urls:
            conflicts.append(
                PlanConflict(
                    code="BATCH_URL_DUPLICATE",
                    candidate_id=cid,
                    decision_id=dec.decision_id,
                    detail="Approved batch contains duplicate normalized URL.",
                )
            )
            continue
        seen_approved_urls.add(norm_url)

        approved.append(
            PlannedCatalogEntry(
                id=cid,
                title=cand.metadata.title,
                source=cand.metadata.source,
                publisher=cand.metadata.publisher,
                kind=cand.metadata.kind,
                topic=cand.metadata.topic,
                url=cand.source_identity.canonical_url,
                description=cand.metadata.description,
                note=cand.metadata.note,
                secondary_subjects=cand.metadata.secondary_subjects,
                cover=dec.cover,
                coverless_approved=dec.coverless_approved,
                candidate_sha256=actual_digest,
                decision_id=dec.decision_id,
                reviewer=dec.reviewer,
            )
        )

    plan_body = {
        "schema_version": PUBLICATION_PLAN_SCHEMA_VERSION,
        "policy_version": POLICY_VERSION,
        "rubric_version": RUBRIC_VERSION,
        "manifest_sha256": manifest_sha,
        "ready_for_apply": len(conflicts) == 0,
        "approved_entries": [e.model_dump(mode="json") for e in approved],
        "held_entries": [e.model_dump(mode="json") for e in held],
        "rejected_entries": [e.model_dump(mode="json") for e in rejected],
        "withdrawn_entries": [e.model_dump(mode="json") for e in withdrawn],
        "skipped_existing": skipped,
        "conflicts": [c.model_dump(mode="json") for c in conflicts],
    }
    plan_sha = hashlib.sha256(
        json.dumps(plan_body, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()

    return PublicationPlan(
        manifest_sha256=manifest_sha,
        plan_sha256=plan_sha,
        ready_for_apply=len(conflicts) == 0,
        approved_entries=tuple(approved),
        held_entries=tuple(held),
        rejected_entries=tuple(rejected),
        withdrawn_entries=tuple(withdrawn),
        skipped_existing=tuple(skipped),
        conflicts=tuple(conflicts),
        limitations=(
            "File-only plan (CD-04a); zero database writes or catalog mutations occurred.",
            "Applying a plan requires a separately approved discovery SQL schema and operator.",
        ),
    )


def write_publication_plan(plan: PublicationPlan, output_path: Path) -> str:
    """Write a deterministic publication plan JSON file and return its SHA-256 digest."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    raw = (
        json.dumps(plan.model_dump(mode="json"), indent=2, sort_keys=True, ensure_ascii=False)
        + "\n"
    ).encode("utf-8")
    output_path.write_bytes(raw)
    return hashlib.sha256(raw).hexdigest()
