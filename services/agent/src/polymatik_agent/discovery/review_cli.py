"""File-only CLI planner for CD-04a editorial review decisions (no apply mode)."""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

from pydantic import ValidationError

from polymatik_agent.discovery.identity import CatalogIdentityIndex
from polymatik_agent.discovery.review import (
    ReviewDecisionRecord,
    build_publication_plan,
    write_publication_plan,
)
from polymatik_agent.json_input import strict_json

REPO_ROOT = Path(__file__).resolve().parents[5]


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Generate a deterministic file-only discovery publication plan from a review "
            "manifest and human review decisions (--plan only; no database writes)."
        )
    )
    parser.add_argument(
        "--plan",
        action="store_true",
        required=True,
        help="File-only plan mode (required; no apply mode exists in CD-04a).",
    )
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--decisions", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=None)
    return parser


def review_cli_main(argv: Sequence[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    try:
        raw_decisions = strict_json(args.decisions.read_bytes())
        if not isinstance(raw_decisions, list):
            raise ValueError("DECISIONS_NOT_LIST")
        decisions = tuple(
            ReviewDecisionRecord.model_validate_json(json.dumps(item)) for item in raw_decisions
        )
        index = (
            CatalogIdentityIndex.from_repo_files(REPO_ROOT)
            if (REPO_ROOT / "assets" / "catalog_staging.json").is_file()
            else CatalogIdentityIndex.empty()
        )
        plan = build_publication_plan(args.manifest, decisions, identity_index=index)
        output_sha = write_publication_plan(plan, args.output) if args.output is not None else None
    except (OSError, ValueError, ValidationError) as exc:
        print(
            json.dumps({"error": "REVIEW_PLAN_FAILED", "detail": type(exc).__name__}),
            file=sys.stderr,
        )
        return 2

    summary = {
        "schema_version": plan.schema_version,
        "manifest_sha256": plan.manifest_sha256,
        "plan_sha256": plan.plan_sha256,
        "ready_for_apply": plan.ready_for_apply,
        "approved_count": len(plan.approved_entries),
        "held_count": len(plan.held_entries),
        "rejected_count": len(plan.rejected_entries),
        "withdrawn_count": len(plan.withdrawn_entries),
        "skipped_existing_count": len(plan.skipped_existing),
        "conflict_count": len(plan.conflicts),
        "conflict_codes": sorted({c.code for c in plan.conflicts}),
        "output_sha256": output_sha,
    }
    print(json.dumps(summary, indent=2, sort_keys=True))
    return 0 if plan.ready_for_apply else 1


if __name__ == "__main__":
    raise SystemExit(review_cli_main())
