# 04 — System Architecture, Trust Boundaries and Scaling Path

## Architecture style

**18 December — account Library resume shelf:** the existing account study queue
is read only after an explicit Open action, using the fixed expected account and
existing BFF/API session checks. The client resolves public metadata separately
with bounded concurrency; it never loads lesson notes or playback history.
Reorder/removal uses accepted revisions; conflicts and uncertain writes require
an explicit refresh. Account changes/unmount invalidate late responses and clear
private state. No schema, provider, progress authority or ranking signal is
introduced. Shared-development0010 was already verified; this ticket runs no SQL.
Built-worker evidence and rendered/live limitations: docs76/24.

**17 December — local learning desk:** path content and progress contracts remain
unchanged. The web-only notebook binds the exact draft path/version, bounds five
plain-text reflection records, and uses a separate opt-in browser key with stale
snapshot refusal and explicit download/reset. Continue/review choices depend
only on explicit step marks, example outcomes and self-reported flags; they do
not infer knowledge or feed ranking. No account authority or database operation
is introduced. The server-owned draft gate and human editorial review remain
required. Future account path records need a separately reviewed revision/RLS
boundary; browser storage is not account-private. Docs73/24.

**Web review session boundary (M3-02c):** the selection and raw inputs stay in
component memory. A separate explicit merge writes attempted example outcomes
only into the existing versioned progress object; it rejects a stale attempted
outcome and preserves completion, navigation and notebook state. Support-opening
order is session provenance, not knowledge verification. No session upload,
account authority, assessment service or recommendation signal is introduced.
Default draft gating and human curriculum review remain required. Docs75/24.

**3 December — ordered candidate development publication:** the owner authorizes
persistent empty evidence 0007/0008 before catalog 0009, fixed isolated child
before shared development. The explicit operator pins inputs, validates the
contiguous ledger/remote target, locks and fingerprints historical/private data,
and commits pending DDL plus candidate publication together. Exact retries verify
without overwriting; failed COMMIT acknowledgement is unknown, and postcommit
verification failure never claims rollback. Restricted product login must prove
catalog and private isolation separately from owner DDL. No startup/CI DDL,
reader LOGIN, corpus or provider integration is included. Local tests pass;
the agent's CLI-cache failure precedes database access. Real ordered SQL is now
owner-verified on the isolated child: committed 0007/0008/0009, 149 public,
restricted login and private preservation pass, evidence empty, no usable reader
credential. Owner shared-development rollout now passes with the same reviewed
plan and public149/restricted-login/private preservation. Do not repeat either
accepted rollout. Rendered and hosted acceptance remain separate.
Accepted historical rollback-only evidence is preserved. docs59/24.

The owner-requested learning/video/diagram direction is planned in docs60.
Preserve product-domain operations on Workers/Hyperdrive/Neon and private RLS;
keep bounded research orchestration in Python. A public reviewed concept graph
and private learner overlay need no new graph database. New path/progress/video
history schemas and playback API integration require their own reviewed tickets.

**Local content-filter boundary, 3 December:** optional kind joins subject/search
in collection context, SSR and public catalog/private feed requests. Existing
strict cursor/query binding and account verification remain authoritative; no
client-only page filter can stand in for the complete queried collection. Public
page restoration is bounded tab state with validated filter signatures, separate
from private ranked selections. Only allowlisted query fields enter share/return
links; auth identifiers and tokens are excluded. Textbook classification remains
a separate metadata/contract/migration decision. Actual built workerd26/26 and
root365 pass; local rendered/hosted acceptance is still open. docs24/60.

**30 November — prepared persistent public evidence boundary:** the resource
reader now has an opt-in psycopg adapter with read-only, bounded, parameterized
PostgreSQL FTS and content/current-policy integrity checks. Prepared 0007 adds
immutable versions/passages, GIN and a separate NOLOGIN evidence reader role with
no private product-table access. It is not applied; no corpus/import/activation or
hosted Python target exists. Existing Worker→Hyperdrive→Neon product operations
are unchanged. Fixed-child SQL/role proof, reviewed staging/activation and actual
FTS evaluations remain next gates. No semantic or generation claim. docs/55/24.

**Connected resource research, 27 November:** the web resource panel now crosses
the same-origin BFF and independently authenticated product API before reaching
Python with a 30-second body-bound HMAC delegation. Browser cookies never reach
Python. Shared OpenAPI/runtime validation, current catalog membership and source
rights control the read. The explicit loopback package runtime is for development;
PostgreSQL FTS/pgvector remains the persistent retrieval target. No production
adapter, model, corpus permission or hosting provider is selected. Actual connected
workerd/Python HTTP proof and remaining gates: docs/53 and docs/24. The older
unconnected boundary entry below describes the preceding checkpoint.

