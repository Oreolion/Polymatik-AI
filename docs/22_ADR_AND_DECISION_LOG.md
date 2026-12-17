# 22 — Architecture Decision Records and Open Decision Register

### 2026-12-17 — M1-01m mobile Neon Auth compatibility ADR & live PKCE implementation

Owner approves Option A (`docs/74`). Retained Neon-managed Better Auth as the
single identity issuer rather than introducing a second IdP or relying on
15-minute unrevocable EdDSA JWTs. Installed SDK 58 bundled
`expo-secure-store@58.0.2`, `expo-web-browser@58.0.6`, and `expo-crypto@58.0.7`
in `apps/mobile`. Mounted `createManagedBearerVerifier` in `apps/api/src/worker.ts`
(guarded by `hasManagedAuthConfig(env)` so unconfigured Workers fail closed
with `401`) and enabled omitted-`Origin` non-GET private mutations in
`apps/api/src/index.ts` only when `Authorization: Bearer` is present, `Cookie`
is absent, and `verifyBearer` is mounted.

Implemented stateless Web Crypto HMAC + AES-256-GCM PKCE handoff on `apps/web`
(`/api/auth/mobile/{start,complete,exchange,sign-out}`), binding a 90-second
encrypted code to the device's PKCE S256 challenge so raw session tokens never
appear in `polymatik://auth/callback` URLs and sign-out revokes immediately on
Neon Auth. Rollback reverts `apps/api` Bearer mounting, removes the 4 web
mobile-auth routes and `apps/mobile` SecureStore/OAuth wiring, and restores
`package.json` / `pnpm-lock.yaml`. Evidence: `docs/24`, `docs/74`.

### 2026-12-17 — UI-08 / M1-05m mobile Catalog v2 + native resource detail before native auth

Owner directs proceeding with mobile implementation. Resume `apps/mobile` by
connecting Discover, Search, Library, and a new native `/resources/[id]` stack
route directly to the existing `@polymatik/api-client` Catalog v2 contract
(`GET /v2/resources`, `GET /v2/resources/{id}`) and `@polymatik/domain-types/catalog-v2`
rather than installing new native auth/storage packages (`expo-secure-store`,
`expo-image`, `AsyncStorage`) before a dedicated native OAuth compatibility ADR.

Require explicit `EXPO_PUBLIC_API_ORIGIN` (`https:` by default; LAN `http:` only
with `EXPO_PUBLIC_ALLOW_INSECURE_HTTP=true`; credentials/paths/unsafe schemes
rejected) and fail closed to the honest 4-item offline preview when unset so
zero-network CI and offline local dev remain deterministic. Keep `src/api.ts` and
`src/catalog.ts` free of React Native runtime imports so Node contract tests
verify them directly against `apps/api/src/index.ts`. Map `@babel/runtime/*` in
`apps/mobile/package.json`'s `jest.moduleNameMapper` so pnpm isolated linking
resolves Babel helpers emitted when transforming sibling workspace packages.

Alternatives rejected: adding unapproved native dependencies or custom dev
builds, hardcoding a production origin or localhost assumption, or wiring fake
mobile sign-in before an Expo Neon Auth ADR. Rollback reverts the mobile source,
Jest `moduleNameMapper`, tests, and `docs/72`. Evidence: `docs/24` and `docs/72`.

### 2026-12-15 — CD-04a file-only digest-bound human-review planner before DB apply

Owner selects `CD-04a` to close the human-in-the-loop review and publication-planning
contract offline before enabling live discovery (`CD-03b`) or SQL publication (`CD-04b`).
Implement `review.py` and `--plan`-only `review_cli.py` under
`services/agent/src/polymatik_agent/discovery/` rather than introducing an `--apply`
database writer or UI moderation surface in the same ticket.

Every human `approve` decision must carry the exact SHA-256 `candidate_digest` of
the exported candidate record and an explicit `CoverApprovalRef` (`cover_asset_key`
matching `resource-covers/<id>/cover-vN.webp` with `cover_license_verified=True`),
and every planned candidate is re-verified against both the deterministic `CD-01`
eligibility gate and the live `CatalogIdentityIndex` (`155` canonical / `6` held).
Any digest mismatch, held/duplicate identity conflict, missing cover approval, or
ineligible candidate sets `ready_for_apply = False` and emits structured
`PlanConflict` codes.

Alternatives rejected: auto-approving rubric-passing candidates, binding decisions
by `candidate_id` alone without content digests, or writing directly to Neon before
a separate fixed-child SQL proof (`CD-04b`). Rollback removes only `review.py`,
`review_cli.py`, `test_discovery_review.py`, `__init__.py` exports, and `docs/71`.
Evidence: `docs/24` and `docs/71`.

### 2026-12-15 — CD-08a additive interest-pool-v2 behind explicit flag, subjects-v1 retained

Owner selects `CD-08a` after `CD-07` quantified `74.77% / 97.10%` pool starvation
and `10.32% → 12.70%` adjacent publisher repetition. Implement `interest-pool-v2`
as an additive, unmounted module (`apps/api/src/feed-retrieval.ts`) rather than
mutating `apps/api/src/feed.ts` or `catalog-v2.ts` in place, because
`db/migrations/0005_feed_persistence.sql` enforces `CHECK (policy = 'subjects-v1')`
on `polymatik.feed_batches`.

Use a deterministic **60/20/20** primary/secondary/exploration pool split within
`FEED_POOL_LIMIT = 100` (with automatic fallback to balanced 15-subject round-robin
on cold start) and calibrated `-1 / -1.5` publisher diversity in `rankFeedV2`.
Ablation proved that reserving 20 slots for secondary cross-disciplinary matches is
essential at 10k scale so the 3rd-consecutive-topic guard retains relevant bridges,
and that heavier `-2 / -4` publisher penalties regress `precision@5`. Head-to-head
evaluation (`docs/70`) shows `3.08× / 4.26×` pool recall lift at 1k/10k, `+0.1357`
Precision@10, `+0.0305` NDCG@10, `0.00%` adjacent publisher repetition, and zero
contract/leakage regressions.

Alternatives rejected: relaxing `0005` in place, mounting `interest-pool-v2`
before a separate policy-constraint migration and Neon `EXPLAIN ANALYZE`, or adding
unapproved embedding providers before measuring deterministic retrieval gains.
Rollback removes only `feed-retrieval.ts`, `feed-ab-comparison.mjs`,
`feed-retrieval-v2.test.mjs`, and `docs/70`. Evidence: `docs/24` and `docs/70`.

### 2026-12-15 — CD-07 offline growing-pool feed baseline before hybrid ranking

Owner authorizes benchmarking the unchanged `subjects-v1` recommender and
`postgresFeedCandidates()` pool cap across `149`, `1,000`, and `10,000` synthetic
catalogs before proposing retrieval or ranking changes (`CD-08`). Add a separate
offline evaluation suite (`tests/evaluation/feed-growing-pool.mjs`,
`feed-growing-pool-fixtures.json`, `tests/contracts/feed-growing-pool.test.mjs`)
while preserving `feed-baseline.mjs`, `apps/api/src/feed.ts`, and
`apps/api/src/catalog-v2.ts` unchanged.

Benchmarking directly against the real `postgresFeedCandidates()` contract via an
in-memory SQL simulator avoids baseline drift and proves two actionable findings
(`docs/69`): (1) the subject-agnostic 100-item round-robin cap starves `74.77%`
of relevant resources at 1k and `97.10%` at 10k, preventing newly discovered
higher-`sort_order` resources from reaching `rankFeed()`; (2) `subjects-v1` has
zero duplicate/dismissed/withdrawn exposure and `100%` valid reasons at all
scales, with `10.32% → 12.70%` adjacent publisher repetition.

Alternatives rejected: tuning hybrid ranking weights without a scale baseline,
mutating `feed-baseline.mjs`, or injecting synthetic rows into Neon. Zero live
SQL, API keys, dependencies, or runtime changes occur. Rollback removes only the
new `CD-07` evaluation/test/report files. Evidence and limits: `docs/24` and
`docs/69`.

### 2026-12-14 — account study retained child scope approved

Owner explicitly approves docs68's fixed-child operation: retain only migration
0010 on `dev-catalog-expansion` (`br-muddy-bar-zayn69jl`), test existing restricted
LOGIN connections and overlapping committed writers, then remove only two new
synthetic subjects and their study fixtures. Shared development is a read-only
preservation comparison; production, Auth users, new roles/passwords, imports and
deployment are excluded. This replaces neither the already accepted rollback
proof nor a future shared-development decision. The agent attempt stops at CLI
inventory, before connections/SQL; read-only diagnosis is `NEON_CLI_NOT_CACHED`.
Approval persists for the same exact operation; no successful SQL claim follows.

Use an explicit operator with fixed inventory/URI/checksum guards rather than
startup/CI migration hooks. Require true LOGIN identity and a `pg_locks`-observed
waiter; owner SET ROLE or Promise.all alone cannot establish these gates. Report
ambiguous COMMIT as unknown, retain committed schema after verification failure,
and recheck source/private data even on failure. Implementation, evidence and
recovery: docs24/68. No new provider, dependency or architecture reversal.

### 2026-12-08 — CD-03a SSRF-safe HTTP inspection guardrails and fail-closed pilot gate

Before authorizing any live search provider or external HTTP fetch (`CD-03b`),
implement deterministic inspection and budget guardrails in
`services/agent/src/polymatik_agent/discovery/http_guard.py` alongside the
provider/terms review packet (`docs/67`). Use a minimal stdlib-only
`HttpTransport` Protocol and injected `DnsResolver` so zero new runtime
dependencies or live sockets are introduced in `CD-03a`.

