"""SSRF-safe HTTP inspection guardrails and fail-closed pilot budget gate (CD-03a).

Zero live network calls occur in this module unless an explicitly authorized transport
and DNS resolver are injected after CD-03b owner sign-off.
"""

from __future__ import annotations

import asyncio
import html
import ipaddress
import re
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, field
from typing import Annotated, Protocol
from urllib.parse import urljoin, urlsplit

from pydantic import BaseModel, ConfigDict, Field

from polymatik_agent.discovery.graph import sanitize_untrusted_text
from polymatik_agent.discovery.identity import validate_safe_public_url
from polymatik_agent.discovery.providers import (
    InspectionResult,
    ProviderTransientError,
    SearchLead,
)

DnsResolver = Callable[[str], Awaitable[Sequence[str]]]

_SCRIPT_STYLE_RE = re.compile(
    r"<(?:script|style|noscript)\b[^>]*>.*?</(?:script|style|noscript)>", re.IGNORECASE | re.DOTALL
)
_TITLE_RE = re.compile(r"<title\b[^>]*>(.*?)</title>", re.IGNORECASE | re.DOTALL)
_CHALLENGE_OR_PAYWALL_RE = re.compile(
    r"(?:cf-turnstile|g-recaptcha|hcaptcha|verify you are human|"
    r"checking your browser|enable javascript and cookies|"
    r"subscribe to continue reading|sign in to continue reading)",
    re.IGNORECASE,
)
_REDIRECT_CODES = frozenset({301, 302, 303, 307, 308})
_TRANSIENT_CODES = frozenset({429, 502, 503, 504})


class PilotGateError(RuntimeError):
    """Raised when a live discovery pilot lacks explicit owner authorization or budget cap."""


class PilotBudgetGate(BaseModel):
    """Fail-closed authorization and monetary cap guard required before any live provider call."""

    model_config = ConfigDict(strict=True, frozen=True, extra="forbid")

    provider_name: Annotated[str, Field(min_length=1, max_length=32)]
    provider_approved: bool = False
    live_enabled: bool = False
    max_usd_cap: Annotated[float, Field(gt=0.0, le=25.0)] | None = None
    estimated_unit_cost_usd: Annotated[float, Field(gt=0.0, le=5.0)]
    estimated_calls: Annotated[int, Field(ge=1, le=500)]

    @property
    def estimated_total_usd(self) -> float:
        return round(self.estimated_unit_cost_usd * self.estimated_calls, 6)

    def require_authorized(self) -> None:
        if not self.live_enabled:
            raise PilotGateError("LIVE_PILOT_DISABLED")
        if not self.provider_approved:
            raise PilotGateError("PROVIDER_NOT_APPROVED")
        if self.max_usd_cap is None:
            raise PilotGateError("MONETARY_CAP_REQUIRED")
        if self.estimated_total_usd > self.max_usd_cap:
            raise PilotGateError("ESTIMATED_COST_EXCEEDS_CAP")


class SafeHttpInspectionPolicy(BaseModel):
    """Bounded SSRF-safe original-source HTTP inspection policy."""

    model_config = ConfigDict(strict=True, frozen=True, extra="forbid")

    timeout_seconds: Annotated[float, Field(gt=0.0, le=30.0)] = 15.0
    max_redirects: Annotated[int, Field(ge=0, le=10)] = 5
    max_response_bytes: Annotated[int, Field(ge=256, le=2_097_152)] = 524_288
    allowed_content_types: tuple[str, ...] = (
        "text/html",
        "text/plain",
        "application/xhtml+xml",
    )
    user_agent: Annotated[str, Field(min_length=5, max_length=200)] = (
        "PolymatikDiscoveryInspector/1.0 (+link-metadata-check; no-auto-ingest)"
    )


@dataclass(frozen=True)
class HttpResponse:
    status_code: int
    headers: dict[str, str] = field(default_factory=dict)
    body: bytes = b""
    truncated: bool = False
    peer_ip: str | None = None


class HttpTransport(Protocol):
    """Connect only to resolved_ips, preserving URL TLS/Host identity; no redirects/proxy."""

    async def get(
        self,
        url: str,
        *,
        resolved_ips: tuple[str, ...],
        headers: dict[str, str],
        timeout_seconds: float,
        max_bytes: int,
    ) -> HttpResponse: ...


