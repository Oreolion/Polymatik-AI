# Candidate catalog and video experience

1 December 2026. Local implementation and a proposed database rehearsal; **not a
published collection or a deployment**. The owner's JSON remains byte-for-byte
unchanged. Prior evidence-editor work remains preserved.

## Import decision

Input: `catalog/catalog_candidates.json` — 105 resources, 15 primary subjects,
30 videos and two poems. All entries have attributed HTTPS source URLs and
descriptions. There are no cover files, durations, caption guarantees or supplied
evaluation CSV. The notes' references to that absent CSV are retained in the
input, but replaced with honest format/source notes in the proposed public data.

The file-only planner validates exact keys, field budgets, IDs, formats, subjects,
HTTPS URLs, duplicates and the complete existing review inventory. It proposes:

| Operation | Count | Treatment |
| --- | ---: | --- |
| New canonical entries | 95 | Intentional cover-free presentation; link metadata only |
| Exact source overlaps | 10 | Aliases to existing canonical IDs; no title-based merging |
| Held overlaps | 3 | Remain unavailable: `p-quantum`, `c-raft`, `y-designs` |
| Existing public entries | 54 | Preserve metadata, identity, order, artwork and saves |
| Existing held entries | 6 | Preserve every held decision |
| Proposed resulting public catalog | 149 | Requires SQL acceptance and a later publication operation |

No URL query/fragment is stripped to infer equivalence. No full-text rights,
playback verification, scientific endorsement or learner mastery is inferred
from a catalog record. The original 60-resource importer still verifies its own
fixed package; this is a separate import, not a replacement seed.

## Implemented presentation

- Video cards have a distinct, accessible Watch affordance, including existing
  illustrated videos. Cover-free previews use typography and a play mark rather
  than a fabricated thumbnail, ordinal or third-party image request.
- Resource pages preserve descriptions, source attribution, browser/account saves,
  contextual return navigation and research controls. A viewing section offers a
  reflection prompt without pretending to track completion or understanding.
- Exact `https://www.youtube.com/watch?v=VIDEO_ID` links can load a
  `youtube-nocookie.com` iframe **after an explicit click**. No autoplay, YouTube
  SDK, API key, remote thumbnail, speculative player or transcript ingestion.
  Query injection, credentials, duplicate parameters and lookalike hosts fail
  closed. Loading focuses the player; closing removes it and restores focus.
- University/course-hosted videos open at their authoritative source. We do not
  guess matching YouTube IDs or frame arbitrary provider pages. Notes and
  accessibility options remain with that publisher. In-app playback currently
  applies to the two direct YouTube links; the other 28 videos use the source flow.
- The source link stays available if a player is restricted or unavailable.
  Caption/speed availability is not promised. The iframe uses an origin-level
  referrer policy compatible with YouTube's required Referer, with no autoplay
  permission. Loading the player connects to YouTube; privacy-enhanced embedding
  is not a claim of zero data collection.
- Poem is an explicit v2 format with its own reading guidance. Legacy v1 remains
  unchanged. Engineering can be a primary catalog subject after migration 0009;
  account interests remain fourteen choices, with the accepted five-choice cap.

