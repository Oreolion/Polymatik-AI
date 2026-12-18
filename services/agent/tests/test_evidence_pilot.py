"""TDD tests for the rights-cleared evidence pilot planner & package validator (M2-02/M2-03)."""

import hashlib
import json
from pathlib import Path

import pytest
from polymatik_agent.evidence_pilot import (
    PilotCandidate,
    build_pilot_package,
    inspect_pilot_package,
)


def _write_text(path: Path, text: str) -> str:
    raw = text.encode("utf-8")
    path.write_bytes(raw)
    return hashlib.sha256(raw).hexdigest()


def test_build_and_inspect_pilot_package_produces_deterministic_plan_and_citations(tmp_path: Path):
    text = (
        "Electric potential energy depends on the position of a test charge.\n"
        "Because the electrostatic force is conservative, work depends only on endpoints.\n"
    )
    artifact = tmp_path / "openstax-phys-7-1.txt"
    sha = _write_text(artifact, text)

    candidate = PilotCandidate(
        source_id="openstax-phys-7-1",
        resource_id="physics-potential",
        title="Electric Potential Energy",
        author="OpenStax University Physics Volume 2",
        canonical_uri="https://openstax.org/books/university-physics-volume-2/pages/7-1-electric-potential-energy",
        version="v1",
        artifact_filename="openstax-phys-7-1.txt",
        sha256=sha,
        rights_status="approved",
        rights_mode="excerpt",
        rights_reference="CC BY 4.0 OpenStax",
        license_label="CC BY 4.0",
        license_url="https://creativecommons.org/licenses/by/4.0/",
        attribution_notice="OpenStax University Physics Volume 2, CC BY 4.0.",
        changes_notice="Verbatim short excerpt.",
        reviewed_by="owner",
        reviewed_on="2026-12-18",
        max_index_chars=10000,
        max_quote_chars=1000,
    )

    manifest_path = tmp_path / "manifest.json"
    built = build_pilot_package(manifest_path, [candidate])
    assert built["sources"] == 1
    assert built["approved_sources"] == 1
    assert built["writes"] == 0
    assert built["published"] is False

    report = inspect_pilot_package(
        manifest_path,
        sample_queries={"physics-potential": "conservative electrostatic force"},
    )
    assert report["ready_for_staging"] is True
    assert report["plan"]["sources"] == 1
    assert report["plan"]["passages"] >= 1
    assert report["sample_checks"]["physics-potential"]["status"] == "evidence"
    assert report["sample_checks"]["physics-potential"]["citation_count"] >= 1

    # Re-running produces identical deterministic storage plan SHA-256.
    report2 = inspect_pilot_package(manifest_path)
    assert report2["plan"]["sha256"] == report["plan"]["sha256"]


def test_pilot_package_refuses_staging_when_rights_are_pending_or_checksum_mismatches(
    tmp_path: Path,
):
    artifact = tmp_path / "pending.txt"
    sha = _write_text(artifact, "Pending rights review sample text.\n")
    pending = PilotCandidate(
        source_id="openstax-pending",
        resource_id="chemistry-equilibrium",
        title="Chemical Equilibria",
        author="OpenStax Chemistry 2e",
        canonical_uri="https://openstax.org/books/chemistry-2e/pages/13-1-chemical-equilibria",
        version="v1",
        artifact_filename="pending.txt",
        sha256=sha,
        rights_status="pending",
        rights_mode="excerpt",
        rights_reference="Pending owner check",
        license_label="CC BY 4.0",
        license_url="https://creativecommons.org/licenses/by/4.0/",
        attribution_notice="OpenStax Chemistry 2e.",
        changes_notice="Verbatim excerpt.",
        reviewed_by="unreviewed",
        reviewed_on="2026-12-18",
        max_index_chars=10000,
        max_quote_chars=1000,
    )
    manifest_path = tmp_path / "manifest.json"
    build_pilot_package(manifest_path, [pending])
    report = inspect_pilot_package(manifest_path)
    assert report["ready_for_staging"] is False
    assert report["plan"]["sources"] == 0

    # Tampering with artifact bytes after manifest generation fails closed.
    approved_manifest = tmp_path / "approved.json"
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    data["sources"][0]["rights"]["status"] = "approved"
    data["artifacts"] = [{"source_id": "openstax-pending", "path": "pending.txt"}]
    approved_manifest.write_text(json.dumps(data), encoding="utf-8")
    artifact.write_text("Tampered content.\n", encoding="utf-8")
    with pytest.raises(ValueError):
        inspect_pilot_package(approved_manifest)
