"""Explicit loopback research runtime; package or restricted PostgreSQL reads.

No migration, import, source fetch or hosted service is started implicitly.
"""

import argparse
import asyncio
import logging
import os
from pathlib import Path

import uvicorn

from polymatik_agent.app import create_app
from polymatik_agent.evidence_cli import validate_package
from polymatik_agent.evidence_gateway import delegation_verifier
from polymatik_agent.evidence_service import EvidenceReader, EvidenceSnapshot


class PackageRepository:
    def __init__(self, manifest: Path):
        self.manifest = manifest.resolve(strict=True)
        validate_package(self.manifest)

    async def snapshot(self, resource_id: str):
        # Reload policy/artifacts each time: withdrawal or a checksum change fails
        # closed without serving a previous cached corpus. Read work is bounded by
        # the package limits; cancellation doesn't interrupt an OS file read.
        index, current = await asyncio.to_thread(validate_package, self.manifest)
        # Catalog existence/publication is independently checked by the gateway.
        # This local package is not an authoritative catalog inventory.
        return EvidenceSnapshot(resource_id, index, current)


def configured_app(manifest: Path, secret: str):
    return create_app(
        verify_bearer=delegation_verifier(secret),
        evidence_reader=EvidenceReader(PackageRepository(manifest)),
    )


def postgres_app(dsn: str, secret: str):
    from polymatik_agent.evidence_postgres import PostgresRepository, postgres_connection

    repository = PostgresRepository(postgres_connection(dsn))
    return create_app(
        verify_bearer=delegation_verifier(secret),
        evidence_reader=EvidenceReader(
            repository, timeout_seconds=3.0, candidate_lookup=repository.retrieve
        ),
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    storage = parser.add_mutually_exclusive_group(required=True)
    storage.add_argument("--manifest", type=Path)
    storage.add_argument("--postgres", action="store_true")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("Invalid port")
    try:
        secret = os.environ.get("EVIDENCE_GATEWAY_SECRET", "")
        app = (
            postgres_app(os.environ.get("EVIDENCE_DATABASE_URL", ""), secret)
            if args.postgres
            else configured_app(args.manifest, secret)
        )
    except (ValueError, OSError):
        parser.exit(
            1, "Evidence startup failed: check private configuration and reviewed storage.\n"
        )
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    if args.postgres and os.name == "nt":
        # Psycopg async libpq requires a selector event loop on Windows.
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    uvicorn.run(
        app, host="127.0.0.1", port=args.port, loop="asyncio", log_config=None, access_log=False
    )


if __name__ == "__main__":
    main()
