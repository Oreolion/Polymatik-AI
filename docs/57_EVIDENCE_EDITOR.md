# Evidence staging, activation and withdrawal

1 December 2026 · M2-01f. Follows the owner-accepted isolated SQL rehearsal in
[docs/56](56_EVIDENCE_STORAGE_REHEARSAL.md). That acceptance rolled back 0007/0008;
it did not install storage or import a corpus. This ticket prepares the editorial
operator and a separate Python-driver rehearsal. Shared development is unchanged.

## Owner acceptance — 1 December 2026

The owner reran the corrected command and reports success:
branch_id=br-muddy-bar-zayn69jl; migrations=[0007,0008]; editor_verified=true;
migration_committed=false; fixtures_rolled_back=true; source_unchanged=true;
private_data_preserved=true; shared_development_changed=false;
reader_login_tested=false; real_corpus_imported=false.

This accepts the actual Python editor/driver/PostgreSQL synthetic workflow,
including stage/activation retries, conflicts with action rollback, late cap
rollback, version replacement, withdrawal and denied reactivation. Forced
rollback and checked preservation pass. No migration, temporary role membership
or synthetic source remains. No repeat is required for the unchanged candidate.
This is owner-reported evidence, not a new agent database run.

The prior connection gate is closed. Connection success follows the CA correction,
but the original driver reason was not captured; a unique original cause remains
inferred. Actual restricted reader LOGIN and retrieval-adapter SQL remain
unverified. Concurrent writers, reviewed source rights/artifacts/human labels,
committed rollout/pilot corpus and hosted delivery are separate gates.
No persistent provisioning or real-source activation is authorized by this receipt.

The command below remains a reproducibility reference. Its previously expected
success receipt is now recorded above; do not rerun it simply to advance state.

## Connection follow-up — 1 December 2026

The owner authorized and ran the proposed command. It returned
EVIDENCE_EDITOR_CONNECTION_FAILED; outer parent/child preservation passed.
The original rollback state was unconfirmed and the wrapper mislabeled the
failure as rollback-preservation. This does not establish a failed SQL rollback:
the Python connection phase precedes application SQL/DDL. The original driver
reason was withheld, so its exact cause is not independently known.

Agent-local inspection finds psycopg 3.3.9 / libpq 18.4, no default Windows
PostgreSQL root.crt or PGSSLROOTCERT override, and 52 locally trusted Python CAs.
Unlike Node, libpq expects its own root certificate input for verify-full.
The missing trust path is a supported explanation, not a captured owner error.

Shared evidence TLS setup now preserves explicit PGSSLROOTCERT and existing
default libpq roots. If neither exists, it exports the platform-trusted CA set
through a private temporary public-certificate PEM, supplies that to libpq with
verify-full, and removes it when the connection scope ends, including failures.
It fetches no certificate and installs nothing. Empty/oversized trust stores
fail closed. Both the editor probe and restricted reader use the same helper.
No host validation, database privilege or connection target is relaxed. Local
loading of 52 actual CAs, required verification, hostname checking and temporary
file cleanup pass; this is not remote TLS or database acceptance.

Pre-SQL connection failures now keep phase rollback-only-sql, report
rollback=not_started and expose only a fixed connection_reason category.
Raw host/path/credential/SQL text remains suppressed. Later failures still do
not claim rollback without evidence. Parent/child preservation stays independent.

The owner's command supplies the separate child-only execution decision that
was missing during the earlier automatic-review rejection. A retry of the same
corrected command does not require repeating that approval. Shared apply,
persistent login and real corpus activation remain outside scope.

