"""Editorial SQL operations; caller owns the transaction. No connection, commit or CLI.

Never mount this operator on an application route or give it runtime credentials.
Only the fixed-child rehearsal calls it until a separate apply scope is reviewed.
"""

import json
import re
from functools import wraps

from polymatik_agent.evidence import EvidenceIndex
from polymatik_agent.evidence_postgres import restore_document, storage_plan, stored_document

DOCUMENT = """/* editorial_document */
SELECT v.source_id,s.resource_id,v.version,v.source_record,v.raw_bytes,v.normalized_text,
 v.normalization_version,v.search_text,
 (SELECT jsonb_agg(jsonb_build_object('id',p.passage_id,'source_id',p.source_id,
 'version',p.version,'start',p.start_char,'end',p.end_char,'line_start',p.line_start,
 'line_end',p.line_end,'text',p.passage_text,'search_text',p.search_text) ORDER BY p.start_char)
 FROM polymatik.evidence_passages p WHERE (p.source_id,p.version)=(v.source_id,v.version))
 AS passages FROM polymatik.evidence_versions v
 JOIN polymatik.evidence_sources s USING(source_id)
 WHERE v.source_id=%s AND v.version=%s
"""


def atomic_operation(method):
    @wraps(method)
    async def atomic(self, *args, **kwargs):
        # Psycopg INTRANS=2. Never open/commit an outer transaction implicitly.
        if self.connection.info.transaction_status != 2:
            raise ValueError("EVIDENCE_EDITOR_TRANSACTION")
        async with self.connection.transaction():
            return await method(self, *args, **kwargs)

    return atomic


