# Candidate catalog: ordered development rollout review

3 December 2026. The owner authorizes the ordered development scope described
below by directing implementation after this review. The original rollback-only
receipt remains a distinct, narrower acceptance. The permanent operator is now
implemented and locally tested. The owner now confirms permanent isolated-child
SQL acceptance and shared-development application acceptance.

## Historical rollback-only receipt

The owner ran the approved command on `dev-catalog-expansion`
(`br-muddy-bar-zayn69jl`) and reports 95 new entries, ten aliases and 149 public
resources inside the rehearsal. Three held overlaps remain held. The receipt
confirms `rollback_verified: true`, `source_unchanged: true`,
`migration_committed: false` and `catalog_imported: false`.
`restricted_login_verified: false` remains an open acceptance gate. Do not repeat
this unchanged accepted catalog probe or describe it as a permanent import.

## Permanent isolated-child acceptance — 3 December

The owner ran `catalog-candidates-rollout.mjs --apply-child` in the normal
terminal. Its successful receipt matches the exact plan below:

```json
{"commit_state":"committed","inserted":95,"plan_sha256":"388c5781aa7699c4593108b8c5f920e6b5325ca48aa10d0f48f23790e2083a4b","public_resources":149,"restricted_login_verified":true,"branch_id":"br-muddy-bar-zayn69jl","aliases":10,"held_unchanged":3,"private_data_preserved":true,"evidence_empty":true,"reader_login_created":false,"deployed":false}
```

This is owner-reported real PostgreSQL/restricted-login evidence. The ordered
0007/0008/0009 migration and candidate publication are committed on the isolated
child. Catalog traversal, aliases/held denial and private isolation/preservation
checks completed. No usable reader login, corpus or deployment was created.
Do not repeat the child operation. This closes its previous CLI-cache blocker
for acceptance, without changing the agent's local CLI availability.

## Accepted development scope

**Shared-development receipt accepted, 3 December:** the owner ran
`--apply-development` successfully on `br-noisy-poetry-zaka8dav`. Exact plan
`388c5781aa7699c4593108b8c5f920e6b5325ca48aa10d0f48f23790e2083a4b`, committed,
inserted95, public149, restricted_login_verified=true, aliases10,
held_unchanged3, private_data_preserved=true, evidence_empty=true,
reader_login_created=false, deployed=false. This closes ordered shared SQL and
restricted product-login acceptance. Do not repeat either accepted rollout.
The commands below are the historical execution sequence, not another request
to run them. Local rendered and exact hosted delivery remain separate gates.

Keep the existing ordered migration ledger. Before persistent catalog migration
0009, accept the persistent empty evidence foundation in 0007 and 0008:

| Migration | Permanent effect |
| --- | --- |
| 0007 | Empty evidence source/version/passage tables, indexes, guards and forced RLS; a restricted NOLOGIN reader role with SELECT grants |
| 0008 | Narrow the reader passage policy with a transaction-scoped FTS query condition |
| 0009 | Poem and primary Engineering in the catalog; explicit cover-free approval while retaining approved-cover protections |

No corpus, usable reader credential, research-service connection, model/provider,
auth setting or existing private record is included. Creating the NOLOGIN role
and grants is still persistent security configuration, requiring the owner's
explicit decision under AGENTS.md. The prior approval covered temporary changes
followed by rollback only; the owner's subsequent continuation supplies the
development decision here. Production, a usable reader login, corpus ingestion
and deployment are excluded.

Decision: retain order and provision the empty evidence foundation as part
of this owner-authorized development rollout. Do not renumber or edit the SQL,
insert fake ledger entries, or execute only 0009 with a gap. If persistent evidence
storage is deferred, keep the candidate publication pending; an independently
designed migration-stream change would need its own architecture review.

## Fixed targets and input binding

Project: `gentle-shadow-65971019`. First test the complete ordered operation on
`dev-catalog-expansion`, endpoint `ep-muddy-brook-za10nkn1`; then, only within the
accepted persistent scope, use `dev-auth-working` (`br-noisy-poetry-zaka8dav`),
endpoint `ep-muddy-lab-za9hvwfl`. Never select the default/production branch.