**Resource evidence boundary, 27 November:** Python now has a protected
`evidence-read-v1` read contract and server-owned repository protocol. It rechecks
resource associations/current rights, returns capped source quotations and fails
closed when unconfigured. No public Worker route, live corpus, persistent adapter,
model or schema is connected. Gateway identity and SQL/index proof remain separate
gates; browser cookies are not a Python service credential. See docs/52.

**Evidence foundation, 27 November:** local source/artifact validation and citation
primitives are implemented separately from catalog metadata and the agent's HTTP
baseline. Discovery approval grants no full-text indexing rights. Every retrieval
and citation read needs current source-version/rights checks; source existence
does not prove claim support. No live corpus/index/provider or database change.
PostgreSQL FTS + pgvector remains the deployed retrieval target; the Python lexical
reference is offline test infrastructure. Scope, bounds and next gates: docs/51.

**Subject taxonomy rollout, 22 November:** keep the canonical v2 browse and
account subject order shared, but expand writable API/UI contracts only after
the additive PostgreSQL constraint migration passes on an isolated child and
the fixed shared-development target. Owner verification of 0004 now covers both;
data/private protections and the three-choice cap are preserved. Migration SQL
and applied checksums remain immutable. Legacy v1 readers fail closed on
unrepresentable choices instead of silently truncating preferences. A selectable
interest does not imply available reviewed content or changed ranking. Explicit
operator tooling reports only fixed CLI phases and truthful commit state; raw
connection-string output stays private. No startup/deploy DDL, new grants or
provider changes. Exact acceptance and the unproven transient CLI cause: docs/47.

**Appearance, 16 November 2026:** browser-local explicit light/dark preference
is applied by a small synchronous head script before body content/hydration;
system appearance remains CSS-driven when storage is unavailable or unset.
The shared storage key has no migration. Inline semantic canvas colors avoid
waiting for the main stylesheet. Only the html attribute mismatch is suppressed;
normal React hydration remains checked. No preference cookie, user-specific SSR
or server cache variation is required. Tests and rendered evidence: docs/24.

**Catalog activation, 16 November 2026:** initial import is an explicit operator
workflow, never startup, CI or deployment DDL. Rehearse on the accepted child,
then use the fixed existing development target. Check migration checksums,
restricted-role privileges and full private-data fingerprints; separately commit
hidden metadata/provenance/cover associations and reviewed publication. Review
decisions bind both resource and image bytes. Known conflicting metadata/reviews
abort rather than overwrite. Six held covers remain unpublished. Only WebP files
from accepted reviews enter the existing static pipeline; no new storage provider.

Legacy API **SQL must filter its four supported identities before LIMIT**. A
runtime four-row validator alone fails when v2 publication grows the same table.
Versioned public/private APIs and explicit web mode avoid that incompatibility.
Local/preview v2 activation requires matching actual development verification;
neither a successful build nor a staging checksum establishes a published catalog.
Rollback to v1 retains expanded saves/rows. Docs/45 and ADR register define the
operator sequence, limitations and outstanding live acceptance.

