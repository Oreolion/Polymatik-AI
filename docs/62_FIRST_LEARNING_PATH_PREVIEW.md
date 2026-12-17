# First learning path — editorial preview

**17 December follow-up:** [the learning desk](73_LEARNING_DESK.md) adds
explicit resume/review guidance, a connected outline and a separate opt-in
reflection notebook. The same curriculum and publication gates below remain.

## Scope and review gate

M3-02a implements one coherent local route through functions, average rates,
small intervals, accumulation and one-dimensional motion. It is an introduction
for people who can do basic arithmetic and read simple equations. It is not a
complete Mathematics curriculum or a promise to teach every subject from scratch.
The supplied catalog has advanced resources but lacks this elementary sequence.
Foundational readings below are references in a draft, not new catalog imports.

The shared `learning-path.ts` contracts define a versioned path, sources,
objectives, activities and independent step/practice states. The fixed manifest
has five stable step IDs and `review.status = draft`, `humanReviewer = null`.
No human approval is invented. The agent checked the primary pages and arithmetic
on 4 December 2026; scientific/pedagogical human review is still required before
a published curriculum or expanded hosted Learn entry is claimed.

`/learn` returns 404 by default. Only the exact server-owned
`LEARNING_PATH_PREVIEW=draft-v1` flag enables the route and Learn navigation;
query parameters cannot enable it. The route is noindex/nofollow. This is a
visibility/review gate, not confidentiality: public source code and build chunks
must not contain private editorial data. No deployment/workflow flag is added.
Only the existing **ignored local** `apps/web/.dev.vars` was updated with that
single setting; other settings and credentials were preserved without printing.

## The proposed sequence and primary sources

| Step | Original activity / check | Primary reading and boundary |
| --- | --- | --- |
| Give quantities a relationship | Table/plot for f(t)=2t+1; f(3)=7 | [OpenStax Precalculus 2e 1.1](https://openstax.org/books/precalculus-2e/pages/1-1-functions-and-function-notation): functions, tables and notation. Does not claim the learner has mastered algebra. |
| Compare change over an interval | Rise/run from (0,1) to (4,9); average2 | [OpenStax Precalculus 2e 1.3](https://openstax.org/books/precalculus-2e/pages/1-3-rates-of-change-and-behavior-of-graphs): average rates. Endpoints do not determine interior values. |
| Look through a smaller window | For t² at t=2, compare h=1,.5,.1,.01; finite average4+h, limiting4 | [3Blue1Brown chapter2](https://www.3blue1brown.com/lessons/derivatives/): finite intervals versus limits. The activity is original, not a copied exercise or video transcript. |
| Build a total from a rate | Four one-second rectangles at 3units/s; total12 | [3Blue1Brown chapter1](https://www.3blue1brown.com/lessons/essence-of-calculus/): small contributions and accumulation. The constant-rate example does not generalize multiplication of one sampled rate to a changing rate. |
| Let mathematics describe motion | Positions9m at2s and1m at6s; average velocity−2m/s | [OpenStax University Physics 1 §3.2](https://openstax.org/books/university-physics-volume-1/pages/3-2-instantaneous-velocity-and-speed): velocity, speed and limits. This is an application bridge along a chosen axis; it does not reduce all physics to this example. |

Only links, short original explanations and activities are added. No source full
text, images, transcript or course assets are ingested. No duration, equivalent
alternative format or broad scientific endorsement is fabricated. Existing
`math-calculus` can open the catalog video/notebook in a separate tab only when
the current product API independently returns that exact public Video. An outage,
unknown/withdrawn identity or incompatible kind offers an honest unavailable
message, not a guessed replacement. The companion text reference remains a draft
reference for the human reviewer.

## User journey and state

The overview states prerequisites, outcomes, scope and review status. A sequential
outline sits beside the current activity on wide screens and above it on phones.
Every step is reachable; skipping is reversible and prerequisites do not lock
users out. Known `?step=` IDs are shareable; invalid/duplicate IDs do not select
arbitrary content, users, destinations or resources. Selecting a step updates
that URL and moves focus to its heading. Opening readings/catalog lessons in a
clearly labelled new tab keeps the current path in place.

The small SVG secant diagram uses only deterministic coordinates for t² and four
allowed intervals. Its description and numeric readout provide a text alternative.
It is an illustration for this lesson, not the full personal idea graph or a
generated diagram service.

Practice accepts a bounded finite signed/decimal number, never expressions,
HTML, units, Infinity or executable code. Correct/retry are outcomes for that one
example. Neither reveals general mathematical ability, completes the step nor
changes ranking. A worked explanation is available without forcing a pass.
Completed/skipped/started/planned states are independent, manually editable and
reported as counts, never percentages of subject mastery.

Progress stays in memory until explicit browser persistence is chosen. Stored
records contain bounded versioned states/current step, not submitted answer text,
account identity or a mastery estimate. Autosave/retry, explicit reset, stale-tab
conflict handling and corrupt/blocked-storage recovery retain current work. Keys
include path version; revision changes cannot silently complete new material.
Reset affects only this draft version and preserves Library/video notes/interests.
Browser storage is visible to others using that browser, including after sign-out;
it is not account sync. Native unload confirmation is best effort: forced closes,
mobile lifecycle and some routing can lose unsaved memory. LocalStorage revision
checks are not an atomic collaborative-editing transaction.

## Detail banner correction requested alongside this ticket

Owner says resource detail banners take too much space. Only `.resource-art-detail`
is reduced to max560px width and max280px height, with a compact 2:1 crop. Images
retain object-fit and the fixed-counter footer stays outside the crop. Feed
thumbnails retain 12:7; video player dimensions and controls are untouched. No
source asset or metadata is rewritten. Rendered desktop/mobile acceptance remains
open because the browser host is unavailable; no screenshot is claimed.

## Acceptance and owner review

Captured local checks are in docs24. Five new contracts cover attribution/version,
gate values, all five numerical examples, malformed/executable input, interval
limits, state transitions/version binding, stale writes, reset and failed storage.
Built Worker coverage verifies default404/query denial, enabled draft/noindex,
readings, selected-step SSR, diagram text, real catalog eligibility and outage.
No third-party service is contacted by deterministic CI.

Start/restart the normal web server from the root:

```bash
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 dev:web
```

Open the printed local URL followed by **/learn**. For the optional catalog video,
keep the existing development API running in a separate terminal:

```bash
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 dev:api
```

Review each lesson, try a wrong/correct/invalid number, change the diagram interval,
skip/reopen/complete a step, opt into browser progress and reload. Open another tab
to check conflicts and verify reset leaves notes/Library intact. Inspect both
themes and phone layout, keyboard order, screen-reader labels and smaller detail
banners. These actions are pending rendered acceptance, not inferred from SSR.

Human reviewer should confirm the starting level, sequence, each explanation and
answer, units/limits of the Physics bridge, primary-link accuracy, accessibility
and usefulness with a beginner. Record reviewer/date against the exact manifest
version before any publication decision. Do not enable this flag on a deployed
host as a substitute for that review. No SQL, provider or deployment approval is
requested or implied by this document.

## Next and rollback

After editorial/rendered review, design private account path progress with existing
independently verified identities, expected revisions and row isolation; prepare
an additive migration and isolated preservation proof for separate review. No new
schema/grant/role is installed here. Wider subject coverage, assessments beyond
these examples, adaptive ranking and personal graphs remain later tickets.

Rollback disables/removes the ignored local flag and reverts this code slice;
retain versioned browser keys to preserve learner work. Revert only the scoped
detail-art CSS to restore its previous dimensions. Database/catalog/provider
state and other uncommitted work remain intact.
