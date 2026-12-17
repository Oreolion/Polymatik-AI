# Account video study — prepared 5 December 2026

## Goal and behavior

Continue lesson work across devices without silently uploading browser data.
On a video resource, **Private account study** is an explicit, initially closed
section. Opening it loads the existing managed account client; separate actions
load notes or Watch later. Nothing reads or copies browser notes into the account
on sign-in. The browser notebook and queue remain available independently.

Account notes contain at most 8,000 characters, an optional integer manual
timestamp (0–86,400 seconds), and independent Watched/Practiced self-reports.
Save is explicit. Copy browser draft only fills the account editor; the learner
reviews and saves afterward. Queue copying confirms the combined count, preserves
account order and appends unique browser IDs, with a limit of 20.

Conflicts keep the editor draft. Loading the latest account notes while dirty
updates the comparison panel and revision without replacing that draft. The user
can download it, use the loaded version, or explicitly save their draft against
the reviewed revision. Queue conflicts require refresh before another change can
succeed. A lost write acknowledgement cannot silently overwrite a newer version.
Sign-out/account switching clears the keyed account editor; users are told to
save/download unsaved work first. Browser drafts are not cleared by account writes.
Background rechecks with a cached user pause account actions and retain the editor;
they do not erase an unsaved draft by replacing it with a loading shell.

This is local implementation, **not enabled or accepted live account storage**.
Until the reviewed migration is applied, account study requests fail closed with
an unavailable message. Browser notes continue working. Automatic playback
tracking/resume, transcript ingestion, mastery scores, private ranking signals,
global account-notes search and account-wide export are outside this ticket.

## Contracts and storage

The existing web BFF → independently authenticated Workers API → Hyperdrive →
Neon PostgreSQL architecture and installed `pg` driver remain. No new provider,
package, database connection setting or runtime flag is introduced.

| API | Methods | Payload |
| --- | --- | --- |
| `/v2/study/notes/{id}` | GET / PUT | `{expected_revision, note}` on PUT; `note:null` removes stored text/check-ins |
| `/v2/study/queue` | GET / PUT | `{expected_revision, ids}` on PUT; `ids:[]` clears Watch later |

The same-origin browser paths are `/api/account/v2/study/...`. OpenAPI and generated
types define the wire format; shared validators and API/client/BFF tests enforce
exact keys and bounds. No query parameters, user IDs in bodies, arbitrary origins
or caller-selected upstreams. The account header is only an expected-account
condition, independently compared with the managed session principal. Existing
Library read/write scopes authorize these private product operations. Writes need
the exact configured origin; every response is no-store. Requests are byte-bounded,
timed and reject redirects. Logs use route templates, not note text or resource IDs.

Prepared additive **0010** creates only `video_notes`, `video_queues` and
`video_queue_items`, with forced RLS and own-user policies. The app receives only
the required new-table grants; no users UPDATE, schema creation, elevated
membership or Auth/evidence access is added. Prior 0001–0009 SQL stays unchanged.
The existing candidate rollout is explicitly frozen to its accepted first nine
migrations and original plan digest; it never adopts 0010 implicitly.

Each operation owns one bounded transaction and sets the verified subject locally.
Writes take an advisory transaction lock keyed to the verified subject, including
absent-row creation, then compare the opaque UUID revision. Queue rows are replaced
atomically; positions/uniqueness enforce a maximum of 20. Up to 200 **active** note
slots are enforced by database constraints. Removal frees a slot and erases text,
timestamp and activity flags, retaining only the resource key/revision tombstone
needed to reject stale resurrection. This minimal metadata persists until an
explicit future account purge policy; deletion does not claim physical erasure
of a database backup. Existing notes remain readable/downloadable and removable
after publication withdrawal; new notes/queue additions require current public
canonical Video IDs. No hidden catalog metadata is returned.

