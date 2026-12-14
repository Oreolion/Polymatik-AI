"""Canonical URL safety, identifier extraction, and read-only catalog identity guards."""

from __future__ import annotations

import ipaddress
import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from polymatik_agent.json_input import strict_json

MAX_URL_LENGTH = 2048
TRACKING_QUERY_PARAMS = frozenset(
    {
        "utm_source",
        "utm_medium",
        "utm_campaign",
        "utm_term",
        "utm_content",
        "utm_id",
        "fbclid",
        "gclid",
        "mc_cid",
        "mc_eid",
    }
)
YOUTUBE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
DOI_RE = re.compile(r"^10\.\d{4,9}/[-._;()/:A-Za-z0-9]+$")
ISBN_CLEAN_RE = re.compile(r"[^0-9Xx]")
TITLE_WS_RE = re.compile(r"\s+")

DuplicateMatchStatus = Literal["unique", "duplicate", "held_overlap", "unresolved"]


def validate_safe_public_url(value: str) -> str:
    """Validate an HTTPS public URL while preserving meaningful query/fragment locators."""
    if (
        not isinstance(value, str)
        or not value
        or len(value) > MAX_URL_LENGTH
        or any(ord(c) <= 0x20 or ord(c) >= 0x7F for c in value)
        or "\\" in value
    ):
        raise ValueError("UNSAFE_PUBLIC_URL")
    try:
        parsed = urlsplit(value)
    except ValueError:
        raise ValueError("UNSAFE_PUBLIC_URL") from None

    host = parsed.hostname or ""
    if (
        parsed.scheme.lower() != "https"
        or not host
        or parsed.username is not None
        or parsed.password is not None
        or parsed.port not in (None, 443)
        or "%" in host
        or host.endswith(".")
        or host.lower() == "localhost"
        or host.lower().endswith((".localhost", ".local", ".internal"))
    ):
        raise ValueError("UNSAFE_PUBLIC_URL")

    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        if "." not in host:
            raise ValueError("UNSAFE_PUBLIC_URL") from None
    else:
        if not address.is_global:
            raise ValueError("UNSAFE_PUBLIC_URL")

    try:
        host.encode("idna").decode("ascii")
    except UnicodeError:
        raise ValueError("UNSAFE_PUBLIC_URL") from None

    return value


def normalize_url_for_comparison(value: str) -> str:
    """Normalize safe URL components for duplicate comparison without dropping meaningful params."""
    validate_safe_public_url(value)
    parsed = urlsplit(value)
    host = (parsed.hostname or "").encode("idna").decode("ascii").lower()
    if host.startswith("www."):
        host = host[4:]
    authority = f"[{host}]" if ":" in host else host
    path = parsed.path or "/"
    if path != "/" and path.endswith("/"):
        path = path.rstrip("/")
    query_pairs = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=True)
        if k.lower() not in TRACKING_QUERY_PARAMS
    ]
    query_pairs.sort()
    query = urlencode(query_pairs, doseq=True)
    fragment = parsed.fragment or ""
    return urlunsplit(("https", authority, path, query, fragment))


def extract_youtube_video_id(value: str) -> str | None:
    """Extract an 11-char YouTube video ID only from exact supported youtube.com / youtu.be URLs."""
    try:
        validate_safe_public_url(value)
    except ValueError:
        return None
    parsed = urlsplit(value)
    host = (parsed.hostname or "").lower()
    if host in {"www.youtube.com", "youtube.com"} and parsed.path == "/watch":
        v_values = [v for k, v in parse_qsl(parsed.query, keep_blank_values=True) if k == "v"]
        if len(v_values) == 1 and YOUTUBE_ID_RE.fullmatch(v_values[0]):
            return v_values[0]
        return None
    if host == "youtu.be":
        candidate = parsed.path.lstrip("/")
        if "/" not in candidate and YOUTUBE_ID_RE.fullmatch(candidate):
            return candidate
    return None


