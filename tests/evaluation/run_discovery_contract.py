"""Offline discovery research-contract evaluation harness (CD-01).

Runs frozen calibration + holdout fixtures twice with network sockets disabled to verify
deterministic rubric/gate/identity/action enforcement. Not an independent human factual-accuracy
benchmark and performs zero external API or database calls.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import socket
import sys
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
from unittest.mock import patch

from polymatik_agent.discovery import (
    POLICY_VERSION,
    RUBRIC_VERSION,
    CatalogIdentityIndex,
    DiscoveryCandidate,
    RightsAssessment,
    RubricScores,
    SourceActionRecord,
    SourceActionRecorder,
    evaluate_candidate_gates,
    export_run_package,
    validate_safe_public_url,
)
from pydantic import ValidationError

ROOT = Path(__file__).resolve().parents[2]
DATASET = Path(__file__).with_name("discovery-fixtures.json")

_SCHEMA_MODELS = {
    "RightsAssessment": RightsAssessment,
    "RubricScores": RubricScores,
    "SourceActionRecord": SourceActionRecord,
}


def _run_fixture_pass(dataset: dict, index: CatalogIdentityIndex, work_dir: Path) -> dict:
    recorder = SourceActionRecorder(
        work_dir / "source_actions.jsonl",
        run_id="eval-cd01-v1",
        id_prefix="EVAL",
    )
    recorder.preflight()

    fixed_ts = datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)
    outcomes = []
    valid_candidates: list[DiscoveryCandidate] = []
    action_map: dict[str, SourceActionRecord] = {}

    for case in dataset["cases"]:
        started = perf_counter()
        mode = case["mode"]
        passed = False
        detail = ""

        if mode == "gate_check":
            cand = DiscoveryCandidate.model_validate_json(json.dumps(case["candidate"]))
            if not case.get("omit_action_from_ledger", False):
                for aid in cand.verification.evidence_action_ids:
                    if aid not in action_map:
                        act = recorder.record(
                            action_id=aid,
                            candidate_id=cand.candidate_id,
                            provider="fixture",
                            action_type="source.inspect",
                            sanitized_target=cand.source_identity.canonical_url,
                            inspected_section="Fixture sampled section",
                            observation=cand.verification.verification_evidence[:200],
                            outcome="blocked" if cand.verification.status == "blocked" else "ok",
                            limitations=cand.verification.access_limitations[:200],
                            attempted_at_utc=fixed_ts,
                            recorded_at_utc=fixed_ts,
                            duration_ms=10.0,
                        )
                        action_map[aid] = act

            failures = evaluate_candidate_gates(cand, action_map)
            codes = sorted({f.code for f in failures})
            if case["expect_pass"]:
                passed = len(failures) == 0
                detail = f"unexpected_failures={codes}" if not passed else "ok"
                if passed:
                    valid_candidates.append(cand)
            else:
                expected = set(case["expected_error_codes"])
                passed = expected.issubset(set(codes))
                detail = f"observed_codes={codes}"

        elif mode == "identity_check":
            inp = case["input"]
            res = index.check(
                proposed_id=inp["proposed_id"],
                canonical_url=inp["canonical_url"],
                title=inp["title"],
                doi=inp.get("doi"),
                isbn=inp.get("isbn"),
            )
            passed = (
                res.status == case["expect_status"]
                and res.matched_id == case["expect_matched_id"]
                and res.is_held == case["expect_is_held"]
            )
            detail = (
                f"status={res.status} matched={res.matched_id} "
                f"by={res.matched_by} held={res.is_held}"
            )

        elif mode == "schema_rejection":
            model_cls = _SCHEMA_MODELS[case["target_model"]]
            try:
                model_cls.model_validate_json(json.dumps(case["payload"]))
            except ValidationError as exc:
                passed = case["expect_error_substring"] in str(exc)
                detail = "rejected_as_expected" if passed else f"wrong_error={exc}"
            else:
                passed = False
                detail = "unexpected_accept"

        elif mode == "url_rejection":
            try:
                validate_safe_public_url(case["url"])
            except ValueError as exc:
                passed = case["expect_error_substring"] in str(exc)
                detail = f"rejected:{exc}"
            else:
                passed = False
                detail = "unexpected_accept"

        outcomes.append(
            {
                "id": case["id"],
                "split": case["split"],
                "provenance": case["provenance"],
                "mode": mode,
                "passed": passed,
                "detail": detail,
                "latency_ms": round((perf_counter() - started) * 1000, 3),
            }
        )

    ledger_check = recorder.verify_ledger()
    valid_action_ids = {
        aid for cand in valid_candidates for aid in cand.verification.evidence_action_ids
    }
    valid_actions = [a for a in recorder.records if a.action_id in valid_action_ids]
    receipt = export_run_package(
        work_dir / "export",
        run_id="eval-cd01-v1",
        candidates=valid_candidates,
        actions=valid_actions,
        identity_index=index,
    )
    return {
        "outcomes": outcomes,
        "ledger_check": {
            "valid": ledger_check.valid,
            "record_count": ledger_check.record_count,
            "distinct_candidates": ledger_check.distinct_candidates,
        },
        "export_summary": receipt.summary.model_dump(mode="json"),
        "normalized_digest": receipt.normalized_digest,
        "artifact_hashes": receipt.artifact_hashes,
    }


def evaluate() -> dict:
    dataset = json.loads(DATASET.read_text(encoding="utf-8"))
    index = CatalogIdentityIndex.from_repo_files(ROOT)

    def deny_network(*args, **kwargs):
        raise AssertionError("network forbidden during offline discovery contract evaluation")

    base_cache = ROOT / ".cache"
    base_cache.mkdir(parents=True, exist_ok=True)
    with patch.object(socket.socket, "connect", deny_network):
        with TemporaryDirectory(prefix="cd01-eval-", dir=base_cache) as tmp:
            root_tmp = Path(tmp)
            pass_1 = _run_fixture_pass(dataset, index, root_tmp / "pass_1")
            pass_2 = _run_fixture_pass(dataset, index, root_tmp / "pass_2")

    outcomes = pass_1["outcomes"]
    repeat_digest_match = pass_1["normalized_digest"] == pass_2["normalized_digest"]
    repeat_artifact_match = pass_1["artifact_hashes"] == pass_2["artifact_hashes"]
    calibration = [o for o in outcomes if o["split"] == "calibration"]
    holdout = [o for o in outcomes if o["split"] == "holdout"]
    all_passed = (
        all(o["passed"] for o in outcomes)
        and pass_1["ledger_check"]["valid"]
        and repeat_digest_match
        and repeat_artifact_match
    )

    return {
        "evaluation_version": "discovery-contract-eval-v1",
        "dataset_version": dataset["version"],
        "policy_version": POLICY_VERSION,
        "rubric_version": RUBRIC_VERSION,
        "model_name": "none-offline-deterministic",
        "sample_count": len(outcomes),
        "metrics": {
            "cases_passed": sum(o["passed"] for o in outcomes),
            "calibration_passed": sum(o["passed"] for o in calibration),
            "calibration_total": len(calibration),
            "holdout_passed": sum(o["passed"] for o in holdout),
            "holdout_total": len(holdout),
            "ledger_valid": pass_1["ledger_check"]["valid"],
            "repeat_run_digest_identical": repeat_digest_match,
            "repeat_run_artifacts_identical": repeat_artifact_match,
        },
        "catalog_identity_baseline": {
            "canonical_count": index.canonical_count,
            "held_count": index.held_count,
        },
        "export_counts": pass_1["export_summary"]["counts"],
        "normalized_digest": pass_1["normalized_digest"],
        "cost": {"external_model_calls": 0, "tool_calls": 0, "paid_usage": 0},
        "limits": (
            "Offline deterministic contract/gate verification only. Historical capstone rows are "
            "agent-provisional patterns, not independent human factual-accuracy ground truth."
        ),
        "python": sys.version.split()[0],
        "created_at": datetime.now(UTC).isoformat(),
        "dataset_sha256": hashlib.sha256(DATASET.read_bytes()).hexdigest(),
        "evaluation_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "failure_samples": [o["id"] for o in outcomes if not o["passed"]],
        "decision": "pass" if all_passed else "fail",
        "outcomes": outcomes,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = evaluate()
    text = json.dumps(result, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(text, encoding="utf-8")
        m = result["metrics"]
        print(
            f"Offline discovery contract: {m['cases_passed']}/{result['sample_count']} cases "
            f"(calibration {m['calibration_passed']}/{m['calibration_total']}, "
            f"holdout {m['holdout_passed']}/{m['holdout_total']}); "
            f"2-run digest match: {m['repeat_run_digest_identical']}; external calls: 0"
        )
    else:
        print(text)
    raise SystemExit(0 if result["decision"] == "pass" else 1)


if __name__ == "__main__":
    main()