Current local SHA-256 values (not included in the owner's JSON receipt):

| Input | SHA-256 |
| --- | --- |
| catalog_candidates.json | 939f42585a54f45ebd5154e7b3634d7711abad5c56f62f1163dfcefdc43f4b5e |
| 0007_evidence_storage.sql | 961ac901a66bfe298cf2c449011ceb853b8e5dc9b59c9005e64f5c8bc11c1a42 |
| 0008_evidence_query_policy.sql | e33f0436a400c162e242f6725a407be8696234e6eb970e8a3406a63864f9d98d |
| 0009_catalog_candidates.sql | 61fdfdafff5f815fa803182fb9ad0d324716f6b2af07ca7947c76f32706b5923 |

The operator must recheck these inputs and live ledger/baseline before writes;
this table is a review artifact, not a signed or executable authorization token.

## Implemented operator and verification sequence

1. Write deterministic tests for fixed-target rejection, changed package/ledger,
   wrong role, missing baseline, partial failure and exact retry. Prepare an
   explicit operator; never invoke it from startup, CI or deployment.
2. Bind a file-only plan to package/migration hashes and expected historical
   content/held decisions. Require an ordered accepted 0001–0006 baseline and
   independently verified branch/endpoint/direct connection.
3. In a bounded transaction, apply missing 0007/0008/0009 in order, writing each
   matching checksum. Stage 95 hidden drafts and ten aliases, then publish only
   those new records with explicit cover-free approval. An exact retry verifies
   existing metadata and decisions; conflicts abort rather than overwrite them.
4. Preserve all historical metadata, artwork, saves, preferences and feed rows.
   Compare bounded private/history fingerprints before commit. Exercise the
   whole ordered sequence on the isolated child before shared development.
5. Verify through the actual restricted application login and typed API:
   ten-item pages through the complete 149-resource catalog, canonical aliases,
   held-entry denial, all fifteen primary subjects, Poem/video filters, and
   parameterized search. Run two-user/unsigned Library and five-subject-interest
   probes with fixtures rolled back. Deny product access to evidence storage.
6. Report commit state separately from postcommit verification. If a postcommit
   check fails, stop and retain an honest committed-but-unaccepted receipt.
   Never claim that rollback undid an already committed operation.
7. Restart local API/web and verify ten-item navigation, saved IDs, source links,
   video flows and appearance. Review a GitHub checkpoint separately; a push may
   trigger the configured Cloudflare development deployment.

The explicit operator is `scripts/catalog-candidates-rollout.mjs`. It is never
called by application startup, CI or deployment. Its exact plan SHA-256 is
`388c5781aa7699c4593108b8c5f920e6b5325ca48aa10d0f48f23790e2083a4b`.
Use the pinned Node launcher from the repository root:

```bash
bash scripts/node24.sh node scripts/catalog-candidates-rollout.mjs --plan
```

This is file-only. The following command **permanently commits** the ordered
0007/0008/0009 migration and candidate publication on the isolated child, then
tests actual restricted-login catalog/private boundaries. It differs from the
accepted rollback-only rehearsal; do not repeat that old command.

```bash
bash scripts/node24.sh node scripts/catalog-candidates-rollout.mjs --apply-child
```

The agent attempted this new child operation on 3 December. It stopped at
`target-inventory` with `NEON_CLI_NOT_CACHED`, `commit_state: not_committed`.
No database connection, SQL, role or publication operation ran. The CLI resolver
uses the existing pinned cached Neon CLI; no install or credential change was
attempted. The owner's successful receipt above supersedes this attempt for
child acceptance; no retry is needed.

After a successful child receipt, the next mode is `--apply-development`. That
mode independently checks the child's complete ordered ledger, catalog, empty
evidence protections and actual restricted public reads **before resolving any
shared-development credentials**. Child acceptance completed, and the
already-authorized shared-development step was then run from the project root:

```bash
bash scripts/node24.sh node scripts/catalog-candidates-rollout.mjs --apply-development
```

This committed the same ordered migration/publication on `dev-auth-working`
(`br-noisy-poetry-zaka8dav`), then verifies the restricted product login and
private preservation. It did not target production or deploy anything. The
accepted receipt above closes this step; do not run it again. Restart/check the
web experience next. No repeated owner approval is required. The agent's
known missing CLI cache remains; the normal terminal is the available execution
path, without a reinstall or alternate credential access.

Agent-local verification: deterministic root suite **359/359**, including ten
new operator tests; root TypeScript, repository ESLint and affected formatting
pass on Windows/Node 24.22.1. Tests use deterministic SQL transports and real
repository/API/client code; they are not actual PostgreSQL or rendered proof.
Captures: `.cache/candidate-rollout-{tests,types,lint,format}.txt` and
`.cache/candidate-rollout-child.txt`. No web build was needed for this
operator-only functional change; prior application checks remain prior evidence.

Failures report only a fixed phase/step, safe code/SQLSTATE and commit/rollback
state. A lost COMMIT acknowledgement reports `unknown`; never rerun blindly or
claim rollback. A postcommit verification error retains `committed` and requires
inspection. Before commit, transaction failure attempts whole-operation rollback.
An exact successful-state retry verifies existing records and performs no DDL or
catalog overwrite. No automatic destructive recovery is provided.

## Risks and recovery

The combined ordered operation now passes on both development targets, including
the actual restricted login. Rendered UI/playback and hosted delivery remain open.
Short DDL/catalog locks may interrupt development requests. Existing incompatible
roles, schema, ledger or catalog drift must fail closed. New public metadata
would become visible to the development API after commit, independently of a web
deployment; publication is therefore part of the explicit scope.

Before commit, roll back the whole transaction on failure. After commit, preserve
all schema/history/private records. A separately reviewed recovery may hide only
the new candidate IDs; do not delete bookmarks/aliases, drop schemas/roles, undo
accepted migrations or restore a branch over later user changes.

No source rights, playback, scientific quality, reader LOGIN, live research or
production readiness is established by this catalog rehearsal.
