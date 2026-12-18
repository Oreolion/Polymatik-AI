# M1-05e — Continue learning from the account Library

## Goal and result

The signed-in web Library now has a **Continue learning** shelf for the existing
private account Watch later queue. Learners explicitly open it, choose the next
available video, reorder or remove lessons, and return to the lesson player and
notes. A resource's account-study section links back to this shelf. Bookmarks,
browser Watch later, account notes and curriculum progress stay independent.
Opening a lesson never records watching, completion or mastery.

This is a client of the existing study contract and revisioned API. Shared
development migration0010 was already verified in the preceding checkpoint;
this ticket runs no SQL, provisions nothing and changes no permissions. Hosted
Learn retains its draft/default404 gate and human curriculum review requirement.

## Boundaries and failure behavior

- No private queue read occurs on server rendering, mount or sign-in alone.
  Opening the shelf performs one authenticated read, then resolves at most 20
  public resource identities with the existing two-request concurrency limit
  and ten-second metadata deadline. Empty queues need no metadata request.
- The account ID is an expected-identity check, never authority. Existing BFF
  and API session revalidation remain authoritative. A session error or identity
  mismatch clears private rows; account changes/unmount dispose the controller.
  Generation checks ignore late responses even if transport ignores abort.
- Canonical aliases resolve presentation links without rewriting stored queue
  identities. Missing, non-video and temporarily unavailable details have
  distinct states. A metadata outage does not become a deleted lesson.
- Reorder/removal uses the last accepted revision, with no optimistic write or
  background retry. Conflict or uncertain acknowledgement retains the accepted
  snapshot, freezes edits and requires an explicit fresh read. Cancellation does
  not claim to undo a server write. Removing a queue entry never touches notes.
- Hide clears the local shelf, aborts outstanding work and returns focus to
  Open. Removal moves focus to the heading. Controls use accessible names,
  existing icons, live status and responsive theme tokens. No images, iframe,
  playback API, polling, private-note fanout or new browser persistence is added.

## Changed files

- `apps/web/src/account-queue-shelf.ts`: account-bound controller and lesson links.
- `apps/web/app/account-watch-later.tsx`: explicit open, ordered shelf, resume,
  controls, recovery and scope information.
- `library-view.tsx`, `account-study.tsx`, `globals.css`: authenticated mount,
  resource return link and scoped responsive styling.
- `tests/contracts/study-library-queue.test.mjs`: controller, cancellation,
  conflict, identity, metadata and actual-component server-rendering checks.
- `tests/contracts/web-runtime.test.mjs`: actual adapters through the built web
  Worker, independently verified API and deterministic Neon/storage doubles;
  includes identity refusal and queue-removal/note-preservation checks.
- `tests/helpers/library-queue-browser.mjs`: actual component with synthetic
  loopback HTTP data and selectable failure/account modes.
- README, architecture, backlog, checkpoint and implementation ledger: status,
  boundaries and evidence. No shared contract, migration or lockfile change.

An automatic queue fetch or a separate progress service would add private reads
or new state without improving this return-to-lesson loop. The shelf reuses the
accepted queue instead. No ranking/AI change or evaluation delta is claimed.

## Verification and review

Agent-run checks and captured output are recorded in docs24. Tests were added
before the missing controller/component. A built-worker assertion exposed that
the resource return link was hidden inside the client-only editor; the link was
moved into the visible account-study section without changing auth boundaries.
Study contracts24/24, built-web21/21, web types, build, ESLint and affected format
pass. The final root typecheck is blocked by four typing errors in the concurrent
`tests/contracts/evidence-postgres.test.mjs`; no shelf errors remain. That
separate work is preserved, and no whole-repository readiness claim is made.

For synthetic UI review from the project root:

```bash
bash scripts/node24.sh node tests/helpers/library-queue-browser.mjs
```

Open **http://127.0.0.1:5194/**. Open the queue, reorder/remove, inspect the
missing lesson, switch accounts and themes, then try conflict, unknown-ack,
signed-out and metadata-outage modes. Restore normal mode and explicitly
refresh. Check keyboard focus, narrow widths, long titles and Hide/reopen.
These are synthetic identities and metadata; no live account is contacted.

For the real development app, sign in and visit **/library**, then choose
**Open account Watch later**. Add a video from its resource page if the queue
is empty. Verify that removal preserves notes and a second signed-in browser
sees accepted ordering after refresh. This interactive/live acceptance remains
open: Computer Use returned an unavailable native pipe/browser access host.
There is no rendered screenshot or interactive success claim.

Next specific ticket: complete the rendered Library → video → notes → Library
loop and pending Learn curriculum review, then separately scope durable account
path progress. This shelf is not account-synchronized curriculum progress.

## Risks and rollback

Private queue titles remain on screen until Hide, unmount or detected session
change; server revocation is checked on the next account request, without
polling. Another tab can change the queue; revision conflicts require refresh.
Public metadata resolution may take up to its bounded deadline. A disappearing
lesson retains its queue place for explicit removal. Browser/session failure
can prevent an acknowledged change from being displayed until refresh.

Revert the shelf controller/component, Library mount, resource link and scoped
styles to remove the feature. Existing queue/notes/storage remain compatible;
no database rollback is needed. No installation, Git write, push, provider
change or deployment is part of this implementation.
