"""File-only proposal. Never connects, imports or activates evidence text."""

import argparse
import json
import sys
from pathlib import Path

from polymatik_agent.evidence_cli import validate_package
from polymatik_agent.evidence_postgres import storage_plan


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    args = parser.parse_args()
    try:
        index, _ = validate_package(args.manifest)
        print(json.dumps(storage_plan(index), sort_keys=True))
        return 0
    except (ValueError, OSError, RecursionError):
        print("EVIDENCE_STORAGE_PLAN_FAILED. No database connection or writes.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
