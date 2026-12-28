"""Strict versioned Pydantic models for Polymatik AI continuous discovery (CD-01)."""

from __future__ import annotations

import re
import unicodedata
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from polymatik_agent.discovery.identity import (
    extract_youtube_video_id,
    normalize_doi,
    normalize_isbn,
    validate_safe_public_url,
)

POLICY_VERSION = "discovery-policy-v1"
RUBRIC_VERSION = "discovery-rubric-v1"
CANDIDATE_SCHEMA_VERSION = "discovery-candidate-v1"
ACTION_SCHEMA_VERSION = "discovery-action-v1"

ESTABLISHED_SUBJECTS: tuple[str, ...] = (
    "Physics",
    "Mathematics",
    "Computing",
    "Biology",
    "Psychology",
    "Philosophy",
    "Sociology",
)
PERSISTED_SUBJECTS: tuple[str, ...] = (
    *ESTABLISHED_SUBJECTS,
    "Chemistry",
    "Art",
    "Metaphysics",
    "Politics",
    "History",
    "Literature",
    "Economics",
)
# Matches packages/domain-types/src/catalog-v2.ts exact canonical array order.
CATALOG_SUBJECTS: tuple[str, ...] = (*PERSISTED_SUBJECTS, "Engineering", "Science Fiction")
CATALOG_KINDS: tuple[str, ...] = (
    "Chapter",
    "Interactive",
    "Article",
    "Course",
    "Video",
    "Book",
    "Poem",
)

RUBRIC_MAX_SCORES: dict[str, int] = {
    "credibility": 20,
    "rigor": 20,
    "depth": 20,
    "learning": 15,
    "interdisciplinary": 15,
    "currency": 10,
}
QUALIFYING_SCORE_THRESHOLD = 80
DESCRIPTION_GUIDE_MIN = 180
DESCRIPTION_GUIDE_MAX = 320
DESCRIPTION_HARD_MAX = 1000

HELD_CANONICAL_IDS: frozenset[str] = frozenset(
    {"p-quantum", "p-doppler", "m-euler", "c-raft", "b-transcriptome", "y-designs"}
)

BANNED_GENERIC_RATIONALES: frozenset[str] = frozenset(
    {
        "credible source",
        "reputable source",
        "high-quality explanation",
        "high quality explanation",
        "good resource",
        "good source",
        "useful resource",
        "accurate",
        "well written",
        "well-written",
    }
)

FORBIDDEN_OBSERVATION_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"<!doctype\s+html|<html\b|<script\b|<body\b", re.IGNORECASE),
    re.compile(r"authorization\s*:\s*bearer\s+\S+", re.IGNORECASE),
    re.compile(r"\b(?:set-cookie|cookie)\s*:", re.IGNORECASE),
    re.compile(r"\b(?:sk-[a-z0-9_-]{8,}|api_key\s*=\s*\S+|password\s*=\s*\S+)", re.IGNORECASE),
)

CatalogSubject = Literal[
    "Physics",
    "Mathematics",
    "Computing",
    "Biology",
    "Psychology",
    "Philosophy",
    "Sociology",
    "Chemistry",
    "Art",
    "Metaphysics",
    "Politics",
    "History",
    "Literature",
    "Economics",
    "Engineering",
    "Science Fiction",
]
CatalogKind = Literal[
    "Chapter",
    "Interactive",
    "Article",
    "Course",
    "Video",
    "Book",
    "Poem",
]
Difficulty = Literal["foundational", "intermediate", "advanced", "unknown"]
InterdisciplinaryConnectionType = Literal[
    "evidence_backed", "conceptual", "interpretive_analogy", "none"
]
VerificationStatus = Literal["verified_original", "partially_verified", "blocked", "unverified"]
AccessStatus = Literal["public", "restricted", "blocked", "unknown"]
CorroborationStatus = Literal["not_needed", "verified_independent", "unresolved", "not_checked"]
RightsSummaryStatus = Literal[
    "explicit_permission_verified", "restricted", "unknown", "not_checked"
]
PermissionGrant = Literal["permitted", "restricted", "pending", "unknown", "denied"]
DuplicateStatus = Literal["unique", "duplicate", "held_overlap", "unresolved"]
RepresentationStatus = Literal["catalog_v2_representable", "schema_review_required", "not_assessed"]
AgentDecision = Literal["candidate", "needs_review", "rejected"]
OwnerReviewStatus = Literal["pending", "approved", "held", "rejected", "withdrawn"]
ActionOutcome = Literal["ok", "partial", "blocked", "error"]
AssetStatus = Literal["pending", "approved", "coverless_approved", "held"]

