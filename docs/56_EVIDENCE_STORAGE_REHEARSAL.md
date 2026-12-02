# Isolated evidence storage rehearsal

30 November 2026 · M2-01e preparation. Follows [storage preparation](55_EVIDENCE_STORAGE_AND_ACCOUNT_ENTRY.md).
The owner confirmed the previous checkpoint was pushed to GitHub, not production.
Baseline inspected: commit 4411574bcfc8494e546eaf344acf82bb257385bb; clean working tree.

## Owner acceptance — 1 December 2026

The owner ran the approved fixed-child command and reports every phase completed.
Safe planner facts: gin_used=true, fts_leakproof=false, plan_nodes=6,
sequential_scans=1. This verifies restricted-reader GIN usability, not that every
plan node is indexed or that production performance/relevance is established.

Final receipt: branch_id=br-muddy-bar-zayn69jl; migration=0007; query_policy=0008;
verified=true; gin_reader_verified=true; migration_committed=false;
fixtures_rolled_back=true; source_unchanged=true; private_data_preserved=true;
shared_development_changed=false; reader_login_tested=false; catalog_imported=false.

All fixture phases pass, including integrity, versioning/current version,
publication/withdrawal, source cap and product-role denial. Rollback and checked
parent/child preservation are confirmed. This is owner-reported SQL evidence,
not an independent agent rerun. Neither missing migration is left installed.
No repeat is required for the unchanged candidate.

Next is idempotent draft staging and digest-bound activation with rollback-only
conflict/integrity/withdrawal coverage. Actual restricted LOGIN/Python-driver SQL,
concurrent withdrawal, reviewed source rights/human labels and shared rollout
remain separate gates. No shared application or corpus load is authorized by
this acceptance. Historical failure/preparation details follow.

## Restricted-reader GIN correction — 1 December 2026

The owner's latest approved rehearsal reaches fixture-fts and fails specifically
with EVIDENCE_GIN_UNUSABLE/P0001. Rollback and parent/child preservation are both
confirmed. Storage DDL, role/schema/index checks, draft/privacy checks and FTS
matching assertions completed before that failure. Later fixture checks were not
reached. Neither migration nor any source text was committed.

The earlier malformed DO delimiter is fixed. The new failure is an index-planning
gate, not proof of a data leak or failed index creation. PostgreSQL 18's RLS rule
and its non-LEAKPROOF ts_match_vq definition explain the likely optimizer barrier;
no raw remote plan was printed. See the documented sources and decision in docs/22.

Prepared additive **0008_evidence_query_policy.sql** preserves 0001–0007 bytes and
adds no role, membership, table grant, definer function or bypass. It retains the
existing passage-reader predicate verbatim and adds an AND FTS condition within
that same policy. A transaction-local polymatik.evidence_query supplies the same
validated literal query used by ranking. A missing/empty setting uses a fixed
Boolean tautology for complete snapshots; the probe must prove this includes
empty vectors. Overlong values match nothing; malformed values fail closed.
Changing this GUC cannot remove any original public/current-version condition.

Python clears stale query state at entry, sets it only during ranking, and clears
it before full byte/passage/current-state rechecks. Storage missing the policy
fails explicitly with EVIDENCE_SEARCH_POLICY. No package/unindexed fallback is
introduced. Tests deliberately reject filtered integrity snapshots and mismatched
ranking state. The ranking formula, result caps and retriever version stay intact.

The child rehearsal now transactionally tests missing 0007 plus 0008, binding both
checksums in --plan. The original restricted-role GIN EXPLAIN assertion remains;
no predicate is marked LEAKPROOF and no role gains BYPASSRLS. Query restriction,
empty-vector snapshots, query reset, oversized/malformed values, and broad-query
withdrawal denial are added to the existing privacy/version/immutability checks.
Before the assertion, the runner emits only fixed planner booleans/counts
(GIN used, operator leakproof flag, node/scan counts); no raw plan, names or filters.
The forced-index probe establishes usability under RLS, not a promise that the
optimizer always chooses GIN or that production latency is acceptable.

Agent deterministic checks pass (329 Node, 104 Python, 20 synthetic offline cases).
These do not establish real SQL planning, source rights, corpus relevance, actual
restricted LOGIN or hosted performance. The agent CLI cache was unavailable on the
previous retry; use the same normal-terminal command below. No agent SQL, shared
apply, corpus activation, provider change, push or deployment has run. Both
migrations and the candidate query-policy design await this real child acceptance.

## Scope and decision

The next dependency for persistent resource research is real PostgreSQL acceptance
of prepared 0007. This checkpoint adds a guarded rehearsal, not a live corpus or
runtime activation. Existing migration bytes and application behavior are unchanged.
A separate isolated test is preferable to applying DDL to the shared development
branch before its constraints and policies have been exercised.

The runner accepts only --plan and --rehearse. There is no shared apply, arbitrary
target, reset, branch creation or production mode. It uses the existing cached
Neon CLI 8.23.1 and pg driver; no dependency installation is required.

