# M3-02c — Web learning review workspace

## Result and scope

The next Learn slice turns the existing review list into an explicit study
session. A learner can review flagged ideas or the whole five-step draft,
attempt one existing numerical example at a time, open its explanation/source
or their own reflection, skip/revisit examples, and finish with a summary.
Recording the checked examples is a separate action. There is no score,
mastery estimate, automatic completion, generated feedback or new curriculum.

This extends the [learning desk](73_LEARNING_DESK.md). It retains the exact
server-owned draft flag, default404/noindex boundary and pending curriculum
review. It does not enable hosted Learn or run any SQL. Existing account-study
and concurrent mobile/feed-policy work remain separate.

## Session and data design

`apps/web/src/learning-review.ts` creates a bounded, version-bound snapshot of
the explicitly selected ideas in the existing path order. Reasons are visible;
later flag changes do not silently alter a session. Numeric validation reuses
`checkPractice` and the existing exercises. Invalid input does not alter an
outcome or advance. Skip remains unchecked. Retrying replaces only that
example's session result.

The session records whether support was opened before the latest valid check.
Opening it afterwards does not rewrite the prior ordering; another check uses
the current support flag. This describes button order, not proof of unaided
recall or use of outside material. Explanations/reflections are closed until
intent; reading links use the existing HTTPS sources and open in a labelled
new tab. Reflections render as text, never HTML.

Raw input stays in component memory, at most five strings of 24 characters.
It is not uploaded, exported, placed in URLs, added to the notebook or stored
in account/browser progress. Session state itself is not persisted. Explicit
leave confirmation and a best-effort native unload warning protect unfinished
work; forced closes or SPA navigation may still lose it.

**Keep these example checks** merges only attempted practice outcomes into
current step progress. It preserves completion, skipped states, current-step
navigation, notebook/confidence and all unattempted examples. If an attempted
example's progress changed since the session began, the merge refuses the
whole operation and retains the session. It never partially applies a stale
snapshot. Existing progress opt-in/autosave/storage-conflict rules then apply.
Keeping a check in memory is not a claim that it reached durable storage.

Other lesson navigation is disabled while a review is active; Return to lesson
and the summary's Revisit lesson controls handle explicit leave. Heading focus
moves at entry, example navigation and summary. The responsive review layout
uses existing tokens, fonts, 48px action controls and a single-column phone
layout. No dependency, icon package, tracking API or third-party asset is added.

## Files and verification

- New `apps/web/src/learning-review.ts`: session validation, selection, numeric
  checking, support provenance, navigation, summary and conflict-safe merge.
- New `apps/web/app/learning-review.tsx`: active review and summary UI.
- Updated `learning-desk.tsx`, `learning-journey.tsx`, `globals.css`: launch
  actions, parent state/explicit recording and theme/responsive styling.
- New `tests/contracts/catalog-learning-review.test.mjs`: six tests covering
  snapshot semantics, input rejection, support/check ordering, stale merge,
  immutable completion and actual-component SSR/intent boundaries. The root
  `catalog*.test.mjs` pattern already includes it.
- Updated `web-runtime.test.mjs`: real built Learn advertises both review modes
  under the existing server-owned gate. The actual standalone browser helper
  from docs73 includes the new workspace without a separate imitation.

Tests were written first and failed on the missing module. The first actual
component assertion incorrectly assumed lower-case HTML attribute serialization;
it now checks the same bounded maxLength value case-insensitively. The renderer
emits camel-case `maxLength`. No functional assertion was removed. Captured
commands/results, runtime/date and remaining limitations are in docs24.

The alternative was storing sessions or producing new adaptive assessments.
That would require versioned retention/consent policy or new reviewed questions.
This bounded session reuses the already attributed draft and does not infer
knowledge, send answers to a model or change recommendation ranking. Existing
offline AI/feed evals are unaffected; no evaluation improvement is claimed.

## Local review and next gate

From the repository root:

```bash
bash scripts/node24.sh node tests/helpers/learning-desk-browser.mjs
```

Open **http://127.0.0.1:5193/learn**. Choose **Review whole path**. Try invalid,
wrong and correct input; navigate backwards and skip forwards; open support
before/after a check; finish early and inspect unchecked entries. Keep checks
and verify that lesson completion/confidence have not changed. Flag an idea
in the lesson and try **Review flagged ideas**. Compare light/dark and
320/768/1440px widths, keyboard focus, source new-tab behaviour, summary recording
and cancelling the leave confirmation. Only synthetic/browser data is needed.

For normal app verification (no deployment):

```bash
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 build:web &&
POLYMATIK_RUNTIME=miniflare bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 test:web
```

Rendered acceptance remains open: the current Computer Use call was not
executed because automatic approval review hit the account usage limit. This
was a review failure, not an unsafe-action judgment, and was not bypassed.
Human curriculum approval is also still required before hosted Learn. Next:
review the complete lesson → reflection → recall → revisit loop with a learner;
then separately design durable account path records and their isolation proof.

## Risk and rollback

Raw answers can be lost when a tab closes; button-order provenance is not a
learning assessment; browser progress is not account-private. Neither this
session nor localStorage is a collaborative transaction. Recording checks may
change the local review list through its existing retry rule, but does not
resolve user confidence/flags automatically. Work is bounded to five examples;
there is no polling, network call or provider cost per check.

Revert this review module, component, launch/mount controls and scoped styles
to remove the feature. Existing notebook/progress keys and user work remain
compatible. No database rollback, migration, provider change or publication is
involved. No commit, push or deployment is claimed by this implementation.
