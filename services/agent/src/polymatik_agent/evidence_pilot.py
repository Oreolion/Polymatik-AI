"""Rights-cleared evidence pilot package builder & offline verifier (M2-02/M2-03).

Builds and validates digest-bound local corpus packages compatible with
`polymatik_agent.evidence_cli.validate_package` and `EvidenceEditor`.
Never fetches arbitrary network pages, never infers rights approval, and
never performs database writes.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import date
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from polymatik_agent.evidence import (
    MAX_TEXT_BYTES,
    MAX_TEXT_CHARS,
    Digest,
    EvidenceIndex,
    Identifier,
    Label,
    canonical_public_uri,
)
from polymatik_agent.evidence_cli import validate_package
from polymatik_agent.evidence_postgres import storage_plan


class PilotCandidate(BaseModel):
    model_config = ConfigDict(strict=True, frozen=True, extra="forbid")

    source_id: Identifier
    resource_id: Identifier
    title: Label
    author: Label
    canonical_uri: Annotated[str, Field(min_length=1, max_length=2000)]
    version: Identifier
    artifact_filename: Annotated[str, Field(min_length=5, max_length=200)]
    sha256: Digest
    rights_status: Literal["pending", "approved", "withdrawn"]
    rights_mode: Literal["metadata_only", "excerpt", "full_text"]
    rights_reference: Annotated[str, Field(min_length=1, max_length=2000)]
    license_label: Label
    license_url: Annotated[str, Field(min_length=1, max_length=2000)] | None = None
    attribution_notice: Annotated[str, Field(min_length=1, max_length=2000)]
    changes_notice: Annotated[str, Field(min_length=1, max_length=1000)]
    reviewed_by: Label
    reviewed_on: str
    max_index_chars: Annotated[int, Field(ge=0, le=MAX_TEXT_CHARS)]
    max_quote_chars: Annotated[int, Field(ge=0, le=1000)]


def build_pilot_package(manifest_path: Path, candidates: list[PilotCandidate]) -> dict:
    """Write a deterministic evidence package manifest for local `.txt` artifacts."""
    root = manifest_path.parent.resolve(strict=True)
    sources = []
    artifacts = []
    approved_count = 0

    for item in sorted(candidates, key=lambda c: c.source_id):
        # Validate canonical URI and ISO review date strictly.
        canonical_uri = canonical_public_uri(item.canonical_uri)
        license_url = canonical_public_uri(item.license_url) if item.license_url else None
        reviewed_date = date.fromisoformat(item.reviewed_on)

        if (
            "/" in item.artifact_filename
            or "\\" in item.artifact_filename
            or not item.artifact_filename.endswith(".txt")
        ):
            raise ValueError("PILOT_ARTIFACT_PATH")
        artifact_path = (root / item.artifact_filename).resolve(strict=True)
        if not artifact_path.is_relative_to(root) or not artifact_path.is_file():
            raise ValueError("PILOT_ARTIFACT_PATH")
        raw = artifact_path.read_bytes()
        if not 1 <= len(raw) <= MAX_TEXT_BYTES:
            raise ValueError("PILOT_ARTIFACT_BUDGET")
        actual_sha = hashlib.sha256(raw).hexdigest()
        if actual_sha != item.sha256:
            raise ValueError("PILOT_ARTIFACT_CHECKSUM")

        sources.append(
            {
                "source_id": item.source_id,
                "resource_id": item.resource_id,
                "title": item.title,
                "author": item.author,
                "canonical_uri": canonical_uri,
                "version": item.version,
                "sha256": item.sha256,
                "visibility": "public",
                "rights": {
                    "status": item.rights_status,
                    "mode": item.rights_mode,
                    "reference": item.rights_reference,
                    "license_label": item.license_label,
                    "license_url": license_url,
                    "attribution_notice": item.attribution_notice,
                    "changes_notice": item.changes_notice,
                    "reviewed_by": item.reviewed_by,
                    "reviewed_on": reviewed_date.isoformat(),
                    "max_index_chars": item.max_index_chars,
                    "max_quote_chars": item.max_quote_chars,
                },
            }
        )
        if item.rights_status == "approved" and item.rights_mode != "metadata_only":
            approved_count += 1
            artifacts.append({"source_id": item.source_id, "path": item.artifact_filename})

    payload = {"sources": sources, "artifacts": artifacts}
    manifest_path.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    return {
        "manifest": str(manifest_path),
        "sources": len(sources),
        "approved_sources": approved_count,
        "published": False,
        "writes": 0,
    }


def inspect_pilot_package(
    manifest_path: Path,
    sample_queries: dict[str, str] | None = None,
) -> dict:
    """Validate a local pilot package, compute its storage plan, and run sample checks."""
    index, registry = validate_package(manifest_path)
    plan = storage_plan(index)
    sample_checks: dict[str, dict] = {}
    for resource_id, query in sorted((sample_queries or {}).items()):
        scoped_docs = tuple(d for d in index.documents if d.source.resource_id == resource_id)
        if not scoped_docs:
            sample_checks[resource_id] = {
                "status": "quotation_unavailable",
                "citation_count": 0,
            }
            continue
        result = EvidenceIndex(scoped_docs).search(query, registry)
        sample_checks[resource_id] = {
            "status": result.status,
            "citation_count": len(result.passages),
        }
    return {
        "protocol_version": "evidence-pilot-plan-v1",
        "ready_for_staging": plan["sources"] > 0,
        "plan": plan,
        "sample_checks": sample_checks,
        "writes": 0,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--plan", type=Path, required=True, help="Path to evidence pilot manifest.json"
    )
    args = parser.parse_args(argv)
    try:
        print(json.dumps(inspect_pilot_package(args.plan), indent=2))
        return 0
    except (ValueError, OSError):
        print(
            "EVIDENCE_PILOT_PLAN_FAILED: verify manifest schema, rights, and artifact checksums.",
            file=sys.stderr,
        )
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
