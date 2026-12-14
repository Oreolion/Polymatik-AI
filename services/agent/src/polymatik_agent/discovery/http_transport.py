"""One-request HTTPS transport pinned to previously validated public addresses.

Not mounted by the offline CLI. Live use requires the separately approved pilot.
No proxy, DNS lookup, redirect following, cookie jar, or credential forwarding.
"""

from __future__ import annotations

import asyncio
import http.client
import ipaddress
import math
import socket
import ssl
import threading
from socket import socket as Socket
from time import monotonic
from urllib.parse import urlsplit

from polymatik_agent.discovery.http_guard import HttpResponse
from polymatik_agent.discovery.identity import validate_safe_public_url


class _PinnedConnection(http.client.HTTPSConnection):
    def __init__(self, host: str, ips: tuple[str, ...], timeout: float) -> None:
        context = ssl.create_default_context()
        # Never inherit SSLKEYLOGFILE into this inspection transport.
        context.keylog_filename = None
        super().__init__(host, port=443, timeout=timeout, context=context)
        self.ips = ips
        self.deadline = monotonic() + timeout
        self.peer_ip: str | None = None
        self._active: socket.socket | None = None
        self._lock = threading.Lock()
        self._aborted = False

    def remaining(self) -> float:
        remaining = self.deadline - monotonic()
        if self._aborted or remaining <= 0:
            raise TimeoutError("HTTP_INSPECTION_TIMEOUT")
        return remaining

    def _attach(self, sock: socket.socket) -> None:
        with self._lock:
            if self._aborted:
                sock.close()
                raise TimeoutError("HTTP_INSPECTION_TIMEOUT")
            self._active = sock

    def abort(self) -> None:
        # Shutdown also interrupts HTTPResponse's buffered file and TLS/header reads.
        with self._lock:
            self._aborted = True
            sock = self._active
            if sock is not None:
                try:
                    sock.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass
                sock.close()

    def connect(self) -> None:
        for index, ip in enumerate(self.ips):
            self.remaining()
            raw = Socket(socket.AF_INET6 if ":" in ip else socket.AF_INET, socket.SOCK_STREAM)
            self._attach(raw)
            try:
                raw.settimeout(self.remaining())
                raw.connect((ip, 443))  # Numeric address: never re-resolve the original hostname.
                if ipaddress.ip_address(raw.getpeername()[0]) != ipaddress.ip_address(ip):
                    raise ValueError("TRANSPORT_PEER_MISMATCH")
                raw.settimeout(self.remaining())
                tls = self._context.wrap_socket(raw, server_hostname=self.host)
                self._attach(tls)
                self.remaining()
                self.sock = tls
                self.peer_ip = ip
                return
            except OSError:
                raw.close()
                if index == len(self.ips) - 1:
                    raise
            except BaseException:
                raw.close()
                raise


class PinnedHttpsTransport:
    """Bounded direct HTTPS GET; preserves TLS SNI/hostname and HTTP Host identity."""

    async def get(
        self,
        url: str,
        *,
        resolved_ips: tuple[str, ...],
        headers: dict[str, str],
        timeout_seconds: float,
        max_bytes: int,
    ) -> HttpResponse:
        validate_safe_public_url(url)
        if (
            not resolved_ips
            or not isinstance(resolved_ips, tuple)
            or any(not isinstance(ip, str) for ip in resolved_ips)
            or len(resolved_ips) > 16
            or isinstance(timeout_seconds, bool)
            or not math.isfinite(timeout_seconds)
            or not 0 < timeout_seconds <= 30
            or isinstance(max_bytes, bool)
            or not isinstance(max_bytes, int)
            or not 256 <= max_bytes <= 2_097_152
        ):
            raise ValueError("TRANSPORT_INPUT_INVALID")
        ips = tuple(dict.fromkeys(str(ipaddress.ip_address(ip)) for ip in resolved_ips))
        if any(not ipaddress.ip_address(ip).is_global for ip in ips):
            raise ValueError("SSRF_NON_GLOBAL_IP")
        if any(
            key.lower() not in {"accept", "user-agent"}
            or len(value) > 512
            or any(ord(char) < 32 or ord(char) >= 127 for char in value)
            for key, value in headers.items()
        ):
            raise ValueError("TRANSPORT_HEADERS_INVALID")
        parsed = urlsplit(url)
        host = (parsed.hostname or "").encode("idna").decode("ascii").lower()
        conn = _PinnedConnection(host, ips, timeout_seconds)
        target = parsed.path or "/"
        if parsed.query:
            target += "?" + parsed.query
        timer = threading.Timer(timeout_seconds, conn.abort)
        timer.daemon = True

        def read() -> HttpResponse:
            timer.start()
            response: http.client.HTTPResponse | None = None
            try:
                conn.remaining()
                conn.request("GET", target, headers={**headers, "Connection": "close"})
                response = conn.getresponse()
                response_headers = dict(response.getheaders())
                if sum(len(k) + len(v) for k, v in response_headers.items()) > 65_536:
                    raise ValueError("RESPONSE_HEADERS_TOO_LARGE")
                body = bytearray()
                # Redirect and error bodies are unnecessary and never parsed as sources.
                if response.status == 200:
                    while len(body) <= max_bytes:
                        conn.remaining()
                        chunk = response.read1(min(16_384, max_bytes + 1 - len(body)))
                        if not chunk:
                            if response.length not in (None, 0):
                                raise ValueError("HTTP_PROTOCOL_INVALID")
                            break
                        body.extend(chunk)
                conn.remaining()
                return HttpResponse(
                    status_code=response.status,
                    headers=response_headers,
                    body=bytes(body[:max_bytes]),
                    truncated=len(body) > max_bytes,
                    peer_ip=conn.peer_ip,
                )
            except http.client.HTTPException:
                raise ValueError("HTTP_PROTOCOL_INVALID") from None
            finally:
                timer.cancel()
                conn.abort()
                if response is not None:
                    response.close()
                conn.close()

        try:
            async with asyncio.timeout(timeout_seconds):
                return await asyncio.to_thread(read)
        finally:
            # Cancellation must interrupt a running worker, not leave it fetching in background.
            conn.abort()