async def resolve_and_validate_host(url: str, dns_resolver: DnsResolver) -> tuple[str, ...]:
    """Validate URL safety and verify every resolved IP is globally routable."""
    validate_safe_public_url(url)
    host = (urlsplit(url).hostname or "").encode("idna").decode("ascii").lower()
    try:
        resolved = tuple(await dns_resolver(host))
    except Exception as exc:
        raise ValueError("DNS_RESOLUTION_FAILED") from exc
    if not resolved or len(resolved) > 16:
        raise ValueError("DNS_RESOLUTION_FAILED")
    for ip_str in resolved:
        try:
            addr = ipaddress.ip_address(ip_str)
        except (ValueError, TypeError):
            raise ValueError("DNS_RESOLUTION_FAILED") from None
        if not addr.is_global:
            raise ValueError("SSRF_NON_GLOBAL_IP")
    return tuple(dict.fromkeys(str(ipaddress.ip_address(ip)) for ip in resolved))


def _parse_retry_after(headers: dict[str, str]) -> float:
    for key, value in headers.items():
        if key.lower() == "retry-after":
            try:
                parsed = float(value.strip())
                return max(0.0, min(parsed, 30.0))
            except ValueError:
                return 0.0
    return 0.0


def _header(headers: dict[str, str], name: str) -> str:
    target = name.lower()
    for key, value in headers.items():
        if key.lower() == target:
            return value
    return ""


def _extract_title_and_text(raw_html: str) -> tuple[str | None, str]:
    title_match = _TITLE_RE.search(raw_html)
    title = (
        sanitize_untrusted_text(html.unescape(title_match.group(1)), max_len=240, fallback="")
        if title_match
        else None
    )
    if title == "":
        title = None
    no_scripts = _SCRIPT_STYLE_RE.sub(" ", raw_html)
    plain = sanitize_untrusted_text(
        html.unescape(no_scripts),
        max_len=600,
        fallback="Inspected original public HTML document.",
    )
    return title, plain