`GuardedHttpInspector` disables automatic redirect following, validates every
initial URL and redirect hop with `validate_safe_public_url()` and global-IP DNS
checking (`resolve_and_validate_host`, rejecting loopback, private, link-local,
and `169.254.169.254` metadata IPs), enforces `15s` timeout, `5` max redirects,
`512 KiB` decoded byte cap, strict `text/html`/`text/plain`/`application/xhtml+xml`
allowlist, zero cookies/auth headers, CAPTCHA/paywall refusal without bypass,
`<script>`/`<style>`/HTML stripping, `rights_summary="unknown"` on public `200`,
and `ProviderTransientError` only on `429/502/503/504`. `PilotBudgetGate` fails
closed unless `live_enabled`, `provider_approved`, and a positive `max_usd_cap`
covering estimated calls are explicitly provided.

Alternatives rejected: calling live search APIs before owner provider/cost
approval, enabling automatic HTTP redirect following, adding third-party scraping
SDKs or paywall workarounds, or silently assuming public HTTP 200 grants reuse
rights. Rollback removes `http_guard.py`, `test_discovery_http_guard.py`, its
`__init__.py` exports, and `docs/67`. Live `CD-03b` execution remains blocked on
owner sign-off (`docs/67`); evidence recorded in `docs/24`.

### 2026-12-08 — bounded offline LangGraph discovery graph and dry-run CLI (`CD-02`)

Owner authorizes implementing the offline discovery workflow on top of `CD-01`.
Keep the 10-stage discovery LangGraph (`discovery-graph-v1`) in
`services/agent/src/polymatik_agent/discovery/` (`providers.py`, `graph.py`,
`runner.py`, `cli.py`), completely separate from `polymatik_agent.graph`
(`m0-05-v1`), `app.py` (no unauthenticated discovery endpoint mounted), and
`evidence*.py` (rights-cleared quotation boundary). Inject all search, inspection,
corroboration, and evaluator adapters behind typed Protocols; default CLI execution
to `--dry-run` with offline `fixture` provider only.

Treat retrieved content and model drafts as untrusted: sanitize HTML/script/secret
patterns before action persistence and enforce `evaluate_candidate_gates`
deterministically after evaluation so invalid candidate claims downgrade to
`needs_review` (`MODEL_OUTPUT_GATE_OVERRIDE`). Enforce wall-clock timeouts,
cancellation between bounded steps, linked transient retries (`429`) without
retrying permanent blocks (`403`), budget caps with honest subject shortfalls,
action-logging compromise refusal, and `tracing_context(enabled=False)` with opt-in
sanitized `TraceSink` metadata only. Start without a Postgres checkpointer in CD-02
(deferred to a pinned-version spike in CD-04/06).

Alternatives rejected: modifying `graph.py` to handle both user Q&A and discovery,
adding a multi-agent framework, mounting an unauthenticated FastAPI route, or
connecting live search/LLM providers before CD-03 terms/budget approval. No SQL,
provider, dependency, catalog, or deployment changes occur. Rollback removes the
four CD-02 discovery modules, `test_discovery_graph.py`, `run_discovery_graph.py`,
and the offline CI step without affecting existing product code or data. Evidence
and open live/SQL gates: `docs/24` and `docs/66`.

### 2026-12-08 — offline discovery research contract reconciled to v2 catalog (`CD-01`)

Owner authorizes transferring reusable research standards, policies, and evaluation
fixtures from the read-only Mercor Academy capstone into Polymatik AI, starting with
CD-00 reconciliation and offline CD-01 before live providers or database staging.
Reconcile the capstone's seven-subject/four-kind rubric (`02_EDITORIAL_RUBRIC.md`,
`03_VERIFICATION_PROTOCOL.md`, `04_OUTPUT_CONTRACT.md`, `RUN2_PROMPT.md`, and
`RUN3_CONTRACT` + Amendment 01) with Polymatik AI's current 15-subject (`Engineering`
browse-only; 14 persisted account interests) and 7-kind (`Chapter`, `Interactive`,
`Article`, `Course`, `Video`, `Book`, `Poem`) v2 catalog contracts under
`discovery-policy-v1` / `discovery-rubric-v1` (`docs/66`).

Keep the six rubric weights (`20/20/20/15/15/10`), `>=80` qualifying threshold plus
six hard eligibility gates, single-discipline interdisciplinary honesty rule, 180–320
char description guidance, and Run 2 contemporaneous JSONL action-capture protocol for
**new automated candidates only**; never retroactively demote or fabricate scores for
the 149 already-accepted catalog entries. Place the deterministic contract under
`services/agent/src/polymatik_agent/discovery/`, separate from `graph.py` (user
baseline) and `evidence*.py` (rights-cleared quotation boundary). Enforce SSRF-safe
HTTPS URLs preserving meaningful query/fragment locators (stripping only reviewed
tracking parameters), explicit four-part rights separation (`link_metadata`,
`cover_display`, `source_ingestion`, `model_embedding`), fail-closed action logging,
and non-reactivation of the six held canonical IDs.

Alternatives rejected: reimporting Run 1–3 capstone JSONs (risks ID/alias drift and
held-cover exposure), embedding discovery logic in the Cloudflare web Worker or
reusing `graph.py`/`evidence*.py` (violates serving/rights boundaries), or claiming
capstone agent scores as independent human ground truth (`run_02_evaluation.md` and
`run_comparison.md` remain drafts). No SQL, provider, dependency, or deployment
changes occur in CD-01. Rollback reverts `docs/66`, `discovery/`, its tests/fixtures,
and the offline CI step without touching catalog, auth, or database state. Verification
evidence and remaining live/human gates: `docs/24` and `docs/66`.

### 2026-12-04 — versioned local path pilot before curriculum publication

Owner requests the next learning-plan implementation. Existing catalog resources
are insufficient for a beginner sequence, so prepare one bounded editorial draft
with primary publisher references and original activities rather than advertise
complete subject coverage. Shared path/progress contracts separate self-reported
completion from one-example practice outcomes. No ranker, agent or database
authority is added. Browser persistence is optional and visibly not account sync.

Only server `LEARNING_PATH_PREVIEW=draft-v1` enables the route/nav; query strings
cannot publish it. The ignored local flag is enabled; no provider/deployment config
or workflow is changed. Noindex and a visible draft/human-review-pending label
support review; this is a publication/visibility gate, not confidential storage.
Manual reviewer/version acceptance remains required by docs60 before a hosted
curriculum claim. Future private progress needs separately reviewed schema/RLS.
Owner banner request is a scoped detail-art CSS cap, preserving feed/video sizes.
Concrete review packet and rollback: docs62; test evidence: docs24.

### 2026-12-03 — initial video study storage stays explicit and browser-local

Owner authorizes docs60 implementation and continued video UX work. Deliver the
existing-provider viewing workspace with an ordered max20 queue, opt-in lesson
notes/manual locators, independent self-reports and download/recovery controls.
Reuse catalog identities and bounded same-origin reads. Browser records carry no
account identity or authority and are visibly shared with anyone using that
browser; no sign-in-triggered upload or personalization signal is introduced.

Alternative account persistence needs an additive private schema, RLS, revision
conflicts, deletion/copy controls and a separately reviewed development SQL
operation. That design is concrete in docs61, not executed. An automatic player
SDK/resume path is also deferred until its event/origin/consent and live playback
tests exist. No metadata rights are upgraded into transcript/full-text rights.
Stale local revisions are detected, but localStorage is not atomic collaborative
storage; Downloads are available and unsaved memory can still be lost on crashes.
Local evidence and remaining rendered gate: docs24/61.

### 2026-12-01 — isolated editorial implementation accepted, rollout separate

Owner's corrected fixed-child Python editor probe passes with 0007/0008,
editor_verified=true, forced rollback and checked source/private preservation.
Accept the transaction-only staging/activation/withdrawal design for this
isolated synthetic writer gate. No migration is committed, real corpus imported
or restricted LOGIN tested. Do not repeat the unchanged accepted probes.
Separate reader provisioning/retrieval, rights/human-label and committed
development/pilot decisions remain required. Original connection cause remains
inferred; connection succeeds after the trust correction. Receipt: docs/24/57.

### 2026-12-01 — explicit local CA input for Python evidence connections

