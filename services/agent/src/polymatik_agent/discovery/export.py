"""Deterministic file-only review package exporter for offline discovery runs (CD-01)."""

from __future__ import annotations

import csv
import hashlib
import json
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from polymatik_agent.discovery.identity import CatalogIdentityIndex
from polymatik_agent.discovery.models import (
    POLICY_VERSION,
    RUBRIC_VERSION,
    DiscoveryCandidate,
    RunSummary,
    SourceActionRecord,
)
from polymatik_agent.discovery.policy import (
    RunValidationReport,
    is_rejection_csv_row,
    validate_run_package,
)

EVALUATION_CSV_HEADERS: tuple[str, ...] = (
    "candidate_id",
    "proposed_title",
    "canonical_url",
    "source_evidence_url",
    "verification_evidence",
    "verified_title",
    "verified_publisher",
    "author_or_creator",
    "date_checked",
    "language",
    "access_status",
    "access_limitations",
    "observed_format",
    "kind",
    "representation_status",
    "primary_topic",
    "secondary_subjects",
    "topic_assignment_evidence",
    "difficulty",
    "credibility_score",
    "rigor_score",
    "depth_score",
    "learning_score",
    "interdisciplinary_score",
    "currency_score",
    "total_score",
    "score_evidence",
    "interdisciplinary_connection_type",
    "learning_value",
    "corroboration_status",
    "corroboration_evidence",
    "rights_status",
    "rights_link_metadata",
    "rights_cover_display",
    "rights_source_ingestion",
    "rights_model_embedding",
    "rights_evidence_url",
    "rights_limitations",
    "duplicate_status",
    "duplicate_match_id",
    "verification_status",
    "evidence_action_ids",
    "agent_decision",
    "decision_reason",
    "owner_review_status",
)

REJECTION_CSV_HEADERS: tuple[str, ...] = (
    "candidate_id",
    "proposed_title",
    "canonical_url",
    "primary_topic",
    "secondary_subjects",
    "rejection_reason",
    "evidence_url",
    "verification_status",
    "evidence_action_ids",
    "agent_observation",
)


class ExportValidationError(ValueError):
    """Raised when a run package fails hard deterministic gates before export."""

    def __init__(self, report: RunValidationReport) -> None:
        codes = ", ".join(sorted({f.code for f in report.failures}))
        super().__init__(f"EXPORT_VALIDATION_FAILED: {codes}")
        self.report = report


@dataclass(frozen=True)
class ExportReceipt:
    output_dir: Path
    summary: RunSummary
    normalized_digest: str
    artifact_hashes: dict[str, str]


def _format_score_evidence(candidate: DiscoveryCandidate) -> str:
    scores = candidate.evaluation.scores
    if scores is None:
        return f"Unassessed: {candidate.evaluation.unassessed_reason}"
    labels = (
        ("Credibility", scores.credibility, 20, "credibility"),
        ("Rigor", scores.rigor, 20, "rigor"),
        ("Depth", scores.depth, 20, "depth"),
        ("Learning", scores.learning, 15, "learning"),
        ("Interdisciplinary", scores.interdisciplinary, 15, "interdisciplinary"),
        ("Currency", scores.currency, 10, "currency"),
    )
    return "; ".join(
        f"{title} {val}/{cap}: {scores.rationales[key]}" for title, val, cap, key in labels
    )


