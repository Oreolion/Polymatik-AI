"""Adapter policy checks with deterministic SQL doubles, never a live SQL proof."""

import asyncio
import json
import socket
import sys
from contextlib import asynccontextmanager
from dataclasses import asdict

import pytest
from polymatik_agent.evidence import EvidenceIndex, ingest
from polymatik_agent.evidence_postgres import (
    PostgresRepository,
    postgres_connection,
    storage_plan,
    stored_document,
)
from polymatik_agent.evidence_service import EvidenceReader
from test_evidence_service import record


def fixture():
    raw = b"Amber bridges conduct. Copper fixtures remain synthetic."
    source = record("amber", "atoms", raw.decode())
    return ingest(source, raw)


class Cursor:
    def __init__(self, rows):
        self.rows = rows

    async def fetchall(self):
        return self.rows


class Database:
    def __init__(self, *, known=True):
        self.document = fixture()
        self.known = known
        self.calls = []
        self.closed = 0
        self.change = False
        self.corrupt = False
        self.safe = True
        self.empty = False
        self.unknown_candidate = False
        self.query_scope = "stale-prior-query"

    @asynccontextmanager
    async def connection(self):
        try:
            yield self
        finally:
            self.closed += 1

    async def execute(self, sql, params=()):
        self.calls.append((sql, params))
        if "set_config('polymatik.evidence_query'" in sql:
            self.query_scope = params[0]
            return Cursor([])
        if "reader_identity" in sql:
            return Cursor([{"safe": self.safe, "query_scoped": True}])
        if "catalog_identity" in sql:
            return Cursor([{"id": "atoms"}] if self.known else [])
        if "current_sources" in sql:
            assert self.query_scope == "", "integrity snapshot was query-filtered"
            if self.empty:
                return Cursor([])
            rows = [stored_document(self.document)]
            if self.corrupt:
                rows[0]["passages"][0]["text"] = "fabricated"
            if self.change and len([q for q, _ in self.calls if "current_sources" in q]) > 1:
                return Cursor([])
            return Cursor(rows)
        if "ranked_candidates" in sql:
            assert self.query_scope == params[0], "ranking policy and query differ"
            if self.empty:
                return Cursor([])
            if self.unknown_candidate:
                return Cursor([{"passage_id": "0" * 64}])
            return Cursor([{"passage_id": self.document.passages[0].id}])
        return Cursor([])


def test_storage_plan_is_content_bound_and_requires_explicit_resource_associations():
    document = fixture()
    plan = storage_plan(EvidenceIndex((document,)))
    assert plan == storage_plan(EvidenceIndex((document,)))
    assert len(plan["sha256"]) == 64
    assert plan["sources"] == 1 and plan["passages"] == 1
    assert plan["published"] is False and plan["writes"] == 0
    unbound = document.source.model_copy(update={"resource_id": None})
    with pytest.raises(ValueError, match="RESOURCE_ASSOCIATION"):
        storage_plan(EvidenceIndex((ingest(unbound, document.raw),)))


def test_database_read_checks_integrity_and_returns_ranked_exact_source_quotations():
    database = Database()
    repository = PostgresRepository(database.connection)
    page = asyncio.run(
        EvidenceReader(repository, candidate_lookup=repository.retrieve).read(
            "atoms", "amber | !copper"
        )
    )
    assert page.retriever_version == "postgres-fts-simple-v1"
    assert page.citations[0].quote in database.document.text
    assert database.closed == 1
    query, params = next((s, p) for s, p in database.calls if "ranked_candidates" in s)
    assert "amber" not in query and "copper" not in query
    assert params == ("'amber' | 'copper'", "atoms")
    assert any("READ ONLY" in q for q, _ in database.calls)
    assert any("set_config('polymatik.auth_subject', '', true)" in q for q, _ in database.calls)
    assert not any(q.lstrip().startswith(("INSERT", "UPDATE", "DELETE")) for q, _ in database.calls)


def test_unknown_resource_is_distinct_from_corruption_and_withdrawal_during_read():
    for mode in ("corrupt", "change"):
        database = Database()
        setattr(database, mode, True)
        repository = PostgresRepository(database.connection)
        with pytest.raises(ValueError):
            asyncio.run(repository.retrieve("atoms", "amber"))
        assert database.closed == 1
    database = Database(known=False)
    assert asyncio.run(PostgresRepository(database.connection).retrieve("atoms", "amber")) is None


def test_storage_row_tampering_cannot_change_provenance_passages_or_search_text():
    from polymatik_agent.evidence_postgres import restore_document

    document = fixture()
    assert restore_document(stored_document(document)) == document
    for field, value in [
        ("normalized_text", "other"),
        ("search_text", "injected"),
        ("version", "other"),
    ]:
        row = stored_document(document)
        row[field] = value
        with pytest.raises(ValueError):
            restore_document(row)
    row = stored_document(document)
    row["passages"][0] = {**asdict(document.passages[0]), "end": 2}
    with pytest.raises(ValueError):
        restore_document(row)


