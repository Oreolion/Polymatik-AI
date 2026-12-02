"""Local CA selection and safe failure diagnostics; no external connection."""

import asyncio
import ssl
from pathlib import Path
from types import SimpleNamespace

import pytest


def test_missing_libpq_roots_use_local_system_trust_and_remove_temporary_file(monkeypatch):
    from polymatik_agent.evidence_tls import evidence_tls_options

    monkeypatch.delenv("PGSSLROOTCERT", raising=False)
    monkeypatch.setattr("polymatik_agent.evidence_tls.default_root", lambda: Path("absent-fixture"))
    monkeypatch.setattr(
        ssl,
        "create_default_context",
        lambda: SimpleNamespace(get_ca_certs=lambda binary_form: [b"synthetic certificate bytes"]),
    )
    with evidence_tls_options() as options:
        assert options["sslmode"] == "verify-full"
        path = Path(options["sslrootcert"])
        assert path.read_text("ascii") == ssl.DER_cert_to_PEM_cert(b"synthetic certificate bytes")
    assert not path.exists()


def test_explicit_or_default_existing_libpq_trust_is_preserved(tmp_path, monkeypatch):
    from polymatik_agent.evidence_tls import evidence_tls_options

    monkeypatch.setattr(ssl, "create_default_context", lambda: pytest.fail("trust overridden"))
    for mode in ("explicit", "default"):
        root = tmp_path / "root.crt"
        root.write_text("owner public root")
        if mode == "explicit":
            monkeypatch.setenv("PGSSLROOTCERT", str(root))
        else:
            monkeypatch.delenv("PGSSLROOTCERT", raising=False)
            monkeypatch.setattr("polymatik_agent.evidence_tls.default_root", lambda root=root: root)
        with evidence_tls_options() as options:
            assert options == {"sslmode": "verify-full"}
        assert root.read_text() == "owner public root"


def test_ca_bundle_cleanup_on_failure_and_no_fallback_for_empty_store(monkeypatch):
    from polymatik_agent.evidence_tls import evidence_tls_options

    monkeypatch.delenv("PGSSLROOTCERT", raising=False)
    monkeypatch.setattr("polymatik_agent.evidence_tls.default_root", lambda: Path("absent-fixture"))
    monkeypatch.setattr(
        ssl,
        "create_default_context",
        lambda: SimpleNamespace(get_ca_certs=lambda binary_form: [b"synthetic"]),
    )
    with pytest.raises(ValueError, match="connection fails"):
        with evidence_tls_options() as options:
            path = Path(options["sslrootcert"])
            raise ValueError("connection fails")
    assert not path.exists()
    monkeypatch.setattr(
        ssl, "create_default_context", lambda: SimpleNamespace(get_ca_certs=lambda binary_form: [])
    )
    with pytest.raises(ValueError, match="EVIDENCE_TLS_TRUST_UNAVAILABLE"):
        with evidence_tls_options():
            pytest.fail("empty trust accepted")


def test_connection_reason_has_fixed_categories_and_never_returns_driver_text():
    from polymatik_agent.evidence_tls import connection_reason

    for message, reason in (
        ('root certificate file "private-path" does not exist', "ROOT_CERTIFICATE_MISSING"),
        ("certificate verify failed: private-host", "CERTIFICATE_VERIFY_FAILED"),
        ("password authentication failed for user private-user", "AUTHENTICATION_FAILED"),
        ('could not translate host name "private-host"', "DNS_FAILED"),
        ("connection refused at private-host", "CONNECTION_REFUSED"),
        ("connection timeout expired private-host", "TIMEOUT"),
        ("secret://private-dsn arbitrary driver data", "CONNECTION_UNAVAILABLE"),
    ):
        assert connection_reason(ValueError(message)) == reason
    assert connection_reason(TimeoutError()) == "TIMEOUT"


def test_probe_connection_failure_reports_no_transaction_and_never_raw_error(monkeypatch, capsys):
    import io
    import json

    from polymatik_agent import evidence_editor_probe as module

    async def fail(payload):
        module.PHASE = "connection"
        raise ValueError('root certificate file "secret-dsn-and-path" does not exist')

    monkeypatch.setattr(module, "probe", fail)
    monkeypatch.setattr(module.sys, "stdin", SimpleNamespace(buffer=io.BytesIO(b"{}")))
    assert module.main() == 1
    output = capsys.readouterr()
    assert output.out == ""
    assert json.loads(output.err) == {
        "code": "EVIDENCE_EDITOR_CONNECTION_FAILED",
        "connection_reason": "ROOT_CERTIFICATE_MISSING",
        "rollback": "not_started",
    }
    assert "secret" not in output.err


def test_restricted_reader_passes_tls_roots_to_driver_and_cleans_up(monkeypatch):
    import psycopg
    from polymatik_agent.evidence_postgres import postgres_connection

    monkeypatch.delenv("PGSSLROOTCERT", raising=False)
    monkeypatch.setattr("polymatik_agent.evidence_tls.default_root", lambda: Path("absent-fixture"))
    monkeypatch.setattr(
        ssl,
        "create_default_context",
        lambda: SimpleNamespace(get_ca_certs=lambda binary_form: [b"synthetic certificate"]),
    )
    seen = []

    async def connect(dsn, **options):
        seen.append(options)
        assert options["sslmode"] == "verify-full"
        assert Path(options["sslrootcert"]).is_file()
        raise ValueError("synthetic connection failure")

    monkeypatch.setattr(psycopg.AsyncConnection, "connect", connect)
    factory = postgres_connection(
        "postgresql://polymatik_evidence_reader:fixture-password@"
        "ep-fixture.eu-west-2.aws.neon.tech/neondb?sslmode=verify-full"
    )

    async def scenario():
        with pytest.raises(ValueError, match="synthetic connection failure"):
            async with factory():
                pytest.fail("connection unexpectedly worked")

    asyncio.run(scenario())
    assert not Path(seen[0]["sslrootcert"]).exists()
