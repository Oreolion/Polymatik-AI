"""Offline dry-run-by-default CLI for the CD-02 LangGraph discovery workflow."""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path

from polymatik_agent.discovery.identity import CatalogIdentityIndex
from polymatik_agent.discovery.models import CATALOG_SUBJECTS
from polymatik_agent.discovery.providers import (
    OFFLINE_ALLOWED_PROVIDERS,
    DiscoveryBudget,
    DiscoveryJobSpec,
    build_default_fixture_scenario,
)
from polymatik_agent.discovery.runner import DiscoveryGraphRunner

REPO_ROOT = Path(__file__).resolve().parents[5]


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Run the bounded offline LangGraph discovery workflow (dry-run default; "
            "no live providers, SQL writes, or automatic catalog publication)."
        )
    )
    parser.add_argument("--run-id", default="cli-discovery-001")
    parser.add_argument("--job-key", default="global-cli-offline-fixture")
    parser.add_argument("--provider", default="fixture")
    parser.add_argument(
        "--subjects",
        default="Mathematics,Physics",
        help="Comma-separated catalog subjects from the 15-subject v2 taxonomy.",
    )
    parser.add_argument("--target-per-subject", type=int, default=1)
    parser.add_argument("--max-queries", type=int, default=6)
    parser.add_argument("--max-inspections", type=int, default=15)
    parser.add_argument("--max-evaluations", type=int, default=10)
    parser.add_argument(
        "--dry-run",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Validate in-memory without writing staging package files (default: --dry-run).",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for file-only review package export when --no-dry-run is passed.",
    )
    return parser


def cli_main(argv: Sequence[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    if args.provider not in OFFLINE_ALLOWED_PROVIDERS:
        print(
            json.dumps(
                {
                    "error": "PROVIDER_NOT_ALLOWED",
                    "message": "CD-02 CLI supports offline 'fixture' provider only.",
                }
            ),
            file=sys.stderr,
        )
        return 2

    subjects = tuple(s.strip() for s in args.subjects.split(",") if s.strip())
    if not subjects or any(s not in CATALOG_SUBJECTS for s in subjects):
        print(
            json.dumps(
                {
                    "error": "INVALID_SUBJECTS",
                    "message": "All subjects must belong to the 15-subject catalog taxonomy.",
                }
            ),
            file=sys.stderr,
        )
        return 2

    if not args.dry_run and args.output_dir is None:
        print(
            json.dumps(
                {
                    "error": "OUTPUT_DIR_REQUIRED",
                    "message": "Pass --output-dir when using --no-dry-run.",
                }
            ),
            file=sys.stderr,
        )
        return 2

    search, inspector, corroborator, evaluator = build_default_fixture_scenario()
    index = (
        CatalogIdentityIndex.from_repo_files(REPO_ROOT)
        if (REPO_ROOT / "assets" / "catalog_staging.json").is_file()
        else CatalogIdentityIndex.empty()
    )
    budget = DiscoveryBudget(
        max_search_queries=args.max_queries,
        max_original_inspections=args.max_inspections,
        max_candidate_evaluations=args.max_evaluations,
    )
    job = DiscoveryJobSpec(
        job_key=args.job_key,
        run_id=args.run_id,
        scope="global",
        target_subjects=subjects,
        target_per_subject=args.target_per_subject,
        enabled_providers=(args.provider,),
        budget=budget,
        dry_run=args.dry_run,
    )
    fixed_clock = lambda: datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)  # noqa: E731
    runner = DiscoveryGraphRunner(
        search=search,
        inspector=inspector,
        corroborator=corroborator,
        evaluator=evaluator,
        identity_index=index,
        clock=fixed_clock,
    )
    result = asyncio.run(runner.run(job, output_dir=args.output_dir))
    payload = {
        "graph_version": result.graph_version,
        "run_id": result.run_id,
        "job_key": result.job_key,
        "dry_run": result.dry_run,
        "status": result.status,
        "validation_passed": result.validation_passed,
        "exported": result.export_receipt is not None,
        "counts": result.summary.counts.model_dump(mode="json"),
        "shortfalls": result.shortfalls,
        "risk_flags": list(result.risk_flags),
        "usage": result.usage.model_dump(mode="json"),
        "normalized_digest": result.normalized_digest,
        "artifact_hashes": (
            result.export_receipt.artifact_hashes if result.export_receipt is not None else {}
        ),
    }
    print(json.dumps(payload, indent=2, sort_keys=True))
    return 0 if result.status in {"completed", "partial", "budget_exhausted"} else 1


if __name__ == "__main__":
    raise SystemExit(cli_main())
