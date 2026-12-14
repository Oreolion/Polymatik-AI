"""Contemporaneous bounded JSONL source-action recorder with preflight and read-back."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from pydantic import ValidationError

from polymatik_agent.discovery.models import (
    ActionOutcome,
    SourceActionRecord,
)


class ActionLoggingError(RuntimeError):
    """Raised when source-action preflight, write, or read-back verification fails."""


@dataclass(frozen=True)
class LedgerCheckResult:
    valid: bool
    record_count: int
    distinct_candidates: int
    error: str | None = None


class SourceActionRecorder:
    """Append-only bounded JSONL action logger adapted from Run 2's log_action.mjs."""

    def __init__(
        self,
        ledger_path: Path,
        *,
        run_id: str,
        id_prefix: str = "ACT",
    ) -> None:
        self.path = ledger_path
        self.run_id = run_id
        self.id_prefix = id_prefix
        self._sequence = 0
        self._seen_ids: set[str] = set()
        self._records: list[SourceActionRecord] = []
        self._write_failed = False

    @property
    def write_failed(self) -> bool:
        return self._write_failed

    @property
    def records(self) -> tuple[SourceActionRecord, ...]:
        return tuple(self._records)

    def preflight(self) -> None:
        """Verify target directory supports write, read-back, and delete before research begins."""
        self.path.parent.mkdir(parents=True, exist_ok=True)
        probe = self.path.parent / ".discovery-action-preflight.tmp"
        try:
            probe.write_text("preflight", encoding="utf-8")
            if probe.read_text(encoding="utf-8") != "preflight":
                raise ActionLoggingError("PREFLIGHT_READBACK_MISMATCH")
            probe.unlink()
        except OSError as exc:
            self._write_failed = True
            try:
                if probe.exists():
                    probe.unlink()
            except OSError:
                pass
            raise ActionLoggingError("PREFLIGHT_FAILED") from exc

    def record(
        self,
        *,
        candidate_id: str | None,
        provider: str,
        action_type: str,
        sanitized_target: str,
        inspected_section: str,
        observation: str,
        outcome: ActionOutcome,
        limitations: str,
        attempted_at_utc: datetime | None = None,
        recorded_at_utc: datetime | None = None,
        duration_ms: float = 0.0,
        response_sha256: str | None = None,
        provider_request_id: str | None = None,
        retry_attempt: int = 0,
        prior_action_id: str | None = None,
        error_code: str | None = None,
        action_id: str | None = None,
    ) -> SourceActionRecord:
        """Validate, append, and read back a single bounded source-action record."""
        next_seq = self._sequence + 1
        assigned_id = action_id or f"{self.id_prefix}-{next_seq:04d}"
        if assigned_id in self._seen_ids:
            raise ValueError("DUPLICATE_ACTION_ID")

        now = datetime.now(UTC)
        attempted = attempted_at_utc or now
        recorded = recorded_at_utc or now

        entry = SourceActionRecord(
            action_id=assigned_id,
            run_id=self.run_id,
            candidate_id=candidate_id,
            sequence=next_seq,
            provider=provider,
            action_type=action_type,
            sanitized_target=sanitized_target,
            inspected_section=inspected_section,
            observation=observation,
            outcome=outcome,
            limitations=limitations,
            attempted_at_utc=attempted,
            recorded_at_utc=recorded,
            duration_ms=duration_ms,
            response_sha256=response_sha256,
            provider_request_id=provider_request_id,
            retry_attempt=retry_attempt,
            prior_action_id=prior_action_id,
            error_code=error_code,
        )

        serialized = entry.model_dump_json() + "\n"
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with self.path.open("a", encoding="utf-8") as stream:
                stream.write(serialized)
                stream.flush()
            with self.path.open("r", encoding="utf-8") as stream:
                lines = [line for line in stream.read().splitlines() if line.strip()]
            if not lines or json.loads(lines[-1]).get("action_id") != entry.action_id:
                self._write_failed = True
                raise ActionLoggingError("ACTION_READBACK_MISMATCH")
        except OSError as exc:
            self._write_failed = True
            raise ActionLoggingError("ACTION_WRITE_FAILED") from exc

        self._sequence = next_seq
        self._seen_ids.add(entry.action_id)
        self._records.append(entry)
        return entry

    def verify_ledger(self) -> LedgerCheckResult:
        """Read back and validate every saved JSONL line on disk."""
        if not self.path.is_file():
            return LedgerCheckResult(False, 0, 0, "LEDGER_MISSING")
        try:
            raw = self.path.read_text(encoding="utf-8")
        except OSError:
            return LedgerCheckResult(False, 0, 0, "LEDGER_UNREADABLE")
        lines = [line for line in raw.splitlines() if line.strip()]
        if not lines:
            return LedgerCheckResult(False, 0, 0, "LEDGER_EMPTY")

        seen_ids: set[str] = set()
        candidate_ids: set[str] = set()
        expected_seq = 1
        for idx, line in enumerate(lines, start=1):
            try:
                parsed = SourceActionRecord.model_validate_json(line)
            except (ValidationError, ValueError):
                return LedgerCheckResult(False, idx - 1, len(candidate_ids), f"INVALID_LINE:{idx}")
            if parsed.action_id in seen_ids:
                return LedgerCheckResult(False, idx - 1, len(candidate_ids), "DUPLICATE_ACTION_ID")
            if parsed.sequence != expected_seq:
                return LedgerCheckResult(False, idx - 1, len(candidate_ids), "SEQUENCE_GAP")
            seen_ids.add(parsed.action_id)
            if parsed.candidate_id is not None:
                candidate_ids.add(parsed.candidate_id)
            expected_seq += 1

        return LedgerCheckResult(True, len(lines), len(candidate_ids), None)
