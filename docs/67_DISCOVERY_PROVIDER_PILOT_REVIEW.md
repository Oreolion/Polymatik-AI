# 67 — Discovery Provider, Inspection Policy & Pilot Review (`CD-03a`)

**Status:** Review packet and offline HTTP/budget guardrails prepared (`CD-03a`). **No live external provider, credential, or paid API call is authorized or enabled.** Live pilot execution (`CD-03b`) remains blocked until the owner approves a specific provider, evaluator model, and hard monetary cap below.

---

## 1. Candidate Web Search Provider Review (General Discovery First)

Start with **one** general semantic educational search provider for a bounded manual pilot; defer specialist adapters (`YouTube Data API`, `Open Library`/`Google Books`, `OpenAlex`/`Crossref`, institutional RSS) until their marginal value is measured and their separate terms reviews (`M3-04`) pass.

| Option | Strengths for Polymatik AI | Terms, Retention & Risk Checks Required Before `CD-03b` |
| --- | --- | --- |
| **Exa Search API** *(primary pilot candidate)* | Neural/semantic search suited to original university lectures, open textbooks, and cross-disciplinary monographs rather than SEO-heavy snippets. | Verify current account pricing/free-tier quota on owner's account; confirm permitted metadata caching/retention; confirm whether search snippets vs live page inspection are used; keep `EXA_API_KEY` server-only in ignored local `.env`. Ref: [Exa docs](https://docs.exa.ai/). |
| **Brave Search API / Tavily** *(alternatives)* | Straightforward REST search APIs with predictable per-query tiers. | Verify commercial/non-commercial terms, storage/retention clauses, and educational recall quality against Exa on the same pilot queries before adopting. |
| **OpenAlex / Crossref / Institutional RSS** *(later specialist layer)* | Low-cost scholarly metadata (DOIs, versions, retractions) and curated institutional feeds. | Metadata access is not full-text ingestion permission; defer until general discovery workflow and human review queue are proven. |
| **YouTube Data API v3** *(deferred to `M3-04`)* | Structured video identity, channel attribution, and availability checks. | Must pass separate `M3-04` terms review covering [Developer Policies](https://developers.google.com/youtube/terms/developer-policies), [Derived Metrics](https://developers.google.com/youtube/terms/derived-metrics-policy), quota cost, refresh/delete obligations, and transcript/thumbnail restrictions. |

**Honesty note:** No live provider account entitlements, current per-call pricing tables, or API keys were inspected in `CD-03a`. Exact pricing and retention clauses must be verified on the owner's account at `CD-03b` authorization.

---

## 2. Original-Source HTTP Inspection Policy (`GuardedHttpInspector`)

Search snippets are **discovery leads only**, never substantive verification. Live original-source inspection is governed by `services/agent/src/polymatik_agent/discovery/http_guard.py`:

- **Hop-by-hop SSRF & DNS-rebinding defense:** Never use automatic redirect following. Every initial URL and every `301/302/303/307/308` redirect target must pass `validate_safe_public_url()` (HTTPS only, port 443/default, no credentials, no `localhost`/`.local`/`.internal`) **and** `resolve_and_validate_host()` confirming every resolved IPv4/IPv6 address is globally routable (`addr.is_global`). Any loopback, private, link-local, or cloud metadata IP (`169.254.169.254`, `10.x`, `127.x`, `::1`, `fc00::/7`) fails closed (`SSRF_NON_GLOBAL_IP` / `UNSAFE_REDIRECT_TARGET`). DNS validation alone does not bind a socket; the 14 December closure below adds that connection-level requirement.
- **Hard operational limits (`SafeHttpInspectionPolicy`):** `timeout_seconds=15.0`, `max_redirects=5`, `max_response_bytes=524_288` (`512 KiB` decoded cap), strict `allowed_content_types` (`text/html`, `text/plain`, `application/xhtml+xml`). Oversize responses (`RESPONSE_TOO_LARGE`) and binary/PDF files (`UNSUPPORTED_CONTENT_TYPE`) return `outcome="blocked"` rather than crashing or streaming unbounded bodies.
- **No cookies, credentials, or bypass:** Request headers never include cookies or authorization headers. Any `401/403/404/410/451` response or anti-bot/paywall/CAPTCHA marker (`cf-turnstile`, `g-recaptcha`, `hcaptcha`, `verify you are human`, paywall gates) returns `outcome="blocked"` (`ACCESS_CHALLENGE_OR_PAYWALL`) immediately — never retried and never bypassed.
- **Transient vs permanent errors:** `429/502/503/504` parse bounded `Retry-After` (capped at 30s) and raise `ProviderTransientError` so the LangGraph `inspect` node retries within `max_attempts` with linked `prior_action_id`.
- **Rights & sanitization:** HTTP `200` always records `rights_summary="unknown"` (`source_ingestion="unknown"`) unless a separate verified rights assessment establishes explicit terms. `<script>`, `<style>`, and HTML tags are stripped before saving bounded observations/excerpts.

---

## 3. Fail-Closed Pilot Budget Gate (`PilotBudgetGate`)

Before any live adapter may execute in `CD-03b`, `PilotBudgetGate.require_authorized()` enforces:
1. `live_enabled == True` (defaults to `False` → `LIVE_PILOT_DISABLED`).
2. `provider_approved == True` (defaults to `False` → `PROVIDER_NOT_APPROVED`).
3. Explicit `max_usd_cap` set (`0 < max_usd_cap <= 25.0` initial pilot ceiling → `MONETARY_CAP_REQUIRED`).
4. `estimated_unit_cost_usd * estimated_calls <= max_usd_cap` (`ESTIMATED_COST_EXCEEDS_CAP`).

Recommended initial one-run pilot defaults (subject to owner approval):
- `max_search_queries = 4`, `max_distinct_leads = 12`, `max_original_inspections = 8`, `max_corroborations = 3`, `max_candidate_evaluations = 6`, `max_model_tokens = 20_000`, `max_run_wall_seconds = 300`, `dry_run = False` writing **file-only** staging artifacts under `.cache/cd03-pilot/` (never touching Neon DB, `catalog/`, `assets/`, or `evidence_*`).

---

## 4. Owner Authorization Checklist Required to Unlock `CD-03b`

To authorize the bounded live pilot (`CD-03b`), please confirm:
1. **Approved search provider:** e.g., `Exa` (or specify alternative) and confirmation that you reviewed its API terms and placed its key in your ignored local `.env` (never paste keys in chat).
2. **Approved evaluator model (or manual/offline-only evaluation):** specify which model/provider may score inspected excerpts during the pilot, or keep evaluation manual/offline while piloting search + guarded HTTP inspection only.
3. **Hard monetary cap (`max_usd_cap`):** exact USD ceiling for the single manual pilot run (e.g., `$1.00` or `$2.00`).
4. **Target subjects for pilot (2–3 subjects):** e.g., `Mathematics`, `Physics`, `Engineering` (1–2 target resources each, strictly file-only output for manual owner review).

## 5. CD-03a connection-bound transport closure — 14 December

The earlier injectable transport accepted a URL but not the validated addresses.
A conventional HTTP client could therefore resolve the hostname again after its
safety check. The prepared `PinnedHttpsTransport` now connects only to the vetted
numeric address list (at most 16), checks the socket peer **before sending HTTP**,
and preserves the original host for verified TLS SNI/certificate matching and the
HTTP Host header. An inspector rejects responses without a matching peer receipt
before processing redirects or source content. Redirects trigger fresh validation;
there is no proxy, cookie jar, authorization forwarding or automatic redirect path.

One inspector deadline covers DNS and the whole redirect chain. Socket timeouts,
a shutdown watchdog and cancellation interrupt blocked worker reads. The transport
reads at most the body cap plus one detection byte, closes responses/sockets, and
returns only the cap. Compressed responses are refused rather than decompressed
without a decoded-byte budget. Invalid HTTP framing, transport errors and missing
peer receipts expose fixed error codes, not raw exception/response text. Only
HTTP 200 is considered for text inspection; it still grants no reuse rights.

The implementation uses the installed Python standard library; certificate and
hostname verification remain enabled. See [Python TLS hostname handling](https://docs.python.org/3.12/library/ssl.html#ssl.SSLContext.wrap_socket)
and [HTTP client behavior](https://docs.python.org/3.12/library/http.client.html).
Tests use fake sockets/TLS wrapping and injected DNS; they prove the connection
arguments, privacy, bounded reads, failure and cancellation paths without external
traffic. They do **not** prove a real remote TLS handshake, DNS resolver deployment,
provider terms, factual quality or pilot cost. The CLI remains fixture-only and
does not instantiate this transport. Live pilot sign-off above is still required.