def test_empty_is_success_but_wrong_role_and_unknown_ranked_passage_fail_closed():
    database = Database()
    database.empty = True
    repository = PostgresRepository(database.connection)
    page = asyncio.run(
        EvidenceReader(repository, candidate_lookup=repository.retrieve).read("atoms", "amber")
    )
    assert page.status == "no_evidence"
    assert page.citations == ()
    for field in ("safe", "unknown_candidate"):
        database = Database()
        setattr(database, field, field != "safe")
        repository = PostgresRepository(database.connection)
        with pytest.raises(ValueError):
            asyncio.run(
                EvidenceReader(repository, candidate_lookup=repository.retrieve).read(
                    "atoms", "amber"
                )
            )
        assert database.closed == 1


def test_database_configuration_rejects_admin_login_and_ssl_or_destination_overrides():
    good = (
        "postgresql://polymatik_evidence_reader:fixture-password@"
        "ep-fixture-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=verify-full"
    )
    assert callable(postgres_connection(good))
    for dsn in (
        good.replace("polymatik_evidence_reader", "neondb_owner"),
        good.replace("polymatik_evidence_reader", "polymatik_app"),
        good.replace("verify-full", "disable"),
        good + "&host=evil.test",
        good + "&sslmode=require",
        good.replace(".neon.tech", ".neon.tech.evil.test"),
        good.replace("/neondb?", "/other?"),
    ):
        with pytest.raises(ValueError):
            postgres_connection(dsn)


def test_deadline_cancels_storage_lookup_instead_of_returning_no_evidence():
    closed = []

    @asynccontextmanager
    async def stalled():
        try:
            await asyncio.sleep(10)
            yield Database()
        finally:
            closed.append(True)

    repository = PostgresRepository(stalled)
    with pytest.raises(TimeoutError):
        asyncio.run(
            EvidenceReader(
                repository, timeout_seconds=0.01, candidate_lookup=repository.retrieve
            ).read("atoms", "amber")
        )
    assert closed == [True]


def test_file_only_plan_needs_no_database_and_prints_no_artifacts_or_rights(
    tmp_path, monkeypatch, capsys
):
    from polymatik_agent.evidence_storage_plan import main

    document = fixture()
    manifest = tmp_path / "corpus.json"
    (tmp_path / "amber.txt").write_bytes(document.raw)
    manifest.write_text(
        json.dumps(
            {
                "sources": [document.source.model_dump(mode="json")],
                "artifacts": [{"source_id": "amber", "path": "amber.txt"}],
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(sys, "argv", ["evidence_storage_plan", "--manifest", str(manifest)])

    def denied(*args, **kwargs):
        raise AssertionError("file-only plan attempted network")

    monkeypatch.setattr(socket.socket, "connect", denied)
    assert main() == 0
    captured = capsys.readouterr()
    assert json.loads(captured.out) == storage_plan(EvidenceIndex((document,)))
    assert "Amber bridges" not in captured.out
    assert document.source.rights.reference not in captured.out
    assert captured.err == ""


def test_sql_search_scopes_query_only_during_ranking_and_clears_stale_state():
    database = Database()
    repository = PostgresRepository(database.connection)
    asyncio.run(repository.retrieve("atoms", "amber | !copper"))
    changes = [
        (i, params)
        for i, (sql, params) in enumerate(database.calls)
        if "set_config('polymatik.evidence_query'" in sql
    ]
    assert [params for _, params in changes] == [("",), ("'amber' | 'copper'",), ("",)]
    reads = [i for i, (sql, _) in enumerate(database.calls) if "current_sources" in sql]
    ranked = next(i for i, (sql, _) in enumerate(database.calls) if "ranked_candidates" in sql)
    assert changes[0][0] < reads[0] < changes[1][0] < ranked < changes[2][0] < reads[1]
    assert all(
        "true)" in sql
        for sql, _ in database.calls
        if "set_config('polymatik.evidence_query'" in sql
    )


def test_configured_sql_without_search_policy_fails_before_loading_or_ranking():
    class MissingPolicy(Database):
        async def execute(self, sql, params=()):
            result = await super().execute(sql, params)
            if "reader_identity" in sql:
                return Cursor([{"safe": True, "query_scoped": False}])
            return result

    database = MissingPolicy()
    with pytest.raises(ValueError, match="EVIDENCE_SEARCH_POLICY"):
        asyncio.run(PostgresRepository(database.connection).retrieve("atoms", "amber"))
    assert not any(
        "current_sources" in sql or "ranked_candidates" in sql for sql, _ in database.calls
    )
    assert database.closed == 1
