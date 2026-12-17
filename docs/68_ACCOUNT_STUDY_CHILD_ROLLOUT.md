# Account study: persistent child and concurrent-writer checkpoint

**16 December: isolated child SQL gate accepted from the owner's real receipt.
Shared-development rollout and browser/hosted acceptance remain separate.**

## Accepted owner receipt — 16 December 2026

The owner first reports --check-inventory verified with CLI8.23.1 and no SQL or
connection-string retrieval, then runs the already-approved --apply-child:

```json
{
  "branch_id": "br-muddy-bar-zayn69jl",
  "migration": "0010",
  "checksum": "27579b279e4058f2d48514fb3cfbf4687909a87ffd2d8f9eb9c58bbfafa24b4e",
  "commit_state": "committed",
  "migration_applied": false,
  "verified": true,
  "restricted_login_tested": true,
  "concurrency_tested": true,
  "fixtures_removed": true,
  "source_unchanged": true,
  "private_data_preserved": true,
  "shared_development_changed": false,
  "deployed": false
}
```

This closes the retained child, actual restricted-login and concurrent-writer
gates. Migration0010 was already present; this retry did not reapply it. Fixture
cleanup and source/private preservation passed. Do not repeat the unchanged
accepted child probe, old rehearsal or cache/inventory diagnosis. This is
owner-reported remote evidence, reconciled file-only against the current fixed
plan/hash; the agent did not independently execute remote SQL. The earlier
failure's exact cause remains unknown despite the later successful verification.

The operation below records historical scope, commands and recovery behavior.
It does not authorize a shared-development write or establish browser/hosted
account-study acceptance.

## Goal

Close the database gap between the implemented private account notebook/Watch
later and a separately reviewed shared-development rollout. The owner already
verified the 0010 rollback-only rehearsal. Do not repeat it. This new operation
is different: it retains the child schema and tests independent real logins and
overlapping committed writes. Local unit tests cannot close these live gates.

## Exact requested operation

| Item | Bound scope |
| --- | --- |
| Project | `gentle-shadow-65971019` |
| Write target | `dev-catalog-expansion`, `br-muddy-bar-zayn69jl` |
| Child endpoint | `ep-muddy-brook-za10nkn1` |
| Read-only comparison | `dev-auth-working`, `br-noisy-poetry-zaka8dav`, endpoint `ep-muddy-lab-za9hvwfl` |
| Database | `neondb`; existing owner and `polymatik_app` credentials |
| Only migration | `0010_video_study.sql` |
| SHA-256 | `27579b279e4058f2d48514fb3cfbf4687909a87ffd2d8f9eb9c58bbfafa24b4e` |
| Retained change | Three study tables, their RLS/policies and limited app grants; checksum ledger entry0010 |
| Test writes | Two new random `study-proof-<UUID>-a/b` product subjects and their study records, then exact fixture removal |
| Excluded | Shared-development writes, production, Auth tables/users, role creation/password changes/memberships, catalog import/publication, assets, deployment |

The new scripts accept **no custom branch, URL, role, SQL file or development
apply mode**. Remote branch/default/primary/protection/parent and exact writer
endpoint checks precede credential retrieval. URI validation independently checks
the fixed non-pooled host, role, database and `verify-full`. Source credentials
are used only for read-only snapshots. No credentials or data rows are printed.

`scripts/study-rollout.mjs --plan` is file-only and safe to run now:

```bash
bash scripts/node24.sh node scripts/study-rollout.mjs --plan
```

### Earlier attempts — historical, superseded by the accepted receipt

The owner explicitly approved the exact operation above on 14 December. The
agent attempted it directly: inventory failed before database connections or SQL.
A separate read-only inventory diagnostic reports `NEON_CLI_NOT_CACHED`; this is
a CLI cache limitation, not proof of a database/authentication fault. The same
approved operation can run in the owner's normal terminal, without a new approval.
The owner's first run then reported `commit_state=committed`,
`phase=verification`, `cleanup=confirmed`, `preservation=confirmed`, but no safe
reason/SQLSTATE. This is **not** a completed verification receipt. Do not drop or
reapply0010. After the local verifier correction, retry the same command below;
the matching ledger skips DDL and ledger insertion and reruns the fixture checks:

```bash
bash scripts/node24.sh node scripts/study-rollout.mjs --apply-child
```

If that terminal also lacks the pinned CLI, first warm its cache with
`bash scripts/node24.sh npx.cmd --yes neon@8.23.1 --version`, then run the approved
command. Do not rerun the old rollback-only rehearsal. No shared-development
write or production approval follows from this child-only decision. A GitHub
checkpoint can proceed independently of the outstanding live SQL proof.

## What the tool checks

1. Pin the local 0010 bytes and the ten-entry migration registry. Refuse ledger
   gaps, old-checksum drift, partial new schema and unexpected future migrations.
2. Open two owner connections (source and child) plus three independent existing
   child app-login connections. Verify restricted role attributes; take a
   nonblocking operator lock so a second rollout cannot interleave its probes.
3. Capture bounded SQL-side digests for existing catalog/private/evidence tables,
   policies and owner/app memberships. Fail if any table exceeds the1000-row
   inspection budget; do not silently truncate and claim preservation.
4. In one child transaction, take the established migration lock and bounded
   table locks, apply only pending0010 and insert its checksum. Check forced RLS,
   owner, exact own-user policies, absence of PUBLIC grants and limited app grants;
   require old data/protections to match before COMMIT. A matching retry skips DDL
   and ledger insertion, checks the schema and preserves existing study records.
5. Independently require `session_user=current_user=polymatik_app`, the intended
   database and three distinct backend PIDs. This cannot pass via owner SET ROLE.