def normalize_doi(value: str) -> str:
    """Normalize a DOI string or doi.org URL to canonical lowercase form."""
    cleaned = value.strip()
    for prefix in ("https://doi.org/", "http://doi.org/", "https://dx.doi.org/", "doi:"):
        if cleaned.lower().startswith(prefix):
            cleaned = cleaned[len(prefix) :].strip()
            break
    if not DOI_RE.fullmatch(cleaned):
        raise ValueError("INVALID_DOI")
    return cleaned.lower()


def normalize_isbn(value: str) -> str:
    """Normalize an ISBN-10 or ISBN-13 string to uppercase digits/X."""
    cleaned = ISBN_CLEAN_RE.sub("", value).upper()
    if len(cleaned) == 10 and cleaned[:9].isdigit() and (cleaned[9].isdigit() or cleaned[9] == "X"):
        return cleaned
    if len(cleaned) == 13 and cleaned.isdigit():
        return cleaned
    raise ValueError("INVALID_ISBN")


def _normalize_title(title: str) -> str:
    return TITLE_WS_RE.sub(" ", title.strip().casefold())


@dataclass(frozen=True)
class IdentityCheckResult:
    status: DuplicateMatchStatus
    matched_id: str | None
    matched_by: str | None
    is_held: bool
    reason: str