Owner-authorized editor attempt fails before SQL; exact original driver cause
is unknown. Agent-local libpq has no default root.crt while Python platform trust
contains 52 CAs. Reuse that local trust when libpq has no configured/default root
input: export temporarily, keep verify-full/hostname checking, and clean up.
Preserve deliberate CA configuration, including failed explicit configuration;
never silently retry with weaker TLS. Apply the helper to the editor and existing
restricted reader, without adding dependencies, downloading roots or modifying
global configuration. Local CA loading/cleanup and failure-path tests pass.
Remote TLS/editor SQL remains unverified; the same child retry is now authorized
by the owner's execution. Exact result and limits: docs/24/57.
Source: [libpq certificate trust](https://www.postgresql.org/docs/18/libpq-ssl.html).

### 2026-12-01 — transaction-only editorial staging and digest-bound activation

Status: local operator/tests prepared; separate privileged child execution awaits
explicit approval after automatic review rejection. No live editor SQL ran.

Keep corpus editing out of the web/API/research runtime. Reuse validated evidence
documents and canonical file-only package digests. Stage immutable drafts without
changing active pointers. Activate only complete staged bytes/metadata/passages,
with explicit expected current-version pointers; reject stale or conflicting
plans. Retry exact state without rewriting history. Withdrawal is terminal,
version/digest-bound and remains available after catalog hiding.

Require an already-open transaction and nested savepoints so a caller catching
an action failure cannot accidentally retain partial inserts/pointer changes.
The fixed-child driver probe always forces rollback and checks preservation.
Rejected: startup auto-import, activation on stage, owner credentials in runtime,
automatic history purge, replacing immutable versions and unrestricted apply flags.
Retain reviewed-source rights, actual login and corpus relevance gates.
Scope/commands: docs/57. Driver semantics:
[Psycopg transaction contexts](https://www.psycopg.org/psycopg3/docs/basic/transactions.html).

### 2026-12-01 — candidate query-scoped evidence RLS for GIN

Status: isolated SQL accepted by owner on 1 December 2026; rollout remains pending.
The later owner rerun completes all fixture phases with GIN used=true and
fts_leakproof=false. Rollback and checked source/private preservation pass;
neither migration is committed. Actual LOGIN, Python-driver SQL and corpus/
production performance remain unverified. Exact receipt: docs/24/56.
The following failure analysis records the earlier attempt and design rationale. Owner's approved
rollback-only rehearsal reached fixture-fts and reported EVIDENCE_GIN_UNUSABLE,
with rollback and parent/child preservation confirmed. All earlier DDL/role/RLS
and FTS result assertions completed. No 0007 migration was committed.

PostgreSQL 18 marks ts_match_vq as non-LEAKPROOF. Its optimizer refuses index quals
that would have to cross a lower-security restriction. This explains the observed
RLS/GIN incompatibility as an inference supported by upstream source, not a claim
that the remote plan/proleakproof values have independently been inspected.

Prepare additive 0008; preserve every byte of 0001–0007. Append a trusted FTS
condition with AND to the existing passage-reader policy, retaining the complete
current-version/public-source predicate. The RHS uses a bounded transaction-local
polymatik.evidence_query tsquery. Empty/unset selects a fixed Boolean tautology for
complete integrity snapshots; nonempty selects matching passages only. Test that
snapshot mode includes empty vectors. Invalid queries fail, oversize queries match
nothing. A caller-controlled GUC can narrow this policy, never bypass its original
visibility condition. It is not identity or authorization.

Python clears the setting at transaction entry, sets the validated literal query
only for ranking, then clears it before complete after-read integrity checks.
Configured storage without the query-scoped policy is unavailable, never an
unindexed/package fallback. Rights, ranking version, result caps and source
rechecks are unchanged. Rehearsal applies missing 0007/0008 only in the existing
child transaction, never records either, and retains the restricted-reader GIN,
privacy, immutability and preservation assertions.

Rejected: disable/relax FORCE RLS; change built-in LEAKPROOF flags; privileged
SECURITY DEFINER search; skip the index gate; pretend tiny-fixture sequential
scans prove an indexed runtime. No new role, membership or table grant is added
by 0008. Real GIN usage and snapshot/query/reset behavior must pass before rollout;
no production latency, corpus relevance or hosted readiness follows from unit tests.

References: [PostgreSQL 18 RLS](https://www.postgresql.org/docs/18/ddl-rowsecurity.html),
[ts_match_vq catalog](https://github.com/postgres/postgres/blob/REL_18_STABLE/src/include/catalog/pg_proc.dat),
[index security checks](https://github.com/postgres/postgres/blob/REL_18_STABLE/src/backend/optimizer/path/indxpath.c).
Operator scope/results: docs/56 and docs/24.

### 2026-11-30 — subject collection browsing order

Owner requests Mathematics → Physics → Computing/Engineering → Chemistry →
Biology, continuing through connected subjects. Render feed filters and collection
index as Mathematics, Physics, Computing, Engineering, Chemistry, Biology,
Psychology, Sociology, Economics, Politics, History, Philosophy, Metaphysics,
Literature, Art. Computing appears once. This is an editorial navigation sequence
using ordinary discipline names.

Separate `subjectBrowseOrder` from canonical catalog/persisted order. Reordering
stored arrays was rejected because PostgreSQL CHECKs and validated secondary
subjects depend on it. Existing saved selections/five-subject cap stay intact.
Engineering joins read-only catalog/filter contracts, with an honest empty page;
publication and account selection require a separate taxonomy rollout. Persisted
preference/reason validators and SQL probes remain the existing fourteen choices.
No migration, content relabeling, ranking-policy, provider or publication change.
Tests/evidence: docs/24; behavior: docs/48.

### 2026-11-30 — visible account entry and isolated public evidence reader

Owner requests an accessible sign-in entry on the landing page. Add a header link
and `/sign-in` journey for the existing Google/managed-Neon flow, with anonymous
browsing and fixed local callbacks. Reuse Profile's launch boundary rather than
introduce password registration, another provider or caller-selected redirects.

For persistent public evidence, prepare immutable reviewed versions/passages and
PostgreSQL simple FTS/GIN. Keep the lexical reference for deterministic comparison;
do not call this hybrid or claim retrieval improvements before real SQL/human
labels. Python uses a separate read-only evidence role and server-only Neon URL;
product Workers retain Hyperdrive. Reusing polymatik_app was rejected because it
would give public-evidence code unnecessary private product-table authority.
0007 proposes a NOLOGIN role and new-table/view reads only; usable credentials,
isolated SQL proof and source staging/activation are separate reviewed steps.
No old SQL, live data, provider or deployment changes. Psycopg 3.3.9 is pinned by
the owner; license/distribution note, migration/rollback limits and tests: docs/55.


### 2026-11-28 - five subject interests, coordinated application/schema rollout

Owner clarifies five **subjects**, not topics. Expand current v2 selections from
three to five with shared form/contract validation and a new checksummed 0006.
Keep fourteen subjects, optional skip/edit/reset and existing rows/private guards.
Legacy v1 stays compatible with its original taxonomy. Do not mutate old SQL or
truncate choices. A UI-only increase was rejected because the existing database
would reject valid new selections. Require fixed-child rehearsal and accepted
shared-development migration before deploying the new cap. No live operation is
performed by this decision. Evidence storage follows this dependency; docs/54.

## ADR status vocabulary

### 27 November — connected resource research workflow (Accepted implementation scope)

The owner clarifies that substantial implementation means a coherent product
capability, not more disconnected helpers. Connect the existing evidence boundary
to resource-page questions, API/BFF validation and source inspection, including
cancellation/retry and changed-account handling. Use short-lived body-bound HMAC
delegations from the independently verified API to Python; never forward Neon
browser credentials or grant model/tool scopes. This public-only read cannot be
reused for private memory without a new authorization design.

The alternative was another storage-only slice. Complete the connected development
journey now while retaining PostgreSQL FTS/pgvector as the persistent target. An
explicit local package runtime and synthetic fixture harness do not replace that
architecture or approve source rights. No embedding model, new provider, production
SQL or remote Python host is selected. Missing optional configuration reports
unavailable; no fixture fallback or invented answer reaches the app. Exact tests,
risks, remaining gates and rollback are in docs/53 and docs/24.

### 25 November — account Library journey (Accepted implementation scope)

Owner requests a coherent batch of small related implementations while rendered
dismissal acceptance remains open. Complete direct account saving from resource
details, a dedicated Library destination and safe return links as one web journey.
Reuse existing private Library API/BFF, session checks and SQL; add no provider or
migration. Browser saves stay separate, legacy `/#library` remains browser scope,
and the account route never persists its contents in browser storage. The primary
expanded-catalog Library link opens `/library`; do not show browser counts as an
account total. Alternatives were automatic save syncing or unbounded save-status
scans; both are rejected. An explicit idempotent Save to account needs a matching
canonical acknowledgement and does not guess whether an older save exists.
Verification and remaining browser gates: docs/24. Rollback reverts this route/
presentation/client slice while retaining existing saves and database schema.

`Proposed`, `Accepted`, `Superseded`, `Rejected`. Accepted ADRs require context, alternatives, consequences, tests and rollback path. Update index when chosen; do not silently reverse.

## Accepted development-workflow decisions

### 2026-11-27 — resource-scoped evidence read before a live corpus cutover

Owner continuation authorizes the next dependent implementation. Catalog inspection
finds ten permission-verified labels without artifact-specific text grants or
license references. Preserve catalog bytes and treat them as review candidates;
do not silently import or upgrade rights. Add a read-only inventory and typed
Python read boundary against a server-configured repository, with separate
`research:read` authority, current rights and exact resource association checks.
Return capped quotations and limitations, not generated explanations.

Alternatives: expose the global in-memory corpus (resource leakage), return raw
passages (quotation-budget bypass), use browser cookies as Python authority
(unimplemented identity trust), or return empty success after storage errors
(misleading uncertainty). Reject each. Repository lookup receives only the public
resource ID and has an explicit deadline/cancellation contract. Private sources
remain unsupported. Gateway/SQL/model integration is a separate ticket; no provider,
schema, deployment or live-data action follows from ASGI/synthetic acceptance.
Rollback the read route/modules/audit only; no stored state changes. See docs/52.

### 2026-11-27 — separate source rights and offline evidence from catalog discovery

Owner requests continuing related implementation batches. Implement M2-01a's
source/artifact/citation primitives and lexical reference evaluation without
provisioning or connecting a model. Public discovery metadata approval does not
authorize full-text ingestion. Require reviewed artifact bytes, explicit permitted
uses/budgets, stable normalized locators and current policy/version rechecks.
Keep private corpora unsupported until authenticated storage/deletion is designed.

Alternatives: automatically ingest catalog URLs (rights and retrieval-quality gaps),
choose an embedding provider/dimension before review (premature commitment), or
add a second production search store (architecture drift). Retain PostgreSQL
FTS + pgvector as the planned index. Offline lexical overlap and RRF are bounded
reference primitives; no semantic/retrieval quality claim follows from synthetic
tests. Citation existence/quotation is distinct from claim support and source truth.
No source fetcher, HTTP contract, graph behavior, DB/schema or deployment changes.
Rollback removes only these new primitives/fixtures and CI evaluation step.
Evidence, limits and staged next dependencies: docs/51 and docs/24.

### 2026-11-24 — account-owned feed batches retain the existing page contract

After owner-run 0005 acceptance on isolated and shared development, mount the
private batch repository for For you. Keep ranking, filters, five-row pages and
the v1-shaped freshness cursor format; replace the active session-HMAC binding
with a hash of the random stored batch ID, fingerprint and independently verified
account. Session rotation then retains the batch without storing credentials or
provisioning a new secret. Cursors remain freshness markers, never authorization.

Alternatives: store raw session keys (unnecessary credential retention), provision
a new signing key (additional configuration without an authorization need), or
retain session-derived ephemeral selection (does not satisfy persistence).
First-page derived writes are account-scoped and bounded. Continuations only
read and cannot replace a newer batch. Expiry, changed input/account or old
cursor requires refresh; storage failures are explicit, with no ephemeral fallback.
Private responses remain no-store and identity/origin checks remain independent.

Tests cover session rotation, isolation, stale cursors, expiry, storage failures,
pagination gaps, attribution and missing binding; live combined HTTP/database
acceptance remains separate from SQL proof. Roll back the API code if necessary;
retain applied migration/user data. Do not silently switch storage behavior after
an error. Durable dismiss/restore UI and production delivery are separate gates.

### 2026-11-23 — consolidate web catalog search into Discover

Owner requests the next implementation and questions the duplicate Search tab.
Inspection confirms both destinations use the same public catalog, API, filters
and pagination; Search adds only a second layout/context. Consolidate primary web
navigation into Discover/Library/Profile (existing unavailable Learn stays labeled).
For you remains explicit recommendations; Explore all contains catalog search.
Library search stays scoped to browser saves. Native navigation is parked.

Alternative: retain a Search destination for semantic research or cross-workspace
queries. Those capabilities do not exist yet, so exposing it now duplicates a
task. Reconsider only with a separately accepted distinct search capability.

Old #search and from=search resource-return hints remain valid. Only an explicit
legacy link copies its saved filters into Discover and focuses catalog search;
ordinary Discover retains its own filters. The legacy storage slot is preserved,
not erased or repurposed. Resource returns say Discover; skip/content anchors
never change collection state. Four-column mobile navigation retains 44px targets.
No API, auth, ranking, schema, provider or dependency change. Contracts, real built
Worker checks and browser limits: docs/24. Rollback reverts the UI/navigation
checkpoint without migrating storage or touching private records.

### 2026-11-16 — reviewed subset import and explicit development activation

Owner requests "import and activate the expanded collection". Retain existing
Neon project, Auth, Hyperdrive and all private state; production is excluded.
Use the already accepted child for rehearsal before the existing development
branch. Stage all 56 additions as hidden drafts, separately publish only the
54 identities with accepted project-created conceptual covers, and retain six
held illustrations as drafts. Agent full-size visual review is explicitly
identified as agent review in `catalog/initial-review.json`; it is not a claim
that the owner individually reviewed these assets or that source science was
revalidated. The owner's current request supplies development publication scope.

Prefer existing static WebP delivery over another bucket/provider, with exact
package/resource/art hashes and no delivered masters. Prefer parameterized,
transactional, repeatable operator tooling over hand-written seed replacements.
Publish the legacy SQL compatibility fix before increasing the shared database's
public inventory. Activate local/preview v2 only after actual restricted-login
verification, preserving the independent auth and tenant boundaries.

Rejected alternatives: bulk-approving weak art, importing public by default,
resetting existing catalog/user state, rewriting applied migrations, silently
repointing Hyperdrive/Auth, or selecting mode/upstream from a browser request.
Tests cover hashes, fixed targets, conflicts/rollback/idempotence, original
metadata, private fingerprints, asset copying and verified configuration gates.
Owner-terminal rehearsal on 16 November now proves actual child SQL/publication:
54 public, six held, legacy four and private isolation preserved. Shared parent
publication and local/hosted activation remain pending; docs/45 has the precise
commands and live gates. This agent's credential access remains unavailable.
Rollback to v1 preserves all data but does not withdraw public v2 metadata;
editorial withdrawal must hide the affected additions without deleting saved IDs.

### 2026-11-14 — explicit catalog client mode and independent device resolution

Continue the authorized catalog work as Ticket 4a (public web/device Library),
then 4b (account Library/interests). Choose a server-owned v1/v2 flag over automatic
fallback or repointing the shared preview: only the isolated child has 0003.
Reuse the typed public API through bounded same-origin reads; do not expose an
upstream selector or forward account cookies for public metadata. Keep explicit
page controls and server filtering instead of loading the entire catalog.
Retain the existing browser storage version and unloaded IDs, resolving Library
details independently with bounded concurrency. A missing resource is an explicit
removal choice, never an automatic storage mutation. Existing account contracts
stay compatible until 4b; no expanded publication may precede that work.
No dependency/provider/SQL/config change is required. Tests, limitations and code-
only rollback are in docs/45. This does not authorize import, upload or deployment.

### 2026-11-14 — additive catalog API version during client migration

The owner reports complete isolated 0003 rehearsal success and requests the next
implementation. Choose /v2/resources and CatalogEntry/CatalogPage over adding
fields to strict existing /v1/Library responses or silently loading every row.
Five-item keyset pages preserve the existing 64 KiB decoded budget; filters are
exact subject/kind and literal source-metadata search, not ranking or ingestion.
Opaque unsigned cursors bind filters, not authorization, and expose no private
state. Public aliases return canonical detail bodies. Restricted SQL reads only
approved-public views; editorial data and arbitrary asset URLs stay private.
No new provider, dependency, migration or grant is needed. Ticket 4 must migrate
web/Library/interests before any new publication; legacy clients intentionally
retain their old limits meanwhile. The new read-only live API probe and ordinary
runtime/packaging remain gates. Rollback removes the additive routes/client;
preserve applied 0003 and all existing application state. Details: docs/45.

### 2026-11-14 — isolated catalog rehearsal authorized; execution pending

Owner approved the proposed `dev-catalog-expansion` clone of `dev-auth-working`
and migration/probes there. Implement one explicit command instead of manually
repointing shared preview credentials or weakening existing fixed-host guards.
Validate CLI branch/compute metadata, direct connection role/database/TLS and
checksums before child writes; inspect the parent only in read-only transactions.
Retain created branches and committed migrations on failure. Do not reset,
upgrade the plan, modify Auth or repair privileges implicitly. Existing pg and
Neon CLI need no additional dependency. Environment files remain unchanged.
The agent's CLI attempt cannot create/access its Neon credential directory
(EPERM); a tested normal-terminal handoff is provided in docs/45. No remote
operation succeeded. Live schema/RLS acceptance remains pending, as do publication,
asset delivery and deployment authorization. Recovery and tests: docs/24 and 45.

### 2026-11-14 — catalog expansion preparation; execution not authorized

Owner requested the next implementation after running the validated staging
proposal. Prepare a new 0003, never edit applied 0001/0002. Preserve the current
visibility/quality columns for old explicit-column clients and change defaults
only for future rows. Keep the existing three-interest selection cap; seven
subjects are choices, not permission to broaden onboarding behavior silently.
Normalize editorial source runs and private evidence separately from public
resource data. Keep project-made versioned art metadata out of source rights.

Use composite foreign keys with a generated approval requirement for public art,
rather than an application-only check or a cross-table CHECK lookup that would
not track changes to the referenced row. Explicit public projections avoid
granting editorial table access. Canonical/alias IDs share serialized operator
guards; artwork version metadata is immutable. No new provider or dependency.

The ordered registry shares existing checksum loading; it does not silently
extend ordinary migrate/setup/startup. Its prepared executor requires the known
baseline, safe privileges/RLS, advisory lock, historical-data preservation and
atomic ledger write. Isolated branch/endpoint verification belongs to a future
explicitly authorized caller. Mock tests and prepared rollback SQL do not prove
Neon compatibility. Schema details, alternatives, platform sources and recovery:
docs/45. Database application and live acceptance remain pending, not Accepted
as a deployed architecture reversal or publication approval.

### 2026-11-14 — optional subject onboarding while rendered Library review is deferred

Owner explicitly defers the UI-06 browser check and requests the next stage.
Retain that open acceptance; do not reinterpret continuation as a release gate pass.
UI-07 implements the subject-only first slice of M1-02 using the existing reviewed
taxonomy and account trust boundary. Selection, skip and reset persist privately;
no automatic inference or change in ranking/mastery. Optional native checkboxes
fit Living Atlas and keep browsing available. Thinker/work/intent onboarding is
still future work. Alternatives are local-only choices (no account persistence),
mandatory onboarding (blocks exploration), or prematurely ranked content (no
evaluation evidence); defer them. Additive migration 0002 and new-table privileges
were separately approved and executed by the owner on 14 November, never by
runtime/CI. The owner-reported live restricted-login probe passes. Owner requests
the checkpoint push after this milestone; rendered review remains deferred.
Actual SQL and browser acceptance remain separate from deterministic contracts;
rollback source while preserving existing data. Scope and commands: docs/44.

### 2026-11-13 — account Library before adaptive learning, explicit device copying

Under the owner's web/backend continuation and request for client improvement,
UI-06 builds private account Library operations on the existing product schema,
managed-session boundary and Hyperdrive connection. Profile presents that
Library separately from browser saves. Copying browser resources is an explicit
action; sign-in alone never uploads them. Saves do not increment learning or
mastery. docs/prompt.md's expanded learning/adaptation vision informs subsequent
onboarding, ranking and assessed learning work without expanding this ticket.

Use one transaction/client per operation and transaction-local RLS subject;
retain explicit tenant predicates. Alternatives are silent device import,
frontend-only persistence, or broad runtime owner grants; none meet privacy or
isolation requirements. No new schema or provider is needed. The narrowly scoped
DELETE grant on saved_items received explicit owner approval and was executed in
the owner's development terminal on 13 November; it never runs automatically.
The owner-reported restricted-login SQL probe passes; browser verification remains
open. Rollback preserves data and device saves. docs/43.

### 2026-11-12 — master push deploys only the Cloudflare development preview

Owner clarifies no Vercel project is connected to Polymatik and explicitly
requests Cloudflare deployment on push. The previous Vercel disconnect hold was
a mistaken interpretation, not current provider evidence. Use GitHub Actions
after existing checks succeed on master; PRs/other branches do not deploy.
The two separately named preview Workers, working development Neon branch and
exact origins remain fixed. Production audit is required for future production
deployment/promotion, not as a prerequisite for this development preview.

This replaces the earlier preparation-only/push hold for this target. Stable
cookie/API-token repository secrets are required; no credentials in source or
logs. No new database migration, paid plan, provider replacement or production
job. Smoke checks are bounded public/unsigned reads; browser Google/Profile
acceptance remains explicit. Native Cloudflare Builds is an alternative, but
the existing GitHub workflow keeps tests, two-service ordering and delivery
checks together. Rollback/retry operates on preview Worker versions without
dropping SQL/Auth data. CI publication awaits secrets and the source push.

### 2026-11-11 — Cloudflare Free development preview before production

Owner considered Vercel then explicitly selected Cloudflare Free. Retain current
vinext/Cloudflare web, API and Hyperdrive/Neon architecture rather than add the
Nitro adapter that Vercel would require. This authorizes preparation, not an
unreviewed production release or paid upgrade. Use a distinct development preview
with the working development Neon branch, exact trusted origins and a real
restricted-login Hyperdrive binding. Local zero-ID simulation is not deployable.

Measure hosted CPU before promising the current SSR/auth fits Workers Free.
Use the existing release-audit gate for production, including candidate/artifact
binding, final self-critique, delivery verification and all publication entry
points. Repository CI currently checks code but does not enforce a production
release. Do not enable push-to-master deployment as a side effect of this choice.
Owner must perform Git writes while this session's metadata is read-only.
Setup, limits, rollback and remaining prerequisites: docs/42.

### 2026-11-10 — Restricted development application role (Accepted by owner execution, 11 November)

Owner output confirms migration checksum matches and neondb_owner bypasses RLS.
Prepare SQL-created polymatik_app with explicit non-elevated attributes and only
the product-table permissions listed in docs/41. Keep migration-owner credentials
out of the runtime file; verify the real application login before saving it.
Do not strip privileges from managed/admin roles or weaken the isolation test.
The alternative, SET ROLE under owner credentials, would leave runtime using
an elevated secret and would not establish actual login behavior.

The setup command is explicit, development-endpoint guarded and transactional
for role/grants. Passwords stay in ignored private files, including a resumable
pending file before commit. Retry does not rotate credentials or mutate existing
roles. New-role permissions stay behind private-table RLS; identity context must
be set by the trusted backend for future private APIs. No private API is added.

The owner executed the reviewed setup on 11 November and supplied successful
restricted-login, catalog and rollback-only RLS isolation output. This accepts
the development role change; it does not approve additional grants or production
setup. Agent direct verification remains sandbox-blocked. Rollback app code without deleting
data; role removal/credential revocation requires an explicit reviewed action.

### 2026-11-10 — Development catalog persistence and independent UI polish

Owner authorizes the next product-schema/catalog slice and then UI/UX refinement.
Preserve the installed pg driver and use versioned plain SQL rather than add an
ORM/dependency migration. Product tables live under polymatik; managed Auth owns
neon_auth. Initial scope retains the four reviewed identities/URLs and API size
budget, allowing validated editorial metadata updates. Larger source registries,
account Library endpoints and vector workloads remain later tickets.

The owner-run setup enforces the exact direct development endpoint/database,
checksums and transactions. FORCE RLS and rollback-only two-user fixtures provide
a real SQL gate when run; mocked migration tests alone do not pass it. The API's
postgres mode needs HYPERDRIVE and does not fall back to preview or DATABASE_URL.
The local launcher uses simulated Hyperdrive only after the setup file exists.
No production connection, role grants, extensions or deployment are included.

The alternative was to hold all client work until provider access recovers.
After preparing and locally testing the backend slice, apply the owner's
independent Discover/Profile presentation refinement against the existing API
shape. Both live SQL and rendered UI acceptance remain open, with no inferred
gate completion. No release is authorized. Rollback code independently of the
additive schema; preserve data and review any destructive down migration.

### 2026-11-10 — Managed identity verification at the product API

**Accepted within the owner's managed-Auth migration.** Web owns the Neon SDK
OAuth/cookie boundary. API `/v1/me` independently reads one opaque session token
and asks the fixed branch Auth get-session endpoint to validate it, bypassing
session-cookie caching. It derives subject and app-owned scope from the returned
session; it does not trust forwarded user headers, browser cache claims or an old
self-hosted issuer. The web's fixed `/api/account/me` read forwards only that token.

Alternative: verify issued JWTs locally. Deferred because their 15-minute validity
does not prove immediate logout/revocation. Fresh session lookup adds one network
round trip per protected request and depends on Neon availability; use a five-second
deadline, 64 KiB decoded limit and sanitized 503 on failure. No application session
cache or fallback to old credentials. This intentionally completes the web cookie
path only; mobile bearer identity and Python propagation remain later gates.

Configured workerd tests with a mocked provider prove subject isolation and
revocation; the owner verified Google sign-in, but live protected-API and two-user
Neon checks remain separate. No auth migration SQL or provider mutation. Rollback:
revert the API entry point, BFF route and shared helper together; preserve managed
accounts and require review before reactivating any historical self-hosted schema.

### 2026-11-09 — Scoped managed SDK dependency alignment (development spike)

Owner confirmed Google shared credentials and installed @neon/auth 0.8.2 in web.
Its manifest permits ~1.7.12 for Better Auth/core/OAuth provider but fixes fetch
at 1.3.2. Resolution mixed core/auth 1.7.14 and OAuth provider 1.7.18, producing
five real peer conflicts. A reproducible SDK spike detects them. Public package
metadata cached by pnpm confirms the 1.7.12 cohort requires fetch 1.3.2 and
better-call 1.4.4. All selected versions are within the SDK's declared ranges.

For this owner-requested conflict repair, constrain only @neon/auth@0.8.2's
better-auth, core and oauth-provider edges to 1.7.12, and better-call to 1.4.4.
This is a narrow exception to the Neon skill's general no-overrides advice:
ordinary installation has demonstrated conflicting transitive peers. Do not
override fetch outside the SDK's exact requirement or change the existing API's
1.7.14 auth server. The SDK is not yet mounted in the app. Its Apache-2.0 license
was inspected. Node 24.22.1/pnpm 10.34.2 offline lockfile-only strict peer resolution
passes with no peer warnings; installation and full compatibility remain pending.

Alternatives: suppress peer checks (rejected), force newer fetch outside the
SDK's pin (rejected), or wait for corrected upstream constraints. Remove these
four scoped constraints when a reviewed SDK release has a coherent graph.
Rollback is removal of the unused SDK and these constraints through pnpm;
no remote service, env, data, or identity changes are involved. The small mocked
Node spike is not production security certification or a Workers/browser test.

### 2026-11-09 — Setup-only project; rehearse from configured Auth branch

The owner corrects the earlier live-use answer: this project has only setup/test
data and serves no users. Owner CLI status and Console screenshots show managed
Better Auth configured on production (`br-sparkling-glitter-zazxlg5z`), database
`neondb`, while the schema-only rehearsal remains unconfigured. This supersedes
the live-user assumption below, not the production release gate or data preservation.

Next is a normal full child branch, `dev-auth-working`, from that configured
source. Omit schema-only and custom compute settings. Preserve the failed branch
and all existing data; do not repeat privilege experiments. This follows
[Auth branching](https://neon.com/docs/auth/branching-authentication), which copies
Auth configuration with its data. A
[schema-only branch](https://neon.com/docs/guides/branching-schema-only) is an
independent root containing structure without rows. This distinction motivates
the recovery; it does not prove the cause of the separate database's HTTP 412.

Alternative: investigate the failed provisioning request with Neon engineering.
That remains useful for diagnosis but need not block testing normal branching.
Verification requires the new branch's Auth status/URL, then SDK/vinext checks
and live Google/session tests. No new branch or app cutover has run in this step.
Rollback is to leave the app configuration unchanged; no branch deletion is
authorized or required. Record architectural lessons after verified recovery.

**Outcome, 9 November:** owner created dev-auth-working
(`br-noisy-poetry-zaka8dav`) at 09:41:40Z. Status confirms better_auth on neondb
with its own endpoint. Normal branching recovered development provisioning;
the old failure's exact cause remains unknown. docs/04 records this verified
lesson. App/SDK/Google/session acceptance remains pending.

### 2026-10-30 — Requested Neon-managed services; live production cutover blocked

The owner requests linking organization `org-polished-tree-06389523`, project
`gentle-shadow-65971019`, branch `production`, and provisioning Postgres plus
Neon Managed Better Auth using the Neon CLI. This is a requested change from
self-hosted Better Auth on the API Worker to managed authentication; it does not
mean the existing implementation has already migrated. Preserve the Cloudflare
web/API hosting and Hyperdrive SQL path unless a separately reviewed integration
requires a specific change. Do not run two competing session authorities.

The owner confirms this branch serves a live app or contains existing user data.
The required production audit therefore blocks provisioning until live-state
inspection, exact service-plan review, identity/session compatibility, an isolated
non-production rehearsal and rollback evidence are ready. No `neon init`,
`neon deploy`, cloud migration or credential pull ran in this attempt. The CLI
download fails with EACCES in the agent environment. No global Neon skills were
found at the inspected installed skill roots.

Alternatives: retain the current self-hosted design, or rehearse managed auth on
a separately authorized non-production branch before a reviewed production
cutover. The latest owner request selects managed services as the implementation
goal; release safety requirements still apply. Next: restore CLI access and
identify the non-production rehearsal target. Preserve existing identities/data;
no destructive rollback or automatic account linking is authorized.

Sources: [Neon init](https://neon.com/docs/cli/init),
[config plan/apply](https://neon.com/docs/cli/config),
[Managed Better Auth](https://neon.com/docs/auth/overview).


### 2026-10-26 — Better Auth on Cloudflare, Google OAuth 2.0 first

**Accepted owner direction:** implement Profile/auth next, using Better Auth
on Cloudflare with Google as the first OAuth 2.0 sign-in provider. This replaces
the Clerk candidate in ADR-005. Compatibility and live login remain unverified.
Use the existing product API ownership and **Neon PostgreSQL + pgvector**
direction. The Worker database path is **Hyperdrive → Neon**, with query caching
disabled for auth/session data. Local Wrangler may simulate that binding using
a Neon development branch; it does not prove deployed pooling/caching. Prepare a
same-origin web auth boundary, server-only credentials and explicit fail-closed
unconfigured states. Do not introduce password storage or fake local accounts.
No provider account, cloud resource, deployment or remote migration is created
by this decision. Reviewed Neon development schema and Google credentials
are prerequisites for end-to-end acceptance. Mobile remains parked.
Alternatives: the earlier Clerk candidate, or postponing authentication. Better
Auth is the owner's choice. Preserve the reviewed public catalog and device saves;
they do not silently become private account-synced data after login. Revert auth
routes/config/UI together for rollback; preserve any real account data.
References: [Better Auth installation](https://better-auth.com/docs/installation),
[Google OAuth](https://better-auth.com/docs/authentication/google),
[Workers integration](https://better-auth.com/docs/integrations/hono#cloudflare-workers).
The owner's 27 October clarification reconfirms the existing Cloudflare/Neon
architecture; a Docker PostgreSQL detour is not the current prerequisite.
Implementation and copyable setup commands: [docs/39](39_WEB_AUTH_AND_PROFILE.md).

### 2026-10-25 — Match the API compatibility date to the locked local runtime

Local implementation correction within UI-03, not a deployment decision.
The API configured 2026-10-23, while direct execution with the installed
Miniflare/workerd rejects dates after 2026-10-19. Set the existing API's date to
2026-10-19 and regenerate its Worker types with the project Wrangler command.
No compatibility flags, dependency versions, bindings or accounts change.

Evidence: `docs/evidence/ui-03/miniflare-probe-date-red.txt` captures the actual
runtime rejection; `miniflare-probe.txt` and `miniflare-probe.json` capture 11
passing runtime cases after the correction. These exercise real workerd using
a supplemental Vite/Rolldown API bundle. They do not substitute for the standard
Wrangler packaging gate, still blocked by this agent's directory permissions.
API type generation and TypeScript checking pass. The previous fixture source
uses Fetch, Response.json and crypto.randomUUID; no newer API was introduced.

Alternatives: retain an unsupported date and depend on tool-specific fallback,
or change the locked toolchain mid-ticket. Aligning the date gives this local
checkpoint an explicit supported target without another installation. Date
updates remain deliberate runtime changes, as described in the
[compatibility-date guidance](https://developers.cloudflare.com/workers/configuration/compatibility-dates/).
Revisit the date when upgrading Wrangler/workerd and rerun runtime tests. Rollback
requires restoring the date and regenerated types together only with evidence
that the selected runtime supports it. No deployed Worker or private data changes.

### 2026-10-23 — Correct pnpm bootstrap without relaxing the project pin

Owner's pnpm 10.4.1 fails the new engines.pnpm=10.34.2 gate during bootstrap.
Remove that redundant engine entry; retain packageManager=pnpm@10.34.2 and
manage-package-manager-versions=true. Enable package-manager-strict-version=true
so mismatched pnpm remains rejected if automatic selection is disabled.
The Node engine constraint is unchanged. This supersedes only the duplicate
engine constraint in the earlier repair decision, not its patched manager pin.
[pnpm documents](https://pnpm.io/10.x/package_json#engines) local engine mismatches
as errors; [version management and enforcement](https://pnpm.io/10.x/settings)
provide the project selection policy. Download/bootstrap is still owner-pending.
No global CLI update, lockfile resolution or dependency backup succeeded here.

Owner backup also fails its first rename with EPERM and rolls back zero moves.
Existing owner FullControl permissions make sandbox ownership insufficient to
identify the cause. Close project servers/editor before a single normal-terminal
retry; do not delete dependencies, weaken ACLs or kill unrelated processes.

### 2026-10-23 — Repair generated dependencies and advance the pnpm 10 pin

Local implementation repair under the continuing UI-02 verification scope.
Owner and agent reproduce missing supports-color 7 links: supports-hyperlinks
and Chalk 4 resolve the privately hoisted incompatible version 10 instead.
The SDK 58 peer graph passes; a normal install still leaves invalid installed
links. This is not evidence that app code or Jest transforms need suppression.

Preserve the generated root/workspace node_modules folders in a workspace cache
backup, then request a fresh frozen strict install. Verify all resolved absolute
move paths remain inside this repository before moving; preserve the lockfile,
maintained source, .venv and global store. No recursive deletion or global CLI
update. Retain the terminal regression and new peer checks.

Advance the project/engine/CI pin from pnpm 10.4.1 to 10.34.2. A published
[high-severity advisory](https://github.com/pnpm/pnpm/security/advisories/GHSA-hwx4-2j3j-g496)
affects the old pin; this is a known tooling issue, not evidence of exploitation.
The [10.34.2 patch release](https://github.com/pnpm/pnpm/releases/tag/v10.34.2)
also hardens configuration/bootstrap trust. Enable project-local
[managePackageManagerVersions](https://pnpm.io/10.x/settings#managepackagemanagerversions)
so existing pnpm commands select the exact project pin without changing other
projects' global selection. First use requires downloading the pinned manager.

Alternatives: repeat force installs (previous repair did not survive migration),
patch vendor files, override all supports-color versions, or switch node linkers.
Those are not needed to establish whether a fresh locked installation is correct.
The exact cause of the damaged links is still unproven. The pin update addresses
the advisory; the clean rebuild addresses installation state. No success claim
until the regression, full checks and phone verification pass. Rollback restores
backed-up generated folders/configuration together; the old manager remains
affected by the advisory. No provider, production release or user data migration.

### 2026-10-23 — UI-02 align the local mobile client with Expo Go SDK 58

Local compatibility repair under the owner's continuing mobile implementation
request; verification pending. Owner identifies the iPhone client as Expo Go
58.0.5 / SDK 58.0.0. The project is SDK 57, so the existing export does not prove
compatibility with that native runtime. Upgrade one SDK generation to 58 using
Expo's matching package table and migration guide. Preserve the current UI,
session privacy, Node 24 launcher and separate web dependency graph.

Alternatives: retain SDK 57 with a matching native development build, or acquire
an older compatible client. Those require a different native testing path; the
current owner path is physical iPhone Expo Go. No Apple account, EAS project,
custom native build, provider, OTA or production release is introduced.

Prepare exact mobile pins, matching RN tooling and test-renderer; migrate Router
tests to async render/actions and the stable native-tabs entry. Use inferred
component ref instances for the stricter React Native types. Keep the existing
assertions and extend native package range checks to the installed SDK table.
The lockfile must be resolved and installed in the owner's normal terminal;
agent network restrictions prevent fetching SDK 58. Older source/test/export
results remain SDK 57 baseline evidence, not SDK 58 verification.

Acceptance: installed SDK/range contracts, lint, full types, all root/native
tests, Expo compatibility check, iOS/Android export and actual iPhone startup/UI.
Rollback source/manifests and lockfile together; before-upgrade files are retained
under .cache/sdk58-before-upgrade. A restored SDK 57 project still requires a
matching native client. No data migration or ranking/evaluation behavior changes.

Primary sources: [upgrade steps](https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/),
[SDK 58 package table](https://github.com/expo/expo/blob/sdk-58/packages/expo/bundledNativeModules.json),
[Router migration](https://docs.expo.dev/router/migrate/sdk-57-to-58/),
[release notes](https://expo.dev/changelog/sdk-58).

### 2026-10-22 — Retire AI Sync

**Status:** Accepted by explicit owner instruction. Remove the project's
`.ai-sync/` files and stop using AI Sync by default in Codex. Preserve useful
current context in `AGENTS.md`; keep the backlog, ADR register and evidence
ledger authoritative. Alternatives were retaining the three-file protocol or
installing another memory framework. Both add unnecessary duplicate state here.
No replacement framework is installed. Relevant checks follow actual changes;
ordinary questions do not require a full test run or a handoff-file rewrite.
Validation: inspect retained context, removal of active protocol references and
formatting. No runtime, data or migration impact. Rollback requires an explicit
owner decision to restore the protocol; historical evidence remains available.

## Current provisional decisions
| ADR | Decision | Status | Required validation |
|---|---|---|---|
| ADR-001 | Monorepo with pnpm TypeScript + uv Python | Proposed | Expo monorepo and CI proof |
| ADR-002 | Next.js on Cloudflare via vinext vs OpenNext | Proposed | streaming/SSR/auth compatibility deploy |
| ADR-003 | Product API Worker (modular TS), Python FastAPI LangGraph separate | Proposed | authenticated cross-boundary PoC |
| ADR-004 | Managed Postgres+pgvector one source of truth | Proposed | cloud connectivity, regions, backups, pricing |
| ADR-005 | Better Auth on Cloudflare; Google OAuth 2.0 first | Accepted direction; compatibility pending | Same-origin web flow, persisted sessions, logout, trust-boundary tests; owner decision 26 October |
| ADR-006 | SQL-first migration authority; separate checkpoint migrations | Proposed | tooling and rollback tests |
| ADR-007 | LangSmith trace/eval with privacy redaction | Proposed | real trace with sanitized fixtures |
| ADR-008 | CF Queue at-least-once + transactional outbox/receipts | Proposed | duplicate/retry tests and complexity review |
| ADR-009 | Discovery feed rules before learning-to-rank | Proposed | labeled offline + user pilot |
| ADR-010 | X authorized bookmarks optional connector | Proposed | cost, API permissions, TOS and revoke UX |
| ADR-011 | Anatomy skill offline authoring with reviewed scene manifest | Proposed | quality/security/scene benchmark |
| ADR-012 | UI tokens and component ownership web vs native | Proposed | cross-platform rendering and accessibility |

## Template
```markdown
# ADR-XXX — Title
Date: YYYY-MM-DD
Status: Proposed | Accepted | Superseded | Rejected
Drivers: <problem and measurable constraint>
Decision: <specific architecture>
Alternatives: <at least 2 plus no-op>
Evidence: <docs, trial command, load/build/test results>
Consequences: <performance, security, cost, developer workflow>
Uncertainty and triggers: <when to revisit>
Rollback: <how to switch>
Approvers: <owner/maintainer>
```

## Known external dependencies to confirm

### 2026-10-21 — M0-01 reversible foundation choices

**ADR-001 remains Proposed.** Implement pnpm 10.4.1 workspaces for the six v6
TypeScript boundaries and one virtual uv workspace containing the Python agent
package. Root lockfiles own dependency resolution. TypeScript 5.8.3, ESLint 9.30.0,
Prettier 3.5.3, pytest 9.0.3 and Ruff 0.15.14 are pinned cached tooling, not claims
of latest releases. Node 24.22.1 LTS is the target; the supplied Node 25.9.0 host
has only provided partial foundation verification. Python 3.12.6 and uv 0.11.7
were available. No framework/runtime/provider SDK is installed yet.

**Alternatives:** separate repositories, a task orchestrator such as Turborepo,
or preserving a documentation-only archive. The selected layout follows docs/05
without extra orchestration. Native Node tests check workspace/secret-exclusion
configuration; strict TypeScript checks source modules; pytest guards Python
import side effects. Evidence lives in `evidence/m0-01/`. The clean uv install,
Node 24 checks, actual CI and Expo proof remain unverified. Rollback: remove the
new foundation files; there is no deployed or persisted product data to migrate.

The compatible ESLint transitive dependency `debug` is pinned to cached 4.4.1.
uv receives exact published Ruff wheel dependency metadata (Python >=3.7, no
runtime dependencies) to produce a universal offline lock. Artifact hash checks
remain enabled and currently block installation from this extracted-only cache.
License metadata for 101 tooling packages is captured; dependency vulnerability
advisories were not checked because network downloads are unavailable.

**Owner direction recorded from docs/29:** public name **Polymatik AI** and preferred
Cloudflare delivery/R2 + **Neon PostgreSQL/pgvector**. No existing path/name is
renamed. ADR-004's technical hosting validation remains Proposed. Reserve these
addendum decisions without claiming approval of an operational implementation:

| ADR | Scope | Status / evidence still required |
|---|---|---|
| ADR-013 | Public name = Polymatik AI | Owner-selected in docs/29; applied to new code/docs only |
| ADR-014 | Cloudflare Containers candidate for Python | Proposed; M0-05 portable image and authorized staging measurements |
| ADR-015 | Worker Hyperdrive / independent Python pool | Proposed; connection mode, privacy/cache and performance tests |
| ADR-016 | Separate product and SC research governance | Proposed; separate consent and research review before any data reuse |

ADR-002 (vinext/OpenNext), ADR-003 (authenticated API/agent boundary), ADR-005
(auth provider), ADR-006 (migration authority) and ADR-007 (trace redaction)
retain their original ticket-specific proof requirements. No external accounts,
provider connections or infrastructure changes were made.

LangSmith plan limits/data region/retention; Cloudflare pricing/Queues/R2/Workers allowed traffic; managed Postgres host; X API current pricing/scopes/terms; YouTube API quotas and embed policies; 3D asset redistribution/medical accuracy; Expo EAS account/build limits; legal privacy duties in launch jurisdiction. All numbers can change: verify provider dashboard/docs before purchase.

### 2026-10-22 — ADR-001 local foundation evidence update

Node 24.0.0 satisfies the declared engine range and passes a fresh-copy frozen
pnpm install, lint, typechecks and 10 tests. The owner confirms both installed
Python tests pass. See `evidence/m0-01/local-acceptance/` and the implementation
ledger. The baseline CI is activated locally; remote CI has not run.

The exact 24.22.1 pin is a preferred reproducibility target, not an observed
application-specific dependency requirement. Earlier instructions that blocked
all local work on that exact patch were too strict; verified 24.0.0 can be used
for local compatibility work through the isolated launcher. Exact-patch parity,
remote CI and Expo compatibility remain unverified. ADR-001 remains Proposed
for its wider cross-platform evidence; M0-01's local gate is passed, allowing the
owner-authorized M0-02 spike. No production-readiness conclusion follows.

## Architecture fitness principle
No ADR approved solely because the technology is fashionable. Favor smallest implementation that passes user journey, correctness/security, latency, operating cost and deployment tests. Record measurable justification for added complexity.

### 2026-10-22 ? ADR-002 local compatibility spike progress

Status remains **Proposed**. The original generated vinext 1.3.0 /
@vinext/cloudflare 1.2.0 seed builds on Node 24.0.0 and runs in the owner's
local Wrangler 4.152.0. Maintained deterministic fixtures and the workspace
lockfile are prepared. Streaming units and an isolated source typecheck pass;
main workspace installation/build/HTTP/browser evidence is incomplete. See
`31_M0_02_COMPATIBILITY_SPIKE.md` and `evidence/m0-02/`.

The web workspace retains the generator's declaration-check exception for
overlapping DOM/Worker types; first-party checks remain strict. This is a
local tooling choice, not evidence of all Next.js or Node API compatibility.
No staging deployment or architecture selection is accepted by these results.

### 2026-10-22 - Sequential implementation and Living Atlas direction

The owner authorizes subsequent tickets after each verification gate, and
progressive implementation of `design-system-prompt.md` using relevant skills.
Retain one testable ticket at a time. No account/provider, spending or deployment
authority is added. The initial audit, measured palette, typography, responsive
navigation and discovery-card specification are in docs/32. The prompt's absent
master-document reference now points to that proposal. No token/component
implementation or missing requirements are invented.

ADR-002 remains Proposed. Main lint, typechecks, 16 tests, build, generated-type
freshness and seven development-Worker HTTP contracts pass. The source Worker
date changes from 2026-10-22 to 2026-10-12 because the locked workerd binaries
have dates 2026-10-12 and 2026-10-19; the newer configuration failed locally.
A regression test guards the source date against every locked runtime. Types
were regenerated and checked, then the maintained app rebuilt. This is a
configuration correction with pinned dependencies preserved. See the
[compatibility-date reference](https://developers.cloudflare.com/workers/configuration/compatibility-dates/).
Built-Worker packaging/HTTP and browser evidence remain pending.

### 2026-10-23 - ADR-002 built local artifact evidence

The owner reports 7/7 built-Worker HTTP contracts passing and a completed
Wrangler packaging dry run with no upload. Agent inspection confirms all 90
packaged JavaScript files match the build, with no source/output drift against
the recorded manifest. The CI workflow and template now include build, local
contracts and no-upload packaging on Linux/Windows; static YAML and formatting
checks pass, with no remote workflow run claimed.

The initial manual browser check opened the old seed at 8787. Agent inspection
confirms Polymatik is at 8788; the corrected interaction result is pending.
ADR-002 remains Proposed until its required evidence is resolved. No staging or
production deployment, real authentication integration or R2 service is verified
by these local fixture checks. Evidence: docs/24 and the dated owner-verification
JSON in evidence/m0-02.

### 2026-10-23 - Local vinext continuation and SDK 57 mobile preparation

The owner confirms the counter interaction and authorizes the next ticket.
Continue vinext for **local M0 development** based on the seven built-Worker
contracts and packaging dry run. ADR-002 remains Proposed for the separate
staging/production compatibility decision. An OpenNext migration has no observed
local blocker to justify it now; retain it as the documented fallback if required
capabilities fail. No deployment is authorized or claimed.

For M0-03, prepare the official SDK 57-compatible native dependency versions and
Router entry manually, using Expo Go on the owner's iPhone. Shared tokens remain
framework-free. Alternatives are the newer SDK 58/custom build path or delaying
native work; Expo's current physical-device guidance favors SDK 57 during the
transition. Keep existing isolated pnpm linking and automatic Metro defaults.
No generator or external account was used. Source links, exact prerequisites,
Android plan, test-stack compatibility and rollback are in docs/33.

React Native 0.86.3 now establishes a concrete supported Node 24 floor of 24.3.0;
root engines reflect it. This supersedes the earlier observation that 24.0.0 was
sufficient for local foundation/web checks only as applied to the new mobile
stage. The project pin is still 24.22.1. Its official artifact is available;
local installation and an explicit version probe now pass; application checks
on this patch await the mobile installation. Do not change
the machine's shared Node selection. ADR-001/012 remain Proposed until actual
native and cross-platform evidence is captured.


### 2026-10-23 - M0-04 local API contract boundary

The owner confirms the requested iPhone checks, completing M0-03's local gate,
and previously authorized sequential implementation. Proceed with M0-04 only.
ADR-003 remains Proposed for the eventual authenticated Worker/Python boundary.

Use a minimal module Worker and canonical OpenAPI 3.1 JSON in domain-types.
Generate shared TypeScript with MIT-licensed openapi-typescript 7.13.0 (root
TypeScript 5.8.3 satisfies its ^5 peer). A native-fetch client consumes those
types in both presentation boundaries. Alternatives: Hono/schema integration,
a custom generator or divergent handwritten contracts. Two read-only routes
currently need no router framework; a standard generator avoids maintaining
our own OpenAPI compiler. Its installation and actual generation are pending.

Public health is liveness only. The default Worker denies protected tokens;
only a server-injected deterministic test verifier supplies subject/scope.
No HTTP identity header, deployed test route, shared password or environment
switch enables fixture authentication. Real OIDC issuer/audience/JWKS validation
is a later provider compatibility decision. The minimal /v1/me result contains
only the verified subject; persisted profile/preferences are not implemented.

Validation: 401/403/422 and safe-log tests, generated drift, shared UI client
contracts, actual Worker execution and packaging dry-run. Current evidence is
in docs/24. Rollback API/contract/client, consumers, manifests/lock and CI test
steps together; no migration or production side effect is involved.

Sources: [Workers handler](https://developers.cloudflare.com/workers/runtime-apis/handlers/fetch/),
[Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/),
[standard generator](https://openapi-ts.dev/introduction),
[pinned generator manifest](https://github.com/openapi-ts/openapi-typescript/blob/main/packages/openapi-typescript/package.json).


### 2026-10-23 - ADR-003 local source evidence follow-up

The pinned generator installation and actual type generation now pass, with
all 12 API/client contracts, 38 total root tests, lint and full workspace types.
Frozen lock-only consistency and CI static checks pass. Native runtime and
packaging still need normal-terminal evidence after agent file-access errors.
ADR-003 remains Proposed for the future authenticated cross-boundary PoC; source
checks do not establish OIDC, database isolation, Python integration or production
readiness. See docs/24 and evidence/m0-04 for exact source hashes and logs.


### 2026-10-23 - ADR-003/007 local agent baseline

M0-04 owner native tests and packaging pass, with artifact/source correspondence
verified; proceed to M0-05 under sequential authorization. Implement a tiny
FastAPI/LangGraph runner with an injected async model, two fixed nodes, no tools,
no persistence and explicit resource bounds. Alternatives were hosted Agent
Server, a framework-free simulator or premature retrieval/checkpoint plumbing.
The chosen graph verifies the prescribed SDK locally without a paid model or
provider decision. Model/identity doubles remain test-only; default routes fail
closed. The internal baseline JSON route is not the later research/SSE API.

Use manual opt-in sanitized LangSmith spans with an explicit authorized client;
suppress ambient graph tracing to keep raw state private. No live trace/project
is created. 27 tests, 10 structural cases, real Uvicorn loopback smoke, lint/format
and lock consistency pass. Evidence and limitations: docs/35 and evidence/m0-05.
The initial baseline does not measure real model safety/answer quality. ADR-003
and ADR-007 remain Proposed for real authenticated integration and authorized
live trace evidence. No provider/deployment/migration action follows from this
local result. Rollback source/tests/manifests/lock/CI together, preserving data
(none exists). No architecture reversal or hosted provider is selected.


### 2026-10-23 - Owner reprioritization: UI-01 before M0-06

Accepted for local UI scope. The owner asks to return to backend work later
and explicitly chooses web first, then mobile. Defer M0-06 at the Docker engine
prerequisite; preserve evidence/m0-06/engine-prerequisite.json. M0-05 remains
locally verified; no foundation gate or authenticated integration is claimed.

Implement one responsive Living Atlas Discover preview with source-checked link
metadata, shared theme tokens, local filtering/search, device saves and session
dismiss/Undo. Device saves supersede the session-only proposal in docs/32 for
this prototype, with explicit browser-only privacy/sync messaging. No account,
new provider, catalog ingestion, backend persistence or deployment is authorized.
Alternative: continue database-first; owner prefers visual client progress now.
Move engineering root fixtures to /dev/runtime and retain their tests. Scope,
provenance, acceptance and rollback: docs/36_WEB_DISCOVER_UI.md.

Owner clarification: the product name is **Polymatik AI**, not Polymatika. Use
this name in new UI and metadata; legacy document wording is not naming authority.


### 2026-10-23 - UI-02 local native preview after owner continuation

Owner explicitly asks to proceed after confirming web navigation and appearance.
Start the next native client slice while retaining UI-01's open visual/device
checks as verification debt, not passed gates. No production readiness claim.
Use the existing native five-tab shell, Expo Go and shared metadata/filtering
through a domain-types subpath. Keep platform presentation and web storage
adapters separate. The alternative was duplicating preview records in each app;
that risks attribution/filter drift. No new third-party dependency is needed.

Native preview saves/theme remain app-session state with explicit UI copy. This
is a narrower native UI ticket, not a promise of persisted or synced bookmarks.
No storage permission, account, API, provider or model call. Add deterministic
Router/component tests and platform bundle exports; owner device/VoiceOver and
visual checks remain distinct requirements. Scope/rollback: docs/37. M0-06 stays
deferred. The app name remains Polymatik AI.


## ADR — Candidate identities, cover-free presentation and video boundary (1 December 2026)

**Status:** local implementation; SQL/release acceptance pending. Owner supplies 105 links and requests feed integration plus video UX. Preserve ten exact-source overlaps as aliases, existing IDs/saves and held reviews; never merge by title. Add Poem in v2 and deliberate cover-free presentation instead of invented artwork. Prepared 0009 requires explicit cover-free approval, retaining the approved-cover FK. Primary Engineering does not widen saved interests.

Select the bounded 100-resource pool by subject rounds, restore curated order, then use the current ranker. This addresses later-subject starvation without increasing storage/response caps. The recorded coverage fixture is not measured relevance.

Exact YouTube watch URLs use official privacy-enhanced embedding after intent; other lessons open at their publisher. Reject arbitrary frame hosts, injected parameters and guessed video matches. No SDK, key, new API provider, remote image or transcript ingestion. Rejected alternatives: duplicate resources, automatic release of held entries, fabricated covers/durations and implicitly committing evidence infrastructure for this catalog request. Ordered persistent migration scope remains separately reviewed. [Implementation and official references](58_CANDIDATE_CATALOG_AND_VIDEO.md).

### 3 December — Ordered candidate development scope accepted and operator prepared

**Experience follow-up — existing-format filters:** use the current single-kind
catalog/feed query contract for labelled native controls, with subject/text
intersection before pagination. Do not filter only the currently loaded page.
Preserve legacy unfiltered return URLs and old optional session contexts; carry
validated known filters through SSR, resource links and recovery. Public cursor
restoration is bounded and filter-bound; never store private feed/session tokens
in it. For you explains its bounded scope and retains the same ranker; Explore all
stays complete. Reject whole-query counts from a single page and automatic
Textbook relabelling. Local 365 tests, types/lint/format/build and actual workerd
26/26 pass. Rendered verification is blocked by the browser host; no delivery
claim or new schema/provider authority. Details: docs24/60.

Owner continuation after the concrete docs59 review accepts empty persistent
0007/0008 with NOLOGIN reader SELECT grants before 0009/catalog publication,
first fixed child then shared development. Keep migration order/checksums; reject
gapped ledgers, altered inputs and arbitrary targets. One transaction covers
pending DDL, hidden staging, aliasing and candidate publication. Preserve old
metadata/covers/private records and keep held entries held. Exact-state retries
verify without overwrite; ambiguous COMMIT acknowledgements remain unknown.

Alternative of renumbering or fake ledger completion is rejected. No usable
reader credential, source corpus, provider, Git write or deployment is included.
Local 359 tests/types/lint pass; agent child attempt is blocked before DB by
NEON_CLI_NOT_CACHED. Owner subsequently runs the child mode successfully:
committed, 95 inserted, 149 public, restricted login and private preservation
verified, ten aliases and three held overlaps preserved; evidence empty and no
reader LOGIN or deployment. Ordered isolated-child acceptance closes. Do not
repeat the child. The owner subsequently confirms shared-development application
with the same reviewed plan, committed95/public149, restricted login/private
preservation, aliases10/held3/evidence empty and no reader LOGIN or deployment.
Both ordered SQL gates close; no repeat rollout is needed.
Scope/operator commands: [docs59](59_CATALOG_DEVELOPMENT_ROLLOUT_REVIEW.md).

Owner additionally requests a coherent learning/video/diagram experience plan.
[docs60](60_POLYMATH_LEARNING_AND_EXPERIENCE_PLAN.md) records inspected gaps,
primary-source inspiration and implementation order. Future schemas/providers
and UI acceptance are not authorized or completed merely by this plan.

### 2 December — Candidate rehearsal accepted; persistent dependency decision pending

Owner receipt closes the fixed-child temporary catalog SQL/rollback gate. It
explicitly leaves restricted login unverified and retains no committed migration
or imported catalog. This supersedes the earlier agent CLI-cache blocker for
that acceptance gate; do not repeat the probe.

Proposed, not accepted: retain the ordered registry by provisioning empty
0007/0008 evidence storage and NOLOGIN reader grants before persistent 0009 and
candidate publication in development. Never infer this persistent authority from
rollback-only approval, rewrite historical SQL, or fake a ledger gap. The owner
must resolve this scope before the permanent operator is prepared. Alternatives,
fixed targets/hashes, tests and recovery: [docs59](59_CATALOG_DEVELOPMENT_ROLLOUT_REVIEW.md).
