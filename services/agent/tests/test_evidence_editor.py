"""Editorial failure/atomicity checks; SQL doubles are not PostgreSQL acceptance."""

import asyncio
import copy
import json
from contextlib import asynccontextmanager
from types import SimpleNamespace

import pytest
from polymatik_agent.evidence import EvidenceIndex, ingest
from polymatik_agent.evidence_editor import EvidenceEditor
from polymatik_agent.evidence_postgres import storage_plan
from test_evidence_service import record


def package(*ids, version="fixture-v1", text="Copper editorial fixture."):
    documents = []
    for identity in ids or ("editor-one",):
        source = record(identity, "atoms", text).model_copy(update={"version": version})
        documents.append(ingest(source, text.encode()))
    return EvidenceIndex(tuple(documents))


class Cursor:
    def __init__(self, rows):
        self.rows = rows

    async def fetchall(self):
        return copy.deepcopy(self.rows)

    async def fetchone(self):
        return copy.deepcopy(self.rows[0]) if self.rows else None


class EditorDatabase:
    def __init__(self):
        self.sources = {}
        self.versions = {}
        self.passages = {}
        self.calls = []
        self.info = SimpleNamespace(transaction_status=2)
        self.role = "neondb_owner"
        self.visible = True
        self.fail_passage = False
        self.reader = False

    @asynccontextmanager
    async def transaction(self, *, force_rollback=False):
        before = copy.deepcopy((self.sources, self.versions, self.passages))
        try:
            yield
        except BaseException:
            self.sources, self.versions, self.passages = before
            raise
        finally:
            if force_rollback:
                self.sources, self.versions, self.passages = before

    async def execute(self, sql, params=()):
        self.calls.append((sql, params))
        if sql == "SET LOCAL ROLE polymatik_evidence_reader":
            self.reader = True
        if sql == "RESET ROLE":
            self.reader = False
        if "SELECT count(*) AS count FROM polymatik.evidence_sources" in sql:
            return Cursor(
                [
                    {
                        "count": sum(
                            not self.reader or row["state"] == "active"
                            for row in self.sources.values()
                        )
                    }
                ]
            )
        if "editorial_identity" in sql:
            return Cursor([{"role": self.role, "database": "neondb", "read_only": "off"}])
        if "editorial_catalog" in sql:
            return Cursor([{"id": "atoms"}] if self.visible or "_withdraw" in sql else [])
        if "editorial_source" in sql:
            return Cursor([self.sources[params[0]]] if params[0] in self.sources else [])
        if "editorial_document" in sql:
            if params not in self.versions:
                return Cursor([])
            row = self.versions[params].copy()
            row["resource_id"] = self.sources[params[0]]["resource_id"]
            row["passages"] = sorted(
                [p for p in self.passages.values() if (p["source_id"], p["version"]) == params],
                key=lambda p: p["start"],
            )
            return Cursor([row])
        if "editorial_insert_source" in sql:
            identity, resource, uri = params
            assert identity not in self.sources
            self.sources[identity] = {
                "source_id": identity,
                "resource_id": resource,
                "canonical_uri": uri,
                "state": "draft",
                "current_version": None,
                "activation_digest": None,
            }
        if "editorial_insert_version" in sql:
            identity, version, source, raw, text, normalization, search = params
            assert (identity, version) not in self.versions
            self.versions[identity, version] = {
                "source_id": identity,
                "version": version,
                "source_record": json.loads(source),
                "raw_bytes": raw,
                "normalized_text": text,
                "normalization_version": normalization,
                "search_text": search,
            }
        if "editorial_insert_passage" in sql:
            if self.fail_passage:
                raise ValueError("synthetic write failure")
            keys = (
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
            self.passages[params[0]] = dict(zip(keys, params, strict=True))
        if "editorial_activate" in sql:
            version, digest, identity = params
            if (
                sum(
                    s["state"] == "active" and s["source_id"] != identity
                    for s in self.sources.values()
                )
                >= 8
            ):
                error = ValueError("Evidence resource source budget exceeded")
                error.sqlstate = "P0001"
                raise error
            self.sources[identity].update(
                state="active", current_version=version, activation_digest=digest
            )
        if "editorial_withdraw" in sql:
            self.sources[params[0]]["state"] = "withdrawn"
        return Cursor([])


def test_stage_retry_never_publishes_and_activation_is_exact_digest_bound():
    async def scenario():
        db = EditorDatabase()
        editor = EvidenceEditor(db)
        index = package()
        digest = storage_plan(index)["sha256"]
        assert (await editor.stage(index, digest))["staged_versions"] == 1
        assert (await editor.stage(index, digest))["staged_versions"] == 0
        assert db.sources["editor-one"]["state"] == "draft"
        assert (await editor.activate(index, digest, {"editor-one": None}))["activated"] == 1
        assert (await editor.activate(index, digest, {"editor-one": None}))["activated"] == 0
        assert len(db.versions) == len(db.passages) == 1
        assert not any(
            sql.strip().upper().startswith(("COMMIT", "DELETE", "DROP")) for sql, _ in db.calls
        )

    asyncio.run(scenario())


def test_version_conflict_and_late_insert_failure_roll_back_whole_stage():
    async def scenario():
        db = EditorDatabase()
        editor = EvidenceEditor(db)
        original = package("z-conflict")
        await editor.stage(original, storage_plan(original)["sha256"])
        before = copy.deepcopy((db.sources, db.versions, db.passages))
        conflicting = package("a-new", "z-conflict", text="Changed fixture bytes.")
        with pytest.raises(ValueError):
            await editor.stage(conflicting, storage_plan(conflicting)["sha256"])
        assert (db.sources, db.versions, db.passages) == before
        db.fail_passage = True
        new = package("new-failure")
        with pytest.raises(ValueError, match="synthetic write failure"):
            await editor.stage(new, storage_plan(new)["sha256"])
        assert (db.sources, db.versions, db.passages) == before

    asyncio.run(scenario())


def test_replacement_requires_expected_current_and_keeps_historical_bytes():
    async def scenario():
        db = EditorDatabase()
        editor = EvidenceEditor(db)
        old, new = package(), package(version="fixture-v2", text="New reviewed copper fixture.")
        old_digest, new_digest = (storage_plan(p)["sha256"] for p in (old, new))
        await editor.stage(old, old_digest)
        await editor.activate(old, old_digest, {"editor-one": None})
        await editor.stage(new, new_digest)
        assert db.sources["editor-one"]["current_version"] == "fixture-v1"
        with pytest.raises(ValueError, match="STALE_ACTIVATION"):
            await editor.activate(new, new_digest, {"editor-one": None})
        await editor.activate(new, new_digest, {"editor-one": "fixture-v1"})
        with pytest.raises(ValueError, match="STALE_ACTIVATION"):
            await editor.activate(old, old_digest, {"editor-one": None})
        assert len(db.versions) == 2
        with pytest.raises(ValueError, match="STALE_WITHDRAWAL"):
            await editor.withdraw(old, old_digest)
        db.visible = False  # Withdrawal must still work after catalog hiding.
        assert (await editor.withdraw(new, new_digest))["withdrawn"] == 1
        assert (await editor.withdraw(new, new_digest))["withdrawn"] == 0
        db.visible = True
        for operation in (
            editor.stage(new, new_digest),
            editor.activate(new, new_digest, {"editor-one": "fixture-v2"}),
        ):
            with pytest.raises(ValueError, match="WITHDRAWN"):
                await operation
        assert len(db.versions) == 2

    asyncio.run(scenario())


@pytest.mark.parametrize("mode", ["digest", "role", "idle", "hidden", "empty"])
def test_invalid_authority_or_input_cannot_write(mode):
    async def scenario():
        db = EditorDatabase()
        index = package() if mode != "empty" else EvidenceIndex(())
        digest = storage_plan(index)["sha256"]
        if mode == "digest":
            digest = "0" * 64
        if mode == "role":
            db.role = "polymatik_app"
        if mode == "idle":
            db.info.transaction_status = 0
        if mode == "hidden":
            db.visible = False
        with pytest.raises(ValueError):
            await EvidenceEditor(db).stage(index, digest)
        assert not db.sources and not db.versions and not db.passages

    asyncio.run(scenario())


def test_corrupt_or_incomplete_stage_cannot_activate_and_expected_map_is_exact():
    async def scenario():
        db = EditorDatabase()
        editor = EvidenceEditor(db)
        index = package()
        digest = storage_plan(index)["sha256"]
        with pytest.raises(ValueError, match="NOT_STAGED"):
            await editor.activate(index, digest, {"editor-one": None})
        await editor.stage(index, digest)
        for expected in (None, [], {}, {"editor-one": None, "extra": None}, {"editor-one": 1}):
            with pytest.raises(ValueError, match="EXPECTED_CURRENT"):
                await editor.activate(index, digest, expected)
        next(iter(db.passages.values()))["text"] = "fabricated"
        with pytest.raises(ValueError):
            await editor.activate(index, digest, {"editor-one": None})
        assert db.sources["editor-one"]["state"] == "draft"

    asyncio.run(scenario())


def test_real_probe_scenario_is_executable_with_transactional_sql_double():
    from polymatik_agent.evidence_editor_probe import workflow

    asyncio.run(workflow(EditorDatabase()))


def test_identity_and_rights_conflicts_and_source_cap_cannot_change_staged_rows():
    async def scenario():
        db = EditorDatabase()
        editor = EvidenceEditor(db)
        index = package()
        await editor.stage(index, storage_plan(index)["sha256"])
        document = index.documents[0]
        before = copy.deepcopy((db.sources, db.versions, db.passages))
        for changed in (
            document.source.model_copy(update={"canonical_uri": "https://example.org/changed"}),
            document.source.model_copy(
                update={
                    "rights": document.source.rights.model_copy(
                        update={"license_label": "Changed declaration under the same version"}
                    )
                }
            ),
        ):
            bad = EvidenceIndex((ingest(changed, document.raw),))
            with pytest.raises(ValueError):
                await editor.stage(bad, storage_plan(bad)["sha256"])
            assert (db.sources, db.versions, db.passages) == before
        oversized = package(*(f"cap-{i}" for i in range(9)))
        with pytest.raises(ValueError, match="SOURCE_BUDGET"):
            await editor.stage(oversized, "0" * 64)
        assert (db.sources, db.versions, db.passages) == before

    asyncio.run(scenario())


def test_probe_target_and_checksum_validation_is_file_only_and_child_specific(monkeypatch):
    import hashlib
    import socket
    from pathlib import Path

    from polymatik_agent.evidence_editor_probe import FILES, validate_probe_input

    def denied(*args, **kwargs):
        raise AssertionError("validation attempted network")

    monkeypatch.setattr(socket.socket, "connect", denied)
    root = Path(__file__).resolve().parents[3]
    payload = {
        "connection": "postgresql://neondb_owner:synthetic-password@"
        "ep-muddy-brook-za10nkn1.c-2.eu-west-2.aws.neon.tech/neondb?sslmode=verify-full",
        "migrations": [
            {
                "version": f"{i:04d}",
                "checksum": hashlib.sha256(
                    (root / "db" / "migrations" / name).read_bytes()
                ).hexdigest(),
            }
            for i, name in enumerate(FILES, 1)
        ],
    }
    assert validate_probe_input(payload)[0] == payload["migrations"]
    for connection in (
        payload["connection"].replace("ep-muddy-brook-za10nkn1", "ep-muddy-lab-za9hvwfl"),
        payload["connection"].replace("neondb_owner", "polymatik_app"),
        payload["connection"].replace("verify-full", "require"),
        payload["connection"] + "&sslmode=disable",
        payload["connection"] + "&options=unsafe",
    ):
        with pytest.raises(ValueError):
            validate_probe_input({**payload, "connection": connection})
    bad = copy.deepcopy(payload)
    bad["migrations"][7]["checksum"] = "0" * 64
    with pytest.raises(ValueError, match="CHECKSUM"):
        validate_probe_input(bad)