Fixed target: dev-catalog-expansion (br-muddy-bar-zayn69jl), child of
br-noisy-poetry-zaka8dav in project gentle-shadow-65971019. Both real endpoint
inventories are checked before connection strings are fetched. Credentials stay
in process, direct connections require verify-full TLS and SQL operations have
connection, statement and lock deadlines. Only fixed phases/error codes are logged.
The parent receives read-only preservation queries, never fixture writes or DDL.

Both branches must have checksummed 0001–0006. The child may have no evidence
migrations, matching 0007, or matching 0007/0008; existing evidence tables must be
empty. Existing corpus data causes
a failure; it is never cleared. Unexpected pre-existing reader roles also fail.

## Transactional acceptance prepared

On the child, a single transaction takes the existing migration advisory lock,
verifies identity, product-role restrictions and all six private tables' forced
RLS, then executes missing 0007 and 0008 in order. It never inserts a migration-ledger row.
All constraints are made immediate before probing. Prepared assertions cover:

- Dedicated reader NOLOGIN, no elevated flags/memberships/schema/database creation,
  three FORCE-RLS tables and a valid GIN index.
- Invented text with decomposed Unicode, CRLF and a supplementary-plane character;
  normalized bytes, hashes and passage positions must satisfy the DDL.
- Draft invisibility; active, resource-scoped literal FTS; unmatched search;
  a forced-index EXPLAIN that demonstrates index usability, not production planning
  or latency. Tiny fixtures cannot establish real retrieval quality.
- Version/passages immutability, incorrect byte hashes and passage identities,
  current-version replacement, catalog hiding, source withdrawal and denied
  reactivation, and the eight-active-source cap.
- Private table SELECT denial despite a forged product subject, evidence write
  denial, and no evidence privileges for the existing product role.

The owner temporarily receives SET on the NOLOGIN reader with INHERIT FALSE,
inside the same transaction. This permits effective-role RLS tests without a
password or usable runtime login. The grant rolls back with everything else.
This is explicitly not proof of a real restricted login, Python-driver SQL,
concurrent withdrawal behavior, rights clearance or production performance.

The runner then rolls back DDL, grants and fixtures, and compares pre/post
catalog/account/preference/feed row digests, private protections, ledger and reader
metadata on child and parent. It rejects incomplete/over-budget snapshots.
A failed rollback, failed connection close or changed preservation snapshot cannot
produce a success receipt. Locks/temporary writes still occur during the probe;
run without concurrent editorial changes. A network failure requires diagnosis,
not assuming rollback or repeating migrations against a different target.

No database operation has been executed by the agent. There is no public source
import, publication, asset upload, service configuration, Git push or deployment.
Successful rehearsal will still leave 0007/0008 unapplied when initially absent.

## Owner commands

File-only plan; safe to run now, with no database access:

~~~bash
bash scripts/node24.sh node scripts/evidence-storage-rehearsal.mjs --plan
~~~

The following retries the owner-approved transient child-only probe. It keeps
exactly the same rollback-only role/table/grant/fixture scope. Shared-development
application and production remain outside this command.

~~~bash
bash scripts/node24.sh node scripts/evidence-storage-rehearsal.mjs --rehearse
~~~

Expected final receipt: verified true, query_policy 0008, gin_reader_verified true,
migration_committed false,
fixtures_rolled_back true, source_unchanged true, shared_development_changed false,
reader_login_tested false. These are expected assertions, not a recorded live pass.
On failure, share the fixed phase/error output, never connection strings or rows.

Deterministic checks (no Neon queries):

~~~bash
bash scripts/node24.sh node --test tests/spikes/catalog-evidence-rehearsal.test.mjs tests/spikes/catalog-evidence-storage.test.mjs tests/spikes/subject-taxonomy.test.mjs tests/spikes/subject-capacity.test.mjs
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 check
~~~

## Next operator ticket

[docs/57](57_EVIDENCE_EDITOR.md) prepares the actual Python editor and its
separate fixed-child rollback probe. The accepted storage rehearsal above does
not need repeating. The new privileged editor probe needs explicit owner approval;
automatic approval review blocked an attempt before execution. No live editor
acceptance or committed apply is claimed.

## Remaining work and rollback

The approved real child SQL result is accepted above. Next prepare and separately
review idempotent draft staging, exact digest-bound activation, withdrawal/purge,
actual restricted-login provisioning and Python-driver end-to-end acceptance.
Human-reviewed source rights and retrieval/support labels remain prerequisites
for a real corpus. No shared-development application is available in this runner.

Rollback of this code checkpoint removes the new runner, SQL probe, regression
tests and documentation links. Preserve 0001–0008 bytes and all previously applied
data. The SQL probe itself retains nothing on success; it does not use cleanup
DELETE/DROP after a committed transaction.

Test outputs and limits are recorded in docs/24; machine logs stay ignored in .cache.
No wire contract, ranking, application bundle or runtime provider changed.
