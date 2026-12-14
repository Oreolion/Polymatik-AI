"""Bounded 10-stage LangGraph offline discovery workflow (CD-02).

Strictly separate from polymatik_agent.graph (user baseline) and evidence*.py.
Never performs live network requests by itself and never publishes to catalog/DB.
"""

from __future__ import annotations

import asyncio
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from pydantic import ValidationError

from polymatik_agent.discovery.actions import ActionLoggingError, SourceActionRecorder
from polymatik_agent.discovery.export import (
    ExportReceipt,
    ExportValidationError,
    export_run_package,
)
from polymatik_agent.discovery.identity import (
    CatalogIdentityIndex,
    IdentityCheckResult,
    extract_youtube_video_id,
    normalize_url_for_comparison,
    validate_safe_public_url,
)
from polymatik_agent.discovery.models import (
    CATALOG_KINDS,
    CATALOG_SUBJECTS,
    RUBRIC_VERSION,
    CandidateMetadata,
    DiscoveryCandidate,
    EvaluationRecord,
    RightsAssessment,
    RunSummary,
    SourceIdentity,
    VerificationRecord,
)
from polymatik_agent.discovery.policy import (
    ValidationFailure,
    evaluate_candidate_gates,
    validate_run_package,
)
from polymatik_agent.discovery.providers import (
    OFFLINE_ALLOWED_PROVIDERS,
    CorroborationAdapter,
    CorroborationResult,
    DiscoveryJobSpec,
    EvaluationDraft,
    EvaluatorAdapter,
    InspectionAdapter,
    InspectionResult,
    ProviderTransientError,
    SearchAdapter,
    SearchLead,
    SearchQuery,
    UsageCounters,
)

DISCOVERY_GRAPH_VERSION = "discovery-graph-v1"
RunTerminalStatus = Literal["completed", "partial", "budget_exhausted", "cancelled", "failed"]

_HTML_TAG_RE = re.compile(r"<!doctype[^>]*>|<[^>]+>", re.IGNORECASE)
_SECRET_RE = re.compile(
    r"(?:authorization\s*:\s*bearer\s+\S+|(?:set-cookie|cookie)\s*:[^\n;]+|"
    r"sk-[a-z0-9_-]{8,}|(?:api_key|password)\s*=\s*\S+)",
    re.IGNORECASE,
)
_CTRL_RE = re.compile(r"[\x00-\x1f\x7f]+")
_SUBJECT_ORDER = {subject: idx for idx, subject in enumerate(CATALOG_SUBJECTS)}


def sanitize_untrusted_text(
    text: str, *, max_len: int = 400, fallback: str = "Sanitized untrusted content."
) -> str:
    """Strip HTML tags, secret-like markers, and control chars from untrusted external strings."""
    cleaned = _HTML_TAG_RE.sub(" ", text)
    cleaned = _SECRET_RE.sub("[redacted]", cleaned)
    cleaned = _CTRL_RE.sub(" ", cleaned)
    cleaned = " ".join(cleaned.split())
    if not cleaned:
        return fallback
    return cleaned[:max_len]


@dataclass
class _RuntimeContext:
    job: DiscoveryJobSpec
    search: SearchAdapter
    inspector: InspectionAdapter
    corroborator: CorroborationAdapter
    evaluator: EvaluatorAdapter
    identity_index: CatalogIdentityIndex
    recorder: SourceActionRecorder
    output_dir: Path | None
    clock: Callable[[], datetime]
    sleep: Callable[[float], Awaitable[None]]
    cancel_event: asyncio.Event | None


class DiscoveryGraphState(TypedDict, total=False):
    stage: str
    aborted_status: RunTerminalStatus | None
    risk_flags: list[str]
    queries: list[SearchQuery]
    raw_leads: list[SearchLead]
    deduped_leads: list[tuple[SearchLead, IdentityCheckResult]]
    action_ids_by_lead: dict[str, list[str]]
    inspections: dict[str, InspectionResult]
    corroborations: dict[str, CorroborationResult]
    drafts: dict[str, EvaluationDraft]
    candidates: list[DiscoveryCandidate]
    usage: dict[str, int]
    logging_compromised: bool
    validation_passed: bool
    validation_failures: list[ValidationFailure]
    summary: RunSummary
    normalized_digest: str
    export_receipt: ExportReceipt | None
    shortfalls: dict[str, int]
    final_status: RunTerminalStatus