class GuardedHttpInspector:
    """InspectionAdapter with hop-by-hop SSRF/DNS validation, byte caps, and no paywall bypass."""

    def __init__(
        self,
        *,
        transport: HttpTransport,
        dns_resolver: DnsResolver,
        policy: SafeHttpInspectionPolicy | None = None,
    ) -> None:
        self.transport = transport
        self.dns_resolver = dns_resolver
        self.policy = policy or SafeHttpInspectionPolicy()

    def _blocked(
        self,
        *,
        error_code: str,
        observation: str,
        access_limitations: str,
        observed_format: str = "Blocked or unsupported original response",
    ) -> InspectionResult:
        return InspectionResult(
            outcome="blocked",
            verified_title=None,
            source=None,
            publisher=None,
            author_or_creator=None,
            observed_format=observed_format,
            kind=None,
            inspected_section="Original HTTP inspection",
            observation=sanitize_untrusted_text(observation, max_len=500),
            access_status="blocked",
            access_limitations=sanitize_untrusted_text(access_limitations, max_len=500),
            rights_summary="not_checked",
            rights_evidence_url=None,
            rights_limitations="Original content could not be inspected; rights remain unchecked.",
            needs_corroboration=False,
            corroboration_reason="Blocked before substantive content inspection.",
            error_code=error_code,
        )

    async def inspect(self, lead: SearchLead) -> InspectionResult:
        try:
            # One deadline includes DNS and every redirect, not a fresh budget per hop.
            async with asyncio.timeout(self.policy.timeout_seconds):
                return await self._inspect(lead)
        except TimeoutError:
            raise ProviderTransientError("HTTP_INSPECTION_TIMEOUT") from None
        except OSError:
            # Provider exceptions may contain complete URLs, credentials or response bodies.
            raise ProviderTransientError("HTTP_TRANSPORT_UNAVAILABLE") from None

    async def _inspect(self, lead: SearchLead) -> InspectionResult:
        current_url = lead.url
        request_headers = {
            "User-Agent": self.policy.user_agent,
            "Accept": "text/html, text/plain;q=0.9, application/xhtml+xml;q=0.8",
        }

        response: HttpResponse | None = None
        for hop in range(self.policy.max_redirects + 1):
            try:
                resolved_ips = await resolve_and_validate_host(current_url, self.dns_resolver)
            except ValueError as exc:
                code = str(exc)
                if hop > 0 and code == "UNSAFE_PUBLIC_URL":
                    code = "UNSAFE_REDIRECT_TARGET"
                return self._blocked(
                    error_code=code,
                    observation=f"Blocked unsafe target or non-global host ({code}).",
                    access_limitations=f"Inspection aborted at hop {hop}: {code}.",
                )

            try:
                response = await self.transport.get(
                    current_url,
                    resolved_ips=resolved_ips,
                    headers=request_headers,
                    timeout_seconds=self.policy.timeout_seconds,
                    max_bytes=self.policy.max_response_bytes,
                )
            except ValueError as exc:
                code = str(exc)
                if code not in {"TRANSPORT_PEER_MISMATCH", "RESPONSE_HEADERS_TOO_LARGE"}:
                    code = "HTTP_TRANSPORT_INVALID"
                return self._blocked(
                    error_code=code,
                    observation="Transport refused an invalid or unsafe response.",
                    access_limitations="No response content was accepted.",
                )
            try:
                peer = str(ipaddress.ip_address(response.peer_ip or ""))
            except ValueError:
                peer = ""
            if peer not in resolved_ips:
                return self._blocked(
                    error_code="TRANSPORT_PEER_MISMATCH",
                    observation="Transport did not attest a connection to a validated address.",
                    access_limitations="Response rejected before redirect or content inspection.",
                )

            if response.status_code in _REDIRECT_CODES:
                if hop >= self.policy.max_redirects:
                    return self._blocked(
                        error_code="TOO_MANY_REDIRECTS",
                        observation="Redirect limit exceeded without reaching final public page.",
                        access_limitations=f"Exceeded max_redirects={self.policy.max_redirects}.",
                    )
                location = _header(response.headers, "location").strip()
                if not location:
                    return self._blocked(
                        error_code="INVALID_REDIRECT",
                        observation="Redirect response omitted Location header.",
                        access_limitations="Missing redirect Location header.",
                    )
                next_url = urljoin(current_url, location)
                try:
                    validate_safe_public_url(next_url)
                except ValueError:
                    return self._blocked(
                        error_code="UNSAFE_REDIRECT_TARGET",
                        observation="Redirect pointed to non-HTTPS, private, or unsafe URL.",
                        access_limitations="Blocked unsafe redirect target.",
                    )
                current_url = next_url
                continue
            break

        assert response is not None
        status = response.status_code
        if status in _TRANSIENT_CODES:
            retry_after = _parse_retry_after(response.headers)
            code = "HTTP_429_RATE_LIMITED" if status == 429 else f"HTTP_{status}_TRANSIENT"
            raise ProviderTransientError(code, retry_after_seconds=retry_after)

        if status != 200:
            return self._blocked(
                error_code=f"HTTP_{status}_BLOCKED",
                observation=f"Original host returned HTTP {status}; no content inspected.",
                access_limitations=f"Permanent HTTP {status} response; not retried.",
            )

        if response.truncated or len(response.body) > self.policy.max_response_bytes:
            return self._blocked(
                error_code="RESPONSE_TOO_LARGE",
                observation="Original response exceeded bounded inspection byte budget.",
                access_limitations=(
                    f"Exceeded max_response_bytes={self.policy.max_response_bytes}."
                ),
            )

        if _header(response.headers, "content-encoding").strip().lower() not in ("", "identity"):
            return self._blocked(
                error_code="UNSUPPORTED_CONTENT_ENCODING",
                observation="Compressed content is not decoded by this bounded inspector.",
                access_limitations="Only identity-encoded bounded HTML/text is inspected.",
            )

        raw_ct = _header(response.headers, "content-type")
        media_type = raw_ct.split(";")[0].strip().lower() if raw_ct else ""
        if media_type not in self.policy.allowed_content_types:
            return self._blocked(
                error_code="UNSUPPORTED_CONTENT_TYPE",
                observation=f"Unsupported media type '{media_type or 'missing'}' not parsed.",
                access_limitations=(
                    "Only bounded HTML/text responses are inspected by GuardedHttpInspector."
                ),
                observed_format=f"Unsupported media type ({media_type or 'unknown'})",
            )

        decoded = response.body.decode("utf-8", errors="replace")
        if _CHALLENGE_OR_PAYWALL_RE.search(decoded):
            return self._blocked(
                error_code="ACCESS_CHALLENGE_OR_PAYWALL",
                observation=(
                    "Page presented an anti-bot challenge, login wall, or paywall; "
                    "no bypass attempted."
                ),
                access_limitations=(
                    "Access challenge or paywall prevented reading original content."
                ),
            )

        title, plain_text = _extract_title_and_text(decoded)
        host = (urlsplit(current_url).hostname or "unknown-host").lower()
        return InspectionResult(
            outcome="ok",
            verified_title=title or lead.title,
            source=host,
            publisher=host,
            author_or_creator=None,
            observed_format="Web article" if media_type != "text/plain" else "Plain-text note",
            kind="Article",
            inspected_section="Bounded public HTML/text sample",
            observation=f"Inspected bounded public text from {host}: {plain_text[:240]}",
            access_status="public",
            access_limitations=(
                f"Sampled up to {self.policy.max_response_bytes} bytes of public text; "
                "visual media and interactive controls untested."
            ),
            rights_summary="unknown",
            rights_evidence_url=current_url,
            rights_limitations=(
                "Public HTTP 200 establishes link access only, "
                "not reuse, cover, or ingestion rights."
            ),
            needs_corroboration=False,
            corroboration_reason=(
                "Initial bounded inspection completed; corroboration subject to editorial review."
            ),
            content_excerpt=plain_text,
        )
