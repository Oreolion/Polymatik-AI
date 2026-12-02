# Evidence storage preparation and account entry

30 November 2026. Owner requests the next implementation while deferring rendered
acceptance, and points out that sign-in was only discoverable inside Profile.

## Implemented account journey

Discover's header now has a visible **Sign in** link at desktop and narrow widths.
After the existing managed client verifies a session it becomes **Your account**.
Anonymous SSR contains no account identity. The SDK still loads after hydration;
its shared session hook avoids a separate authentication system.

`/sign-in` offers Google sign-in and account creation through the same managed
Neon flow, an explanation of account versus browser saves, and an anonymous
browsing exit. Existing sessions get Explore/Profile links. Session/SDK/provider
failures have safe recovery messages; provider rejections are caught. Fixed
callbacks go to `/onboarding`; errors return to the entry page. URL parameters
cannot select a callback or external return destination. Profile reuses the same
launch helper and onboarding recovery links to the new page. No password flow,
new provider, terms claim, tracking or auth configuration is introduced.

The editorial two-column introduction and sign-in panel reuse Living Atlas
typography, semantic theme tokens and existing buttons. Narrow screens stack the
layout; header actions retain 44px targets. Theme initialization stays in the root
layout. Rendered Google, keyboard, reflow and theme acceptance are **deferred**.
The computer-use helper failed to start (`os error 3`); no screenshot or visual
conformance claim is made. Built Worker SSR/route checks are separate evidence.

## Prepared public-evidence storage

Migration **0007 is registered, not applied**. Existing 0001–0006 bytes stay intact.
It adds source identities/state/current-version pointers, immutable reviewed
versions with original bytes/checksums and normalized text, immutable exact
passages/locators, a generated PostgreSQL `simple` FTS vector and GIN index.
Draft is the default. Current-version foreign keys and insert/update guards check
identity, byte normalization, source checksum, passage identity/text/line ranges
and bounds. Withdrawal blocks later reactivation through this ordinary path.
No entries, embeddings, catalog publication or external assets are inserted.

A separate **polymatik_evidence_reader** role is proposed as NOLOGIN, with no
elevated flags or memberships. It gets only schema usage, published-resource IDs
through a security-barrier view, and SELECT on the three new FORCE-RLS tables.
RLS exposes only active/current evidence for public reviewed catalog resources.
The existing product role receives no new privileges. The explicit editorial
operator is `neondb_owner`; no password or usable new login is provisioned.
Any later login/secret setup requires a reviewed isolated operation. This prevents
the public research service from acquiring account/Library/preferences authority.

The Python adapter and opt-in `--postgres` development runtime are implemented.
They require a private `EVIDENCE_DATABASE_URL` for that dedicated restricted role,
Neon TLS `verify-full`, the existing gateway key and current schema. No config is
changed automatically. The adapter verifies role flags/memberships/private-table
denial/write denial, uses read-only transactions, clears the product subject,
limits statements/locks and admits at most four concurrent SQL lookups with a
three-second deadline. Connections are per lookup; pooled Neon URLs are allowed,
prepared statements disabled. On Windows the explicit runtime selects an asyncio
selector loop for psycopg. Worker product SQL remains Hyperdrive-backed.

Retrieval checks current public resource identity, caps a resource at eight
sources, reconstructs bytes/passages and validates stored search text against the
same normalization rules. It passes at most 32 literal query terms as parameters
to FTS, reads at most 100 ranked candidates, rejects unknown/duplicate/ineligible
IDs, and retains the five-quotation/two-per-source and rights budgets. Current
source/version/publication is rechecked after lookup, so detected withdrawal or
replacement fails the request rather than returning a stale snapshot. Changes
after the final check cannot retract a response already sent; no instantaneous
global invalidation guarantee is claimed. There is no cross-request corpus cache.

The explicit wire version is `postgres-fts-simple-v1`; the existing package
reference remains `lexical-overlap-v1`. Both shared validators and generated
OpenAPI types accept exactly these versions. Storage failure is unavailable,
unknown public identity is not-found, and a known resource with no eligible
evidence is a successful empty result. There is no lexical/fixture fallback for a
broken configured SQL repository. These are quotations, not generated answers.

`evidence_storage_plan` validates a local package and produces a deterministic
content-bound digest/counts only. It requires explicit resource associations,
indexes only rights-eligible supplied artifacts, and performs no network/write.
It does not stage, import or activate a corpus. The transactional importer,
activation/digest verification, withdrawal operator and retention/purge workflow
are the next slice; no real corpus should be loaded before those gates exist.

The owner installed `psycopg[binary]==3.3.9` and synced all packages. The working
manifest/lock candidate contains that exact driver, its binary extra and tzdata.
Psycopg is LGPL-3.0-only; retain its notices and review distribution obligations
before distributing native binaries. No model/provider dependency was added.

The next slice is now prepared: [editorial evidence operations](57_EVIDENCE_EDITOR.md)
implement draft staging, digest-bound activation and withdrawal, plus a separate
rollback-only Python-driver probe. New live editor acceptance awaits explicit
approval; no corpus/apply/runtime activation is enabled.

## Next gates and operator commands

The fixed-child rollback-only runner, SQL assertions and additive 0008 query-policy
correction are now prepared in
[docs/56](56_EVIDENCE_STORAGE_REHEARSAL.md). The corrected owner child rehearsal
passes every SQL phase, restricted-reader GIN and rollback/preservation checks.
Neither migration was committed; actual LOGIN/Python-driver SQL remain open.
That guide retains the exact privileged scope and keeps shared apply unavailable.
The first step below is accepted for this unchanged candidate; staging and
activation remain next.