def _sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def export_run_package(
    output_dir: Path,
    *,
    run_id: str,
    candidates: Sequence[DiscoveryCandidate],
    actions: Sequence[SourceActionRecord],
    identity_index: CatalogIdentityIndex | None = None,
    logging_compromised: bool = False,
) -> ExportReceipt:
    """Validate and export a deterministic file-only discovery review package."""
    report = validate_run_package(
        candidates,
        actions,
        run_id=run_id,
        identity_index=identity_index,
        logging_compromised=logging_compromised,
    )
    if not report.passed:
        raise ExportValidationError(report)

    output_dir.mkdir(parents=True, exist_ok=True)
    ordered = sorted(candidates, key=lambda c: c.candidate_id)

    representable = [
        c
        for c in ordered
        if c.agent_decision == "candidate" and c.representation_status == "catalog_v2_representable"
    ]
    manifest_payload = {
        "schema_version": "discovery-review-manifest-v1",
        "policy_version": POLICY_VERSION,
        "rubric_version": RUBRIC_VERSION,
        "run_id": run_id,
        "disclaimer": (
            "INTERNAL REVIEW MANIFEST ONLY: not a public catalog v2 API payload and not approved "
            "for automatic publication."
        ),
        "candidates": [c.model_dump(mode="json") for c in representable],
    }
    manifest_path = output_dir / "candidate_review_manifest.json"
    manifest_path.write_text(
        json.dumps(manifest_payload, indent=2, sort_keys=True, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    eval_csv_path = output_dir / "resource_evaluations.csv"
    with eval_csv_path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=EVALUATION_CSV_HEADERS)
        writer.writeheader()
        for c in ordered:
            scores = c.evaluation.scores
            writer.writerow(
                {
                    "candidate_id": c.candidate_id,
                    "proposed_title": c.proposed_title,
                    "canonical_url": c.source_identity.canonical_url,
                    "source_evidence_url": c.verification.source_evidence_url or "",
                    "verification_evidence": c.verification.verification_evidence,
                    "verified_title": c.metadata.title,
                    "verified_publisher": c.metadata.publisher,
                    "author_or_creator": c.metadata.author_or_creator or "",
                    "date_checked": c.metadata.date_checked.isoformat(),
                    "language": c.metadata.language,
                    "access_status": c.verification.access_status,
                    "access_limitations": c.verification.access_limitations,
                    "observed_format": c.metadata.observed_format,
                    "kind": c.metadata.kind or "",
                    "representation_status": c.representation_status,
                    "primary_topic": c.metadata.topic,
                    "secondary_subjects": "|".join(c.metadata.secondary_subjects),
                    "topic_assignment_evidence": c.metadata.topic_assignment_evidence,
                    "difficulty": c.metadata.difficulty,
                    "credibility_score": "" if scores is None else str(scores.credibility),
                    "rigor_score": "" if scores is None else str(scores.rigor),
                    "depth_score": "" if scores is None else str(scores.depth),
                    "learning_score": "" if scores is None else str(scores.learning),
                    "interdisciplinary_score": (
                        "" if scores is None else str(scores.interdisciplinary)
                    ),
                    "currency_score": "" if scores is None else str(scores.currency),
                    "total_score": "" if scores is None else str(scores.total),
                    "score_evidence": _format_score_evidence(c),
                    "interdisciplinary_connection_type": (
                        c.evaluation.interdisciplinary_connection_type
                    ),
                    "learning_value": c.metadata.learning_value,
                    "corroboration_status": c.verification.corroboration_status,
                    "corroboration_evidence": c.verification.corroboration_evidence,
                    "rights_status": c.rights.summary_status,
                    "rights_link_metadata": c.rights.link_metadata,
                    "rights_cover_display": c.rights.cover_display,
                    "rights_source_ingestion": c.rights.source_ingestion,
                    "rights_model_embedding": c.rights.model_embedding,
                    "rights_evidence_url": c.rights.evidence_url or "",
                    "rights_limitations": c.rights.limitations,
                    "duplicate_status": c.duplicate_status,
                    "duplicate_match_id": c.duplicate_match_id or "",
                    "verification_status": c.verification.status,
                    "evidence_action_ids": "|".join(c.verification.evidence_action_ids),
                    "agent_decision": c.agent_decision,
                    "decision_reason": c.decision_reason,
                    "owner_review_status": c.owner_review_status,
                }
            )

    rejected_csv_path = output_dir / "rejected_candidates.csv"
    with rejected_csv_path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=REJECTION_CSV_HEADERS)
        writer.writeheader()
        for c in ordered:
            if not is_rejection_csv_row(c):
                continue
            writer.writerow(
                {
                    "candidate_id": c.candidate_id,
                    "proposed_title": c.proposed_title,
                    "canonical_url": c.source_identity.canonical_url,
                    "primary_topic": c.metadata.topic,
                    "secondary_subjects": "|".join(c.metadata.secondary_subjects),
                    "rejection_reason": c.decision_reason,
                    "evidence_url": c.verification.source_evidence_url
                    or c.source_identity.canonical_url,
                    "verification_status": c.verification.status,
                    "evidence_action_ids": "|".join(c.verification.evidence_action_ids),
                    "agent_observation": c.verification.verification_evidence,
                }
            )

    artifact_hashes = {
        "candidate_review_manifest.json": _sha256_file(manifest_path),
        "resource_evaluations.csv": _sha256_file(eval_csv_path),
        "rejected_candidates.csv": _sha256_file(rejected_csv_path),
    }

    summary_payload = {
        "summary": report.summary.model_dump(mode="json"),
        "normalized_digest": report.normalized_digest,
        "artifact_hashes": artifact_hashes,
    }
    summary_path = output_dir / "run_summary.json"
    summary_path.write_text(
        json.dumps(summary_payload, indent=2, sort_keys=True, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    artifact_hashes["run_summary.json"] = _sha256_file(summary_path)

    return ExportReceipt(
        output_dir=output_dir,
        summary=report.summary,
        normalized_digest=report.normalized_digest,
        artifact_hashes=artifact_hashes,
    )
