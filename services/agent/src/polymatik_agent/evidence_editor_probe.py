"""Fixed-child, invented-data Python editor probe. Always rolls back; no apply mode.

Invoked by scripts/evidence-editor-rehearsal.mjs after remote branch verification.
Credentials arrive over stdin, never argv, disk, logs or a command-line flag.
"""

import asyncio
import hashlib
import json
import sys
from datetime import date
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit
from uuid import uuid4

from polymatik_agent.evidence import EvidenceIndex, Rights, Source, ingest
from polymatik_agent.evidence_editor import EvidenceEditor
from polymatik_agent.evidence_postgres import storage_plan
from polymatik_agent.evidence_tls import connection_reason, evidence_tls_options
from polymatik_agent.json_input import strict_json

FILES = (
    "0001_product_catalog.sql",
    "0002_subject_interests.sql",
    "0003_catalog_expansion.sql",
    "0004_subject_taxonomy.sql",
    "0005_feed_persistence.sql",
    "0006_subject_capacity.sql",
    "0007_evidence_storage.sql",
    "0008_evidence_query_policy.sql",
)
PHASE = "input"


def validate_probe_input(payload):
    if type(payload) is not dict or set(payload) != {"connection", "migrations"}:
        raise ValueError("EVIDENCE_EDITOR_INPUT")
    target = urlsplit(payload["connection"])
    options = parse_qs(target.query, strict_parsing=True)
    if (
        target.scheme not in {"postgres", "postgresql"}
        or target.hostname != "ep-muddy-brook-za10nkn1.c-2.eu-west-2.aws.neon.tech"
        or unquote(target.username or "") != "neondb_owner"
        or not target.password
        or target.path != "/neondb"
        or target.port not in (None, 5432)
        or target.fragment
        or set(options) - {"sslmode", "channel_binding"}
        or options.get("sslmode") != ["verify-full"]
        or ("channel_binding" in options and options["channel_binding"] != ["require"])
    ):
        raise ValueError("EVIDENCE_EDITOR_TARGET")
    registry = []
    root = Path(__file__).resolve().parents[4]
    for number, filename in enumerate(FILES, 1):
        raw = (root / "db" / "migrations" / filename).read_bytes()
        registry.append({"version": f"{number:04d}", "checksum": hashlib.sha256(raw).hexdigest()})
    if payload["migrations"] != registry:
        raise ValueError("EVIDENCE_EDITOR_CHECKSUM")
    return registry, root


def synthetic_package(prefix, *suffixes, version="fixture-v1", text="Copper editor fixture."):
    documents = []
    for suffix in suffixes:
        identity = prefix + "-" + suffix
        raw = text.encode()
        source = Source(
            source_id=identity,
            resource_id="atoms",
            title="Invented editor fixture",
            author="Polymatik test fixture",
            canonical_uri="https://example.invalid/" + identity,
            version=version,
            sha256=hashlib.sha256(raw).hexdigest(),
            visibility="public",
            rights=Rights(
                status="approved",
                mode="full_text",
                reference="Invented test text only",
                license_label="Synthetic fixture only",
                reviewed_by="fixture-author",
                reviewed_on=date(2026, 12, 1),
                max_index_chars=10000,
                max_quote_chars=120,
                attribution_notice="Invented Polymatik fixture; not a product source.",
                changes_notice="Original synthetic text.",
            ),
        )
        documents.append(ingest(source, raw))
    return EvidenceIndex(tuple(documents))


async def expected_failure(operation):
    try:
        await operation
    except ValueError:
        return
    raise ValueError("EVIDENCE_EDITOR_EXPECTED_DENIAL")


async def reader_count(connection):
    await connection.execute("SET LOCAL ROLE polymatik_evidence_reader")
    try:
        await connection.execute("SELECT set_config('polymatik.evidence_query','',true)")
        row = await (
            await connection.execute("SELECT count(*) AS count FROM polymatik.evidence_sources")
        ).fetchone()
        return row["count"]
    finally:
        await connection.execute("RESET ROLE")


