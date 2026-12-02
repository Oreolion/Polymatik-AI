"""Bounded public-evidence SQL adapter. No connection or driver import at module load.

Runtime factory must provide a restricted login and dict rows. SQL doubles prove
adapter policy only; the migration and restricted-login probes need real Postgres.
"""

import asyncio
import hashlib
import json
import re
from collections.abc import Callable
from dataclasses import asdict

from polymatik_agent.evidence import (
    NORMALIZATION_VERSION,
    Document,
    EvidenceIndex,
    Source,
    SourceRegistry,
    ingest,
    query_terms,
)
from polymatik_agent.evidence_service import EvidenceInput, EvidenceSnapshot
from polymatik_agent.evidence_tls import evidence_tls_options

PG_RETRIEVER_VERSION = "postgres-fts-simple-v1"
MAX_RESOURCE_SOURCES = 8


def search_text(text: str) -> str:
    # Preserve repeated terms for SQL frequency ranking; casefold before the
    # database parser so Unicode casing matches the lexical reference.
    return " ".join(re.findall(r"[^\W_]+", text.casefold()))


def stored_document(document: Document) -> dict:
    checked = ingest(document.source, document.raw)
    if document != checked or not document.source.resource_id:
        raise ValueError("RESOURCE_ASSOCIATION_OR_INTEGRITY")
    return {
        "source_id": document.source.source_id,
        "resource_id": document.source.resource_id,
        "version": document.source.version,
        "source_record": document.source.model_dump(mode="json"),
        "raw_bytes": document.raw,
        "normalized_text": document.text,
        "normalization_version": NORMALIZATION_VERSION,
        "search_text": search_text(document.text),
        "passages": [{**asdict(p), "search_text": search_text(p.text)} for p in document.passages],
    }


def restore_document(row: dict) -> Document:
    source = Source.model_validate_json(json.dumps(row["source_record"]))
    document = ingest(source, bytes(row["raw_bytes"]))
    if stored_document(document) != {**row, "raw_bytes": bytes(row["raw_bytes"])}:
        raise ValueError("STORED_DOCUMENT_INTEGRITY")
    return document


