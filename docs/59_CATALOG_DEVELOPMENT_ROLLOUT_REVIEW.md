# Candidate catalog: ordered development rollout review

2 December 2026. Proposed persistent scope; no apply command is implemented or
authorized by the rollback-only receipt. This review records the dependency
decision needed before preparing the permanent operator.

## Accepted receipt

The owner ran the approved command on `dev-catalog-expansion`
(`br-muddy-bar-zayn69jl`) and reports 95 new entries, ten aliases and 149 public
resources inside the rehearsal. Three held overlaps remain held. The receipt
confirms `rollback_verified: true`, `source_unchanged: true`,
`migration_committed: false` and `catalog_imported: false`.
`restricted_login_verified: false` remains an open acceptance gate. Do not repeat
this unchanged accepted catalog probe or describe it as a permanent import.

## Required decision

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
followed by rollback only. This document does not expand that approval.

Recommendation: retain order and provision the empty evidence foundation as part
of a separately approved development rollout. Do not renumber or edit the SQL,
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

## Implementation and verification sequence after the decision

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

No live command for this new scope is supplied yet: the operator and its checks
must be prepared after the dependency decision. Do not run historical activation
commands for this candidate package.

## Risks and recovery

The combined ordered operation has not been rehearsed: the accepted catalog
probe intentionally omitted 0007/0008 and never tested a real restricted login.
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