async def workflow(connection):
    global PHASE
    PHASE = "stage"
    editor = EvidenceEditor(connection)
    prefix = "edit-" + uuid4().hex
    index = synthetic_package(prefix, "z-one", "z-two")
    digest = storage_plan(index)["sha256"]
    expected = {d.source.source_id: None for d in index.documents}
    await expected_failure(editor.stage(index, "0" * 64))
    assert (await editor.stage(index, digest))["staged_versions"] == 2
    assert (await editor.stage(index, digest))["staged_versions"] == 0
    assert await reader_count(connection) == 0
    conflict = synthetic_package(prefix, "a-new", "z-one", text="Conflicting fixture bytes.")
    await expected_failure(editor.stage(conflict, storage_plan(conflict)["sha256"]))
    count = await (
        await connection.execute("SELECT count(*) AS count FROM polymatik.evidence_sources")
    ).fetchone()
    assert count["count"] == 2  # The earlier new source in the failed package rolled back.
    PHASE = "activate"
    await expected_failure(editor.activate(index, digest, {}))
    assert (await editor.activate(index, digest, expected))["activated"] == 2
    assert (await editor.activate(index, digest, expected))["activated"] == 0
    assert await reader_count(connection) == 2
    # Late SQL-trigger denial must roll back earlier pointer changes in the batch.
    # Eight passes package planning; existing two
    # active rows force a late SQL cap failure after some pointer updates.
    excess = synthetic_package(prefix, *("cap-" + str(i) for i in range(8)))
    excess_digest = storage_plan(excess)["sha256"]
    await editor.stage(excess, excess_digest)
    try:
        await editor.activate(
            excess, excess_digest, {d.source.source_id: None for d in excess.documents}
        )
    except Exception as error:
        if (
            getattr(error, "sqlstate", None) != "P0001"
            or str(error).splitlines()[0] != "Evidence resource source budget exceeded"
        ):
            raise
    else:
        raise ValueError("EVIDENCE_EDITOR_CAP_DENIAL")
    assert await reader_count(connection) == 2
    PHASE = "replace"
    replacement = synthetic_package(
        prefix, "z-one", version="fixture-v2", text="New copper fixture."
    )
    replacement_digest = storage_plan(replacement)["sha256"]
    identity = replacement.documents[0].source.source_id
    await editor.stage(replacement, replacement_digest)
    await expected_failure(editor.activate(replacement, replacement_digest, {identity: None}))
    await editor.activate(replacement, replacement_digest, {identity: "fixture-v1"})
    await expected_failure(editor.activate(index, digest, expected))
    PHASE = "withdraw"
    await expected_failure(editor.withdraw(index, digest))
    assert (await editor.withdraw(replacement, replacement_digest))["withdrawn"] == 1
    assert (await editor.withdraw(replacement, replacement_digest))["withdrawn"] == 0
    await expected_failure(editor.stage(replacement, replacement_digest))
    await expected_failure(
        editor.activate(replacement, replacement_digest, {identity: "fixture-v2"})
    )
    assert await reader_count(connection) == 1


async def probe(payload):
    global PHASE
    PHASE = "validation"
    registry, root = validate_probe_input(payload)

    PHASE = "connection"
    with evidence_tls_options() as tls:
        return await connected_probe(payload, registry, root, tls)