Digest = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]
CandidateId = Annotated[str, Field(pattern=r"^[a-z][a-z0-9-]{0,47}$")]
ActionId = Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{3,63}$")]
RunId = Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$")]

_SUBJECT_INDEX = {subject: idx for idx, subject in enumerate(CATALOG_SUBJECTS)}


def _check_clean_text(value: str) -> str:
    if not value.strip() or any(unicodedata.category(c) == "Cc" for c in value):
        raise ValueError("INVALID_DISCOVERY_TEXT")
    return value


def _check_safe_bounded_text(value: str) -> str:
    _check_clean_text(value)
    for pattern in FORBIDDEN_OBSERVATION_PATTERNS:
        if pattern.search(value):
            raise ValueError("FORBIDDEN_CONTENT_IN_LOG")
    return value


class _StrictRecord(BaseModel):
    model_config = ConfigDict(strict=True, frozen=True, extra="forbid")

    @field_validator("*", check_fields=False)
    @classmethod
    def validate_strings(cls, value):
        if isinstance(value, str):
            return _check_clean_text(value)
        return value


class RubricScores(_StrictRecord):
    credibility: Annotated[int, Field(ge=0, le=20)]
    rigor: Annotated[int, Field(ge=0, le=20)]
    depth: Annotated[int, Field(ge=0, le=20)]
    learning: Annotated[int, Field(ge=0, le=15)]
    interdisciplinary: Annotated[int, Field(ge=0, le=15)]
    currency: Annotated[int, Field(ge=0, le=10)]
    rationales: dict[str, Annotated[str, Field(min_length=15, max_length=500)]]

    @property
    def total(self) -> int:
        return (
            self.credibility
            + self.rigor
            + self.depth
            + self.learning
            + self.interdisciplinary
            + self.currency
        )

    @field_validator("rationales")
    @classmethod
    def validate_rationales(cls, value: dict[str, str]) -> dict[str, str]:
        expected = set(RUBRIC_MAX_SCORES)
        if set(value) != expected:
            raise ValueError("MISSING_OR_EXTRA_SCORE_RATIONALES")
        for key, text in value.items():
            _check_clean_text(text)
            normalized = text.strip().rstrip(".!").casefold()
            if normalized in BANNED_GENERIC_RATIONALES:
                raise ValueError(f"GENERIC_SCORE_RATIONALE:{key}")
        return value


class RightsAssessment(_StrictRecord):
    summary_status: RightsSummaryStatus
    link_metadata: PermissionGrant
    cover_display: PermissionGrant
    source_ingestion: PermissionGrant
    model_embedding: PermissionGrant
    evidence_url: Annotated[str, Field(min_length=1, max_length=2048)] | None = None
    limitations: Annotated[str, Field(min_length=1, max_length=1000)]

    @field_validator("evidence_url")
    @classmethod
    def validate_evidence_url(cls, value: str | None) -> str | None:
        return validate_safe_public_url(value) if value is not None else None

    @model_validator(mode="after")
    def enforce_rights_separation(self) -> RightsAssessment:
        if (self.source_ingestion == "permitted" or self.model_embedding == "permitted") and (
            self.summary_status != "explicit_permission_verified" or self.evidence_url is None
        ):
            raise ValueError("INGESTION_OR_EMBEDDING_REQUIRES_VERIFIED_LICENSE")
        return self