1. Review 0007 and prepare a fixed-child, checksum-guarded transactional runner.
   It must verify the existing source/child fingerprints and restricted role,
   prove real DDL/FTS/GIN behavior, immutable/withdrawn/draft denial, resource/source
   limits and absence of private-table access, then roll back synthetic fixtures.
   Creating the NOLOGIN role/new-table grants is privileged and requires explicit
   scope approval before running. No direct SQL copy/paste or shared apply yet.
2. Implement idempotent draft staging and separately approved digest-bound
   activation. Version conflicts must abort; never infer rights, overwrite an
   applied migration, republish withdrawn data, delete old material or modify
   unrelated catalog/account rows. Exercise actual DB rollback and isolation.
3. Review actual source artifacts/permissions and human relevance/support labels.
   Compare real PostgreSQL results with the frozen lexical baseline; mock SQL
   tests cannot establish FTS Recall@5, index usage or production latency.
4. Only after those gates: separately review shared-development rollout, private
   runtime credentials and a Python hosting target. Vector model/dimensions,
   grounded generation, private research memory and production release remain open.

No command in this checkpoint performs a migration, import, publication or deploy.
To run the implemented UI later in the normal project terminal:

```bash
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 dev:web
```

Open `http://127.0.0.1:5173/`, follow Sign in, and check Google → optional subjects
→ Discover, returning sessions, account versus browser Library and both themes.
Five-subject rendered acceptance remains deferred, not passed by the SQL result.

Reproducible code checks:

```bash
uv run --locked pytest
uv run --locked ruff check .
uv run --locked ruff format --check .
uv run --locked python tests/evaluation/run_evidence.py --output .cache/storage-reference-evaluation.json
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 check
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 check:api
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 build:web
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 test:web
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 test:research
```

Agent-run results and ignored output paths are in docs/24. No Git write/push ran;
the session's `.git` is read-only. Rollback removes this optional UI/adapter and
unapplied 0007 registration together, regenerating contracts. Preserve accepted
0006 and all earlier data. Once SQL is applied, preserve its checksum and use a
separate reviewed forward operation; do not drop evidence data automatically.

For the owner's normal terminal, the combined five-subject/account-entry/storage
preparation checkpoint can be reviewed and committed with these scoped paths.
Inspect the staged diff before committing. The existing master workflow deploys
the **development preview**, not production; none of these commands runs SQL.

```bash
git status --short
git add AGENTS.md README.md package.json uv.lock services/agent/pyproject.toml
git add apps/web/app/account-entry.tsx apps/web/app/sign-in apps/web/src/auth-entry.ts
git add apps/web/app/account-interests.tsx apps/web/app/discover-client.tsx apps/web/app/globals.css
git add apps/web/app/onboarding/view.tsx apps/web/app/profile-view.tsx
git add apps/web/app/page.tsx apps/web/src/discover.ts apps/api/src/feed.ts apps/api/src/feed-storage.ts
git add packages/domain-types/openapi/v1.json packages/domain-types/src/account-v2.ts
git add packages/domain-types/src/evidence.ts packages/domain-types/src/api.generated.ts
git add packages/domain-types/src/catalog-v2.ts packages/domain-types/src/feed.ts
git add db/migrations/0006_subject_capacity.sql db/migrations/0007_evidence_storage.sql
git add scripts/product-migrations.mjs scripts/subject-taxonomy.mjs scripts/subject-capacity.mjs
git add services/agent/src/polymatik_agent/evidence_postgres.py services/agent/src/polymatik_agent/evidence_storage_plan.py
git add services/agent/src/polymatik_agent/evidence_runtime.py services/agent/src/polymatik_agent/evidence_service.py
git add services/agent/tests/test_bootstrap.py services/agent/tests/test_evidence_postgres.py
git add tests/contracts/auth-entry.test.mjs tests/contracts/evidence-workspace.test.mjs
git add tests/contracts/feed-evaluation.test.mjs tests/contracts/interests-postgres.test.mjs
git add tests/contracts/library-v2.test.mjs tests/contracts/web-runtime.test.mjs tests/evaluation/feed-baseline.mjs
git add tests/contracts/catalog-web-v2.test.mjs tests/contracts/catalog-v2.test.mjs tests/contracts/feed.test.mjs
git add tests/spikes/catalog-evidence-storage.test.mjs tests/spikes/catalog-migrations.test.mjs
git add tests/spikes/feed-storage-migration.test.mjs tests/spikes/subject-taxonomy.test.mjs tests/spikes/subject-capacity.test.mjs
git add docs/04_ARCHITECTURE.md docs/10_RAG_AND_KNOWLEDGE_GRAPH.md docs/20_IMPLEMENTATION_BACKLOG.md
git add docs/22_ADR_AND_DECISION_LOG.md docs/24_IMPLEMENTATION_LOG.md docs/32_DESIGN_SYSTEM_FOUNDATION.md
git add docs/54_FIVE_SUBJECT_SELECTION.md docs/55_EVIDENCE_STORAGE_AND_ACCOUNT_ENTRY.md
git add docs/48_PERSONALIZED_DISCOVER.md
git diff --cached --check
git diff --cached --stat
git diff --cached
git commit -m "Add account entry, five subject choices and evidence storage preparation"
git push origin master
```

Platform references: [psycopg async/Windows behavior](https://www.psycopg.org/psycopg3/docs/advanced/async.html),
[PostgreSQL 18 FTS controls](https://www.postgresql.org/docs/18/textsearch-controls.html),
[Neon connection pooling](https://neon.com/docs/connect/connection-pooling), and
[psycopg package/license](https://pypi.org/project/psycopg/). Runtime/SQL acceptance
must use the installed version and actual isolated branch, not documentation alone.