class EvidenceEditor:
    def __init__(self, connection):
        self.connection = connection

    async def rows(self, sql, params=()):
        return await (await self.connection.execute(sql, params)).fetchall()

    async def _guard(self, index, digest, *, withdrawing=False):
        # Reconstruct rather than trust a mutated dataclass or caller-provided digest.
        index = EvidenceIndex(index.documents)
        plan = storage_plan(index)
        if not index.documents or plan["sha256"] != digest:
            raise ValueError("EVIDENCE_PACKAGE_DIGEST")
        identity = await self.rows("""/* editorial_identity */
SELECT current_user AS role, current_database() AS database,
 current_setting('transaction_read_only') AS read_only
""")
        if identity != [{"role": "neondb_owner", "database": "neondb", "read_only": "off"}]:
            raise ValueError("EVIDENCE_EDITOR_IDENTITY")
        await self.connection.execute("SET LOCAL statement_timeout='15s'")
        await self.connection.execute("SET LOCAL lock_timeout='5s'")
        await self.connection.execute(
            "SELECT pg_advisory_xact_lock(hashtext('polymatik.evidence.editor'))"
        )
        # Stable lock ordering and catalog visibility precede every write. The same
        # catalog rows also serialize activation by the immutable SQL trigger.
        resources = sorted({d.source.resource_id for d in index.documents})
        catalog = await self.rows(
            (
                "/* editorial_catalog_withdraw */ SELECT id FROM polymatik.content_items "
                "WHERE id=ANY(%s) ORDER BY id FOR UPDATE"
            )
            if withdrawing
            else (
                "/* editorial_catalog */ SELECT id FROM polymatik.content_items "
                "WHERE id=ANY(%s) AND visibility='public' AND quality_status='reviewed' "
                "ORDER BY id FOR UPDATE"
            ),
            (resources,),
        )
        if [r["id"] for r in catalog] != resources:
            raise ValueError("EVIDENCE_EDITOR_CATALOG")
        return plan, tuple(sorted(index.documents, key=lambda d: d.source.source_id))

    async def _source(self, source):
        rows = await self.rows(
            """/* editorial_source */ SELECT source_id,resource_id,canonical_uri,state,
 current_version,activation_digest FROM polymatik.evidence_sources
WHERE source_id=%s FOR UPDATE""",
            (source.source_id,),
        )
        if not rows:
            return None
        if len(rows) != 1:
            raise ValueError("EVIDENCE_SOURCE_CONFLICT")
        row = rows[0]
        if (row["resource_id"], row["canonical_uri"]) != (
            source.resource_id,
            source.canonical_uri,
        ):
            raise ValueError("EVIDENCE_SOURCE_CONFLICT")
        return row

    async def _document(self, document):
        rows = await self.rows(DOCUMENT, (document.source.source_id, document.source.version))
        if not rows:
            return False
        if len(rows) != 1 or restore_document(rows[0]) != document:
            raise ValueError("EVIDENCE_VERSION_CONFLICT")
        return True

    @atomic_operation
    async def stage(self, index: EvidenceIndex, digest: str):
        plan, documents = await self._guard(index, digest)
        added = 0
        for document in documents:
            source = document.source
            existing = await self._source(source)
            if existing and existing["state"] == "withdrawn":
                raise ValueError("EVIDENCE_WITHDRAWN")
            if not existing:
                await self.connection.execute(
                    """/* editorial_insert_source */ INSERT INTO polymatik.evidence_sources
(source_id,resource_id,canonical_uri) VALUES (%s,%s,%s)""",
                    (source.source_id, source.resource_id, source.canonical_uri),
                )
            if await self._document(document):
                continue
            row = stored_document(document)
            await self.connection.execute(
                """/* editorial_insert_version */ INSERT INTO polymatik.evidence_versions
(source_id,version,source_record,raw_bytes,normalized_text,normalization_version,search_text)
VALUES (%s,%s,%s::jsonb,%s,%s,%s,%s)""",
                (
                    row["source_id"],
                    row["version"],
                    json.dumps(row["source_record"]),
                    row["raw_bytes"],
                    row["normalized_text"],
                    row["normalization_version"],
                    row["search_text"],
                ),
            )
            for p in row["passages"]:
                await self.connection.execute(
                    """/* editorial_insert_passage */ INSERT INTO polymatik.evidence_passages
(passage_id,source_id,version,start_char,end_char,line_start,line_end,passage_text,search_text)
VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                    tuple(
                        p[k]
                        for k in (
                            "id",
                            "source_id",
                            "version",
                            "start",
                            "end",
                            "line_start",
                            "line_end",
                            "text",
                            "search_text",
                        )
                    ),
                )
            if not await self._document(document):
                raise ValueError("EVIDENCE_STAGE_INCOMPLETE")
            added += 1
        return {"digest": plan["sha256"], "staged_versions": added, "activated": 0}

    @atomic_operation
    async def activate(self, index: EvidenceIndex, digest: str, expected_current: dict):
        plan, documents = await self._guard(index, digest)
        if (
            type(expected_current) is not dict
            or set(expected_current) != {d.source.source_id for d in documents}
            or any(
                value is not None
                and (type(value) is not str or not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,79}", value))
                for value in expected_current.values()
            )
        ):
            raise ValueError("EVIDENCE_EXPECTED_CURRENT")
        # Validate the entire package before changing any source pointer.
        pending = []
        for document in documents:
            source = document.source
            row = await self._source(source)
            if not row or not await self._document(document):
                raise ValueError("EVIDENCE_NOT_STAGED")
            if row["state"] == "withdrawn":
                raise ValueError("EVIDENCE_WITHDRAWN")
            if (row["state"], row["current_version"], row["activation_digest"]) == (
                "active",
                source.version,
                digest,
            ):
                continue  # Exact activation retry, including original expected pointer.
            if row["current_version"] != expected_current[source.source_id]:
                raise ValueError("EVIDENCE_STALE_ACTIVATION")
            pending.append(source)
        for source in pending:
            await self.connection.execute(
                """/* editorial_activate */ UPDATE polymatik.evidence_sources
SET state='active',current_version=%s,activation_digest=%s WHERE source_id=%s""",
                (source.version, digest, source.source_id),
            )
        return {"digest": plan["sha256"], "activated": len(pending)}

    @atomic_operation
    async def withdraw(self, index: EvidenceIndex, digest: str):
        plan, documents = await self._guard(index, digest, withdrawing=True)
        pending = []
        for document in documents:
            source = document.source
            row = await self._source(source)
            if not row or (row["current_version"], row["activation_digest"]) != (
                source.version,
                digest,
            ):
                raise ValueError("EVIDENCE_STALE_WITHDRAWAL")
            if row["state"] != "withdrawn":
                pending.append(source.source_id)
        for identity in pending:
            await self.connection.execute(
                """/* editorial_withdraw */ UPDATE polymatik.evidence_sources
SET state='withdrawn' WHERE source_id=%s""",
                (identity,),
            )
        return {"digest": plan["sha256"], "withdrawn": len(pending)}