**Web-to-API transport, 16 November 2026:** deployed web Workers call the existing
API Worker through the `PRODUCT_API` HTTP service binding. The public API origin
remains the server-owned URL/identity boundary; it is not the network transport
for same-zone workers.dev calls. Preserve Fetcher's receiver, request deadlines,
response budgets and manual redirects. Reject another origin and fail closed
when a workers.dev binding is missing, malformed or unavailable; never retry via
the public URL. Local loopback HTTP remains available for normal development.
Catalog SSR/details and all account BFFs share this configuration. The binding
does not supply identity or bypass API origin, scope, session or RLS checks.
Preview source and generated artifact validation require exactly the existing
`polymatik-api-preview` target, without an environment/entrypoint override. API
still deploys before web. No database, provider, schema or secret changes.
See docs/42 and 24 for the observed preview failure and verification limits.
[Cloudflare HTTP service bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/http/)
and [same-zone routing restrictions](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

**Private catalog compatibility, 15 November 2026:** Ticket 4b adds versioned
Library pages/individual mutation acknowledgements and seven-subject interests.
Keep v1 wire shapes and the default runtime configuration intact. Private cursor
positions retain PostgreSQL microseconds and use identical explicit byte ordering
in SQL and validation; they never grant account access. Each boundary verifies
the session and expected account, with transaction-local RLS through Hyperdrive.
A withdrawn resource keeps its user's saved identity with null public metadata;
removal must not depend on the resource still being public. Browser-to-account
copy is explicit and bounded, retaining originals and confirmed partial writes.
Legacy interests fail closed on expanded choices rather than truncate them.
Code rollback does not justify data rewrites. Deterministic and synthetic-browser
evidence does not replace live expanded SQL or hosted authentication acceptance.
No schema/provider/config changes in this slice. Details and tests: docs/45, 24.

**Public web catalog boundary, 14 November 2026:** Ticket 4a uses an explicit
server catalog version (default v1), not schema detection or a browser-selected
upstream. The v2 client renders authoritative five-entry pages, seven subjects
and canonical details. Same-origin public read handlers retain the 64 KiB budget
and never forward session credentials. Each device Library resolves its saved
IDs independently with two concurrent reads and explicit unresolved states;
aliases retain original removal IDs. Page changes cancel obsolete reads.
Only approved same-origin cover keys reach image elements; no staging bytes are
served. Existing account Library/interests contracts remain a separate Ticket 4b
compatibility gate before publication. Preview/Hyperdrive settings are unchanged.
Local fixtures establish client/runtime behavior, not live expanded SQL or hosted
delivery. Setup, tests and rollback: docs/45 and docs/24.

**Catalog API compatibility, 14 November 2026:** owner-run schema rehearsal now
passes on isolated br-muddy-bar-zayn69jl / ep-muddy-brook-za10nkn1 only. Parent
and private state are preserved; preview/production remain on their old schema.
Use new /v2/resources for the expanded public domain and bounded keyset pages;
retain strict /v1 response shapes while clients migrate. Seven subjects/six
kinds and approved-public cover/alias projections are separate from private
editorial evidence. Five-item pages and decoded 64 KiB limits bound memory.
Parameterized filters and every continuation recheck publication; cursors confer
no authority or cross-request snapshot. The owner's actual restricted-login
read-only API SQL probe passes on the accepted child; standard Wrangler API tests
pass 5/5 and packaging dry run passes. This verifies current-four direct SQL and
unconfigured-storage Worker behavior separately, not deployed Hyperdrive or new
published data. Preview configuration is unchanged. See docs/45.

**Authorized catalog rehearsal, 14 November 2026:** the explicit owner-run
`catalog-rehearsal.mjs --run` entry point binds the new non-default
`dev-catalog-expansion` data clone to its approved parent and direct compute
before migration 0003. Parent access is read-only; complete bounded private-row
fingerprints must match before/after. Separate owner and actual application
logins test schema constraints and tenant isolation, with probe fixtures rolled
back. Credentials stay in memory; existing environment/Hyperdrive configuration
is not repointed. Creation uses the plan's default compute settings, not a custom
suspend interval. Failure retains the branch and any committed ledger; never
reset a branch to repair acceptance. Agent CLI credential access failed with
EPERM, so live execution is still pending. Mock tests are not database evidence.
No import, cover upload, deployment or API change is included. See docs/45.

**Catalog schema preparation, 14 November 2026:** additive migration 0003 is
prepared, not applied. Keep current publication columns so old explicit-column
API queries remain compatible, but default new rows to hidden/draft. Approved
cover selection uses normal plus composite foreign keys with a generated public
approval requirement; cross-table approval must not be hidden in a CHECK lookup.
Historical four entries may keep their existing cover-free fallback. Editorial
evidence and art-review internals use private operator tables; the request role
reads only explicit approved-public art/alias projections. Interest taxonomy
widens while preserving the maximum three selections and existing RLS. An
ordered registry validates historical checksums and applies only the reviewed
next version in a transaction; legacy setup/startup never applies new versions
implicitly. No SQL was executed; isolated-branch migration, grants and real
two-user acceptance remain open. Design/rollback and references: docs/45.

**Catalog staging boundary, 14 November 2026:** imported research and cover
files are untrusted editorial inputs, not runtime seeds, publication approvals
or migrations. Ticket 1 uses a zero-write local validator/proposal with portable
real-path containment, checksums and strict reconciliation. It preserves the four
existing identities and proposes 56 hidden drafts; scores and provenance remain
editorial. Covers are all pending review. No database/network/environment access
is part of staging validation. Migration 0002 is already allocated to interests;
later catalog expansion needs a new version and must align private Library and
interest constraints with the expanded taxonomy. Existing auth/RLS/Hyperdrive and
public API behavior remain unchanged. Scope and limits: docs/45.

**Optional subject interests, 14 November 2026:** the next Profile slice stores
explicit account choices separately from saves and learning records. GET/PUT/
DELETE use the same managed-session/BFF/Hyperdrive trust boundary with dedicated
interests scopes and an expected-account precondition. Each SQL operation owns
one transaction and transaction-local subject; additive user_interests RLS joins
the existing private users policy. Database checks mirror the strict finite
taxonomy and selected/skipped states; absent rows mean not_started. No interest
is inferred from browsing, and choices do not change ranking/mastery. Migration
0002 and only its table grants were separately approved and applied by the owner
on 14 November. The real restricted-login save/edit/skip/reset, two-user read,
cross-user write denial and unsigned denial probe passes with fixture rollback.
No auto-migration or provider/Auth configuration change. Rendered and deployed
acceptance remain open: docs/44.

**Account Library implementation, 13 November 2026:** browser writes use the
same-origin BFF, which forwards only the opaque managed token. The product API
revalidates identity and library scope for every operation, and checks exact
mutation origin. An optional expected-account header is a precondition, never
identity: a changed session returns 409. One request-scoped pg client owns the
entire transaction, with set_config('polymatik.auth_subject', subject, true),
explicit subject predicates, and COMMIT/ROLLBACK. Never split these statements
across pool.query calls or retain session identity across requests. Profile
keeps private account saves distinct from browser-local originals. The existing
development role received the separately approved DELETE grant on saved_items
in the owner's terminal on 13 November; no automatic grant or managed Auth
schema change is part of runtime. The owner's real restricted-login probe passed
idempotence, own removal, two-user isolation, cross-user delete denial and unsigned
denial, with all fixture writes rolled back. UI and deployed Hyperdrive acceptance
remain open (docs/43).

**Client state lesson (10 November 2026):** the Neon client is a callable Proxy.
When storing it in React state after the browser-only import, use a value-returning
updater (`setClient(() => authClient)`). Passing it directly invokes an unintended
root auth request. A real SDK/React regression probe verifies zero requests during
storage. This client-loading check complements SSR and server handler tests.

**Managed Auth implementation lesson (9 November 2026):** Neon SDK server
handlers passed the vinext compatibility spike, but its browser SDK 0.8.2
generates a random tab ID at module evaluation. Importing it during Worker SSR
caused 500 responses despite a successful build. Load that browser client after
hydration, retaining the server-rendered Profile shell. Final built-Worker
Miniflare checks pass 13/13. SDK mock tests alone are insufficient evidence of
Worker compatibility or Google sign-in. The web now uses managed Auth; the owner
confirmed Google sign-in on 10 November. The API now independently validates the
opaque managed session token against the configured branch's get-session endpoint,
without cached browser claims. A configured workerd test with mocked Neon covers
two users and revocation; the live protected-API browser check remains open. Product SQL
continues through Hyperdrive; managed Auth owns its own auth schema.

**Modular product backend + separately deployable agent backend, with asynchronous ingestion.** Avoid microservices prematurely. Keep frontend independent of LLM providers. APIs are owned by bounded contexts, not by individual screens.

```mermaid
flowchart TD
    W[Next.js web on Cloudflare Workers] --> G[Cloudflare API Worker / BFF]
    M[Expo iOS and Android] --> G
    G --> P[Product domain modules: identity/profile/feed/library/learning]
    G --> A[Private Python FastAPI + LangGraph service]
    P --> H[Cloudflare Hyperdrive]
    H --> DB[(Managed PostgreSQL + pgvector)]
    A --> DB
    P --> Q[Cloudflare Queues]
    Q --> J[Ingestion and feed workers]
    J --> DB
    J --> R[Cloudflare R2]
    A --> O[LLM / search / research providers]
    A --> L[LangSmith traces and evaluations]
    G --> T[OpenTelemetry metrics/logs]
    A --> T
```

**Placement:** Next.js App Router via Cloudflare Workers (spike vinext beta/OpenNext fallback). API Worker (Hono or minimal native Worker) handles auth/routing/product-domain reads and safe writes; Python FastAPI container handles LangGraph and RAG/tool-intensive AI; both reach managed Postgres via distinct tested connections. Cloudflare R2 for approved uploads/scene bundles, Queues for asynchronous workloads, scheduled triggers for opt-in discovery jobs. LangSmith for AI traces and evals; OpenTelemetry for whole-system correlations.

## Mandatory trust boundaries
Browser/mobile → gateway: OIDC/JWT/session validation, rate limits, request validation. Gateway → agent: private/protected origin and service identity; propagate user-scoped authenticated claims (never trust client-supplied user_id); Python revalidates entitlement and tenant for reads. Product/agent → DB: least-privileged users, segregated schemas or grants, parameterized statements, tenant filters; adversarial cross-user tests. Queues → consumers: signed payload/known schema, idempotency keys, retry budgets, DLQ.

## Ownership and responsibility
- Edge web: presentation, caching of public safe assets, authenticated SSR/BFF patterns; not source of truth.
- Product API: accounts/profile/topic prefs, recommendation serving, save/dismiss, library, learning and scenes metadata, consent state. No LLM per scroll.
- Agent API: retrieval/tools, memory-aware graph state, LLM service adapter, cancellation/budget; not source of truth for user profiles.
- Async workers: provider sync, enrichment, embeddings, candidate generation, feed refresh and data retention.
- DB: authoritative schema, relationships, transaction boundaries. PostgreSQL is the source of truth, not KV.

## Important data flows
**Feed read:** authorized `/v1/feed?cursor=...` → check profile/version → pull pre-ranked items or compute a cheap ranking from cached candidates → hydrate source metadata → exclude muted/dismissed/recently seen → signed next cursor → return response. No new provider API queries nor LLM inference in feed request path.

**Agent turn:** verified user + thread ID → load typed/checkpoint state → retrieve only authorized memory/source candidates → plan bound tool calls with budgets → validate source IDs/citations → stream progress/content with sequence and request ID → persist turn and provenance → trace redacted spans.

**Content ingest:** provider/manual ingestion request → transactional `ingest_jobs` + outbox event → queue publishing worker → consumer pulls source metadata/allowed content → canonicalize/dedupe → classify/tag/embed depending rights → update catalog/recommendation candidates → acknowledgement. Work must be idempotent.

## Failure behavior
Provider down: serve last valid catalog with stale badge; queue backlog alarm. Agent down: feed still works; research shows retryable status. DB degraded: cached non-sensitive public discovery only; no fake success of writes. LangSmith unavailable: do not fail user requests; buffer/drop traces per privacy policy. Worker retries: exactly-once **effects**, not exactly-once delivery, via DB constraints/idempotency.

## Scaling triggers and constraints
Early growth: scale independent Python workers by agent concurrency (not feed QPS); optimize DB connections and traces; instrument feed cache hit and p95 latency. Larger demand: replicas, dedicated vector indexing, asynchronous rerank worker, Redis if measurements prove need. Don't introduce Kafka, Neo4j, separate graph DB, multi-region active/active, or autonomous multi-agent mesh without ADR plus comparative benchmarks.

## Compatibility spikes (before irreversible decisions)
Verify vinext with auth, API streaming, SSR, deployed images and R2 binding; OpenNext fallback. Verify Expo real device network/secure storage, EAS compatibility. Verify auth provider cross-runtime JWT/JWKS. Verify provider data access, pricing and permitted persistence. Record measurements and choice in ADR.

## Managed Auth development branching — verified provisioning recovery, 9 November 2026

The owner confirms this Neon project contains setup/test data only. Managed
Better Auth was already configured on production/neondb. A normal full child
branch, dev-auth-working (`br-noisy-poetry-zaka8dav`), created at
2026-11-09T09:41:40Z inherited managed Auth successfully: owner CLI status shows
better_auth, database neondb, and a distinct Auth/JWKS endpoint on
`ep-muddy-lab-za9hvwfl`. This is provider configuration evidence, not app login,
Google callback, session persistence or release acceptance.

Use normal branching from an Auth-configured source when the source data is
appropriate for development. Auth configuration is stored alongside Auth data;
schema-only copying is not an equivalent way to reproduce that environment.
The earlier schema-only rehearsal retained neon_auth structure but was
unconfigured; enabling against a separate database then returned HTTP 412.
The failing internal role/SQL operation remains unknown. A temporary CREATE
grant did not fix it and was revoked. No service-role privilege workaround is
part of the architecture. Preserve the failed branch for diagnosis.

Managed Auth owns authentication storage and its HTTPS service. Cloudflare
continues hosting the web/product API; product SQL uses Hyperdrive to Neon,
with pgvector remaining the semantic-index target. The current code still uses
self-hosted Better Auth. Replacing that boundary requires a verified Neon SDK
integration, explicit branch-bound session/token validation at the product API,
and logout/profile/failure-path tests. Do not run self-hosted migrations against
the managed neon_auth schema or assume provider status proves those tests.

Sources: [Auth branching](https://neon.com/docs/auth/branching-authentication),
[schema-only branches](https://neon.com/docs/guides/branching-schema-only).
Decision and evidence: docs/22 and docs/24; current setup: docs/39.

## Development SQL role separation — confirmed setup lesson, 10 November 2026

Migration 0001 is applied on dev-auth-working and its checksum matches. Owner
verification now explicitly reports ROLE_BYPASSES_RLS for neondb_owner. FORCE
RLS does not constrain a BYPASSRLS role. Using migration credentials for runtime
and isolation proof was a setup-script error, not evidence that the policy SQL
is broken. Preserve the migration and the owner's administrative privileges.

The prepared repair uses a SQL-created polymatik_app login with NOBYPASSRLS and
no elevated memberships. Migrations retain the owner connection; verification
and the local Hyperdrive launcher use the restricted login. The role gets only
CONNECT, product-schema USAGE, catalog SELECT and RLS-controlled SELECT/INSERT
on the two private foundation tables. No managed Auth grants or default
privileges are added. Neon Console/CLI-created roles inherit neon_superuser,
so they are not the role-creation path for this purpose. Role provisioning is
an explicit privileged setup step, separate from migrations and server startup.

The owner executed the reviewed repair on 11 November and confirmed actual
restricted-login verification, catalog 4/4 and the private-fixture RLS probe
passed, with the connection saved privately. This establishes the development
role repair. The owner then restarted the postgres-mode API and verified
GET /v1/resources returns all four reviewed resources; the curl request ID
matches its Worker log. This proves the local SQL-backed list path. Deployed
pooling/caching remain open. The owner also confirms local browser/detail,
save/reload and appearance integration works; broader rendered quality gates
remain separate. The agent's
independent DB/Worker checks are sandbox-blocked.
See docs/41 for exact grants, retry/secret handling and the command.

Sources: [Neon SQL-created roles](https://neon.com/docs/manage/roles),
[PostgreSQL RLS bypass](https://www.postgresql.org/docs/current/ddl-rowsecurity.html).

## Evidence search and RLS planning — isolated correction accepted, 1 December 2026

Owner's later fixed-child rerun accepts 0007/0008: restricted-reader GIN used=true,
operator leakproof=false. All remaining integrity/version/publication/withdrawal/
cap/private-role checks pass, followed by confirmed rollback and preservation.
Neither migration is committed. This closes isolated SQL acceptance only; actual
reader LOGIN, Python-driver SQL, concurrency, shared rollout and corpus relevance/
performance remain open. A sequential scan elsewhere in the six-node fixture
plan does not negate GIN usability or establish production latency.

The paragraphs below retain the original failure analysis and correction design.

The owner-run isolated 0007 probe created a valid GIN index but its restricted
reader plan did not use it. Matching, draft/private denial and rollback/preservation
checks preceding that gate passed. No storage migration is committed from a
rollback-only probe. PostgreSQL's non-leakproof FTS operator and RLS planning rules
are the supported explanation; real candidate-plan acceptance remains open.

Keep FORCE RLS, the separate nonprivileged evidence reader and all original
public/current-version predicates. Add prepared 0008 rather than edit 0007. The
new migration appends a query-aware FTS condition with AND inside the existing
reader policy, retaining its original expression verbatim. Transaction-local
polymatik.evidence_query is a result restriction, never authorization. Empty/unset
uses a fixed tautological query for full integrity snapshots; ranked reads use the
validated literal query. The adapter clears state on entry and before rechecking
full snapshots, and refuses storage missing the policy. Oversized settings deny
matches, malformed settings fail. The real probe must verify empty vectors,
query-mode reset, indexed execution and unchanged privacy/withdrawal boundaries.

No LEAKPROOF override, BYPASSRLS, new grant, SECURITY DEFINER search, new provider
or skipped GIN check is part of the correction. A usable index in a forced tiny
fixture plan is not a production latency/optimizer guarantee. Mocks are not SQL
parser, index or restricted-login proof. No shared rollout, real corpus or hosted
research claim follows until the separate gates pass. Decision/evidence/commands:
docs/22, docs/24 and docs/56.

Sources: [PostgreSQL 18 RLS](https://www.postgresql.org/docs/18/ddl-rowsecurity.html),
[FTS operator catalog](https://github.com/postgres/postgres/blob/REL_18_STABLE/src/include/catalog/pg_proc.dat),
[index security promotion](https://github.com/postgres/postgres/blob/REL_18_STABLE/src/backend/optimizer/path/indxpath.c).

## Isolated editorial SQL acceptance — 1 December 2026

Owner's corrected fixed-child Python editor rehearsal succeeds with 0007/0008:
synthetic stage/retry, conflict/action rollback, activation/retry, stale plans,
late cap rollback, version replacement, withdrawal and denied reactivation pass.
Rollback and checked parent/child source/private preservation are confirmed.
No migration, membership, fixture or real corpus remains. This is actual writer
driver/SQL acceptance, not a restricted reader LOGIN/retrieval-adapter proof.
Concurrency, rights/human labels, committed rollout and hosted delivery remain
open. No persistent provisioning follows from this receipt. Docs/24/57.

## Python evidence TLS trust — 1 December 2026

The editor and restricted evidence reader keep verify-full certificate/hostname
validation. Preserve explicit PGSSLROOTCERT and existing default libpq roots.
If no such root input exists, export Python's local platform-trusted CAs to a
bounded, temporary public-certificate PEM and pass sslrootcert to libpq. Delete
it after the connection scope, including failures. No CA download, TLS downgrade,
new dependency, runtime owner credential or global trust configuration is added.
Missing trust fails closed. This reconciles Windows/libpq root input with the
available local trust store; it does not establish remote TLS or SQL acceptance.
Fixed diagnostic categories and independent preservation state avoid leaking
driver text or misreporting a connection failure as failed SQL rollback. Docs/57.

## Editorial evidence transactions — prepared, 1 December 2026

The unmounted Python evidence editor is an administrative boundary, separate from
the read-only research service. It requires an open outer transaction and exact
editor identity, then uses nested savepoints for atomic actions. Stage is invisible
and preserves active pointers; activation revalidates complete documents and binds
the package digest plus expected current-version pointers. Exact retries are
idempotent. Withdrawal binds current activation identity, works for hidden catalog
resources, retains history and cannot be reversed through this operator.

Resource/source locks serialize these operations; SQL's source cap is retained.
No connection, commit, new grant, migration, package fetching or runtime route is
added to the editor. A separate fixed-child probe uses the installed Python driver
and forced rollback. It has no apply mode and awaits separate privileged approval
and live SQL proof. This is not a corpus/reader-login/latency acceptance claim.
Scope, failure paths and approval boundary: docs/57; checks: docs/24.

## Link to source docs

### Subject-aware discovery — 23 November 2026

M1-04a derives a deterministic selection from reviewed catalog metadata and
RLS-protected interests. Read-only POST /v2/feed and its same-origin BFF retain
managed verification, exact origins, account preconditions and no-store. At most
100 candidates and five results per page bound work; no per-scroll AI, new
service or migration. A per-session HMAC binds continuation to current account,
interests, filters, policy and catalog. It is freshness, never authorization;
every page rechecks identity. No credential or preference is encoded in cursors.
Account-keyed client state aborts on unmount; per-visit exclusions are explicit,
not cross-device history. Explore all remains complete. Persisted batches and
dismissals require a separate reviewed schema ticket. Policy/evaluation: docs/48;
actual evidence and delivery limits: docs/24.

- Cloudflare Next.js: https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/
- Cloudflare Queues guarantees: https://developers.cloudflare.com/queues/reference/delivery-guarantees/
- Cloudflare Hyperdrive: https://developers.cloudflare.com/hyperdrive/get-started/


## Candidate catalog and video boundary — 1 December 2026

### Account study verification boundary — 15 December 2026

**16 December acceptance:** owner receipt confirms retained child0010 with the
unchanged checksum, migration_applied=false, real restricted LOGIN and concurrent
writers, fixture removal and source/private preservation. Shared development and
deployment remain false. This closes the isolated SQL gate; do not repeat it.
The earlier failure discussion below is historical. Original cause is still
unknown; successful verification after harness corrections is not an isolated
causal proof. Source: docs68; evidence classification: docs24. The next distinct
privileged scope is a reviewed shared-development rollout, followed by actual
browser/API account-study acceptance. A child SQL receipt does not establish
Google sign-in, cross-device persistence or delivery of a new hosted build.

An operator's committed migration and its postcommit acceptance are separate
states. Owner receipt for child0010 confirms commit, fixture cleanup and protected
data preservation, but verification failed. Retain the ledger/schema; a matching
retry verifies without repeating DDL. Never report this as live account-study
acceptance or promote the shared database on that receipt alone (docs68).

Concurrency proof uses the actual restricted-login repository and a genuinely
blocked writer observed in `pg_locks`. Pause the first writer after its mutation
is prepared and before sending COMMIT, with its acquired transaction lock still
held. Pausing immediately after acquisition unnecessarily includes all later
client/database round trips in the contender's one-second lock budget. This is a
harness timing risk, not an established diagnosis of the original failed run.
Application lock/statement limits stay unchanged; a lock timeout cannot satisfy
the required revision conflict. PostgreSQL documents transaction-level advisory
lock lifetime and lock observation in its [explicit-locking guide](https://www.postgresql.org/docs/18/explicit-locking.html#ADVISORY-LOCKS).

Safe receipts retain fixed verification steps/reasons and bounded SQLSTATEs
through cleanup; raw errors and user content remain private. Deterministic
transport doubles prove harness order/redaction, not real remote SQL. A real
child retry remains required before a separately reviewed shared rollout.

CLI process inventory is a separate failure domain from database migration and
verification. A preconnection attempt's not_committed state cannot describe an
earlier retained migration. Read-only CLI/version and fixed branch/compute
diagnostics must identify each failed step, request no database connection
strings and run no SQL (docs68). Preserve explicit authentication/cache/network
signals rather than replacing them all with timeout; do not infer a login fault
from a successful login message. No automatic SQL retry or increased deadline.

**4 December learning pilot:** docs62 describes a draft versioned public-content
manifest and browser-local progress. `/learn` is disabled unless the exact
server preview flag is enabled. Primary citations and original exercises are not
new catalog publication, text ingestion or assessment authority. Correct answers
and self-reported completion are separate; no mastery or ranking follows. Shared
domain types precede any future independently authenticated private API/schema.
Human review, account persistence and rendered acceptance remain open.

**3 December follow-up:** both ordered development rollouts are accepted in
docs59; older preparation statements in this section are historical. The local
video workspace now has browser-only notes and Watch later, separate from account
data and provider playback. No new API/SQL/ranking dependency is introduced.
Bounded versioned storage, stale-revision refusal, explicit opt-in, deletion and
download are described in docs61. Account study data remains a separately reviewed
private schema; a browser check-in is not an assessment or mastery observation.

See [docs/58](58_CANDIDATE_CATALOG_AND_VIDEO.md). Owner input stays immutable: 95 unique link records and ten aliases preserve historical IDs and held decisions. Prepared 0009 adds primary Engineering, Poem and explicit cover-free publication approval while retaining approved-cover FKs, private RLS and the separate fourteen-choice interest taxonomy. It is not applied; pending 0007/0008 must not be silently executed or skipped.

The bounded SQL candidate query rotates by primary-subject position before selecting 100, then restores curated order for the unchanged ranker. Public keyset pagination stays complete. On supplied metadata, subject coverage changes from 9/15 to 15/15; this is coverage, not relevance evidence. Existing fingerprints refresh changed batches.

Video playback is presentation, not ingestion. Exact YouTube watch URLs can create privacy-enhanced iframes after intent; arbitrary catalog hosts cannot become frame destinations. University lessons retain official source navigation. No remote thumbnails, autoplay, SDK, transcript scraping, provider key, inferred completion or new dependency. Interactive playback remains unverified.

### Candidate SQL acceptance and migration ordering — 2 December 2026

The owner verified temporary 0009 plus 95 candidate inserts/ten aliases on the
fixed child: 149 temporary public resources, held overlaps retained, rollback
verified and source unchanged. This does not establish a committed ledger or
restricted-login API acceptance. Existing shared development remains unchanged.

An ordered migration registry is a technical dependency, not authorization to
provision earlier pending features. Persistent 0009 cannot skip 0007/0008, but
the accepted temporary catalog probe deliberately tested neither of them. Their
empty evidence schema and NOLOGIN reader grants still require an explicit
persistent-development decision. Keep SQL/checksums and product privileges
intact. The proposed combined sequence, precise effects and remaining tests are
in [docs59](59_CATALOG_DEVELOPMENT_ROLLOUT_REVIEW.md); it is not executed.