Platform references: [YouTube player parameters](https://developers.google.com/youtube/player_parameters)
and [official embedding/privacy-enhanced mode guidance](https://support.google.com/youtube/answer/171780).
No new external API provider, dependency, transcript service or video asset store
is introduced.

## Feed candidate selection

Keep the existing limit of 100, ranker, reasons, pagination and private batch
rules. One read-only query now selects by per-primary-subject position, with
curated order and ID as stable tie breakers. The selected pool is then restored
to curated order before ranking. Public Explore all pagination remains complete.

On the supplied metadata fixture, taking the first 100 covers 9/15 disciplines;
the balanced pool covers 15/15, with 100 unique canonical entries. Ranking is
deterministic and every result comes from the selected attributed pool. This is
a coverage evaluation, not a measured relevance or learning-outcome improvement.
Changing the pool changes its existing fingerprint, so stale stored continuations
refresh through the existing mismatch handling rather than mixing batches.

## Prepared migration and rehearsal

`0009_catalog_candidates.sql` appends to the existing registry. It validates the
exact old kind/topic/publication CHECK definitions, adds Poem and primary
Engineering, and introduces `coverless_approved DEFAULT false`. A public row still
requires reviewed metadata plus a legacy exception, approved selected cover or
explicit cover-free approval. The approved-cover FK and immutable art guards stay.
There are no grants, RLS changes, interest changes or private-row updates in 0009.

**Important dependency:** 0007/0008 have only passed rollback rehearsals, not
committed rollout. The ordered ledger must not skip them or mark them applied.
This catalog request does not silently authorize persistent evidence provisioning.
Their separate development rollout decision remains open before persistent 0009.
The evidence rehearsal planner remains scoped to 0007/0008; it does not absorb
0009 simply because the registry grew.

The new `catalog-candidates-rehearsal.mjs --rehearse` is rollback-only. It resolves
only the existing fixed nondefault child `br-muddy-bar-zayn69jl` through verified
Neon inventory and endpoint guards. Inside one bounded transaction it:

1. Verifies the checksummed ledger through at least 0006 and the exact existing
   60 entries/publication decisions. Locks the relevant tables briefly.
2. Tests 0009 temporarily without executing or registering 0007/0008 or writing a
   noncontiguous migration-ledger entry.
3. Stages 95 hidden drafts and ten aliases, proves drafts do not publish, then
   temporarily publishes only those new entries using explicit cover-free approval.
4. Verifies canonical/alias reads with the real v2 SQL repository, including held
   aliases staying unavailable and the expected public count of 149.
5. Checks bounded SHA-256 fingerprints of private tables and existing covers,
   rolls back in `finally`, then compares the complete pre/post data inventory.

It has **no persistent apply mode**. This is not an actual restricted-login test:
its receipt explicitly reports `restricted_login_verified: false`. Parent/source
writes, assets and deployment are absent. Live SQL has not run for this ticket.

## Copyable commands

Safe, file-only plan from the project root:

```bash
bash scripts/node24.sh node scripts/catalog-candidates.mjs --plan
```

Local preview of the actual video/art components, with all 30 candidate lessons:

```bash
bash scripts/node24.sh node tests/helpers/catalog-video-browser.mjs
```

Open `http://127.0.0.1:5192/`. Check light/dark, a 360px viewport, keyboard use,
opening/closing a YouTube player, the university-source flow and the feed preview.
The preview save is explicitly temporary; it does not modify the actual Library.
Only Load YouTube player connects to the video provider. Ctrl+C stops the preview.

**Owner-approved rollback-only child rehearsal (2 December 2026):**

```bash
bash scripts/node24.sh node scripts/catalog-candidates-rehearsal.mjs --rehearse
```

The owner explicitly approved this operation. `AGENTS.md` requires that decision
because the rehearsal uses `neondb_owner` for temporary DDL and inserts. No repeat
approval is needed for this unchanged scope. The agent attempt failed; a separate
read-only branch-inventory probe identifies `NEON_CLI_NOT_CACHED` in this session.
The owner subsequently ran it successfully in the normal terminal: 95 new entries,
ten aliases, 149 temporary public resources and three held overlaps preserved;
rollback verified and source unchanged. No migration or catalog import committed.
Actual restricted-login verification remains false. This closes the unchanged
child catalog probe; do not repeat it. Do not use old activation/setup commands
or production connections to bypass the fixed target.

## Verification and next gate

Agent-run on Windows/Node 24.22.1: 43 focused tests; complete deterministic suite
344/344; root/web/API types; ESLint; OpenAPI generation; web build and local video
preview bundle passed. API managed Miniflare/workerd: 7/7. Final built web managed
Miniflare/workerd: 19/19, including video/poem SSR, source return navigation and
no pre-intent player/remote-thumbnail markup. The owner then confirmed standard
API dry-run packaging succeeds: 281.92 KiB, gzip 59.60 KiB. That packaging gate is
closed; it is not a deployment or live database acceptance.
Evidence is ignored in `.cache/candidates-*.txt`, not committed as bulky logs.

The first browser check reported a busy helper; the subsequent attempt reports
`The browser access host is unavailable`.
No new screenshot, interactive playback or visual acceptance is claimed. No
package install, actual database operation, source ingestion, provider mutation,
Git write, push or deployment ran. The local npm/pnpm network wrapper was denied;
existing pinned Node and installed tools completed the checks without reinstalling.

### Standalone preview startup correction — 2 December 2026

The owner reported a white page. The emitted standalone library bundle retained
`process.env.NODE_ENV`; without a Node `process` global it failed before React
mounted. The earlier build-only result did not establish browser startup. This
was a preview harness bug, separate from the nonfatal `use client` directives
warning or the application's Worker build.

The harness now replaces that constant at build time. Its actual output also
undergoes a VM startup preflight with no Node globals, stopping deliberately at
the DOM entry. That preflight fails on the original bundle with
`ReferenceError: process is not defined` and passes after the fix. Two regression
tests cover malformed startup and rebuilding/evaluating the actual bundle. This
is module-startup evidence, not DOM mounting, visual acceptance or playback proof.

Stop the running preview with Ctrl+C, run the same preview command above again,
then reload `http://127.0.0.1:5192/`. The running server's old bundle is not rebuilt
by changing the harness source. No app, provider, database or dependency changes
are needed for this correction.

Next: complete the [ordered development rollout](59_CATALOG_DEVELOPMENT_ROLLOUT_REVIEW.md).
The old rollback-only catalog rehearsal is accepted. The owner subsequently
authorizes persistent empty 0007/0008 followed by 0009 and candidate publication
on the fixed child, then shared development. The new atomic/idempotent operator
passes local checks. The agent attempt stopped at CLI discovery, but the owner
now reports a successful permanent child operation: 95 inserted, 149 public,
actual restricted login and private preservation verified; ten aliases/three
held overlaps preserved, evidence empty, no reader LOGIN or deployment.
Owner shared-development execution now also passes with the exact same plan,
95 inserted/public149, restricted login and private preservation, ten aliases/
three held overlaps, evidence empty and no reader LOGIN/deployment. Both ordered
SQL gates are closed; do not repeat either rollout. Rendered/hosted acceptance
remains separate. The [experience plan](60_POLYMATH_LEARNING_AND_EXPERIENCE_PLAN.md)
sets out the subsequent format/video/learning progression. No destructive rollback:
hide only newly published candidate IDs if a later accepted rollout needs reversal;
never delete saves, aliases or historical content or shrink validated taxonomy.

### Ten-item content pages — 2 December 2026

Owner requests ten content items per page. Local v2 catalog and account Library
default/max limits and the fixed For you page size are now ten. OpenAPI, generated
contracts, client validation and the Library SQL boundary agree. Smaller explicit
catalog/Library page sizes remain supported; final pages can be shorter. Subject
selection stays capped at five, and the legacy v1 catalog is unchanged.

Tests cover ten-item pages, rejection of eleven-item responses/requests, keyset
continuation without duplicates, short final pages, preserved ranked order and
private unavailable saves. Synthetic account fixtures now contain twelve entries
so a hidden entry still leaves enough public content to exercise continuation.
Root deterministic tests pass 349/349; API and built-web Miniflare/workerd pass
26/26. Affected types and repository ESLint pass. Web build exits zero when its
supported Wrangler log path points inside ignored .cache; the first build emitted
artifacts but exited one after a default log-directory EPERM. See docs24 for exact
commands, captures and the final supplementary checks blocked by usage limits.
No schema migration, catalog publication, deployment or rendered acceptance follows
from these local checks.
