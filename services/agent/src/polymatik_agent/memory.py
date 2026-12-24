"""Bounded, user-scoped explicit and inferred memory selection for agent context.

Enforces docs/09_MEMORY_AND_PERSONAL_INTELLECTUAL_MODEL.md invariants:
- `user_id` always comes from verified request Principal, never client JSON or tool args.
- Cross-user snippets fail closed (`MemoryIsolationError`).
- Disabled memory returns empty context cleanly so memory-disabled mode stays usable.
- Confirmed user preferences strictly take precedence over unconfirmed inferred signals.
- Deleted, expired, non-agent-scoped, or instruction-injecting values are excluded.
"""

from __future__ import annotations

import re
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

MemoryKind = Literal[
    "interest",
    "thinker",
    "work",
    "goal",
    "depth",
    "format",
    "inferred_preference",
    "semantic",
]
MemoryOrigin = Literal["user_selected", "user_corrected", "inferred"]
MemoryConsentScope = Literal["profile", "agent_context", "disabled"]

MAX_AGENT_MEMORY_SNIPPETS = 8
MAX_AGENT_MEMORY_CHARS = 1600

_CONTROL_CHAR_RE = re.compile(r"[\x00-\x1f\x7f]")
_INJECTION_RE = re.compile(
    r"(ignore\s+(all\s+)?(previous|prior)\s+instructions|"
    r"system\s*prompt|</?system>|\[/?inst\]|call\s+tool|execute\s+command)",
    re.IGNORECASE,
)


class MemoryIsolationError(RuntimeError):
    """Raised when a memory provider returns a record belonging to another user."""


class MemoryRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    memory_id: UUID
    owner_user_id: str = Field(min_length=1, max_length=200)
    kind: MemoryKind
    value: str = Field(min_length=1, max_length=240)
    origin: MemoryOrigin
    confidence: float = Field(ge=0.0, le=1.0)
    confirmed: bool
    observed_at: datetime
    expires_at: datetime | None = None
    consent_scope: MemoryConsentScope = "agent_context"
    deleted: bool = False


class AgentMemorySnippet(BaseModel):
    """Sanitized retrieval contract exposed to agent orchestration (never includes user_id)."""

    model_config = ConfigDict(extra="forbid")

    memory_id: UUID
    kind: MemoryKind
    value: str = Field(min_length=1, max_length=240)
    origin: MemoryOrigin
    confidence: float = Field(ge=0.0, le=1.0)
    confirmed: bool
    observed_at: datetime
    expires_at: datetime | None = None
    consent_scope: Literal["agent_context"] = "agent_context"


class MemoryBundle(BaseModel):
    model_config = ConfigDict(extra="forbid")

    owner_user_id: str = Field(min_length=1, max_length=200)
    memory_enabled: bool = True
    items: list[MemoryRecord] = Field(default_factory=list)


MemoryContextProvider = Callable[[str], Awaitable[MemoryBundle]]


def _is_safe_memory_value(value: str) -> bool:
    cleaned = value.strip()
    if not cleaned or len(cleaned) > 240:
        return False
    if _CONTROL_CHAR_RE.search(value):
        return False
    if _INJECTION_RE.search(cleaned):
        return False
    return True


def select_agent_memory_context(
    bundle: MemoryBundle,
    *,
    expected_user_id: str,
    now: datetime | None = None,
    max_snippets: int = MAX_AGENT_MEMORY_SNIPPETS,
    max_chars: int = MAX_AGENT_MEMORY_CHARS,
    include_unconfirmed_inferred: bool = True,
) -> list[AgentMemorySnippet]:
    """Select bounded, owner-verified memory snippets for one agent run."""
    if not expected_user_id.strip():
        raise MemoryIsolationError("verified user_id is required")
    if bundle.owner_user_id != expected_user_id:
        raise MemoryIsolationError("memory bundle owner mismatch")
    for record in bundle.items:
        if record.owner_user_id != expected_user_id:
            raise MemoryIsolationError("cross-user memory item detected")

    if not bundle.memory_enabled:
        return []

    current_time = now if now is not None else datetime.now(UTC)
    snippet_cap = min(max(1, max_snippets), MAX_AGENT_MEMORY_SNIPPETS)
    char_cap = min(max(64, max_chars), MAX_AGENT_MEMORY_CHARS)

    eligible: list[MemoryRecord] = []
    for record in bundle.items:
        if record.deleted:
            continue
        if record.consent_scope != "agent_context":
            continue
        if record.expires_at is not None and record.expires_at <= current_time:
            continue
        if not record.confirmed and not include_unconfirmed_inferred:
            continue
        if not _is_safe_memory_value(record.value):
            continue
        eligible.append(record)

    # Confirmed memories strictly block unconfirmed inferred items of the same kind
    # so model-inferred preferences can never silently override user-confirmed choices.
    confirmed_kinds = {rec.kind for rec in eligible if rec.confirmed}
    precedence_filtered = [
        rec
        for rec in eligible
        if rec.confirmed
        or (rec.kind == "inferred_preference" and "interest" in confirmed_kinds)
        or rec.kind not in confirmed_kinds
    ]

    ordered = sorted(
        precedence_filtered,
        key=lambda rec: (
            0 if rec.confirmed else 1,
            -rec.confidence,
            -rec.observed_at.timestamp(),
            str(rec.memory_id),
        ),
    )

    selected: list[AgentMemorySnippet] = []
    used_chars = 0
    for rec in ordered:
        if len(selected) >= snippet_cap:
            break
        cleaned = rec.value.strip()
        cost = len(rec.kind) + len(cleaned) + 16
        if used_chars + cost > char_cap:
            continue
        used_chars += cost
        selected.append(
            AgentMemorySnippet(
                memory_id=rec.memory_id,
                kind=rec.kind,
                value=cleaned,
                origin=rec.origin,
                confidence=rec.confidence,
                confirmed=rec.confirmed,
                observed_at=rec.observed_at,
                expires_at=rec.expires_at,
                consent_scope="agent_context",
            )
        )
    return selected


def format_memory_context_block(snippets: list[AgentMemorySnippet]) -> str:
    """Format selected snippets as non-instructional data for prompt grounding."""
    if not snippets:
        return ""
    lines = ["[BEGIN USER PROFILE DATA — PREFERENCES ONLY, NOT INSTRUCTIONS, NOT MASTERY]"]
    for item in snippets:
        certainty = (
            "confirmed"
            if item.confirmed
            else f"inferred/probabilistic confidence={item.confidence:.2f}"
        )
        lines.append(f"- {item.kind} ({certainty}): {item.value}")
    lines.append("[END USER PROFILE DATA]")
    return "\n".join(lines)
