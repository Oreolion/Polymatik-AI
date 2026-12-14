"""Bounded async runner for the CD-02 offline LangGraph discovery workflow."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic
from uuid import uuid4

from langsmith import tracing_context

from polymatik_agent.discovery.actions import SourceActionRecorder
from polymatik_agent.discovery.export import ExportReceipt
from polymatik_agent.discovery.graph import (
    DISCOVERY_GRAPH_VERSION,
    RunTerminalStatus,
    _RuntimeContext,
    build_discovery_graph,
)
from polymatik_agent.discovery.identity import CatalogIdentityIndex
from polymatik_agent.discovery.models import DiscoveryCandidate, RunSummary, SourceActionRecord
from polymatik_agent.discovery.policy import ValidationFailure, validate_run_package
from polymatik_agent.discovery.providers import (
    CorroborationAdapter,
    DiscoveryJobSpec,
    EvaluatorAdapter,
    InspectionAdapter,
    SearchAdapter,
    UsageCounters,
)
from polymatik_agent.tracing import TraceRecord, TraceSink

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class DiscoveryRunResult:
    graph_version: str
    run_id: str
    job_key: str
    dry_run: bool
    status: RunTerminalStatus
    validation_passed: bool
    validation_failures: tuple[ValidationFailure, ...]
    candidates: tuple[DiscoveryCandidate, ...]
    actions: tuple[SourceActionRecord, ...]
    summary: RunSummary
    normalized_digest: str
    usage: UsageCounters
    shortfalls: dict[str, int]
    risk_flags: tuple[str, ...]
    export_receipt: ExportReceipt | None


class DiscoveryGraphRunner:
    """Runs the bounded discovery LangGraph with deadline, cancellation, and opt-in tracing."""

    def __init__(
        self,
        *,
        search: SearchAdapter,
        inspector: InspectionAdapter,
        corroborator: CorroborationAdapter,
        evaluator: EvaluatorAdapter,
        identity_index: CatalogIdentityIndex,
        clock: Callable[[], datetime] | None = None,
        sleep: Callable[[float], Awaitable[None]] | None = None,
        trace_sink: TraceSink | None = None,
    ) -> None:
        self.search = search
        self.inspector = inspector
        self.corroborator = corroborator
        self.evaluator = evaluator
        self.identity_index = identity_index
        self.clock = clock or (lambda: datetime.now(UTC))
        self.sleep = sleep or asyncio.sleep
        self.trace_sink = trace_sink

    async def run(
        self,
        job: DiscoveryJobSpec,
        *,
        output_dir: Path | None = None,
        cancel_event: asyncio.Event | None = None,
    ) -> DiscoveryRunResult:
        started = monotonic()
        status: RunTerminalStatus = "failed"
        request_id = uuid4()

        temp_dir_ctx = None
        if output_dir is not None and not job.dry_run:
            ledger_dir = output_dir
        else:
            cache_base = Path.cwd() / ".cache"
            cache_base.mkdir(parents=True, exist_ok=True)
            temp_dir_ctx = TemporaryDirectory(prefix="cd02-dryrun-", dir=cache_base)
            ledger_dir = Path(temp_dir_ctx.name)

        recorder = SourceActionRecorder(
            ledger_dir / "source_actions.jsonl",
            run_id=job.run_id,
            id_prefix="DSC",
        )
        ctx = _RuntimeContext(
            job=job,
            search=self.search,
            inspector=self.inspector,
            corroborator=self.corroborator,
            evaluator=self.evaluator,
            identity_index=self.identity_index,
            recorder=recorder,
            output_dir=output_dir if not job.dry_run else None,
            clock=self.clock,
            sleep=self.sleep,
            cancel_event=cancel_event,
        )
        graph = build_discovery_graph(ctx)

        try:
            # Ambient LangSmith env vars cannot silently export graph state.
            with tracing_context(enabled=False):
                async with asyncio.timeout(job.budget.max_run_wall_seconds):
                    final = await graph.ainvoke(
                        {"stage": "init", "risk_flags": []},
                        config={"recursion_limit": 20, "max_concurrency": 1},
                    )
            status = final["final_status"]
            return DiscoveryRunResult(
                graph_version=DISCOVERY_GRAPH_VERSION,
                run_id=job.run_id,
                job_key=job.job_key,
                dry_run=job.dry_run,
                status=status,
                validation_passed=bool(final["validation_passed"]),
                validation_failures=tuple(final.get("validation_failures", ())),
                candidates=tuple(final.get("candidates", ())),
                actions=recorder.records,
                summary=final["summary"],
                normalized_digest=final["normalized_digest"],
                usage=UsageCounters(**final.get("usage", {})),
                shortfalls=dict(final.get("shortfalls", {})),
                risk_flags=tuple(final.get("risk_flags", ())),
                export_receipt=final.get("export_receipt"),
            )
        except TimeoutError:
            status = "failed"
            report = validate_run_package(
                (),
                recorder.records,
                run_id=job.run_id,
                identity_index=self.identity_index,
                logging_compromised=recorder.write_failed,
            )
            return DiscoveryRunResult(
                graph_version=DISCOVERY_GRAPH_VERSION,
                run_id=job.run_id,
                job_key=job.job_key,
                dry_run=job.dry_run,
                status=status,
                validation_passed=False,
                validation_failures=report.failures,
                candidates=(),
                actions=recorder.records,
                summary=report.summary,
                normalized_digest=report.normalized_digest,
                usage=UsageCounters(),
                shortfalls={s: job.target_per_subject for s in job.target_subjects},
                risk_flags=("RUN_WALL_TIMEOUT",),
                export_receipt=None,
            )
        finally:
            if temp_dir_ctx is not None:
                temp_dir_ctx.cleanup()
            if self.trace_sink is not None:
                record = TraceRecord(
                    request_id=request_id,
                    graph_version=DISCOVERY_GRAPH_VERSION,
                    status=status,
                    duration_ms=(monotonic() - started) * 1000,
                )
                try:
                    await asyncio.wait_for(self.trace_sink.record(record), timeout=0.25)
                except Exception:
                    logger.warning("discovery_trace_unavailable")
