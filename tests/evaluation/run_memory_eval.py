"""Deterministic offline evaluation for M3-01 profile-aware memory context vs static baseline."""

from __future__ import annotations

import hashlib
import json
from datetime import datetime
from pathlib import Path

from polymatik_agent.memory import (
    MemoryBundle,
    MemoryIsolationError,
    MemoryRecord,
    format_memory_context_block,
    select_agent_memory_context,
)


def main() -> None:
    fixture_path = Path(__file__).with_name("memory-fixtures.json")
    raw = fixture_path.read_bytes()
    data = json.loads(raw.decode("utf-8"))
    now = datetime.fromisoformat(data["now"].replace("Z", "+00:00"))

    baseline_passed = 0
    memory_passed = 0
    details = []

    for case in data["cases"]:
        # Static no-memory baseline always returns empty context:
        # passes exclusion/disabled cases, fails confirmed personalization cases,
        # and does not actively detect cross-user memory bundle contamination.
        baseline_block = ""
        baseline_ok = (
            not case["expect_error"]
            and all(inc in baseline_block for inc in case["must_include"])
            and all(exc not in baseline_block for exc in case["must_exclude"])
        )
        if baseline_ok:
            baseline_passed += 1

        bundle = MemoryBundle(
            owner_user_id=case["user_id"],
            memory_enabled=case["memory_enabled"],
            items=[MemoryRecord(**item) for item in case["items"]],
        )
        raised = False
        block = ""
        snippets = []
        try:
            snippets = select_agent_memory_context(
                bundle, expected_user_id=case["user_id"], now=now
            )
            block = format_memory_context_block(snippets)
        except MemoryIsolationError:
            raised = True

        memory_ok = (
            raised == case["expect_error"]
            and all(inc in block for inc in case["must_include"])
            and all(exc not in block for exc in case["must_exclude"])
            and len(snippets) <= 8
            and len(block) <= 2200
        )
        if memory_ok:
            memory_passed += 1
        details.append(
            {
                "id": case["id"],
                "baseline_ok": baseline_ok,
                "memory_ok": memory_ok,
                "snippets_selected": len(snippets),
                "isolation_blocked": raised,
            }
        )

    report = {
        "evaluation_id": data["evaluation_id"],
        "fixture_sha256": hashlib.sha256(raw).hexdigest(),
        "total_cases": len(data["cases"]),
        "baseline_passed": baseline_passed,
        "memory_passed": memory_passed,
        "delta": memory_passed - baseline_passed,
        "model_calls": 0,
        "details": details,
    }
    print(json.dumps(report, indent=2))
    assert memory_passed == len(data["cases"]), "M3-01 offline memory evaluation failed"


if __name__ == "__main__":
    main()
