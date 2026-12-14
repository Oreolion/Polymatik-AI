"""Connection-level discovery checks using fake sockets; no external network."""

from __future__ import annotations

import asyncio
import io
import socket
import ssl
import threading
from unittest.mock import patch

import pytest
from polymatik_agent.discovery.http_transport import PinnedHttpsTransport


class WireSocket:
    def __init__(self, wire: bytes, *, peer: str = "93.184.216.34") -> None:
        self.wire = wire
        self.peer = peer
        self.connected: list[tuple[str, int]] = []
        self.sent = bytearray()
        self.closed = False
        self.shutdown_called = False

    def settimeout(self, _timeout: float) -> None:
        pass

    def connect(self, address: tuple[str, int]) -> None:
        self.connected.append(address)

    def getpeername(self) -> tuple[str, int]:
        return self.peer, 443

    def sendall(self, data: bytes) -> None:
        self.sent.extend(data)

    def makefile(self, _mode: str) -> io.BytesIO:
        return io.BytesIO(self.wire)

    def shutdown(self, _how: int) -> None:
        self.shutdown_called = True

    def close(self) -> None:
        self.closed = True


def _fetch(wire: bytes, *, peer: str = "93.184.216.34", max_bytes: int = 256):
    sock = WireSocket(wire, peer=peer)
    tls: list[tuple[str, bool, ssl.VerifyMode]] = []

    def wrap(context, raw, *, server_hostname):
        tls.append((server_hostname, context.check_hostname, context.verify_mode))
        return raw

    async def run():
        with (
            patch("polymatik_agent.discovery.http_transport.Socket", return_value=sock),
            patch.object(socket, "getaddrinfo", side_effect=AssertionError("second DNS lookup")),
            patch.object(ssl.SSLContext, "wrap_socket", wrap),
        ):
            return await PinnedHttpsTransport().get(
                "https://example.edu/notes?q=ode#section",
                resolved_ips=("93.184.216.34",),
                headers={"User-Agent": "Polymatik/1", "Accept": "text/plain"},
                timeout_seconds=1.0,
                max_bytes=max_bytes,
            )

    try:
        return asyncio.run(run()), sock, tls
    except Exception:
        assert sock.closed
        raise


def test_connection_uses_approved_numeric_ip_with_original_host_and_verified_tls() -> None:
    response, sock, tls = _fetch(
        b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: 5\r\n\r\nnotes"
    )
    assert sock.connected == [("93.184.216.34", 443)]
    assert tls == [("example.edu", True, ssl.CERT_REQUIRED)]
    assert b"GET /notes?q=ode HTTP/1.1" in sock.sent
    assert b"Host: example.edu" in sock.sent
    assert b"#section" not in sock.sent
    assert b"Accept-Encoding: identity" in sock.sent
    assert b"Cookie:" not in sock.sent and b"Authorization:" not in sock.sent
    assert response.peer_ip == "93.184.216.34"
    assert response.body == b"notes" and not response.truncated
    assert sock.closed


def test_peer_mismatch_is_rejected_before_any_http_request() -> None:
    with pytest.raises(ValueError, match="TRANSPORT_PEER_MISMATCH"):
        _fetch(b"", peer="127.0.0.1")


def test_redirects_are_returned_without_following_and_bodies_are_bounded() -> None:
    response, sock, _ = _fetch(
        b"HTTP/1.1 302 Found\r\nLocation: https://127.0.0.1/\r\nContent-Length: 0\r\n\r\n"
    )
    assert response.status_code == 302
    assert len(sock.connected) == 1
    response, _, _ = _fetch(
        b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: 1024\r\n\r\n" + b"x" * 1024
    )
    assert response.truncated
    assert len(response.body) == 256


@pytest.mark.parametrize(
    "ips,headers",
    [
        (("127.0.0.1",), {}),
        (("93.184.216.34", "10.0.0.1"), {}),
        ((), {}),
        (("93.184.216.34",), {"Cookie": "private"}),
        (("93.184.216.34",), {"Authorization": "Bearer private"}),
        (("93.184.216.34",), {"Host": "localhost"}),
        (("93.184.216.34",), {"User-Agent": "ok\r\nCookie: private"}),
    ],
)
def test_invalid_targets_and_credentials_never_open_a_socket(ips, headers) -> None:
    async def run():
        with patch(
            "polymatik_agent.discovery.http_transport.Socket",
            side_effect=AssertionError("network forbidden"),
        ):
            with pytest.raises(ValueError):
                await PinnedHttpsTransport().get(
                    "https://example.edu/notes",
                    resolved_ips=ips,
                    headers=headers,
                    timeout_seconds=1.0,
                    max_bytes=256,
                )

    asyncio.run(run())


@pytest.mark.parametrize("cancel", [True, False])
def test_cancelled_or_expired_request_interrupts_the_worker_socket(cancel) -> None:
    started = threading.Event()
    interrupted = threading.Event()

    class WaitingSocket(WireSocket):
        def makefile(self, _mode: str) -> io.BytesIO:
            started.set()
            assert interrupted.wait(timeout=2.0), "worker was left blocked after cancellation"
            raise OSError("connection interrupted")

        def shutdown(self, _how: int) -> None:
            super().shutdown(_how)
            interrupted.set()

    sock = WaitingSocket(b"")

    async def run():
        with (
            patch("polymatik_agent.discovery.http_transport.Socket", return_value=sock),
            patch.object(ssl.SSLContext, "wrap_socket", lambda self, raw, **kwargs: raw),
        ):
            task = asyncio.create_task(
                PinnedHttpsTransport().get(
                    "https://example.edu/notes",
                    resolved_ips=("93.184.216.34",),
                    headers={},
                    timeout_seconds=1.0,
                    max_bytes=256,
                )
            )
            while not started.is_set():
                await asyncio.sleep(0)
            if cancel:
                task.cancel()
                with pytest.raises(asyncio.CancelledError):
                    await task
            else:
                with pytest.raises((TimeoutError, OSError)):
                    await task
            assert interrupted.is_set() and sock.closed

    asyncio.run(run())


@pytest.mark.parametrize(
    "wire",
    [
        b"secret-token-is-not-a-status-line\r\n\r\n",
        b"HTTP/1.1 200 OK\r\nContent-Length: 20\r\n\r\nshort",
    ],
)
def test_broken_http_never_leaks_raw_protocol_contents(wire) -> None:
    with pytest.raises(ValueError, match="^HTTP_PROTOCOL_INVALID$"):
        _fetch(wire)


def test_certificate_failure_never_sends_http_or_weakens_tls() -> None:
    sock = WireSocket(b"")

    def reject(context, raw, **kwargs):
        assert context.check_hostname and context.verify_mode == ssl.CERT_REQUIRED
        raise ssl.SSLCertVerificationError("invalid certificate")

    async def run():
        with (
            patch("polymatik_agent.discovery.http_transport.Socket", return_value=sock),
            patch.object(ssl.SSLContext, "wrap_socket", reject),
        ):
            with pytest.raises(ssl.SSLCertVerificationError):
                await PinnedHttpsTransport().get(
                    "https://example.edu/notes",
                    resolved_ips=("93.184.216.34",),
                    headers={},
                    timeout_seconds=1.0,
                    max_bytes=256,
                )
        assert not sock.sent and sock.closed

    asyncio.run(run())