async def connected_probe(payload, registry, root, tls):
    global PHASE
    from psycopg import AsyncConnection
    from psycopg.rows import dict_row

    async with (
        asyncio.timeout(100),
        await AsyncConnection.connect(
            payload["connection"],
            autocommit=True,
            row_factory=dict_row,
            connect_timeout=10,
            prepare_threshold=None,
            **tls,
        ) as connection,
    ):
        PHASE = "schema"
        before = await inventory(connection)
        async with connection.transaction(force_rollback=True):
            await connection.execute("SET LOCAL statement_timeout='15s'")
            await connection.execute("SET LOCAL lock_timeout='5s'")
            await connection.execute(
                "SELECT pg_advisory_xact_lock(hashtext('polymatik.catalog.migrations'))"
            )
            identity = await (
                await connection.execute(
                    "SELECT current_user AS role,current_database() AS database"
                )
            ).fetchone()
            if identity != {"role": "neondb_owner", "database": "neondb"}:
                raise ValueError("EVIDENCE_EDITOR_IDENTITY")
            ledger = await (
                await connection.execute(
                    "SELECT version,checksum FROM polymatik.schema_migrations ORDER BY version"
                )
            ).fetchall()
            if len(ledger) not in (6, 7, 8) or ledger != registry[: len(ledger)]:
                raise ValueError("EVIDENCE_EDITOR_LEDGER")
            if len(ledger) == 6:
                exists = await (
                    await connection.execute(
                        "SELECT 1 FROM pg_roles WHERE rolname='polymatik_evidence_reader'"
                    )
                ).fetchall()
                if exists:
                    raise ValueError("EVIDENCE_EDITOR_UNEXPECTED_ROLE")
            for filename in FILES[len(ledger) :]:
                await connection.execute((root / "db" / "migrations" / filename).read_text("utf-8"))
            await connection.execute("SET CONSTRAINTS ALL IMMEDIATE")
            reader = await (
                await connection.execute("""
SELECT NOT (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole
 OR rolreplication OR rolinherit) AND NOT EXISTS(
 SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid) AS safe
FROM pg_roles r WHERE rolname='polymatik_evidence_reader'
""")
            ).fetchone()
            if not reader or reader["safe"] is not True:
                raise ValueError("EVIDENCE_EDITOR_READER_ROLE")
            for table in ("evidence_sources", "evidence_versions", "evidence_passages"):
                # Fixed code-owned identifiers; never supplied by input.
                if await (
                    await connection.execute("SELECT 1 FROM polymatik." + table + " LIMIT 1")
                ).fetchall():
                    raise ValueError("EVIDENCE_EDITOR_NONEMPTY")
            await connection.execute(
                "GRANT polymatik_evidence_reader TO neondb_owner WITH INHERIT FALSE, SET TRUE"
            )
            await workflow(connection)
        PHASE = "preservation"
        if connection.info.transaction_status != 0:
            raise ValueError("EVIDENCE_EDITOR_ROLLBACK")
        if await inventory(connection) != before:
            raise ValueError("EVIDENCE_EDITOR_PRESERVATION")
    return {"editor_verified": True, "fixtures_rolled_back": True, "migration_committed": False}


async def inventory(connection):
    result = []
    for table in ("evidence_sources", "evidence_versions", "evidence_passages"):
        exists = await (
            await connection.execute(
                "SELECT to_regclass(%s) IS NOT NULL AS present", ("polymatik." + table,)
            )
        ).fetchone()
        if exists["present"]:
            count = await (
                await connection.execute("SELECT count(*) AS count FROM polymatik." + table)
            ).fetchone()
            if count["count"] != 0:
                raise ValueError("EVIDENCE_EDITOR_NONEMPTY")
            result.append(0)
        else:
            result.append(None)
    return result


def main():
    try:
        raw = sys.stdin.buffer.read(65537)
        if len(raw) > 65536:
            raise ValueError("EVIDENCE_EDITOR_INPUT")
        payload = strict_json(raw)
        if sys.platform == "win32":
            asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
        result = asyncio.run(probe(payload))
        print(json.dumps(result, sort_keys=True))
        return 0
    except Exception as error:
        # Full driver/validation exceptions may contain credentials, SQL or text.
        safe_phase = (
            PHASE
            if PHASE
            in {
                "input",
                "validation",
                "connection",
                "schema",
                "stage",
                "activate",
                "replace",
                "withdraw",
                "preservation",
            }
            else "input"
        )
        diagnostic = {"code": "EVIDENCE_EDITOR_" + safe_phase.upper() + "_FAILED"}
        if safe_phase == "connection":
            diagnostic.update(connection_reason=connection_reason(error), rollback="not_started")
        print(json.dumps(diagnostic), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