def storage_plan(index: EvidenceIndex) -> dict:
    """File-only plan: prints no source contents, rights notes or credentials."""
    rows = [stored_document(d) for d in index.documents]
    counts: dict[str, int] = {}
    bound = []
    for row in sorted(rows, key=lambda r: r["source_id"]):
        resource = row["resource_id"]
        counts[resource] = counts.get(resource, 0) + 1
        if counts[resource] > MAX_RESOURCE_SOURCES:
            raise ValueError("RESOURCE_SOURCE_BUDGET")
        bound.append({**row, "raw_bytes": row["raw_bytes"].hex()})
    digest = hashlib.sha256(
        json.dumps(bound, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()
    return {
        "sha256": digest,
        "sources": len(rows),
        "passages": sum(len(row["passages"]) for row in rows),
        "resources": len(counts),
        "published": False,
        "writes": 0,
    }


CURRENT_SOURCES = """/* current_sources */
SELECT s.source_id,s.resource_id,v.version,v.source_record,v.raw_bytes,
 v.normalized_text,v.normalization_version,v.search_text,
 (SELECT jsonb_agg(jsonb_build_object('id',p.passage_id,'source_id',p.source_id,
 'version',p.version,'start',p.start_char,'end',p.end_char,
 'line_start',p.line_start,'line_end',p.line_end,'text',p.passage_text,'search_text',p.search_text)
 ORDER BY p.start_char) FROM polymatik.evidence_passages p
 WHERE p.source_id=v.source_id AND p.version=v.version) AS passages
FROM polymatik.evidence_sources s
JOIN polymatik.evidence_versions v ON (v.source_id,v.version)=(s.source_id,s.current_version)
WHERE s.resource_id=%s AND s.state='active' ORDER BY s.source_id LIMIT 9
"""

RANKED_CANDIDATES = """/* ranked_candidates */
WITH q AS (SELECT to_tsquery('simple',%s) AS query)
SELECT p.passage_id FROM polymatik.evidence_passages p
JOIN polymatik.evidence_sources s ON (s.source_id,s.current_version)=(p.source_id,p.version)
CROSS JOIN q WHERE s.resource_id=%s AND s.state='active' AND p.search_vector @@ q.query
ORDER BY ts_rank_cd(p.search_vector,q.query) DESC,p.passage_id LIMIT 100
"""


class PostgresRepository:
    def __init__(self, connection: Callable):
        self.connection = connection
        self.slots = asyncio.Semaphore(4)

    async def snapshot(self, resource_id: str):
        # EvidenceReader must use retrieve for SQL ranking; a silent lexical
        # fallback would disguise a broken configured index.
        raise ValueError("POSTGRES_REQUIRES_CANDIDATE_LOOKUP")

    async def retrieve(self, resource_id: str, query: str) -> EvidenceSnapshot | None:
        request = EvidenceInput(resource_id=resource_id, query=query)
        tsquery = " | ".join(f"'{term}'" for term in sorted(query_terms(request.query)))
        async with asyncio.timeout(3), self.slots, self.connection() as connection:
            await connection.execute("BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY")
            await connection.execute("SET LOCAL statement_timeout='1500ms'")
            await connection.execute("SET LOCAL lock_timeout='1000ms'")
            await connection.execute("SET LOCAL row_security=on")
            await connection.execute("SELECT set_config('polymatik.auth_subject', '', true)")
            await connection.execute(
                "SELECT set_config('polymatik.evidence_query', %s, true)", ("",)
            )
            identity = await (
                await connection.execute("""/* reader_identity */
SELECT current_user='polymatik_evidence_reader' AND r.rolcanlogin
AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolreplication
AND NOT r.rolcreatedb AND NOT r.rolcreaterole
AND NOT EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid)
AND NOT has_schema_privilege(current_user,'polymatik','CREATE')
AND NOT has_database_privilege(current_user,current_database(),'CREATE')
AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='polymatik' AND c.relname IN
 ('users','saved_items','user_interests','feed_batches','feed_batch_items','feed_dismissals')
 AND has_table_privilege(current_user,c.oid,'SELECT,INSERT,UPDATE,DELETE'))
AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='polymatik' AND c.relname IN
 ('evidence_sources','evidence_versions','evidence_passages')
 AND has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE')) AS safe,
EXISTS (SELECT 1 FROM pg_policy p
 WHERE p.polrelid='polymatik.evidence_passages'::regclass
 AND p.polname='evidence_passage_reader' AND p.polcmd='r' AND p.polpermissive
 AND p.polroles=ARRAY[r.oid]
 AND position('polymatik.evidence_query' IN pg_get_expr(p.polqual,p.polrelid))>0) AS query_scoped
FROM pg_roles r WHERE r.rolname=current_user
""")
            ).fetchall()
            if len(identity) != 1 or identity[0].get("safe") is not True:
                raise ValueError("EVIDENCE_READER_ROLE")
            if identity[0].get("query_scoped") is not True:
                raise ValueError("EVIDENCE_SEARCH_POLICY")
            catalog = await (
                await connection.execute(
                    """/* catalog_identity */
SELECT id FROM polymatik.evidence_public_catalog WHERE id=%s
""",
                    (request.resource_id,),
                )
            ).fetchall()
            if not catalog:
                return None
            rows = await (
                await connection.execute(CURRENT_SOURCES, (request.resource_id,))
            ).fetchall()
            if len(rows) > MAX_RESOURCE_SOURCES:
                raise ValueError("RESOURCE_SOURCE_BUDGET")
            index = EvidenceIndex(tuple(restore_document(row) for row in rows))
            current = SourceRegistry(sources=tuple(d.source for d in index.documents))
            if any(s.resource_id != request.resource_id for s in current.sources):
                raise ValueError("RESOURCE_SNAPSHOT_MISMATCH")
            # Policy-level matching permits the GIN predicate without bypassing RLS.
            # This transaction-local value only narrows already-public/current rows.
            await connection.execute(
                "SELECT set_config('polymatik.evidence_query', %s, true)", (tsquery,)
            )
            ranked = await (
                await connection.execute(RANKED_CANDIDATES, (tsquery, request.resource_id))
            ).fetchall()
            candidates = tuple(row["passage_id"] for row in ranked)
            # Restore complete snapshots before byte/passage/current-state checks.
            await connection.execute(
                "SELECT set_config('polymatik.evidence_query', %s, true)", ("",)
            )
            # READ COMMITTED deliberately checks withdrawal/version replacement
            # again after lookup. No cache survives this request.
            after = await (
                await connection.execute(CURRENT_SOURCES, (request.resource_id,))
            ).fetchall()
            final_catalog = await (
                await connection.execute(
                    """/* catalog_identity */
SELECT id FROM polymatik.evidence_public_catalog WHERE id=%s
""",
                    (request.resource_id,),
                )
            ).fetchall()
            if rows != after or final_catalog != catalog:
                raise ValueError("EVIDENCE_CHANGED_DURING_READ")
            await connection.execute("ROLLBACK")
            return EvidenceSnapshot(
                request.resource_id, index, current, candidates, PG_RETRIEVER_VERSION
            )


def postgres_connection(dsn: str):
    """Server-owned Neon URL only; callers cannot provide destinations or options."""
    from contextlib import asynccontextmanager
    from urllib.parse import parse_qs, urlsplit

    target = urlsplit(dsn)
    options = parse_qs(target.query, strict_parsing=True)
    if (
        target.scheme not in {"postgres", "postgresql"}
        or not (target.hostname or "").endswith(".neon.tech")
        or target.username != "polymatik_evidence_reader"
        or not target.password
        or target.path != "/neondb"
        or target.port not in (None, 5432)
        or target.fragment
        or set(options) - {"sslmode", "channel_binding"}
        or options.get("sslmode") != ["verify-full"]
        or ("channel_binding" in options and options["channel_binding"] != ["require"])
    ):
        raise ValueError("EVIDENCE_DATABASE_CONFIGURATION")

    @asynccontextmanager
    async def connect():
        # Driver import remains lazy. Failure is an unavailable service, never
        # an in-memory corpus fallback or a broader product database credential.
        from psycopg import AsyncConnection
        from psycopg.rows import dict_row

        with evidence_tls_options() as tls:
            async with await AsyncConnection.connect(
                dsn, row_factory=dict_row, connect_timeout=3, prepare_threshold=None, **tls
            ) as connection:
                yield connection

    return connect
