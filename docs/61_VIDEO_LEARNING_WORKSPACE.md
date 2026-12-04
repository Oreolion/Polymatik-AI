# Video learning workspace

## Current ticket — M1-05b

Owner authorizes the experience plan in docs60. After the format-filter slice,
this ticket makes each existing video detail a usable viewing and study space.
It uses the reviewed catalog and existing YouTube embed. No provider, player SDK,
database, auth policy, ranking rule or deployment is added.

The Living Atlas presentation keeps the player and reflection on the left and a
notebook on the right at wide widths. Below 1000px it becomes player first, then
notes, then the queue. Controls have labels, keyboard focus outlines and 44px
targets; no overlays obstruct the provider's controls. These are implementation
intentions until rendered desktop/phone acceptance is recorded.

## Implemented behavior

- Watch later is an explicitly chosen ordered browser list, capped at twenty
  canonical resource IDs. Add, move earlier/later, remove and clear are available
  on every video detail. Opening the queue resolves current titles through the
  existing same-origin bounded catalog reader, with two concurrent requests and
  a ten-second batch deadline. Missing/unavailable entries remain removable.
- Choosing a lesson closes the old embed; the new page still requires explicit
  player loading and Play. Nothing automatically starts the next lesson.
- Each lesson has an 8000-code-unit note, optional manual m:ss/h:mm:ss locator,
  and independent self-reported Watched and Practiced flags. A valid YouTube
  locator opens the authoritative source at that manual time. Publisher-only
  lessons retain their source link and the same notebook. No player position,
  duration, captions, chapters or completion is inferred.
- A new note stays in component memory until Keep notes in this browser is
  chosen. Subsequent edits auto-save after 600ms, with Save now / retry, a visible
  status and plain-text download. Stored notes load on return. Removing the
  stored copy requires confirmation and retains the current tab draft.
- Strict versioned storage parsing rejects extra fields, invalid IDs, locators,
  duplicate/oversized queues and oversized notes. Blocked/full storage preserves
  the active draft. A stale stored revision stops a write; storage events stop
  autosave and offer explicit replacement with the stored version. Corrupt data
  is not automatically overwritten. Queue clearing and notebook deletion affect
  separate keys; existing Library, interests and appearance keys are untouched.
- Dirty notes request native unload confirmation and guard ordinary outbound
  links, including same-document router links. Download is available before
  leaving or replacing a draft. Browser crashes, forced closes, Back/Forward
  routing and mobile unload behavior cannot guarantee recovery of unsaved memory.

## Privacy and honest limits

Browser storage is origin-scoped, **not account-private**. Anyone using that
browser can read it, including after sign-out or an account switch. The UI says
so before persistence. No notes, queue or check-ins are sent to the backend,
analytics, ranking, model or a provider. Public queue metadata requests omit
credentials. A source link or player load still contacts that provider by intent.

`localStorage` has no atomic compare-and-swap transaction. The revision check
detects already-stale drafts, and storage events catch later changes; simultaneous
cross-tab writes can still race. This is not collaborative editing. Downloads
provide an independent backup. Browser data clearing may delete stored notes.
Automatic resume, account sync, timestamp capture and global watch history are
not implemented. Watched/Practiced are editable self-reports, never mastery.

## Tests and acceptance

Tests were added before implementation. The initial missing-module failure is
expected. `tests/contracts/catalog-video-workspace.test.mjs` covers reload,
separate lesson deletion, independent markers, malformed/full/blocked storage,
manual timestamps, stale-tab write/delete refusal, bounded ordering and identity
validation. Built Worker tests render both YouTube and publisher-only cases and
check notebook/queue controls plus absence of an initial iframe or player SDK.
The actual video helper builds the real components and runs the browser-startup
preflight; that is not a DOM, layout or playback test.

Final results: root370/370, five focused storage contracts, rebuilt workerd26/26,
root/web types, repository lint/format, final web build and actual helper
startup/HTTP probes pass. The helper accepts `--port=5193` when5192 is occupied;
existing listeners are left alone. Command outputs and limitations are in docs24.
Rendered acceptance remains open:
the browser host is unavailable in this session. Use normal development servers
in two terminals from the project root:

```bash
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 dev:api
```

```bash
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 dev:web
```

At the printed web URL, select Video, open a lesson, load/play/close the player,
add two lessons to Watch later, reorder and navigate between them. Verify only
one player is active and no next video auto-starts. Write a note and manual time,
enable storage, reload, edit, download and remove its stored copy. In two tabs,
check stale-note recovery; block storage and verify draft/download remain usable.
Review light/dark, narrow viewport, keyboard order, captions and provider errors.
Account switching must not imply browser notes have moved into an account.
No SQL or catalog rollout should be repeated for these checks.

## Next account-storage design — not migration authority

A separately acceptance-testable follow-up can add private cross-device study
storage through the existing verified web BFF → API → Hyperdrive → Neon path:

1. A lesson record keyed by verified user and canonical content ID stores bounded
   note text, nullable manual seconds, two independent activity flags, revision
   and updated time. RLS and application grants deny unsigned/cross-user access.
   No body/query/header-selected user identity is accepted.
2. Mutations carry an expected revision; conflicts return a typed response and
   retain the local draft. Delete is explicit. Existing browser notes are copied
   only through an owner-initiated, reviewed action, never uploaded on sign-in.
3. An account queue has a parent revision/lock and ordered child rows referencing
   catalog IDs, with unique positions/IDs and a transactionally enforced cap20.
   Publication withdrawal preserves private notes while denying public content
   access; missing entries are removable without exposing editorial fields.
4. Add additive migration(s), checksum-bound isolated-child rehearsal and private
   preservation checks before requesting the separately reviewed role/table
   operations. Mock identity/storage in CI; then verify two real restricted users,
   revocation, conflict/retry, limits, deletion and unsigned denial in development.
5. Playback events/resume require a separate intent-loaded official IFrame API
   integration, origin/source-checked messages, consent and real browser proof.
   Account notes do not depend on it. Existing publisher links stay manual.

No future migration, new grant, login, ingestion or production change is authorized
by this design. The next roadmap capability is a reviewed beginner path after
this viewing-workspace checkpoint; account persistence can be reviewed separately.

## Rollback

Revert the notebook/queue imports and their local presentation/helper tests as one
ticket; keep any browser keys intact so user-authored notes are not deleted by a
code rollback. Existing catalog IDs, source links, saves, auth and database state
are unaffected. No source full text or transcript is copied into the product.