class SourceIdentity(_StrictRecord):
    canonical_url: Annotated[str, Field(min_length=1, max_length=2048)]
    provider: Annotated[str, Field(min_length=1, max_length=64)]
    provider_item_id: Annotated[str, Field(min_length=1, max_length=200)] | None = None
    doi: Annotated[str, Field(min_length=1, max_length=200)] | None = None
    isbn: Annotated[str, Field(min_length=1, max_length=32)] | None = None
    youtube_video_id: Annotated[str, Field(min_length=11, max_length=11)] | None = None

    @field_validator("canonical_url")
    @classmethod
    def validate_url(cls, value: str) -> str:
        return validate_safe_public_url(value)

    @field_validator("doi")
    @classmethod
    def validate_doi(cls, value: str | None) -> str | None:
        return normalize_doi(value) if value is not None else None

    @field_validator("isbn")
    @classmethod
    def validate_isbn(cls, value: str | None) -> str | None:
        return normalize_isbn(value) if value is not None else None

    @model_validator(mode="after")
    def check_youtube_consistency(self) -> SourceIdentity:
        extracted = extract_youtube_video_id(self.canonical_url)
        if self.youtube_video_id is not None and extracted is not None:
            if self.youtube_video_id != extracted:
                raise ValueError("YOUTUBE_ID_MISMATCH")
        return self


class SourceActionRecord(_StrictRecord):
    schema_version: Literal["discovery-action-v1"] = ACTION_SCHEMA_VERSION
    action_id: ActionId
    run_id: RunId
    candidate_id: CandidateId | None = None
    sequence: Annotated[int, Field(ge=1)]
    provider: Annotated[str, Field(min_length=1, max_length=64)]
    action_type: Annotated[str, Field(min_length=1, max_length=64)]
    sanitized_target: Annotated[str, Field(min_length=1, max_length=2048)]
    inspected_section: Annotated[str, Field(min_length=1, max_length=300)]
    observation: Annotated[str, Field(min_length=1, max_length=1000)]
    outcome: ActionOutcome
    limitations: Annotated[str, Field(min_length=1, max_length=500)]
    attempted_at_utc: datetime
    recorded_at_utc: datetime
    duration_ms: Annotated[float, Field(ge=0.0, le=600000.0)] = 0.0
    response_sha256: Digest | None = None
    provider_request_id: Annotated[str, Field(min_length=1, max_length=128)] | None = None
    retry_attempt: Annotated[int, Field(ge=0, le=10)] = 0
    prior_action_id: ActionId | None = None
    error_code: Annotated[str, Field(min_length=1, max_length=64)] | None = None

    @field_validator("sanitized_target", "inspected_section", "observation", "limitations")
    @classmethod
    def sanitize_log_fields(cls, value: str) -> str:
        return _check_safe_bounded_text(value)

    @model_validator(mode="after")
    def check_timestamps(self) -> SourceActionRecord:
        if self.attempted_at_utc.tzinfo is None or self.recorded_at_utc.tzinfo is None:
            raise ValueError("TIMESTAMPS_MUST_BE_TZ_AWARE")
        if self.recorded_at_utc < self.attempted_at_utc:
            raise ValueError("RECORDED_BEFORE_ATTEMPTED")
        return self


class CandidateMetadata(_StrictRecord):
    title: Annotated[str, Field(min_length=1, max_length=240)]
    source: Annotated[str, Field(min_length=1, max_length=200)]
    publisher: Annotated[str, Field(min_length=1, max_length=200)]
    author_or_creator: Annotated[str, Field(min_length=1, max_length=240)] | None = None
    kind: CatalogKind | None = None
    observed_format: Annotated[str, Field(min_length=1, max_length=200)]
    topic: CatalogSubject
    secondary_subjects: tuple[CatalogSubject, ...] = ()
    topic_assignment_evidence: Annotated[str, Field(min_length=1, max_length=1000)]
    description: Annotated[str, Field(min_length=1, max_length=DESCRIPTION_HARD_MAX)]
    note: Annotated[str, Field(min_length=1, max_length=200)]
    difficulty: Difficulty
    learning_value: Annotated[str, Field(min_length=1, max_length=1000)]
    language: Annotated[str, Field(min_length=1, max_length=64)] = "English"
    date_checked: date

    @model_validator(mode="after")
    def validate_secondary_subjects(self) -> CandidateMetadata:
        sec = self.secondary_subjects
        if len(sec) > 2:
            raise ValueError("SECONDARY_SUBJECT_CAP_EXCEEDED")
        if self.topic in sec:
            raise ValueError("SECONDARY_SUBJECT_DUPLICATES_PRIMARY")
        if len(set(sec)) != len(sec):
            raise ValueError("SECONDARY_SUBJECT_DUPLICATED")
        ordered = tuple(sorted(sec, key=lambda s: _SUBJECT_INDEX[s]))
        if sec != ordered:
            raise ValueError("SECONDARY_SUBJECTS_NOT_CANONICAL_ORDER")
        return self