Connection guidance: [Cloudflare pg/Hyperdrive](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/node-postgres/),
[Neon connection pooling](https://neon.com/docs/connect/connection-pooling)
and the installed Neon PostgreSQL skill. Runtime reuses the established Hyperdrive
connector; migrations/rehearsals use separately verified direct development targets.

## Verification and approval boundary

**16 December — retained child SQL gate accepted.** Owner's approved
--apply-child receipt on br-muddy-bar-zayn69jl reports migration0010 with the
pinned checksum, commit_state=committed, migration_applied=false and verified=true.
Real restricted LOGIN and concurrency tests pass, fixtures_removed=true and
source/private preservation=true. Shared development and deployment are false.
Do not repeat the unchanged child migration/rehearsal or earlier diagnostic steps.
Full receipt: docs68; owner-reported evidence and file-only reconciliation: docs24.
Earlier pending/failure notes below are historical. The next distinct scope is a
reviewed shared-development rollout; no apply mode or new authority is implied.
Google/browser account-study and hosted delivery remain separate acceptance gates.

**Latest 15 December retry:** owner now reports `NEON_CLI_TIMEOUT` during
inventory, before database access. Its not_committed state belongs to that attempt;
it does not undo child0010 from the earlier receipt below. The new read-only
`--check-inventory` command in docs68 identifies the failing CLI/API step without
database passwords or SQL. Prior postcommit verification is still unaccepted.

**15 December — child migration committed; verification remains open.** Owner
runs the approved retained child command and reports `phase=verification`,
`commit_state=committed`, `cleanup=confirmed`, `preservation=confirmed` and
`reason/sqlstate=null`. Migration0010 remains on the child; do not undo/reapply
it. This supersedes the earlier CLI-only blocker for owner SQL state. The initial
verifier discarded the underlying cause; fixed-label diagnostics and a
pre-COMMIT concurrency barrier are now locally tested. No application timeout,
SQL bytes or grants changed. Retry guidance and limits: docs68. No accepted real
LOGIN/concurrency receipt or shared-development rollout follows yet.

**14 December — owner SQL receipt accepted.** The owner ran the approved
`--rehearse` command and reports child `br-muddy-bar-zayn69jl`, migration `0010`,
`verified=true`, `fixtures_rolled_back=true`, `migration_committed=false`,
`source_unchanged=true`, `private_data_preserved=true`,
`shared_development_changed=false`, and `restricted_role_sql_verified=true`.
The isolated rollback gate is closed; do not repeat this accepted probe.
`restricted_login_tested=false` and `concurrency_tested=false` remain explicit.
No persistent migration, shared rollout or deployed account-study acceptance
follows from this result. The next SQL scope is a separately reviewed plan for
restricted-login/concurrent-writer proof and persistent child rollout.
The new [child rollout review](68_ACCOUNT_STUDY_CHILD_ROLLOUT.md) now provides
the fixed-target tool, local tests, retained-change scope and recovery plan.
Its child-only retained scope was explicitly approved on 14 December. The agent
attempt stopped at CLI inventory before any database connection or SQL; a safe
read-only diagnostic reports `NEON_CLI_NOT_CACHED`. The persistent SQL/login/
concurrency gate remains open. No shared-development apply mode is implemented.

Agent checks and exact receipts are in docs24. Deterministic tests use identity
and SQL doubles; the built Worker checks exercise real BFF routing/serialization
with synthetic Neon/storage. These cannot prove real PostgreSQL isolation,
simultaneous connections, Google callback, browser rendering or deployed delivery.
Computer Use fails to start with Windows error3; no screenshots are claimed.

Safe file-only inspection command:

```bash
bash scripts/node24.sh node scripts/study-storage-rehearsal.mjs --plan
```

The now owner-accepted privileged operation was a rollback-only rehearsal
on existing `dev-catalog-expansion` (`br-muddy-bar-zayn69jl`), database `neondb`.
The source `dev-auth-working` is read-only for preservation checks. It verifies
both fixed endpoints before credentials, checks the accepted 0001–0009 checksums,
then temporarily creates 0010 tables/grants and grants app-role membership to
the owner solely inside the rollback transaction. Actual repository SQL runs
under `SET LOCAL ROLE polymatik_app` with synthetic users; it checks note save,
delete/restoration/conflict, ordered queue, two-user/unsigned denial, direct
cross-user INSERT/UPDATE denial and database field/position constraints. No ledger
insert or COMMIT is permitted. Membership, DDL and fixtures roll back; bounded
fingerprints recheck source/private data/protections and role memberships.

The owner approved this exact child-only rollback scope on 7 December 2026
and successfully ran it on 14 December. Historical command (do not repeat):

```bash
bash scripts/node24.sh node scripts/study-storage-rehearsal.mjs --rehearse
```

There is **no apply mode**. Before the owner success above, the agent's first approved attempt stopped at CLI
branch inventory before any database connection or SQL; it does not establish a
database failure or successful rehearsal. See docs24 for the bounded diagnostic
follow-up. No repeated approval is needed for this unchanged child-only scope.
The safe diagnostic retry confirms `NEON_CLI_NOT_CACHED` at branch inventory;
that agent attempt could not supply the pinned CLI through its offline npm lookup.
This historical blocker is superseded for SQL acceptance by the owner receipt;
no cache warm-up or rehearsal retry is requested. No database-permission or schema repair was indicated
by this cache failure. No SQL has run in either agent attempt.
Successful SET ROLE SQL is
not a real restricted-login connection or concurrent-writer test. Those checks,
child commit, separate shared-development rollout, signed-in two-tab/browser
acceptance and preview delivery remain subsequent gates. No production action is
part of this scope. Do not rerun earlier accepted catalog/taxonomy operations.

## Review and recovery

Review file groups: shared study contract/OpenAPI/client; new API repository and
dispatch/Worker mount; web BFF/browser client/account panel; 0010 registry/rehearsal;
contract/runtime/operator tests; docs. Alternatives considered: automatic sync
(unwanted upload), last-write-wins (lost work), and a new realtime/provider layer
(unneeded complexity). Explicit saves and revision conflicts preserve the
current architecture and learner agency. Reads are opt-in; no per-frame writes,
global account cache, model call or external player change.

Code rollback restores the browser-only UI. Preserve any future account records,
browser keys and immutable migration ledger; do not drop tables as a code rollback.
The rehearsal aborts on schema drift, unexpected provisioning, data/protection
changes or unconfirmed rollback. Review 320/768/1440px, light/dark, keyboard/zoom,
account switching, invalid timestamps, lost acknowledgements, two-tab conflicts,
storage blocked, source withdrawal and deletion/download before claiming delivery.