def build_discovery_graph(ctx: _RuntimeContext):
    """Compile a bounded 10-stage LangGraph StateGraph bound to injected offline adapters."""

    def _is_cancelled() -> bool:
        return ctx.cancel_event is not None and ctx.cancel_event.is_set()

    def _add_flag(flags: list[str], code: str) -> list[str]:
        if code not in flags:
            return [*flags, code]
        return flags

    def _safe_record(
        *,
        candidate_id: str | None,
        provider: str,
        action_type: str,
        target: str,
        section: str,
        observation: str,
        outcome: Literal["ok", "partial", "blocked", "error"],
        limitations: str,
        retry_attempt: int = 0,
        prior_action_id: str | None = None,
        error_code: str | None = None,
    ) -> tuple[str | None, bool]:
        now = ctx.clock()
        try:
            rec = ctx.recorder.record(
                candidate_id=candidate_id,
                provider=provider,
                action_type=action_type,
                sanitized_target=sanitize_untrusted_text(
                    target, max_len=2048, fallback="sanitized-target"
                ),
                inspected_section=sanitize_untrusted_text(
                    section, max_len=300, fallback="unreported-section"
                ),
                observation=sanitize_untrusted_text(observation, max_len=1000),
                outcome=outcome,
                limitations=sanitize_untrusted_text(
                    limitations, max_len=500, fallback="None reported."
                ),
                attempted_at_utc=now,
                recorded_at_utc=now,
                duration_ms=1.0,
                retry_attempt=retry_attempt,
                prior_action_id=prior_action_id,
                error_code=error_code,
            )
            return rec.action_id, False
        except (ActionLoggingError, ValidationError, ValueError):
            return None, True

    def _next_after_guard(state: DiscoveryGraphState) -> str:
        if state.get("aborted_status") is not None:
            return "finalize"
        return "plan"

    async def validate_job(state: DiscoveryGraphState) -> dict[str, Any]:
        flags = list(state.get("risk_flags", []))
        if _is_cancelled():
            return {
                "stage": "validate_job",
                "aborted_status": "cancelled",
                "risk_flags": _add_flag(flags, "RUN_CANCELLED"),
            }
        if ctx.job.scope != "global":
            return {
                "stage": "validate_job",
                "aborted_status": "failed",
                "risk_flags": _add_flag(flags, "UNSUPPORTED_SCOPE"),
            }
        disallowed = [p for p in ctx.job.enabled_providers if p not in OFFLINE_ALLOWED_PROVIDERS]
        if disallowed or ctx.search.provider_name not in ctx.job.enabled_providers:
            return {
                "stage": "validate_job",
                "aborted_status": "failed",
                "risk_flags": _add_flag(flags, "PROVIDER_NOT_ALLOWED"),
            }
        try:
            ctx.recorder.preflight()
        except ActionLoggingError:
            return {
                "stage": "validate_job",
                "aborted_status": "failed",
                "logging_compromised": True,
                "risk_flags": _add_flag(flags, "ACTION_PREFLIGHT_FAILED"),
            }
        return {
            "stage": "validate_job",
            "aborted_status": None,
            "risk_flags": flags,
            "logging_compromised": False,
            "usage": UsageCounters().model_dump(),
            "action_ids_by_lead": {},
        }

    async def plan(state: DiscoveryGraphState) -> dict[str, Any]:
        flags = list(state.get("risk_flags", []))
        if _is_cancelled():
            return {
                "stage": "plan",
                "aborted_status": "cancelled",
                "risk_flags": _add_flag(flags, "RUN_CANCELLED"),
            }
        queries: list[SearchQuery] = []
        cap = ctx.job.budget.max_search_queries
        for idx, subject in enumerate(ctx.job.target_subjects, start=1):
            if len(queries) >= cap:
                flags = _add_flag(flags, "BUDGET_EXHAUSTED")
                break
            queries.append(
                SearchQuery(
                    query_id=f"q-{idx:02d}-{subject.lower()}",
                    subject=subject,
                    query_text=f"foundational educational resources {subject}",
                    provider=ctx.search.provider_name,
                )
            )
        return {"stage": "plan", "queries": queries, "risk_flags": flags}

    async def discover(state: DiscoveryGraphState) -> dict[str, Any]:
        if state.get("aborted_status"):
            return {"stage": "discover"}
        flags = list(state.get("risk_flags", []))
        usage = dict(state["usage"])
        logging_compromised = bool(state.get("logging_compromised", False))
        raw_leads: list[SearchLead] = []
        lead_cap = ctx.job.budget.max_distinct_leads
        max_attempts = ctx.job.budget.max_attempts

        for query in state.get("queries", []):
            if _is_cancelled():
                return {
                    "stage": "discover",
                    "aborted_status": "cancelled",
                    "raw_leads": raw_leads,
                    "usage": usage,
                    "risk_flags": _add_flag(flags, "RUN_CANCELLED"),
                }
            if len(raw_leads) >= lead_cap:
                flags = _add_flag(flags, "BUDGET_EXHAUSTED")
                break

            prior_aid: str | None = None
            returned: list[SearchLead] = []
            for attempt in range(max_attempts):
                usage["search_queries"] += 1
                try:
                    batch = list(await ctx.search.search(query))
                    aid, failed = _safe_record(
                        candidate_id=None,
                        provider=query.provider,
                        action_type="search.query",
                        target=query.query_text,
                        section="Search lead results",
                        observation=f"Returned {len(batch)} discovery lead(s) for {query.subject}.",
                        outcome="ok" if batch else "partial",
                        limitations="Search snippets are leads only, not verification.",
                        retry_attempt=attempt,
                        prior_action_id=prior_aid,
                    )
                    if failed:
                        logging_compromised = True
                        flags = _add_flag(flags, "ACTION_LOGGING_COMPROMISED")
                    returned = batch
                    break
                except ProviderTransientError as exc:
                    aid, failed = _safe_record(
                        candidate_id=None,
                        provider=query.provider,
                        action_type="search.query",
                        target=query.query_text,
                        section="Search request error",
                        observation=f"Transient provider failure ({exc.error_code}).",
                        outcome="error",
                        limitations="Transient search error; retrying if attempts remain.",
                        retry_attempt=attempt,
                        prior_action_id=prior_aid,
                        error_code=exc.error_code,
                    )
                    if failed:
                        logging_compromised = True
                        flags = _add_flag(flags, "ACTION_LOGGING_COMPROMISED")
                    prior_aid = aid
                    if attempt + 1 < max_attempts:
                        await ctx.sleep(exc.retry_after_seconds)
                    else:
                        flags = _add_flag(flags, "SEARCH_RETRIES_EXHAUSTED")

            for lead in returned:
                if len(raw_leads) >= lead_cap:
                    flags = _add_flag(flags, "BUDGET_EXHAUSTED")
                    break
                raw_leads.append(lead)

        usage["distinct_leads"] = len(raw_leads)
        return {
            "stage": "discover",
            "raw_leads": raw_leads,
            "usage": usage,
            "risk_flags": flags,
            "logging_compromised": logging_compromised,
        }

    async def normalize_dedupe(state: DiscoveryGraphState) -> dict[str, Any]:
        if state.get("aborted_status"):
            return {"stage": "normalize_dedupe"}
        flags = list(state.get("risk_flags", []))
        logging_compromised = bool(state.get("logging_compromised", False))
        action_ids_by_lead = {k: list(v) for k, v in state.get("action_ids_by_lead", {}).items()}
        deduped: list[tuple[SearchLead, IdentityCheckResult]] = []
        seen_urls: dict[str, str] = {}
        seen_ids: set[str] = set()

        for lead in state.get("raw_leads", []):
            if _is_cancelled():
                return {
                    "stage": "normalize_dedupe",
                    "aborted_status": "cancelled",
                    "deduped_leads": deduped,
                    "action_ids_by_lead": action_ids_by_lead,
                    "risk_flags": _add_flag(flags, "RUN_CANCELLED"),
                }
            if lead.lead_id in seen_ids:
                continue
            seen_ids.add(lead.lead_id)

            try:
                validate_safe_public_url(lead.url)
                norm_url = normalize_url_for_comparison(lead.url)
            except ValueError:
                flags = _add_flag(flags, "UNSAFE_LEAD_URL_DROPPED")
                continue

            if norm_url in seen_urls:
                check = IdentityCheckResult(
                    status="duplicate",
                    matched_id=seen_urls[norm_url],
                    matched_by="within_run_url",
                    is_held=False,
                    reason=(
                        "Duplicate normalized URL matching within-run lead "
                        f"'{seen_urls[norm_url]}'."
                    ),
                )
            else:
                check = ctx.identity_index.check(
                    proposed_id=lead.lead_id,
                    canonical_url=lead.url,
                    title=lead.title,
                    doi=lead.doi,
                    isbn=lead.isbn,
                )
                seen_urls[norm_url] = lead.lead_id

            if check.status != "unique":
                aid, failed = _safe_record(
                    candidate_id=lead.lead_id,
                    provider=lead.provider,
                    action_type="identity.dedupe",
                    target=lead.url,
                    section="Canonical identity and held-record registry check",
                    observation=check.reason,
                    outcome="partial",
                    limitations=(
                        "Not inspected further because identity collided with "
                        "an existing or held record."
                    ),
                )
                if failed:
                    logging_compromised = True
                    flags = _add_flag(flags, "ACTION_LOGGING_COMPROMISED")
                elif aid is not None:
                    action_ids_by_lead.setdefault(lead.lead_id, []).append(aid)

            deduped.append((lead, check))

        return {
            "stage": "normalize_dedupe",
            "deduped_leads": deduped,
            "action_ids_by_lead": action_ids_by_lead,
            "risk_flags": flags,
            "logging_compromised": logging_compromised,
        }

    async def inspect(state: DiscoveryGraphState) -> dict[str, Any]:
        if state.get("aborted_status"):
            return {"stage": "inspect"}
        flags = list(state.get("risk_flags", []))
        usage = dict(state["usage"])
        logging_compromised = bool(state.get("logging_compromised", False))
        action_ids_by_lead = {k: list(v) for k, v in state.get("action_ids_by_lead", {}).items()}
        inspections: dict[str, InspectionResult] = {}
        inspect_cap = ctx.job.budget.max_original_inspections
        max_attempts = ctx.job.budget.max_attempts

        for lead, check in state.get("deduped_leads", []):
            if _is_cancelled():
                return {
                    "stage": "inspect",
                    "aborted_status": "cancelled",
                    "inspections": inspections,
                    "action_ids_by_lead": action_ids_by_lead,
                    "usage": usage,
                    "risk_flags": _add_flag(flags, "RUN_CANCELLED"),
                }
            if check.status != "unique":
                continue
            if usage["inspections"] >= inspect_cap:
                flags = _add_flag(flags, "BUDGET_EXHAUSTED")
                aid, failed = _safe_record(
                    candidate_id=lead.lead_id,
                    provider=lead.provider,
                    action_type="source.inspect",
                    target=lead.url,
                    section="Inspection budget cap",
                    observation=(
                        "Skipped original inspection because max_original_inspections was reached."
                    ),
                    outcome="partial",
                    limitations="Budget exhausted before inspecting this lead.",
                    error_code="BUDGET_EXHAUSTED",
                )
                if failed:
                    logging_compromised = True
                    flags = _add_flag(flags, "ACTION_LOGGING_COMPROMISED")
                elif aid is not None:
                    action_ids_by_lead.setdefault(lead.lead_id, []).append(aid)
                continue

            usage["inspections"] += 1
            prior_aid: str | None = None
            inspected: InspectionResult | None = None
            for attempt in range(max_attempts):
                try:
                    inspected = await ctx.inspector.inspect(lead)
                    aid, failed = _safe_record(
                        candidate_id=lead.lead_id,
                        provider=lead.provider,
                        action_type="source.inspect",
                        target=lead.url,
                        section=inspected.inspected_section,
                        observation=inspected.observation,
                        outcome=inspected.outcome,
                        limitations=inspected.access_limitations,
                        retry_attempt=attempt,
                        prior_action_id=prior_aid,
                        error_code=inspected.error_code,
                    )
                    if failed:
                        logging_compromised = True
                        flags = _add_flag(flags, "ACTION_LOGGING_COMPROMISED")
                    elif aid is not None:
                        action_ids_by_lead.setdefault(lead.lead_id, []).append(aid)
                    break
                except ProviderTransientError as exc:
                    aid, failed = _safe_record(
                        candidate_id=lead.lead_id,
                        provider=lead.provider,
                        action_type="source.inspect",
                        target=lead.url,
                        section="Original source request",
                        observation=f"Transient inspection failure ({exc.error_code}).",
                        outcome="error",
                        limitations="Transient error; retrying within max_attempts.",
                        retry_attempt=attempt,
                        prior_action_id=prior_aid,
                        error_code=exc.error_code,
                    )
                    if failed:
                        logging_compromised = True
                        flags = _add_flag(flags, "ACTION_LOGGING_COMPROMISED")
                    elif aid is not None:
                        action_ids_by_lead.setdefault(lead.lead_id, []).append(aid)
                    prior_aid = aid
                    if attempt + 1 < max_attempts:
                        await ctx.sleep(exc.retry_after_seconds)
                    else:
                        inspected = InspectionResult(
                            outcome="blocked",
                            observed_format="Unverified webpage (transient error exhausted)",
                            inspected_section="Original source request",
                            observation=f"Retries exhausted after {exc.error_code}.",
                            access_status="blocked",
                            access_limitations="Transient errors prevented original access.",
                            rights_summary="not_checked",
                            rights_limitations="Not checked due to transient inspection failure.",
                            needs_corroboration=False,
                            corroboration_reason="Blocked before substantive inspection.",
                            error_code=exc.error_code,
                        )
            if inspected is not None:
                inspections[lead.lead_id] = inspected

        return {
            "stage": "inspect",
            "inspections": inspections,
            "action_ids_by_lead": action_ids_by_lead,
            "usage": usage,
            "risk_flags": flags,
            "logging_compromised": logging_compromised,
        }

    async def verify(state: DiscoveryGraphState) -> dict[str, Any]:
        if state.get("aborted_status"):
            return {"stage": "verify"}
        flags = list(state.get("risk_flags", []))
        usage = dict(state["usage"])
        logging_compromised = bool(state.get("logging_compromised", False))
        action_ids_by_lead = {k: list(v) for k, v in state.get("action_ids_by_lead", {}).items()}
        inspections = state.get("inspections", {})
        corroborations: dict[str, CorroborationResult] = {}
        corrob_cap = ctx.job.budget.max_corroborations

        for lead, check in state.get("deduped_leads", []):
            if _is_cancelled():
                return {
                    "stage": "verify",
                    "aborted_status": "cancelled",
                    "corroborations": corroborations,
                    "action_ids_by_lead": action_ids_by_lead,
                    "usage": usage,
                    "risk_flags": _add_flag(flags, "RUN_CANCELLED"),
                }
            if check.status != "unique" or lead.lead_id not in inspections:
                continue
            insp = inspections[lead.lead_id]
            if insp.outcome != "ok" or insp.access_status != "public":
                corroborations[lead.lead_id] = CorroborationResult(
                    status="not_checked",
                    evidence=insp.corroboration_reason,
                    observation=(
                        "Skipped corroboration because original source was not publicly verified."
                    ),
                    outcome="partial",
                )
                continue
            if not insp.needs_corroboration:
                corroborations[lead.lead_id] = CorroborationResult(
                    status="not_needed",
                    evidence=insp.corroboration_reason,
                    observation="Original source sufficient; case-specific rationale recorded.",
                    outcome="ok",
                    accuracy_issue_flagged=insp.accuracy_issue_flagged,
                )
                continue
            if usage["corroborations"] >= corrob_cap:
                flags = _add_flag(flags, "BUDGET_EXHAUSTED")
                corroborations[lead.lead_id] = CorroborationResult(
                    status="unresolved",
                    evidence="Corroboration budget exhausted before independent check completed.",
                    observation="Budget prevented independent corroboration.",
                    outcome="partial",
                )
                continue

            usage["corroborations"] += 1
            res = await ctx.corroborator.corroborate(lead, insp)
            aid, failed = _safe_record(
                candidate_id=lead.lead_id,
                provider=lead.provider,
                action_type="source.corroborate",
                target=lead.url,
                section="Independent corroboration check",
                observation=res.observation,
                outcome=res.outcome,
                limitations="Offline corroboration check.",
                error_code=res.error_code,
            )
            if failed:
                logging_compromised = True
                flags = _add_flag(flags, "ACTION_LOGGING_COMPROMISED")
            elif aid is not None:
                action_ids_by_lead.setdefault(lead.lead_id, []).append(aid)
            corroborations[lead.lead_id] = res

        return {
            "stage": "verify",
            "corroborations": corroborations,
            "action_ids_by_lead": action_ids_by_lead,
            "usage": usage,
            "risk_flags": flags,
            "logging_compromised": logging_compromised,
        }

    async def evaluate(state: DiscoveryGraphState) -> dict[str, Any]:
        if state.get("aborted_status"):
            return {"stage": "evaluate"}
        flags = list(state.get("risk_flags", []))
        usage = dict(state["usage"])
        inspections = state.get("inspections", {})
        corroborations = state.get("corroborations", {})
        drafts: dict[str, EvaluationDraft] = {}
        eval_cap = ctx.job.budget.max_candidate_evaluations
        token_cap = ctx.job.budget.max_model_tokens

        for lead, check in state.get("deduped_leads", []):
            if _is_cancelled():
                return {
                    "stage": "evaluate",
                    "aborted_status": "cancelled",
                    "drafts": drafts,
                    "usage": usage,
                    "risk_flags": _add_flag(flags, "RUN_CANCELLED"),
                }
            if check.status != "unique" or lead.lead_id not in inspections:
                continue
            insp = inspections[lead.lead_id]
            if insp.outcome != "ok" or insp.access_status != "public":
                continue
            if usage["evaluations"] >= eval_cap or usage["model_tokens"] >= token_cap:
                flags = _add_flag(flags, "BUDGET_EXHAUSTED")
                continue

            usage["evaluations"] += 1
            corrob = corroborations[lead.lead_id]
            draft = await ctx.evaluator.evaluate(lead, insp, corrob)
            usage["model_tokens"] += draft.tokens_used
            if usage["model_tokens"] > token_cap:
                flags = _add_flag(flags, "BUDGET_EXHAUSTED")
            drafts[lead.lead_id] = draft

        return {
            "stage": "evaluate",
            "drafts": drafts,
            "usage": usage,
            "risk_flags": flags,
        }

    async def enrich(state: DiscoveryGraphState) -> dict[str, Any]:
        if state.get("aborted_status"):
            return {"stage": "enrich"}
        flags = list(state.get("risk_flags", []))
        inspections = state.get("inspections", {})
        corroborations = state.get("corroborations", {})
        drafts = state.get("drafts", {})
        action_ids_by_lead = state.get("action_ids_by_lead", {})
        action_map = {rec.action_id: rec for rec in ctx.recorder.records}
        today = ctx.clock().date()
        candidates: list[DiscoveryCandidate] = []

        for lead, check in state.get("deduped_leads", []):
            cid = lead.lead_id
            aids = tuple(action_ids_by_lead.get(cid, ()))
            yt_id = extract_youtube_video_id(lead.url)
            src_identity = SourceIdentity(
                canonical_url=lead.url,
                provider=lead.provider,
                doi=lead.doi,
                isbn=lead.isbn,
                youtube_video_id=yt_id,
            )

            # Case 1: duplicate / held_overlap / unresolved identity collision
            if check.status != "unique":
                candidates.append(
                    DiscoveryCandidate(
                        candidate_id=cid,
                        run_id=ctx.job.run_id,
                        proposed_title=lead.title,
                        source_identity=src_identity,
                        metadata=CandidateMetadata(
                            title=lead.title,
                            source="Existing catalog identity collision",
                            publisher="Unverified duplicate lead",
                            author_or_creator=None,
                            kind=None,
                            observed_format="Duplicate or held-overlap lead",
                            topic=lead.topic_hint,
                            secondary_subjects=(),
                            topic_assignment_evidence="Proposed lead topic prior to dedupe stop.",
                            description=(
                                "Lead matched existing or held catalog identity; "
                                "withheld without reactivation."
                            ),
                            note="Duplicate/held overlap withheld.",
                            difficulty="unknown",
                            learning_value=(
                                "Unassessed due to existing canonical or held identity match."
                            ),
                            date_checked=today,
                        ),
                        verification=VerificationRecord(
                            status="unverified",
                            access_status="unknown",
                            access_limitations=(
                                "Stopped at canonical identity check before source open."
                            ),
                            evidence_action_ids=aids,
                            source_evidence_url=lead.url,
                            verification_evidence=check.reason,
                            corroboration_status="not_checked",
                            corroboration_evidence="Stopped at canonical identity check.",
                            accuracy_issue_flagged=False,
                            limitations=(check.reason,),
                        ),
                        rights=RightsAssessment(
                            summary_status="not_checked",
                            link_metadata="pending",
                            cover_display="pending",
                            source_ingestion="unknown",
                            model_embedding="unknown",
                            evidence_url=None,
                            limitations="Stopped at identity check; rights not rechecked.",
                        ),
                        evaluation=EvaluationRecord(
                            rubric_version=RUBRIC_VERSION,
                            scores=None,
                            interdisciplinary_connection_type="none",
                            unassessed_reason=f"Unassessed: {check.reason}",
                        ),
                        duplicate_status=check.status,
                        duplicate_match_id=check.matched_id,
                        representation_status="not_assessed",
                        agent_decision="needs_review",
                        decision_reason=check.reason,
                        owner_review_status="pending",
                        asset_status="pending",
                        synthetic=lead.provider == "fixture",
                    )
                )
                continue

            insp = inspections.get(cid)
            # Case 2: skipped due to inspection budget exhaustion
            if insp is None:
                candidates.append(
                    DiscoveryCandidate(
                        candidate_id=cid,
                        run_id=ctx.job.run_id,
                        proposed_title=lead.title,
                        source_identity=src_identity,
                        metadata=CandidateMetadata(
                            title=lead.title,
                            source="Uninspected lead (budget cap)",
                            publisher="Unverified host",
                            author_or_creator=None,
                            kind=None,
                            observed_format="Uninspected lead",
                            topic=lead.topic_hint,
                            secondary_subjects=(),
                            topic_assignment_evidence=(
                                "Search topic hint only; budget exhausted before inspection."
                            ),
                            description=(
                                "Lead was not opened because the run reached its "
                                "original-inspection budget cap."
                            ),
                            note="Uninspected due to budget cap.",
                            difficulty="unknown",
                            learning_value="Unassessed: inspection budget exhausted.",
                            date_checked=today,
                        ),
                        verification=VerificationRecord(
                            status="unverified",
                            access_status="unknown",
                            access_limitations=(
                                "Inspection skipped at max_original_inspections budget."
                            ),
                            evidence_action_ids=aids,
                            source_evidence_url=lead.url,
                            verification_evidence="Not opened due to inspection budget cap.",
                            corroboration_status="not_checked",
                            corroboration_evidence="Not inspected.",
                            accuracy_issue_flagged=False,
                            limitations=("Inspection budget exhausted.",),
                        ),
                        rights=RightsAssessment(
                            summary_status="not_checked",
                            link_metadata="pending",
                            cover_display="pending",
                            source_ingestion="unknown",
                            model_embedding="unknown",
                            evidence_url=None,
                            limitations="Not inspected due to budget cap.",
                        ),
                        evaluation=EvaluationRecord(
                            rubric_version=RUBRIC_VERSION,
                            scores=None,
                            interdisciplinary_connection_type="none",
                            unassessed_reason="Unassessed: original inspection budget exhausted.",
                        ),
                        duplicate_status="unique",
                        duplicate_match_id=None,
                        representation_status="not_assessed",
                        agent_decision="needs_review",
                        decision_reason="Uninspected lead preserved after inspection budget cap.",
                        owner_review_status="pending",
                        asset_status="pending",
                        synthetic=lead.provider == "fixture",
                    )
                )
                continue

            # Case 3: blocked or failed inspection
            if insp.outcome != "ok" or insp.access_status != "public":
                v_status = (
                    "blocked"
                    if insp.access_status == "blocked" or insp.outcome == "blocked"
                    else "partially_verified"
                )
                candidates.append(
                    DiscoveryCandidate(
                        candidate_id=cid,
                        run_id=ctx.job.run_id,
                        proposed_title=lead.title,
                        source_identity=src_identity,
                        metadata=CandidateMetadata(
                            title=insp.verified_title or lead.title,
                            source=insp.source or "Unverified source",
                            publisher=insp.publisher or "Unverified host",
                            author_or_creator=insp.author_or_creator,
                            kind=None,
                            observed_format=insp.observed_format,
                            topic=lead.topic_hint,
                            secondary_subjects=(),
                            topic_assignment_evidence=(
                                "Proposed lead topic; original body blocked or inaccessible."
                            ),
                            description=sanitize_untrusted_text(
                                insp.observation,
                                max_len=240,
                                fallback="Original source blocked before substantive inspection.",
                            ),
                            note="Blocked or partial access; unassessed.",
                            difficulty="unknown",
                            learning_value="Unassessed: original content inaccessible.",
                            date_checked=today,
                        ),
                        verification=VerificationRecord(
                            status=v_status,
                            access_status=insp.access_status,
                            access_limitations=insp.access_limitations,
                            evidence_action_ids=aids,
                            source_evidence_url=lead.url,
                            verification_evidence=sanitize_untrusted_text(
                                insp.observation, max_len=1000
                            ),
                            corroboration_status="not_checked",
                            corroboration_evidence=insp.corroboration_reason,
                            accuracy_issue_flagged=insp.accuracy_issue_flagged,
                            limitations=(insp.access_limitations,),
                        ),
                        rights=RightsAssessment(
                            summary_status=insp.rights_summary,
                            link_metadata="pending",
                            cover_display="pending",
                            source_ingestion="unknown",
                            model_embedding="unknown",
                            evidence_url=insp.rights_evidence_url,
                            limitations=insp.rights_limitations,
                        ),
                        evaluation=EvaluationRecord(
                            rubric_version=RUBRIC_VERSION,
                            scores=None,
                            interdisciplinary_connection_type="none",
                            unassessed_reason=(
                                "Unassessed: original source blocked or partially accessible."
                            ),
                        ),
                        duplicate_status="unique",
                        duplicate_match_id=None,
                        representation_status="not_assessed",
                        agent_decision="needs_review",
                        decision_reason=sanitize_untrusted_text(
                            insp.access_limitations,
                            max_len=500,
                            fallback="Original source inaccessible.",
                        ),
                        owner_review_status="pending",
                        asset_status="pending",
                        synthetic=lead.provider == "fixture",
                    )
                )
                continue

            # Case 4: inspected publicly — build from draft (or budget-capped unassessed)
            corrob = corroborations[cid]
            draft = drafts.get(cid)
            if draft is None:
                candidates.append(
                    DiscoveryCandidate(
                        candidate_id=cid,
                        run_id=ctx.job.run_id,
                        proposed_title=lead.title,
                        source_identity=src_identity,
                        metadata=CandidateMetadata(
                            title=insp.verified_title or lead.title,
                            source=insp.source or "Verified source",
                            publisher=insp.publisher or "Verified host",
                            author_or_creator=insp.author_or_creator,
                            kind=insp.kind,
                            observed_format=insp.observed_format,
                            topic=lead.topic_hint,
                            secondary_subjects=(),
                            topic_assignment_evidence=(
                                "Inspected original; evaluation budget reached before scoring."
                            ),
                            description=(
                                "Inspected lead preserved unassessed because "
                                "evaluation budget was reached."
                            ),
                            note="Unassessed due to evaluation budget cap.",
                            difficulty="unknown",
                            learning_value="Unassessed: evaluation budget exhausted.",
                            date_checked=today,
                        ),
                        verification=VerificationRecord(
                            status="verified_original",
                            access_status=insp.access_status,
                            access_limitations=insp.access_limitations,
                            evidence_action_ids=aids,
                            source_evidence_url=lead.url,
                            verification_evidence=sanitize_untrusted_text(
                                insp.observation, max_len=1000
                            ),
                            corroboration_status=corrob.status,
                            corroboration_evidence=corrob.evidence,
                            accuracy_issue_flagged=insp.accuracy_issue_flagged
                            or corrob.accuracy_issue_flagged,
                            limitations=(insp.access_limitations,),
                        ),
                        rights=RightsAssessment(
                            summary_status=insp.rights_summary,
                            link_metadata="permitted",
                            cover_display="pending",
                            source_ingestion="denied"
                            if insp.rights_summary == "restricted"
                            else "unknown",
                            model_embedding="denied"
                            if insp.rights_summary == "restricted"
                            else "unknown",
                            evidence_url=insp.rights_evidence_url,
                            limitations=insp.rights_limitations,
                        ),
                        evaluation=EvaluationRecord(
                            rubric_version=RUBRIC_VERSION,
                            scores=None,
                            interdisciplinary_connection_type="none",
                            unassessed_reason="Unassessed: candidate evaluation budget exhausted.",
                        ),
                        duplicate_status="unique",
                        duplicate_match_id=None,
                        representation_status="not_assessed",
                        agent_decision="needs_review",
                        decision_reason=(
                            "Inspected lead retained unassessed after evaluation budget cap."
                        ),
                        owner_review_status="pending",
                        asset_status="pending",
                        synthetic=lead.provider == "fixture",
                    )
                )
                continue

            # Canonicalize secondary subjects deterministically
            clean_secondary = tuple(
                sorted(
                    {s for s in draft.secondary_subjects if s != draft.topic},
                    key=lambda s: _SUBJECT_ORDER[s],
                )
            )[:2]
            rep_status: Literal[
                "catalog_v2_representable", "schema_review_required", "not_assessed"
            ]
            if draft.agent_decision != "candidate":
                rep_status = "not_assessed"
            elif insp.kind in CATALOG_KINDS:
                rep_status = "catalog_v2_representable"
            else:
                rep_status = "schema_review_required"

            ingestion_grant: Literal["denied", "unknown", "pending"] = (
                "denied"
                if insp.rights_summary == "restricted"
                else "pending"
                if insp.rights_summary == "explicit_permission_verified"
                else "unknown"
            )
            built = DiscoveryCandidate(
                candidate_id=cid,
                run_id=ctx.job.run_id,
                proposed_title=lead.title,
                source_identity=src_identity,
                metadata=CandidateMetadata(
                    title=insp.verified_title or lead.title,
                    source=insp.source or "Verified source",
                    publisher=insp.publisher or "Verified host",
                    author_or_creator=insp.author_or_creator,
                    kind=insp.kind if rep_status != "schema_review_required" else None,
                    observed_format=insp.observed_format,
                    topic=draft.topic,
                    secondary_subjects=clean_secondary,
                    topic_assignment_evidence=sanitize_untrusted_text(
                        draft.topic_assignment_evidence, max_len=1000
                    ),
                    description=sanitize_untrusted_text(draft.description, max_len=1000),
                    note=sanitize_untrusted_text(draft.note, max_len=200),
                    difficulty=draft.difficulty,
                    learning_value=sanitize_untrusted_text(draft.learning_value, max_len=1000),
                    date_checked=today,
                ),
                verification=VerificationRecord(
                    status="verified_original",
                    access_status=insp.access_status,
                    access_limitations=insp.access_limitations,
                    evidence_action_ids=aids,
                    source_evidence_url=lead.url,
                    verification_evidence=sanitize_untrusted_text(insp.observation, max_len=1000),
                    corroboration_status=corrob.status,
                    corroboration_evidence=corrob.evidence,
                    accuracy_issue_flagged=insp.accuracy_issue_flagged
                    or corrob.accuracy_issue_flagged,
                    limitations=(insp.access_limitations,),
                ),
                rights=RightsAssessment(
                    summary_status=insp.rights_summary,
                    link_metadata="permitted",
                    cover_display="pending",
                    source_ingestion=ingestion_grant,
                    model_embedding="denied" if insp.rights_summary == "restricted" else "unknown",
                    evidence_url=insp.rights_evidence_url,
                    limitations=insp.rights_limitations,
                ),
                evaluation=EvaluationRecord(
                    rubric_version=RUBRIC_VERSION,
                    scores=draft.scores,
                    interdisciplinary_connection_type=draft.interdisciplinary_connection_type,
                    unassessed_reason=draft.unassessed_reason,
                ),
                duplicate_status="unique",
                duplicate_match_id=None,
                representation_status=rep_status,
                agent_decision=draft.agent_decision,
                decision_reason=sanitize_untrusted_text(draft.decision_reason, max_len=1000),
                owner_review_status="pending",
                asset_status="pending",
                synthetic=lead.provider == "fixture",
            )

            # Treat model/evaluator output as untrusted: deterministically enforce every hard gate!
            gate_failures = evaluate_candidate_gates(built, action_map)
            if gate_failures and built.agent_decision == "candidate":
                codes = ", ".join(sorted({f.code for f in gate_failures}))
                flags = _add_flag(flags, "MODEL_OUTPUT_GATE_OVERRIDE")
                built = built.model_copy(
                    update={
                        "agent_decision": "needs_review",
                        "representation_status": "not_assessed",
                        "decision_reason": (
                            f"Deterministically downgraded from untrusted candidate claim "
                            f"due to failed gates: {codes}."
                        ),
                    }
                )
            candidates.append(built)

        return {"stage": "enrich", "candidates": candidates, "risk_flags": flags}

    async def stage(state: DiscoveryGraphState) -> dict[str, Any]:
        if state.get("aborted_status"):
            return {"stage": "stage", "export_receipt": None}
        flags = list(state.get("risk_flags", []))
        candidates = state.get("candidates", [])
        logging_compromised = (
            bool(state.get("logging_compromised", False)) or ctx.recorder.write_failed
        )

        report = validate_run_package(
            candidates,
            ctx.recorder.records,
            run_id=ctx.job.run_id,
            identity_index=ctx.identity_index,
            logging_compromised=logging_compromised,
        )
        receipt: ExportReceipt | None = None
        if not ctx.job.dry_run and ctx.output_dir is not None and report.passed:
            try:
                receipt = export_run_package(
                    ctx.output_dir,
                    run_id=ctx.job.run_id,
                    candidates=candidates,
                    actions=ctx.recorder.records,
                    identity_index=ctx.identity_index,
                    logging_compromised=logging_compromised,
                )
            except ExportValidationError:
                flags = _add_flag(flags, "EXPORT_VALIDATION_FAILED")
        elif not report.passed:
            flags = _add_flag(flags, "RUN_VALIDATION_FAILED")

        return {
            "stage": "stage",
            "validation_passed": report.passed,
            "validation_failures": list(report.failures),
            "summary": report.summary,
            "normalized_digest": report.normalized_digest,
            "export_receipt": receipt,
            "risk_flags": flags,
        }

    async def finalize(state: DiscoveryGraphState) -> dict[str, Any]:
        flags = list(state.get("risk_flags", []))
        aborted = state.get("aborted_status")
        candidates = state.get("candidates", [])

        if "summary" not in state:
            report = validate_run_package(
                candidates,
                ctx.recorder.records,
                run_id=ctx.job.run_id,
                identity_index=ctx.identity_index,
                logging_compromised=bool(state.get("logging_compromised", False))
                or ctx.recorder.write_failed,
            )
            summary = report.summary
            digest = report.normalized_digest
            v_passed = False if aborted else report.passed
            v_failures = list(report.failures)
        else:
            summary = state["summary"]
            digest = state["normalized_digest"]
            v_passed = bool(state.get("validation_passed", False))
            v_failures = list(state.get("validation_failures", []))

        shortfalls: dict[str, int] = {}
        for subject in ctx.job.target_subjects:
            got = summary.subject_coverage.get(subject, 0)
            missing = max(0, ctx.job.target_per_subject - got)
            if missing > 0:
                shortfalls[subject] = missing

        final_status: RunTerminalStatus
        if aborted is not None:
            final_status = aborted
        elif not v_passed:
            final_status = "failed"
        elif "BUDGET_EXHAUSTED" in flags:
            final_status = "budget_exhausted"
        elif "SEARCH_RETRIES_EXHAUSTED" in flags:
            final_status = "partial"
        else:
            final_status = "completed"

        return {
            "stage": "finalize",
            "summary": summary,
            "normalized_digest": digest,
            "validation_passed": v_passed,
            "validation_failures": v_failures,
            "shortfalls": shortfalls,
            "final_status": final_status,
            "risk_flags": flags,
        }

    builder = StateGraph(DiscoveryGraphState)
    builder.add_node("validate_job", validate_job)
    builder.add_node("plan", plan)
    builder.add_node("discover", discover)
    builder.add_node("normalize_dedupe", normalize_dedupe)
    builder.add_node("inspect", inspect)
    builder.add_node("verify", verify)
    builder.add_node("evaluate", evaluate)
    builder.add_node("enrich", enrich)
    builder.add_node("stage", stage)
    builder.add_node("finalize", finalize)

    builder.add_edge(START, "validate_job")
    builder.add_conditional_edges(
        "validate_job",
        _next_after_guard,
        {"plan": "plan", "finalize": "finalize"},
    )
    builder.add_edge("plan", "discover")
    builder.add_edge("discover", "normalize_dedupe")
    builder.add_edge("normalize_dedupe", "inspect")
    builder.add_edge("inspect", "verify")
    builder.add_edge("verify", "evaluate")
    builder.add_edge("evaluate", "enrich")
    builder.add_edge("enrich", "stage")
    builder.add_edge("stage", "finalize")
    builder.add_edge("finalize", END)
    return builder.compile()