Sources: [libpq certificate trust and verify-full](https://www.postgresql.org/docs/18/libpq-ssl.html).
Exact local checks and limits: docs/24.

## Implemented boundary

`services/agent/src/polymatik_agent/evidence_editor.py` accepts a server-owned
connection inside an already-open transaction. It never opens a connection,
commits, deletes history, fetches a source, changes rights declarations or creates
roles. It is not mounted in the web/API/Python request path or deployment workflow.
The caller must use the explicit editorial owner; runtime readers and the product
role cannot use it. No committed apply command is provided in this checkpoint.

Each action runs in a nested transaction/savepoint. A late error rolls back the
entire action even when the outer caller catches the exception. The outer caller
still controls rollback. Statement/lock deadlines, a transaction advisory lock,
stable resource/source lock order and catalog-row locks bound and serialize
editorial mutations. Independent administrative SQL is outside that protocol;
concurrent-writer/performance acceptance remains open.

Every operation reconstructs the supplied immutable evidence index and compares
its canonical package digest with the explicitly supplied digest. The existing
file-only plan remains the review artifact; parsing an approved declaration does
not establish actual legal permission or scientific claim support.

- **Stage:** insert missing source identities as drafts, immutable versions and
  exact normalized passages. Repeat staging is a no-op only after complete stored
  bytes, metadata, passages and search text match. A reused version with different
  bytes/rights or changed source identity aborts. Staging a replacement leaves
  the old active pointer unchanged; withdrawn sources remain terminal.
- **Activate:** require the exact package digest, complete staged documents,
  reviewed public catalog resources and an exact source-to-expected-current-version
  map. Validate all documents before changing any pointer. Stale plans fail;
  exact activation retries do nothing. SQL's eight-active-source cap remains
  authoritative and a late cap failure rolls back all earlier batch changes.
- **Withdraw:** require the current version and activation digest to match the
  supplied package. Mark all its sources withdrawn atomically; exact retries do
  nothing. Withdrawal still works after catalog hiding and does not need corrupt
  stored text to be readable. It retains historical bytes. Reactivation, deletion,
  retention/purge and emergency source-only recovery are separate reviewed work.

There is no automatic activation on staging, startup, migration or deployment.
The operator changes no catalog publication, account data, preferences or Library.
Migrations 0001–0008 and their checksums remain unchanged.

## Fixed-child Python rehearsal

`scripts/evidence-editor-rehearsal.mjs` reuses the established remote inventory
and parent/child preservation checks. It accepts only `--plan` and `--rehearse`.
There is no arbitrary target, file, apply, shared-development or production flag.
The fixed target remains `dev-catalog-expansion` / `br-muddy-bar-zayn69jl` and
endpoint `ep-muddy-brook-za10nkn1` in project `gentle-shadow-65971019`.

After both endpoint inventories and TLS URLs pass, the launcher passes the child
credential and migration checksums to the existing Python environment over a
private stdin pipe. No credential is written to disk, argv, logs or a new env file.
Only an exact bounded success receipt or a fixed phase error code can be printed;
raw SQL, driver exceptions, source text and stderr are withheld. Subprocess output
and runtime are bounded. Missing Python/driver/cache is a failure, not an install.

The Python probe independently rejects other endpoints, roles, databases, TLS
options or checksums. It requires the checksummed 0006–0008 ledger prefix and empty
evidence tables. Existing corpus data is never cleared. In a forced-rollback
transaction it executes missing 0007/0008, temporarily grants SET on the existing
NOLOGIN reader to the owner, and calls the actual Python editor on invented text.
It verifies draft invisibility, staging/activation retries, version conflicts with
whole-action rollback, stale activation, a late SQL cap error, version replacement,
withdrawal and denied reactivation. The reader sees only current active sources.
DDL, membership and every fixture roll back; no migration-ledger insert occurs.
Empty-table/schema inventory is rechecked after rollback. The launcher then
rechecks the established parent/child catalog/private/role fingerprints.

This tests the actual Python writer driver, not a restricted reader LOGIN or the
Python retrieval adapter. It does not repeat the previously accepted GIN fixture
or claim new index/performance acceptance. On failure, do not assume rollback:
read the reported rollback/preservation state and fixed phase code first.

This new privileged rehearsal was separately presented and authorized by the
owner running the exact command. The earlier automatic-review rejection is
historical; no repeat approval is needed for this same corrected child-only retry.
Its scope remains transient DDL, temporary owner-to-NOLOGIN-reader SET membership,
invented staging/activation/withdrawal and rollback/preservation checks. The parent
gets read-only checks. No shared apply, persistent login, real artifact load, source
activation or deployment is included. Run without concurrent editorial changes.

File-only plan and the authorized same-scope retry, from the project root:

```bash
bash scripts/node24.sh node scripts/evidence-editor-rehearsal.mjs --plan
bash scripts/node24.sh node scripts/evidence-editor-rehearsal.mjs --rehearse
```

Expected final receipt includes `editor_verified:true`,
`fixtures_rolled_back:true`, `migration_committed:false`, `source_unchanged:true`,
`private_data_preserved:true`, `shared_development_changed:false`,
`reader_login_tested:false` and `real_corpus_imported:false`. These are pending
real SQL assertions until the owner or agent records a successful live result.
Paste final phase/receipt output only; never paste connection strings or raw rows.

## Verification and remaining gates

Deterministic SQL doubles exercise action rollback, conflicts, corruption,
expected-pointer validation, hidden-catalog withdrawal, authority, digest/source
budgets and exact retries. The full probe scenario also runs against a transactional
double. Node tests exercise fixed target/inventory/preservation, private stdin,
receipt validation, output budgets, sanitized failures and rejected apply flags.
They do not replace real PostgreSQL/savepoint/trigger acceptance.

Exact agent-run results and ignored outputs are in [docs/24](24_IMPLEMENTATION_LOG.md).
No UI, retrieval formula or ranking version changes here. Offline reference
evaluation is a regression check, not evidence for a real corpus.

After live editor acceptance: review actual source permissions/artifacts and human
labels, prepare a separate committed development rollout and restricted-login
verification, and then authorize digest-bound staging/activation of a pilot corpus.
Hosted Python delivery and real retrieval evaluation remain separate gates.
No automatic destructive rollback exists; preserve any later committed migration
or corpus and use reviewed forward operations.

Driver reference: [Psycopg transaction contexts and forced rollback](https://www.psycopg.org/psycopg3/docs/basic/transactions.html).