class CatalogIdentityIndex:
    """Read-only canonical/alias/held identity index loaded from existing catalog manifests."""

    def __init__(
        self,
        *,
        canonical_ids: set[str],
        held_ids: set[str],
        aliases: dict[str, str],
        url_to_id: dict[str, str],
        youtube_to_id: dict[str, str],
        doi_to_id: dict[str, str],
        isbn_to_id: dict[str, str],
        title_to_ids: dict[str, list[str]],
    ) -> None:
        self._canonical_ids = frozenset(canonical_ids)
        self._held_ids = frozenset(held_ids)
        self._aliases = dict(aliases)
        self._url_to_id = dict(url_to_id)
        self._youtube_to_id = dict(youtube_to_id)
        self._doi_to_id = dict(doi_to_id)
        self._isbn_to_id = dict(isbn_to_id)
        self._title_to_ids = {k: tuple(sorted(set(v))) for k, v in title_to_ids.items()}

    @property
    def canonical_count(self) -> int:
        return len(self._canonical_ids)

    @property
    def held_count(self) -> int:
        return len(self._held_ids)

    @property
    def held_ids(self) -> frozenset[str]:
        return self._held_ids

    @classmethod
    def empty(cls) -> CatalogIdentityIndex:
        return cls(
            canonical_ids=set(),
            held_ids=set(),
            aliases={},
            url_to_id={},
            youtube_to_id={},
            doi_to_id={},
            isbn_to_id={},
            title_to_ids={},
        )

    @classmethod
    def from_repo_files(cls, repo_root: Path) -> CatalogIdentityIndex:
        """Load existing read-only catalog identities without mutating any repository file."""
        staging = strict_json((repo_root / "assets" / "catalog_staging.json").read_bytes())
        review = strict_json((repo_root / "catalog" / "initial-review.json").read_bytes())
        aliases_raw = strict_json((repo_root / "assets" / "id_aliases.json").read_bytes())
        candidates = strict_json((repo_root / "catalog" / "catalog_candidates.json").read_bytes())

        canonical_ids: set[str] = set()
        held_ids: set[str] = set()
        aliases: dict[str, str] = {}
        url_to_id: dict[str, str] = {}
        youtube_to_id: dict[str, str] = {}
        doi_to_id: dict[str, str] = {}
        isbn_to_id: dict[str, str] = {}
        title_to_ids: dict[str, list[str]] = {}

        for entry in review["entries"]:
            if entry["decision"] == "held":
                held_ids.add(entry["id"])

        for item in staging["items"]:
            cid = item["id"]
            canonical_ids.add(cid)
            norm_url = normalize_url_for_comparison(item["url"])
            url_to_id[norm_url] = cid
            yt = extract_youtube_video_id(item["url"])
            if yt:
                youtube_to_id[yt] = cid
            title_to_ids.setdefault(_normalize_title(item["title"]), []).append(cid)

        for alias_row in aliases_raw:
            aliases[alias_row["old_run_id"]] = alias_row["canonical_id"]

        for cand in candidates:
            cid = cand["id"]
            norm_url = normalize_url_for_comparison(cand["url"])
            existing = url_to_id.get(norm_url)
            if existing is not None:
                if cid != existing:
                    aliases[cid] = existing
                continue
            canonical_ids.add(cid)
            url_to_id[norm_url] = cid
            yt = extract_youtube_video_id(cand["url"])
            if yt:
                youtube_to_id[yt] = cid
            title_to_ids.setdefault(_normalize_title(cand["title"]), []).append(cid)

        return cls(
            canonical_ids=canonical_ids,
            held_ids=held_ids,
            aliases=aliases,
            url_to_id=url_to_id,
            youtube_to_id=youtube_to_id,
            doi_to_id=doi_to_id,
            isbn_to_id=isbn_to_id,
            title_to_ids=title_to_ids,
        )

    def _result_for_match(self, matched_id: str, matched_by: str) -> IdentityCheckResult:
        is_held = matched_id in self._held_ids
        if is_held:
            return IdentityCheckResult(
                status="held_overlap",
                matched_id=matched_id,
                matched_by=matched_by,
                is_held=True,
                reason=(
                    f"Matches held canonical resource '{matched_id}' by {matched_by}; "
                    "held entries cannot be reactivated or silently merged."
                ),
            )
        return IdentityCheckResult(
            status="duplicate",
            matched_id=matched_id,
            matched_by=matched_by,
            is_held=False,
            reason=f"Matches existing canonical resource '{matched_id}' by {matched_by}.",
        )

    def check(
        self,
        *,
        proposed_id: str,
        canonical_url: str,
        title: str,
        doi: str | None = None,
        isbn: str | None = None,
    ) -> IdentityCheckResult:
        """Check a lead against existing canonical IDs, aliases, URLs, provider IDs, and titles."""
        norm_url = normalize_url_for_comparison(canonical_url)

        if proposed_id in self._canonical_ids:
            return self._result_for_match(proposed_id, "canonical_id")
        if proposed_id in self._aliases:
            return self._result_for_match(self._aliases[proposed_id], "alias_id")
        if norm_url in self._url_to_id:
            return self._result_for_match(self._url_to_id[norm_url], "canonical_url")

        yt_id = extract_youtube_video_id(canonical_url)
        if yt_id and yt_id in self._youtube_to_id:
            return self._result_for_match(self._youtube_to_id[yt_id], "youtube_video_id")

        if doi:
            norm_doi = normalize_doi(doi)
            if norm_doi in self._doi_to_id:
                return self._result_for_match(self._doi_to_id[norm_doi], "doi")

        if isbn:
            norm_isbn = normalize_isbn(isbn)
            if norm_isbn in self._isbn_to_id:
                return self._result_for_match(self._isbn_to_id[norm_isbn], "isbn")

        norm_title = _normalize_title(title)
        title_matches = self._title_to_ids.get(norm_title)
        if title_matches:
            first = title_matches[0]
            return IdentityCheckResult(
                status="unresolved",
                matched_id=first,
                matched_by="title_only",
                is_held=first in self._held_ids,
                reason=(
                    f"Matches title of '{first}' with distinct URL/provider identity; "
                    "title alone cannot establish equivalence and requires human review."
                ),
            )

        return IdentityCheckResult(
            status="unique",
            matched_id=None,
            matched_by=None,
            is_held=False,
            reason="No existing canonical ID, alias, URL, provider ID, or title collision found.",
        )

    def snapshot_summary(self) -> str:
        return json.dumps(
            {
                "canonical_count": self.canonical_count,
                "held_count": self.held_count,
                "alias_count": len(self._aliases),
            },
            sort_keys=True,
        )
