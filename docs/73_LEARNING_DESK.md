# Learning desk — M3-02b local checkpoint

**17 December follow-up:** [M3-02c](75_WEB_LEARNING_REVIEW.md) adds explicit
flagged/full-path review sessions, on-demand support and optional recording of
example outcomes. The same browser/privacy and hosted curriculum gates remain.

## Goal and scope

The owner prioritizes advancing the Learn page on 17 December 2026. This slice
turns the existing five-step draft into a returnable learning workspace: a next
investigation, a connected idea outline, a learner-controlled review list and a
reflection notebook. It reuses the existing path, numerical checks, sources and
step progress. It adds no new curriculum claims, providers, database changes,
mastery model or feed-ranking signals.

`/learn` retains the exact server-owned `LEARNING_PATH_PREVIEW=draft-v1` gate,
default 404 and noindex behavior from docs62. Human curriculum review remains
pending. The visual chain illustrates this one editorial path; it is not an
inferred personal knowledge graph or a claim that all fields reduce to physics.

## Behavior and boundaries

- Continue selects the first explicitly started step, then the first planned
  step, then a skipped step. If all are complete, it offers a review. The reason
  is visible; every step remains directly accessible and keyboard focus moves
  to its heading. Nothing silently completes or locks a lesson.
- Ideas to revisit includes explicit flags, self-reported uncertainty and an
  example whose last result needs another try. Reasons are shown separately.
  Changing confidence/flags or correctly retrying the example reverses the
  relevant reason. There is no invented review date or ability estimate.
- Each step has up to 2,000 characters of plain-text reflection/questions,
  optional confidence and a review flag. Confidence does not alter completion
  or recommendation ranking. React renders text without an HTML execution sink.
- Notebook state is in memory initially. Previously opted-in browser records
  resume on load; new writing persists only after explicit browser opt-in.
  The key binds path ID/version and a notebook schema version, separate from
  existing progress, video notes and Library keys. Practice input and account
  identity are not automatically copied into the notebook. Reflections stay in that browser profile,
  visible after sign-out to others sharing it; this is not account isolation.
- Opted-in edits debounce for 500 ms. Invalid/blocked storage retains current
  writing; stale snapshots and storage events stop saves until explicit recovery.
  Download preserves current progress and notebook in a bounded, versioned JSON
  record. Downloads are exports, not import/restore or cloud backup claims.
- Clear notebook requires an explicit UI confirmation and only removes this
  path's notebook. Existing Reset this path still resets progress alone. Neither
  operation deletes video notes or Library data. Download before clearing if
  writing should be retained. Cross-tab localStorage checks are best-effort, not
  an atomic multi-writer transaction; forced closes and SPA navigation can lose
  memory-only work despite the native unload warning.

The alternative was immediately adding account path storage. That would require
new versioned contracts, a separately reviewed migration and live isolation proof.
This browser-first slice makes the learning workflow reviewable without expanding
the already approved child0010 SQL scope. The unfinished shared-study test draft
created before the owner steered to Learn is retained only in ignored `.cache`;
it is not registered as an implemented operator or acceptance check.

## Files and verification

New `apps/web/src/learning-desk.ts` owns bounded notebook contracts/storage,
next-step/review selection and export. `learning-desk.tsx` and
`use-learning-notebook.ts` provide the UI and opt-in lifecycle; the existing
`learning-journey.tsx` mounts them. `globals.css` extends existing editorial
typography, theme variables, 44px controls and responsive layouts without assets
or dependencies. Tests are `catalog-learning-desk.test.mjs` and the additive
Learn SSR expectations in `web-runtime.test.mjs`. The standalone browser helper
bundles the actual component, uses the existing theme tokens and connects to no
account, API or database.

Agent-run Windows/Node24.22.1 results and exact evidence paths are recorded in
docs24. The model tests were written first and initially failed on the missing
module. Model/storage tests, web types, repository ESLint, affected formatting,
the actual standalone startup preflight, web build and built Worker contracts
are separate checks; a startup preflight is not a rendered UI test.

## Review commands and remaining gates

From the project root, preview the actual client without account or database setup:

```bash
bash scripts/node24.sh node tests/helpers/learning-desk-browser.mjs
```

Open **http://127.0.0.1:5193/learn**. Review 320/768/1440px layouts, both themes,
keyboard navigation and focus after Continue/idea links. Write a reflection,
try a wrong/correct answer, flag/clear an idea, opt into browser storage and
reload. In a second tab edit the same record; the first tab must retain current
writing and offer explicit load/download recovery. Check Download, Clear notebook
and Reset this path independently. No real accounts should be entered in this
fixture. Ctrl+C stops the server.

The actual app remains available through the normal `dev:web` command at its
printed URL plus `/learn` when the existing local draft flag is enabled.
The full built-web suite can be reproduced with:

```bash
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 build:web &&
POLYMATIK_RUNTIME=miniflare bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 test:web
```

Rendered acceptance and human curriculum approval are required before enabling
hosted Learn. Account progress, additional reviewed subject paths, assessed
learning outcomes and an actual personal concept graph remain separate tickets.
Next ticket: review this complete beginner journey with a learner and curriculum
reviewer, then scope revisioned account path records. Existing shared study0010
rollout is still separately reviewed and unexecuted here.

## Risk, performance and rollback

There are at most five notebook entries and five navigation/review items. No
new network call, package, polling or third-party image is added. Text input is
bounded, storage and render work are small, and no LLM or feed eval is implicated.
The main remaining risks are browser storage loss/shared-browser privacy,
non-atomic cross-tab writes and unverified rendered usability. Revert the new
client modules and their mounts/styles to remove this slice; retain versioned
browser keys so existing work can be recovered. No database rollback or provider
change is necessary. No deployment or Git push was performed for this ticket.