class VerificationRecord(_StrictRecord):
    status: VerificationStatus
    access_status: AccessStatus
    access_limitations: Annotated[str, Field(min_length=1, max_length=1000)]
    evidence_action_ids: tuple[ActionId, ...] = ()
    source_evidence_url: Annotated[str, Field(min_length=1, max_length=2048)] | None = None
    verification_evidence: Annotated[str, Field(min_length=1, max_length=2000)]
    corroboration_status: CorroborationStatus
    corroboration_evidence: Annotated[str, Field(min_length=1, max_length=1000)]
    accuracy_issue_flagged: bool = False
    limitations: tuple[Annotated[str, Field(min_length=1, max_length=500)], ...] = ()

    @field_validator("source_evidence_url")
    @classmethod
    def validate_source_url(cls, value: str | None) -> str | None:
        return validate_safe_public_url(value) if value is not None else None


class EvaluationRecord(_StrictRecord):
    rubric_version: Literal["discovery-rubric-v1"] = RUBRIC_VERSION
    scores: RubricScores | None = None
    interdisciplinary_connection_type: InterdisciplinaryConnectionType
    unassessed_reason: Annotated[str, Field(min_length=1, max_length=500)] | None = None

    @model_validator(mode="after")
    def validate_score_presence(self) -> EvaluationRecord:
        if self.scores is None and self.unassessed_reason is None:
            raise ValueError("UNASSESSED_SCORE_REQUIRES_REASON")
        if self.scores is not None and self.unassessed_reason is not None:
            raise ValueError("SCORED_RECORD_MUST_NOT_HAVE_UNASSESSED_REASON")
        return self


class DiscoveryCandidate(_StrictRecord):
    schema_version: Literal["discovery-candidate-v1"] = CANDIDATE_SCHEMA_VERSION
    candidate_id: CandidateId
    run_id: RunId
    proposed_title: Annotated[str, Field(min_length=1, max_length=240)]
    source_identity: SourceIdentity
    metadata: CandidateMetadata
    verification: VerificationRecord
    rights: RightsAssessment
    evaluation: EvaluationRecord
    duplicate_status: DuplicateStatus
    duplicate_match_id: Annotated[str, Field(min_length=1, max_length=64)] | None = None
    representation_status: RepresentationStatus
    agent_decision: AgentDecision
    decision_reason: Annotated[str, Field(min_length=1, max_length=1000)]
    owner_review_status: OwnerReviewStatus = "pending"
    asset_status: AssetStatus = "pending"
    synthetic: bool = False


class RunCounts(_StrictRecord):
    screened: Annotated[int, Field(ge=0)]
    verified_candidates: Annotated[int, Field(ge=0)]
    representable_candidates: Annotated[int, Field(ge=0)]
    schema_review_candidates: Annotated[int, Field(ge=0)]
    needs_review: Annotated[int, Field(ge=0)]
    rejected: Annotated[int, Field(ge=0)]
    blocked: Annotated[int, Field(ge=0)]
    blocked_and_rejected: Annotated[int, Field(ge=0)]
    rejection_csv_rows: Annotated[int, Field(ge=0)]
    scored: Annotated[int, Field(ge=0)]
    unscored: Annotated[int, Field(ge=0)]
    source_actions: Annotated[int, Field(ge=0)]
    publisher_labels: Annotated[int, Field(ge=0)]


class RunSummary(_StrictRecord):
    policy_version: Literal["discovery-policy-v1"] = POLICY_VERSION
    rubric_version: Literal["discovery-rubric-v1"] = RUBRIC_VERSION
    run_id: RunId
    counts: RunCounts
    subject_coverage: dict[str, int]
    kind_coverage: dict[str, int]
    description_guide_in_range: Annotated[int, Field(ge=0)]
    description_length_min: int | None = None
    description_length_max: int | None = None
    score_min: int | None = None
    score_max: int | None = None
    score_median: float | None = None
    limitations: tuple[str, ...] = ()
