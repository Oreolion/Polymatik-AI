"""Give libpq the local trusted roots without changing TLS verification or config."""

import os
import ssl
import tempfile
from contextlib import contextmanager
from pathlib import Path


def default_root():
    if os.name == "nt":
        return Path(os.environ.get("APPDATA", "")) / "postgresql" / "root.crt"
    return Path.home() / ".postgresql" / "root.crt"


@contextmanager
def evidence_tls_options():
    # Preserve deliberate libpq trust configuration, including invalid config:
    # a failed explicit trust setup must not silently switch to another CA set.
    if "PGSSLROOTCERT" in os.environ or default_root().is_file():
        yield {"sslmode": "verify-full"}
        return
    # Python loads the platform trust store (including Windows); binary libpq
    # otherwise expects a root.crt that this project never installed globally.
    roots = ssl.create_default_context().get_ca_certs(binary_form=True)
    if not roots or len(roots) > 1000 or sum(map(len, roots)) > 2_000_000:
        raise ValueError("EVIDENCE_TLS_TRUST_UNAVAILABLE")
    descriptor, name = tempfile.mkstemp(prefix="polymatik-evidence-ca-", suffix=".pem")
    try:
        with os.fdopen(descriptor, "w", encoding="ascii", newline="\n") as stream:
            for certificate in roots:
                stream.write(ssl.DER_cert_to_PEM_cert(certificate))
        yield {"sslmode": "verify-full", "sslrootcert": name}
    finally:
        Path(name).unlink(missing_ok=True)


def connection_reason(error):
    """Classify internally, returning no exception text, path, host or credential."""
    message = str(error).lower()
    if "root certificate file" in message and "does not exist" in message:
        return "ROOT_CERTIFICATE_MISSING"
    if "certificate verify failed" in message or "server certificate" in message:
        return "CERTIFICATE_VERIFY_FAILED"
    if "password authentication failed" in message:
        return "AUTHENTICATION_FAILED"
    if "could not translate host name" in message or "name resolution" in message:
        return "DNS_FAILED"
    if isinstance(error, TimeoutError) or "timeout" in message or "timed out" in message:
        return "TIMEOUT"
    if "connection refused" in message:
        return "CONNECTION_REFUSED"
    return "CONNECTION_UNAVAILABLE"
