"""Typed provider protocols, budgets, job specs, and offline fixture doubles (CD-02)."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Annotated, Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, field_validator

from polymatik_agent.discovery.identity import validate_safe_public_url
from polymatik_agent.discovery.models import (
    AccessStatus,
    ActionOutcome,
    AgentDecision,
    CandidateId,
    CatalogKind,
    CatalogSubject,
    CorroborationStatus,
    Difficulty,
    InterdisciplinaryConnectionType,
    RightsSummaryStatus,
    RubricScores,
    RunId,
)

OFFLINE_ALLOWED_PROVIDERS: frozenset[str] = frozenset({"fixture"})


class ProviderTransientError(RuntimeError):
    """Retryable provider error (e.g. HTTP 429 or transient network/5xx fault)."""

    def __init__(self, error_code: str, *, retry_after_seconds: float = 0.0) -> None:
        super().__init__(error_code)
        self.error_code = error_code
        self.retry_after_seconds = max(0.0, min(retry_after_seconds, 30.0))


class _DTO(BaseModel):
    model_config = ConfigDict(strict=True, frozen=True, extra="forbid")


class DiscoveryBudget(_DTO):
    max_search_queries: Annotated[int, Field(ge=1, le=20)] = 6
    max_distinct_leads: Annotated[int, Field(ge=1, le=50)] = 20
    max_original_inspections: Annotated[int, Field(ge=1, le=30)] = 15
    max_corroborations: Annotated[int, Field(ge=0, le=15)] = 5
    max_candidate_evaluations: Annotated[int, Field(ge=1, le=20)] = 10
    max_attempts: Annotated[int, Field(ge=1, le=5)] = 3
    max_model_tokens: Annotated[int, Field(ge=100, le=200000)] = 30000
    max_run_wall_seconds: Annotated[float, Field(gt=0.0, le=600.0)] = 30.0


class DiscoveryJobSpec(_DTO):
    job_key: Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$")]
    run_id: RunId
    scope: Literal["global", "cohort", "on_demand"] = "global"
    target_subjects: tuple[CatalogSubject, ...]
    target_per_subject: Annotated[int, Field(ge=1, le=10)] = 1
    enabled_providers: tuple[Annotated[str, Field(min_length=1, max_length=32)], ...] = ("fixture",)
    budget: DiscoveryBudget = Field(default_factory=DiscoveryBudget)
    dry_run: bool = True

    @field_validator("target_subjects")
    @classmethod
    def non_empty_unique_subjects(
        cls, value: tuple[CatalogSubject, ...]
    ) -> tuple[CatalogSubject, ...]:
        if not value or len(set(value)) != len(value):
            raise ValueError("TARGET_SUBJECTS_INVALID")
        return value


class SearchQuery(_DTO):
    query_id: Annotated[str, Field(min_length=1, max_length=64)]
    subject: CatalogSubject
    query_text: Annotated[str, Field(min_length=1, max_length=300)]
    provider: Annotated[str, Field(min_length=1, max_length=32)] = "fixture"


class SearchLead(_DTO):
    lead_id: CandidateId
    title: Annotated[str, Field(min_length=1, max_length=240)]
    url: Annotated[str, Field(min_length=1, max_length=2048)]
    provider: Annotated[str, Field(min_length=1, max_length=32)] = "fixture"
    topic_hint: CatalogSubject
    snippet: Annotated[str, Field(min_length=1, max_length=500)]
    doi: Annotated[str, Field(min_length=1, max_length=200)] | None = None
    isbn: Annotated[str, Field(min_length=1, max_length=32)] | None = None

    @field_validator("url")
    @classmethod
    def check_url(cls, value: str) -> str:
        return validate_safe_public_url(value)


class InspectionResult(_DTO):
    outcome: ActionOutcome
    verified_title: Annotated[str, Field(min_length=1, max_length=240)] | None = None
    source: Annotated[str, Field(min_length=1, max_length=200)] | None = None
    publisher: Annotated[str, Field(min_length=1, max_length=200)] | None = None
    author_or_creator: Annotated[str, Field(min_length=1, max_length=240)] | None = None
    observed_format: Annotated[str, Field(min_length=1, max_length=200)]
    kind: CatalogKind | None = None
    inspected_section: Annotated[str, Field(min_length=1, max_length=300)]
    observation: Annotated[str, Field(min_length=1, max_length=2000)]
    access_status: AccessStatus
    access_limitations: Annotated[str, Field(min_length=1, max_length=1000)]
    rights_summary: RightsSummaryStatus
    rights_evidence_url: Annotated[str, Field(min_length=1, max_length=2048)] | None = None
    rights_limitations: Annotated[str, Field(min_length=1, max_length=1000)]
    needs_corroboration: bool = False
    corroboration_reason: Annotated[str, Field(min_length=1, max_length=500)]
    content_excerpt: Annotated[str, Field(min_length=1, max_length=1000)] | None = None
    accuracy_issue_flagged: bool = False
    error_code: Annotated[str, Field(min_length=1, max_length=64)] | None = None


class CorroborationResult(_DTO):
    status: CorroborationStatus
    evidence: Annotated[str, Field(min_length=1, max_length=1000)]
    observation: Annotated[str, Field(min_length=1, max_length=1000)]
    outcome: ActionOutcome = "ok"
    accuracy_issue_flagged: bool = False
    error_code: Annotated[str, Field(min_length=1, max_length=64)] | None = None


class EvaluationDraft(_DTO):
    topic: CatalogSubject
    secondary_subjects: tuple[CatalogSubject, ...] = ()
    topic_assignment_evidence: Annotated[str, Field(min_length=1, max_length=1000)]
    description: Annotated[str, Field(min_length=1, max_length=1000)]
    note: Annotated[str, Field(min_length=1, max_length=200)]
    difficulty: Difficulty
    learning_value: Annotated[str, Field(min_length=1, max_length=1000)]
    scores: RubricScores | None = None
    unassessed_reason: Annotated[str, Field(min_length=1, max_length=500)] | None = None
    interdisciplinary_connection_type: InterdisciplinaryConnectionType = "none"
    agent_decision: AgentDecision
    decision_reason: Annotated[str, Field(min_length=1, max_length=1000)]
    tokens_used: Annotated[int, Field(ge=0, le=50000)] = 0


class UsageCounters(_DTO):
    search_queries: int = 0
    distinct_leads: int = 0
    inspections: int = 0
    corroborations: int = 0
    evaluations: int = 0
    model_tokens: int = 0


class SearchAdapter(Protocol):
    provider_name: str

    async def search(self, query: SearchQuery) -> Sequence[SearchLead]: ...


class InspectionAdapter(Protocol):
    async def inspect(self, lead: SearchLead) -> InspectionResult: ...


class CorroborationAdapter(Protocol):
    async def corroborate(
        self, lead: SearchLead, inspection: InspectionResult
    ) -> CorroborationResult: ...


class EvaluatorAdapter(Protocol):
    async def evaluate(
        self,
        lead: SearchLead,
        inspection: InspectionResult,
        corroboration: CorroborationResult,
    ) -> EvaluationDraft: ...


class FixtureSearchAdapter:
    """Deterministic offline search double filtering fixture leads by subject."""

    def __init__(self, leads: Sequence[SearchLead], *, provider_name: str = "fixture") -> None:
        self.provider_name = provider_name
        self._leads = tuple(leads)

    async def search(self, query: SearchQuery) -> Sequence[SearchLead]:
        return [lead for lead in self._leads if lead.topic_hint == query.subject]


class FixtureInspectionAdapter:
    """Deterministic offline inspection double keyed by canonical URL."""

    def __init__(self, results_by_url: dict[str, InspectionResult]) -> None:
        self._results = dict(results_by_url)

    async def inspect(self, lead: SearchLead) -> InspectionResult:
        result = self._results.get(lead.url)
        if result is not None:
            return result
        return InspectionResult(
            outcome="blocked",
            verified_title=None,
            source=None,
            publisher=None,
            author_or_creator=None,
            observed_format="Unverified lead (missing fixture)",
            kind=None,
            inspected_section="Attempted fixture open",
            observation="No offline inspection fixture configured for lead URL.",
            access_status="blocked",
            access_limitations="Unavailable in offline fixture set.",
            rights_summary="not_checked",
            rights_evidence_url=None,
            rights_limitations="Not checked because fixture source unavailable.",
            needs_corroboration=False,
            corroboration_reason="Blocked before substantive inspection.",
            error_code="FIXTURE_UNAVAILABLE",
        )


class FixtureCorroborationAdapter:
    """Deterministic offline corroboration double keyed by canonical URL."""

    def __init__(self, results_by_url: dict[str, CorroborationResult]) -> None:
        self._results = dict(results_by_url)

    async def corroborate(
        self, lead: SearchLead, inspection: InspectionResult
    ) -> CorroborationResult:
        found = self._results.get(lead.url)
        if found is not None:
            return found
        return CorroborationResult(
            status="unresolved",
            evidence="No offline corroboration fixture configured for contested claim.",
            observation="Corroboration remained unresolved in offline fixture set.",
            outcome="partial",
        )


class FixtureEvaluatorAdapter:
    """Deterministic offline evaluator double keyed by canonical URL."""

    def __init__(self, drafts_by_url: dict[str, EvaluationDraft]) -> None:
        self._drafts = dict(drafts_by_url)

    async def evaluate(
        self,
        lead: SearchLead,
        inspection: InspectionResult,
        corroboration: CorroborationResult,
    ) -> EvaluationDraft:
        draft = self._drafts.get(lead.url)
        if draft is not None:
            return draft
        return EvaluationDraft(
            topic=lead.topic_hint,
            secondary_subjects=(),
            topic_assignment_evidence="Default unassessed offline fixture fallback.",
            description="Unassessed lead in offline fixture set; requires human review.",
            note="No evaluator fixture configured.",
            difficulty="unknown",
            learning_value="Unassessed.",
            scores=None,
            unassessed_reason="Unassessed: no offline evaluator draft supplied.",
            interdisciplinary_connection_type="none",
            agent_decision="needs_review",
            decision_reason="Unassessed lead routed to needs_review.",
            tokens_used=0,
        )


def build_default_fixture_scenario() -> tuple[
    FixtureSearchAdapter,
    FixtureInspectionAdapter,
    FixtureCorroborationAdapter,
    FixtureEvaluatorAdapter,
]:
    """Build a self-contained offline fixture scenario for CLI dry-run and evaluation."""
    leads = [
        SearchLead(
            lead_id="fx-math-ode",
            title="Autonomous First-Order ODEs and Phase Lines",
            url="https://example.edu/ode/phase-lines",
            provider="fixture",
            topic_hint="Mathematics",
            snippet="Phase-line stability analysis for autonomous differential equations.",
        ),
        SearchLead(
            lead_id="fx-phy-sim",
            title="Downloadable Wave-Packet Numerical Lab",
            url="https://example.edu/physics/wave-packet-lab",
            provider="fixture",
            topic_hint="Physics",
            snippet="Downloadable simulation workbook exploring quantum dispersion.",
        ),
        SearchLead(
            lead_id="fx-phy-blocked",
            title="Blocked Optics Chapter",
            url="https://example.edu/physics/optics-403",
            provider="fixture",
            topic_hint="Physics",
            snippet="Optics textbook chapter.",
        ),
        SearchLead(
            lead_id="fx-held-quantum",
            title="Quantum Behavior",
            url="https://www.feynmanlectures.caltech.edu/III_01.html?utm_source=fixture",
            provider="fixture",
            topic_hint="Physics",
            snippet="Feynman Lectures Volume III Chapter 1.",
        ),
    ]
    scores = RubricScores(
        credibility=18,
        rigor=18,
        depth=17,
        learning=14,
        interdisciplinary=13,
        currency=9,
        rationales={
            "credibility": "University department host with named faculty author.",
            "rigor": "Explicit assumptions and complete derivations checked directly.",
            "depth": "Explains mechanisms and edge cases beyond introductory summary.",
            "learning": "Provides worked examples and guided problem-solving exercises.",
            "interdisciplinary": "Focused single-discipline scope with no forced analogies.",
            "currency": "Foundational domain concepts remain fully current.",
        },
    )
    inspections = {
        "https://example.edu/ode/phase-lines": InspectionResult(
            outcome="ok",
            verified_title="Autonomous First-Order ODEs and Phase Lines",
            source="Open Differential Equations",
            publisher="Example Mathematics Department",
            author_or_creator="Dr. Clara Fixture",
            observed_format="Textbook chapter",
            kind="Chapter",
            inspected_section="Sections 1.1-1.4 and worked logistic examples",
            observation="Verified phase-line stability proofs and three worked examples.",
            access_status="public",
            access_limitations="Sampled sections 1.1-1.4; later exercises not solved.",
            rights_summary="restricted",
            rights_evidence_url="https://example.edu/ode/terms",
            rights_limitations="Link-only proposal; full-text ingestion not permitted.",
            needs_corroboration=False,
            corroboration_reason="Standard calculus derivations verified directly.",
            content_excerpt="Autonomous differential equation stability analysis.",
        ),
        "https://example.edu/physics/wave-packet-lab": InspectionResult(
            outcome="ok",
            verified_title="Downloadable Wave-Packet Numerical Lab",
            source="Computational Physics Workbooks",
            publisher="Example Physics Department",
            author_or_creator="Prof. Wave Fixture",
            observed_format="Downloadable simulation archive with workbook",
            kind=None,
            inspected_section="Workbook sections 1-3 and simulation guide",
            observation="Inspected dispersion derivations and lab workbook; binary not executed.",
            access_status="public",
            access_limitations="Read workbook; simulation binary not executed.",
            rights_summary="unknown",
            rights_evidence_url="https://example.edu/physics/wave-packet-lab",
            rights_limitations="Public lab archive; no broad reuse license stated.",
            needs_corroboration=False,
            corroboration_reason="Standard wave-packet dispersion derivation checked.",
            content_excerpt="Wave-packet spreading derivations and exercises.",
        ),
        "https://example.edu/physics/optics-403": InspectionResult(
            outcome="blocked",
            verified_title=None,
            source=None,
            publisher=None,
            author_or_creator=None,
            observed_format="Unverified webpage (HTTP 403)",
            kind=None,
            inspected_section="Attempted original-page open",
            observation="Original host returned HTTP 403; no educational body inspected.",
            access_status="blocked",
            access_limitations="HTTP 403 prevented reading original content.",
            rights_summary="not_checked",
            rights_evidence_url=None,
            rights_limitations="Original host inaccessible; rights unchecked.",
            needs_corroboration=False,
            corroboration_reason="Blocked before substantive inspection.",
            error_code="HTTP_403_BLOCKED",
        ),
    }
    drafts = {
        "https://example.edu/ode/phase-lines": EvaluationDraft(
            topic="Mathematics",
            secondary_subjects=(),
            topic_assignment_evidence="Focused single-discipline differential equations chapter.",
            description=(
                "Introduces autonomous first-order differential equations, equilibria, stability "
                "classification, and phase-line diagrams with worked logistic-growth examples "
                "and exercises. Assumes single-variable calculus."
            ),
            note="Open textbook chapter; sections 1.1-1.4 sampled.",
            difficulty="intermediate",
            learning_value="Teaches qualitative stability analysis from first principles.",
            scores=scores,
            interdisciplinary_connection_type="none",
            agent_decision="candidate",
            decision_reason="Meets >=80 threshold and all six eligibility gates.",
            tokens_used=600,
        ),
        "https://example.edu/physics/wave-packet-lab": EvaluationDraft(
            topic="Physics",
            secondary_subjects=("Mathematics",),
            topic_assignment_evidence="Physics wave-packet dispersion with Fourier mathematics.",
            description=(
                "Explores quantum wave-packet dispersion and group versus phase velocity through "
                "a documented numerical lab workbook and Fourier derivations. Assumes elementary "
                "calculus and wave mechanics."
            ),
            note="Downloadable simulation archive; preserved for schema review.",
            difficulty="advanced",
            learning_value="Connects Fourier superposition to numerical dispersion behavior.",
            scores=scores,
            interdisciplinary_connection_type="conceptual",
            agent_decision="candidate",
            decision_reason="Verified schema-review candidate; format requires review.",
            tokens_used=650,
        ),
    }
    return (
        FixtureSearchAdapter(leads),
        FixtureInspectionAdapter(inspections),
        FixtureCorroborationAdapter({}),
        FixtureEvaluatorAdapter(drafts),
    )