6. Use actual `postgresStudy` repository SQL. Confirm the first writer took its
   real transaction advisory lock, then prepare its write and pause just before
   sending COMMIT; start the second connection and observe its
   ungranted advisory lock in `pg_locks` before releasing the first. Test absent
   note creation, deletion versus stale resurrection, absent queue creation and
   atomic queue replacement. Each race must have one successful first writer and
   one explicit `study_conflict`; a timeout or an unobserved overlap is failure.
   The application's1s lock/5s statement limits are retained.
   Pausing immediately after lock acquisition made the contender wait through
   all remaining first-writer round trips. The corrected barrier removes that
   avoidable timing risk without increasing timeouts or accepting a lock timeout
   as a revision conflict. Whether this caused the owner's original failure is
   unknown until the actual retry; the original wrapper discarded its cause.
7. Check two-user isolation, direct cross-user INSERT denial and empty unsigned
   reads, including sessions that previously authenticated and then committed
   their transaction-local subject. No Google identity or browser is simulated
   by these login tests; they prove the database boundary only.
8. Drain both writers before removing fixtures. Delete only the two exact random
   subjects, confirmed absent before the probe, and their study child records.
   Cleanup runs on probe failure too. Do not delete previous users or notes.
9. Recheck source and protected child fingerprints and existing study records,
   including after failures where a baseline exists; close every connection.
   A close, cleanup or preservation failure cannot become a verified receipt.

## Failure and recovery

### Earlier inventory timeout — 15 December

Owner's next retry reports `NEON_CLI_TIMEOUT` at `phase=inventory`, before database
access. Its `commit_state=not_committed` describes that attempt only; it does not
undo the earlier owner-confirmed committed child0010. The database state was not
inspected by this failed attempt, and the original verification gate remains open.

Use the read-only diagnostic before another apply attempt:

```bash
bash scripts/node24.sh node scripts/study-rollout.mjs --check-inventory
```

It first checks pinned CLI8.23.1, then validates both fixed branch/compute
inventories. It requests no database connection strings and runs no SQL. Existing
Neon CLI login/profile use still applies; `credentials_requested=false` means
database connection-string retrieval. Success does not establish migration or
account-study acceptance. It stops at the first failure, without automatic retry.

Receipts identify `cli-version`, `source-branch`, `source-compute`, `child-branch`
or `child-compute`; normal apply also labels source/child connection-string calls.
These are fixed labels, not command lines or raw responses. A known authentication
prompt or explicit cache/access/network failure is preserved when the process
later times out. A successful login message alone is not a login-required error.
The60s process timeout and all database deadlines remain unchanged. A timeout
alone cannot establish an expired login or a database permission fault.

Agent's new read-only attempt stops at `cli-version` with
`NEON_CLI_NOT_CACHED`; database_inspected/sql_run/credentials_requested are false.
That attempt did not identify the owner's timeout step. The owner's subsequent
16 December inventory check and child verification both passed; do not repeat
these historical diagnostic commands for the unchanged accepted scope. No causal
claim about the earlier timeout follows from the successful retry. Evidence:
docs24 and the accepted receipt above.

Verification failures now retain only allowlisted `verification_step` and
`reason` labels plus a five-character PostgreSQL SQLSTATE when available. The
first writer's failure, an unexpected contender failure, or an observation-query
failure survives writer draining and fixture cleanup. No SQL, error messages,
subjects, credentials or note bodies enter the receipt. An unknown failure is
still failure; bounded diagnostics never turn it into acceptance.

The migration is committed **before** independent connections can see the tables.
Postcommit verification failure therefore leaves0010 applied; the tool never
drops tables or automatically undoes that migration. A lost COMMIT acknowledgement
reports `commit_state=unknown` even if a later ROLLBACK command succeeds. Stop and
inspect the exact child ledger read-only before deciding whether to retry.

Committed fixture writes are necessary for these concurrency/isolation checks.
If fixture cleanup cannot be confirmed, stop and review the reported phase and
bounded child state; do not run broad user/table deletion. Successful cleanup
erases fixture rows but does not claim physical erasure of WAL/backups. Source
fingerprints can also change if another developer is writing concurrently; that
is a failed preservation gate, not evidence that this tool caused the change.

Direct node-postgres connections retain the project's driver and avoid changing
the Workers runtime. See [Neon's connection-method guidance](https://neon.com/docs/connect/choose-connection)
and [PostgreSQL18 advisory locks](https://www.postgresql.org/docs/18/explicit-locking.html#ADVISORY-LOCKS).
There are no new dependencies, providers, recurring jobs or migration hooks.

## Local evidence and next gate

`tests/spikes/study-rollout.test.mjs` tests target/credential guards, atomic DDL
failure, ambiguous COMMIT, matching retries, preservation failures, complete
orchestration, cleanup and close failures, observed-waiter requirements and true
LOGIN checks using doubles. It is included in `pnpm test` and `pnpm test:study`.
Exact final results are in docs24. These are not live PostgreSQL receipts.

Local checks: full Node suite410/410 before the final bounded-diagnostic addition;
final rollout tests14/14 after that addition. Root and six workspace type checks,
ESLint and repository formatting pass as recorded in docs24. No new app/UI code
changed; prior browser, Google sign-in and hosted-delivery gates remain open.

The real child SQL gate is now closed. Next, prepare a separate shared-development
decision and verify that the actual web/API and Google account workflow uses it.
No shared-development apply mode or new SQL command is implemented here; its
target, retained effects, preservation/fixture checks and recovery must be
reviewable before seeking that distinct privileged decision.
Rendered two-tab conflict recovery, sign-out, account switching, browser-copy
consent, download/removal and hosted delivery stay open. The code checkpoint does
not enable account study on the preview or publish a production release.
