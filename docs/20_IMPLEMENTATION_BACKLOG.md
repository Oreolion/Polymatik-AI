# 20 — Dependency-Ordered Implementation Backlog and Gates

**Workflow:** implement one ticket, record tests/artifacts, update log, pass gate, proceed. Never build entire roadmap in one agent command. Relative planning windows only; progress depends on actual gates. Each ticket references docs and requirement IDs; owner may reprioritize via ADR.

## Current owner priority - web resource details and backend checkpoint

**28 December — Catalog Batch 04 (14 Illustrated Resources + `Science Fiction` Category + Guarded `0015`/`0016` Rollout Operator + Standard `README.md`):**
curated and staged **14 verified resources** across 11 subjects (giving visual
covers to all 8 previously coverless subjects plus new **`Science Fiction`**,
`Biology`, and `Computing`) via `CD-01` export and `CD-04a` `review_cli --plan`
(`catalog/batch-04/publication_plan.json`, `ready_for_apply: true`,
`conflict_count: 0`, `plan_sha256: 07b2dfea8d550de5cc058d13fa33f75577ddf73ebb9b6c6da2513bcfb442be44`),
with **mixed non-repetitive `1200×800` WebP covers** (9 verified open-license
source/museum images + 5 distinct bespoke full-bleed artworks; visually
verified in `catalog/batch-04/COVER_QA_CONTACT_SHEET.jpg`). Added
`Science Fiction` to `catalogSubjects`/`subjectBrowseOrder`, OpenAPI, Python
discovery contracts, and local-only `db/migrations/0016_catalog_science_fiction.sql`
(SHA-256 `fab43d9367e171d7025017090eea3d3fb83bd94c8af91cbd4f5eb5f1c0924869`),
built `scripts/catalog-batch04-rollout.mjs` (ordered `0015` + `0016` + 14
entries, `149 → 163`, child-first, **not yet executed on Neon**), and
rewrote `README.md` to standard product/developer README format. Verified:
`pnpm test` `518/518`, `workerd` API+Web `28/28`, Expo Jest `38/38`, `pnpm lint`,
`pnpm typecheck`, `pnpm check:api`, and `pnpm build:web` pass. Open gate: owner
go-ahead to execute `catalog-batch04-rollout.mjs --apply-child` →
`--apply-development` on Neon + preview deploy. Docs24.

**28 December — Handoff V2 Order 4 (Shelf Management — Rename, Delete, Multi-Shelf Membership, Conflict Recovery & Expo Mobile Parity):**
completed Order 4 across API, Web, and Expo Mobile with zero new SQL
migrations (reusing local-only `0015_account_shelves.sql` tombstone/slot
schema). Added `PATCH`/`DELETE /v2/shelves/{id}` (`shelf-storage.ts`,
`apps/api/src/index.ts`, `@polymatik/api-client`, Web BFF
`/api/account/v2/shelves/[id]/route.ts`), Web `AccountShelves` inline rename
(preserving unsent drafts on `409 SHELF_CONFLICT` + `Reload shelves`),
explicit delete confirmation preserving underlying Library saves & other shelf
memberships, `Also on:` multi-shelf badges, and full Expo mobile Library
parity (`apps/mobile/src/shelves.ts`, `components/account-shelves.tsx`,
`discovery-session.tsx`, `discovery-screen.tsx`). Verified:
`shelves*.test.mjs` `6/6` (cross-device Web + Mobile Bearer), Expo Jest `38/38`
(`11/11` suites), real Chrome CDP Order 4 + Order 3 regression (`0px` overflow
at `1440px`/`360px`, `0` console/page errors, screenshots visually verified),
`pnpm test` `514/514`, `workerd` API+Web `28/28`, `pnpm lint`, `pnpm
typecheck`, `pnpm check:api`, and `pnpm build:web` pass. Open gates: explicit
owner authorization for guarded Neon child → shared-dev rollout of `0015` +
preview deploy; next ticket **Order 5** (manual books & reading states).
Docs24.

**27 December — Handoff V2 Order 3 (Private Named Bookshelves — `My shelves` for Saved Items on Web + Local-Only `0015` Migration):**
implemented private named bookshelves for already-saved Library items on Web.
Added `@polymatik/domain-types/shelves` (`SHELF_MAX_COUNT = 50`,
`SHELF_MAX_ITEMS = 100`, `SHELF_NAME_MAX_LENGTH = 80`, strict validators
rejecting `user_id` leaks), local-only additive SQL migration
`db/migrations/0015_account_shelves.sql` (SHA-256
`60cc7b4bdec9f5c3b3720736acf1af76be339290158a2fc48a53f7c810ef4da6`;
`user_shelves` + `user_shelf_items` with forced RLS, composite FKs enforcing
owned shelves & saved items, `ON DELETE CASCADE` on unsave, and updated
`polymatik.purge_own_account()`; **not yet applied to Neon**), API routes
(`GET/POST /v2/shelves`, `POST /v2/shelves/{id}/items`,
`DELETE /v2/shelves/{id}/items/{contentId}` with revision CAS and idempotent
duplicate add), `@polymatik/api-client`, Web BFF (`/api/account/v2/shelves/**`),
and opt-in `My shelves` UI (`apps/web/app/account-shelves.tsx` on `/library`,
graceful `503` degradation, immediate account-switch clearing). Verified:
`shelves.test.mjs` `4/4`, real Chrome CDP Order 3 walkthrough + Order 2
regression (`0px` overflow at `1440px`/`360px`, `0` console/page errors,
screenshots visually verified), `pnpm test` `512/512`, `workerd` API+Web
`28/28`, `pnpm lint`, `pnpm typecheck`, `pnpm check:api`, and `pnpm build:web`
pass. Open gates: explicit owner authorization for Neon child → shared-dev
rollout of `0015`; next ticket **Order 4** (shelf rename/delete, multi-shelf
membership, second-device conflict recovery, and Expo mobile parity). Docs24.

**27 December — Handoff V2 Order 2 (Memory-Informed Suggested Next & Disabled-Memory Exclusion):**
implemented deterministic explainable next recommendations (`memory-next-v1`)
reusing existing `0013` Memory and `0007` Interests with zero new SQL
migrations. Added `@polymatik/domain-types/next-recommendation`
(`selectNextRecommendation` strictly delegating to `selectAgentMemoryContext()`,
ensuring paused global Memory, per-item `disabled`/`profile` scopes, expired
items, and overridden inferred items stay excluded while keeping fallback
recommendations usable, plus `"Why this?"`, `"Too advanced"`,
`"Already know this"`, `"Less like this"`, and `"Helpful"` controls), Web
`SuggestedNext` UI (`apps/web/src/suggested-next.ts`, `suggested-next.tsx`
mounted opt-in on `/library` and `/learn`), contract tests
(`next-recommendation.test.mjs`, in `pnpm test`), offline A/B eval
(`run_next_recommendation_eval.mjs` + CI), and real Chrome CDP walkthrough
(`verify-order2-suggested-next-browser.mjs`). Verified: offline A/B eval `8/8`
(`+3` over no-memory baseline, `no_leak: true`, `model_calls: 0`), Chrome CDP
Order 2 + Order 1 passed (`0px` overflow, `0` console/page errors), `pnpm test`
`508/508`, `workerd` API+Web `28/28`, `pnpm lint`, `pnpm typecheck`, and
`pnpm build:web` pass. Next ticket: **Order 3** (private named bookshelves on
Web for already saved items). Docs24.

**27 December — Handoff V2 Order 1 (Explanation & Application Studio — `"Why can a system that corrects errors still oscillate?"`):**
implemented the pilot active-learning loop without adding a new DB migration
(backward-compatibly extending `LearnPathRecord` with optional `evidence[]` on
top of `0012_account_learn_paths.sql` + `0013` Memory + `0014` export/purge).
Added `@polymatik/domain-types/learning-evidence` (`feedbackPilotLesson`,
deterministic `feedback-oscillation-rubric-v1`, independent vs. hinted
assistance tracking, criterion-level feedback, explainable follow-up routing,
original-attempt-preserving learner disagreement/correction, retry history, and
opt-in Memory proposal), Web **Inquiry Studio** (`apps/web/src/learning-inquiry.ts`,
`apps/web/app/learning-inquiry.tsx` mounted on `/learn` with browser storage,
explicit signed-in account sync, Memory approve/decline, and immediate
cross-account clearing on account switch), contract tests (`learn-inquiry.test.mjs`,
now wired via `learn*.test.mjs` into `pnpm test`), offline rubric evaluation
(`tests/evaluation/run_inquiry_eval.mjs` + CI), and real Chrome CDP walkthrough
(`verify-order1-inquiry-browser.mjs`). Verified: offline eval `8/8` (`+7` over
baseline, `model_calls: 0`), Chrome CDP Order 1 + M3-02d/M1-05e passed (`0px`
overflow, `0` console/page errors), `pnpm test` `502/502`, `workerd` API+Web
`28/28`, mobile Jest Expo `36/36`, `pnpm lint`, `pnpm typecheck`,
`pnpm check:api`, and `pnpm build:web` pass. Next ticket: **Order 2** (memory
and next recommendation) or **Order 3** (private named bookshelves). Docs24.

**26 December — Handoff V2 Order 0 (`save → study → return` reproduction, `/library` 10-item client fix & study-note auto-resume):**
reproduced the signed-in `Discover → Save → Study → Library → Resume → Update →
Reload → Cross-account isolation` flow in real headless Chrome CDP against the
built Next.js Cloudflare Worker (`tests/helpers/verify-save-study-return-browser.mjs`).
Uncovered and fixed two real breaks: (1) `apps/web/src/account-library-v2.ts`
rejected default 6–10 item `/v2/library` pages with `502` because it still
checked `input.limit ?? 5` instead of `LIBRARY_PAGE_LIMIT` (`10`), breaking
`/library` for every learner with 6+ saves; (2) returning via `/library`
(`Continue learning` `Open lesson & notes →` or a saved Video) opened with
`AccountStudy` collapsed and unloaded beneath the empty browser-only notebook.
Added `shouldAutoResumeAccountStudy(returnTo)` (`resource-navigation.ts`),
auto-resumed and promoted `AccountStudy` above the fold only on explicit
`from=account-library` returns (keeping Discover visits strictly closed with
zero implicit reads), preserved `from=account-library` on Account Watch later
links, fixed stale footer copy (`resource-detail-view.tsx`) and stale
`README.md` mobile status, and added deterministic regression tests
(`tests/contracts/study-return.test.mjs`, `tests/contracts/library-v2.test.mjs`).
Verified: browser E2E passed (`0px` overflow at `1440px`/`360px`, `0`
console/page errors), `pnpm test` `486/486`, `workerd` API+Web `28/28`, live
preview smoke `9/9`, `pnpm lint`, `pnpm typecheck`, `pnpm build:web` pass.
Next ticket: **Order 1** (independent explanation & application check with
assistance level, rubric feedback, learner correction, and follow-up) or
**Order 3** (private named shelves) from
`docs/POLYMATIK_BOOKSHELVES_AND_LEARNING_AGENT_HANDOFF_V2.md`. Docs24.

**26 December — `M6-04a` Account Data Export & Atomic Privacy Purge + Neon `0014` Rollout + Production UI Polish + Handoff V2 Imported:**
closed the MVP privacy-deletion release blocker (`docs/16`, GDPR Art. 17/20,
Apple App Store 5.1.1(v)) without weakening `polymatik_app` table privileges.
Added `@polymatik/domain-types/privacy`, additive
`db/migrations/0014_account_privacy_purge.sql` (zero-arg `SECURITY DEFINER`
`polymatik.purge_own_account()`, pinned SHA-256
`56e40e94ef260eea7daf94e2a5ca19e89f5b42c205cf0a2ef736d31f417089d2`), API
`GET /v2/account/export` & `POST /v2/account/delete`, Web BFF + `Profile →
Data & Privacy` UI (`account-privacy.tsx`), Mobile `Profile → Data & Privacy`
parity (`apps/mobile/src/privacy.ts`, `account-privacy.tsx`,
`discovery-session.tsx`, `profile.tsx`), `scripts/dev-privacy-rollout.mjs`, and
added `run_memory_eval.py` to `.github/workflows/ci.yml`. Applied and verified
`0014` on Neon child `br-muddy-bar-zayn69jl` and shared development
`br-noisy-poetry-zaka8dav` (both `committed`, `restricted_login_tested`,
`subject_guard_tested`, `export_tested`, `purge_isolation_tested`,
`fixtures_removed: true`, `production_changed: false`). Removed user-facing
preview/draft notes and badges across Web (`discover-client.tsx`,
`learn/page.tsx`, `learning-journey.tsx`, `resource-state-view.tsx`,
`globals.css`) and Mobile (`learn-workspace.tsx`, `discovery-screen.tsx`,
`profile.tsx`) for production readiness. Imported
`docs/POLYMATIK_BOOKSHELVES_AND_LEARNING_AGENT_HANDOFF_V2.md` for the upcoming
Bookshelves + learning-loop workstream (next ticket: Order 0 save→study→return
reproduction & gap inventory). Root contracts/spikes `484/484`, real `workerd`
API+Web runtime `28/28`, mobile Jest Expo `36/36` (`10/10` suites), headless
Chrome CDP (`1440/768/360/320px` light/dark, `0px` overflow), Python `pytest`
`176/176` + `run_memory_eval.py` `7/7`, `pnpm lint`, `pnpm typecheck`,
`pnpm check:api`, and `pnpm build:web` pass. Docs24.

**24 December — `M3-01` + `M3-01m` Explicit & Inferred Memory (Web + Mobile + Python) & Neon `0013` Rollout Verified:**
added `@polymatik/domain-types/memory` (`selectAgentMemoryContext` with
confirmed precedence, expiry, consent scope, and `<=8` / `<=1600`-char caps),
additive `db/migrations/0013_account_memory.sql` (forced RLS, 100-item cap,
tombstone-only `polymatik_app` grants, preserving `0001`–`0012`), API storage &
`/v2/memory/**` routes (`memory-storage.ts`, `index.ts`, `worker.ts`,
`@polymatik/api-client`), Web BFF (`/api/account/v2/memory/**`) + opt-in
`Profile → Memory` UI (`account-memory.tsx`), mobile `Profile → Memory` parity
(`apps/mobile/src/memory.ts`, `account-memory.tsx`, `discovery-session.tsx`,
`profile.tsx`), profile-aware Python agent context (`polymatik_agent/memory.py`,
`graph.py`, `app.py`), and `scripts/dev-memory-rollout.mjs` (pinned `0013`
SHA-256 `4a078575b7ec0cb8c50d93801d6c625a0c6e6fcc4e49ac7d4e80d51df7c7bce9`).
Applied & verified `0013` on Neon child `br-muddy-bar-zayn69jl` and shared
development `br-noisy-poetry-zaka8dav` (both `committed`,
`restricted_login_tested`, `rls_isolation_tested`, `cas_conflict_tested`,
`tombstone_tested`, `delete_rejected`, `fixtures_removed: true`,
`production_changed: false`). Memory/rollout contracts `8/8`, built `workerd`
API+Web `28/28`, mobile Jest Expo `34/34` (`9/9` suites), Python `pytest`
`176/176` + Ruff clean, offline eval `run_memory_eval.py` `7/7` (`+3` over
static baseline `4/7`, `model_calls: 0`), `run_baseline.py` `10/10`, `pnpm lint`,
`pnpm typecheck`, `pnpm check:api`, and `pnpm build:web` pass. Docs24.

**24 December — `M3-02d` & `M1-05e` headless Chrome rendered acceptance + Account Learn conflict hardening:**
cleaned accidental local npm `wrangler`/`package-lock.json` (installed `wrangler`
and `pnpm@10.34.2` globally; restored frozen pnpm workspace), hardened
`AccountLearn` conflict freezing & `LearningJourney` stale-answer reset on
`Load from account`, and added reproducible headless Chrome CDP verification
(`tests/helpers/learn-account-browser.mjs` +
`tests/helpers/verify-m3-02d-m1-05e-browser.mjs`). Real Chrome `158.0.8127.108`
passed all `M3-02d` (5-step path, micro-lab, review, cross-device Save/Load,
`409` draft preservation, tombstone, `alice`/`bob` isolation), `M1-05e`
(Watch later shelf reorder/remove/conflict/outage/focus/isolation), and live
preview unauthenticated `/learn` & `/library` checks with `0px` overflow across
`1440/768/360/320px` light & dark and `0` console/page errors; screenshots
visually inspected under `.cache/verification/m3-02d-m1-05e/`. Root contracts
`470/470`, built-web `workerd` `21/21`, mobile Jest Expo `32/32`, live preview
smoke `9/9`, `pnpm lint`, and `pnpm typecheck` pass. Remaining open gates:
live signed-in Google OAuth web + physical Expo Go walkthrough, human
curriculum approval before lifting `/learn` `noindex`, preview deploy of the
two Learn conflict fixes, and owner-gated `M2-03` / `CD-03b`. Docs24.

**18 December — Web `/learn` UI studio refinement deployed:**
owner requests refining `/learn` to match the Living Atlas visual bar across
Discover, Sign-in, Resource Detail, and Library. Rebuilt the `/learn` layout
hierarchy in `learning-journey.tsx`, `learning-desk.tsx`, `account-learn.tsx`,
and `globals.css`: asymmetric 2-column editorial hero with an elevated Path
Progress & overview card, crisp Learning Desk with pill badges and hover-lifted
5-step journey ribbon, sticky framed Path Syllabus sidebar, elevated lesson
studio canvas (Learning Objective callout, tactile reading cards, interactive
secant micro-lab readout tiles, framed practice check & reflection studio), and
a calm 2-column Browser Storage + Account Sync band placed cleanly below the
lesson workspace. Verified with 21/21 Learn contracts, built-web `web-runtime`
Learn test (`1/1`), `apps/web` + root `tsc`, Prettier, and `cloudflare-preview`
checkpoint smoke (`1/1`), then deployed `polymatik-web-preview`
(`4e61a2a3-4048-40b2-96c5-41ae9853f513`) and passed **9/9** live preview smoke
checks. Docs24.

**18 December — Web `/learn` preview enabled (`LEARNING_PATH_PREVIEW=draft-v1`) & cross-platform Account Learn sync deployed:**
owner authorizes Option 2 (unlock `/learn` on preview + wire web Learn UI to
`/api/account/v2/learn/paths/[id]`). Added `apps/web/src/account-learn.ts`
(same-origin browser BFF client + 5-step `LearnPathRecord` converters matching
mobile `functions-to-motion`), `apps/web/app/account-learn.tsx` (opt-in
collapsible `Open account sync` panel with `Save to account`, `Load from
account`, `Clear account record`, and `409 LEARN_CONFLICT` draft-preserving
reload; zero background sync/mastery claims), and wired it into
`use-learning-notebook.ts` and `learning-journey.tsx`. Enabled
`LEARNING_PATH_PREVIEW="draft-v1"` in `apps/web/deploy/preview/wrangler.json`
(preserving `robots: noindex, nofollow` and draft banner), updated preview
config validator/smoke/tests (`learn-web-account.test.mjs` **2/2**, web/root
`tsc`, ESLint, Prettier, `scripts/cloudflare-preview.mjs` real `workerd`
checkpoint smoke pass), and deployed `polymatik-web-preview`
(`099928ba-1cbf-401f-990b-689161b988fa`). Live preview smoke passed **9/9**
(`web-learn-preview` `200`, `has_learn_link: true`, `has_coming_later: false`).
Docs24.

**18 December — `0012` Neon child & shared-dev rollout, live preview API/Web deploy & mobile Hermes export verified:**
owner authorizes executing the `0012` rollout, preview deploy, commit, and push.
Added `scripts/dev-learn-rollout.mjs` and `tests/spikes/dev-learn-rollout.test.mjs`
(**2/2** unit tests + `--plan` pass, pinned checksum
`8d11b3c64bdf7ceb3c891a1b14e93b9924e609d61e00b54adad4b7aa8229fb04`), and applied
+ verified `0012_account_learn_paths.sql` on child `br-muddy-bar-zayn69jl`
(`ep-muddy-brook-za10nkn1`) and shared development `br-noisy-poetry-zaka8dav`
(`ep-muddy-lab-za9hvwfl`) — both `committed`, `restricted_login_tested`,
`rls_isolation_tested`, `cas_conflict_tested`, `tombstone_tested`,
`delete_rejected`, `fixtures_removed: true`, `production_changed: false`.
Ran `node scripts/cloudflare-preview.mjs` (local `workerd` checkpoint smoke
passed), deployed `polymatik-api-preview` (`43d99347-41fc-4577-88fc-650928b82efa`)
and `polymatik-web-preview` (`6b1cad01-6ce2-4e9b-869d-874c90314af1`), verified
**9/9** live preview smoke checks + **4/4** Learn/Library boundary probes
(`401 no-store` on unsigned/forged Learn API/BFF, `200` on `/library`), and
verified iOS (`2.8MB`) & Android (`2.9MB`) mobile Hermes exports. Open gates:
`polymatik_evidence_reader` LOGIN + `EVIDENCE_HYPERDRIVE` + CC-BY 4.0 pilot text
(`M2-03`), live browser/Expo Go interactive walkthroughs, and human curriculum
review for hosted `/learn`. Docs24.

**18 December — M2-02 / M2-03 direct PostgreSQL evidence reader & rights-cleared pilot CLI + M3-02d cross-platform durable Account Learn sync complete locally:**
owner directs proceeding with priorities 2 (`M2-02 / M2-03`) and 4 (`M3-02d`).
- **`M2-02 / M2-03`:** added privilege-separated, read-only PostgreSQL evidence
  adapter (`apps/api/src/evidence-postgres.ts`, mounted as fallback in
  `apps/api/src/worker.ts` when `EVIDENCE_SERVICE_ORIGIN` is unset) strictly
  requiring a dedicated `EVIDENCE_HYPERDRIVE` binding (`polymatik_evidence_reader`
  role, never reusing `HYPERDRIVE`), setting `polymatik.evidence_query` under
  `REPEATABLE READ READ ONLY`, enforcing quotation caps (`<= 5` total, `<= 2`
  per source, `<= 240` chars/quote, `<= 1000` chars/source), distinguishing
  `quotation_unavailable` vs `no_evidence` vs `evidence`, and validating via
  `isEvidenceResponse`. Added file-only Python pilot package builder & verifier
  (`services/agent/src/polymatik_agent/evidence_pilot.py` + `test_evidence_pilot.py`),
  compatible with `evidence_cli` and `EvidenceEditor` (fails closed on pending
  rights or checksum tamper; zero DB writes).
- **`M3-02d`:** added shared `@polymatik/domain-types/learn-account` contract
  (`packages/domain-types/src/learn-account.ts`), local-only additive migration
  `db/migrations/0012_account_learn_paths.sql` (forced RLS `own_learning_path_records`,
  50-path cap, 32 KiB JSONB cap, tombstone NULL record, limited `SELECT, INSERT, UPDATE`
  grant to `polymatik_app`, preserving `0001`–`0011`), API storage & routes
  (`apps/api/src/learn-storage.ts`, `GET/PUT /v2/learn/paths/{id}` in `index.ts`/
  `worker.ts`), `@polymatik/api-client` (`learnPath`), Web BFF
  (`apps/web/src/learn-api.ts`, `learn-server.ts`,
  `apps/web/app/api/account/v2/learn/paths/[id]/route.ts`), and explicit signed-in
  mobile **Account sync** (`apps/mobile/src/learn-account.ts`,
  `discovery-session.tsx`, `learn-workspace.tsx`) with `409 learn_conflict` draft
  preservation and on-demand reload (zero background sync, zero mastery scoring,
  zero edits to concurrent web Watch-later shelf files).
- **Verification (18 Dec 2026):** Node contracts **31/31** (`evidence-postgres`
  3/3, `learn-account` 4/4, `evidence-workspace` 5/5, `learn-mobile` 2/2,
  `api-client` 8/8, `study*` 9/9), OpenAPI `--check` current, Miniflare API
  runtime **7/7**, Python `pytest` **49/49** + Ruff check/format clean, all 6
  `tsc --noEmit` projects (`domain-types`, `api-client`, `api`, `web`, `mobile`,
  root `tsconfig.json` — also resolving the 4 `evidence-postgres.test.mjs` JSDoc
  errors), ESLint `--max-warnings=0`, Prettier, and full 8-suite mobile Jest
  Expo **32/32** pass. Open owner-gated steps: provisioning restricted
  `polymatik_evidence_reader` LOGIN + `EVIDENCE_HYPERDRIVE` + human-approved
  CC-BY 4.0 pilot text for `M2-03`; applying `0012_account_learn_paths.sql` on
  Neon child → shared-dev and human curriculum review for hosted `/learn`. Docs24.

**18 December — M1-05e account Library Continue learning shelf local:** reuses
the existing account Watch later contract with explicit opening, canonical video
links, accepted-revision reorder/removal, outage/missing distinctions and
conflict/uncertain-write recovery. Identity changes clear private state. Notes,
bookmarks, browser queue and curriculum progress remain independent. No SQL,
provider, install or deployment. Checks and acceptance limits: docs24/76.
Next: rendered Library → video → notes → Library walkthrough and the existing
Learn curriculum review before separately scoping account path progress.

**17 December — Preview deployment, Hermes export & shared-dev `0010`/`0011` Neon rollout verified:**
owner authorizes executing preview deployment, mobile Hermes export, and
Neon `0010`/`0011` rollout. Deployed `polymatik-api-preview`
(`c4f5e3d1-3f1d-4154-bd17-f5825045437c`) and `polymatik-web-preview`
(`d3c90df4-f8de-43c5-bf8f-4e4bc0e36123`), passing **9/9** live preview smoke
checks (`scripts/smoke-cloudflare-preview.mjs`) plus mobile PKCE/Bearer auth
boundary checks (`422` missing mobile start/exchange params, `401` forged
Bearer). Mobile Hermes export (`expo export --platform ios --platform android`)
succeeded (`2.8MB` iOS / `2.9MB` Android). Added
`scripts/dev-study-feed-rollout.mjs` and
`tests/spikes/dev-study-feed-rollout.test.mjs` (**21/21** rollout operator
tests passing), then applied and verified `0011` on child
`br-muddy-bar-zayn69jl` (`EXPLAIN ANALYZE` `1.97ms` exec / `4.64ms` plan) and
`0010` + `0011` on shared development `br-noisy-poetry-zaka8dav` (`EXPLAIN
ANALYZE` `1.35ms` exec / `1.06ms` plan, `actual_rows: 101`, restricted login +
concurrency + fixture cleanup verified, `production_changed: false`). Docs24/70.
Open gates: flipping `FEED_RANKING_POLICY=interest-pool-v2` on preview API if
desired, live browser/Expo Go interactive Google sign-in & study/learn
walkthrough, human curriculum review before hosted `/learn`, and `CD-03b` live
provider pilot (`docs/67`).

**17 December — M3-02c web review workspace implemented locally:** Learn now has
flagged/full-path sessions, bounded existing-example checks, on-demand support,
skip/navigation, a provenance-aware summary and an explicit stale-safe merge
into practice outcomes only. Completion/confidence/reflections remain unchanged;
raw answers stay in component memory. No account schema, provider, ranking,
curriculum or hosted-gate change. Verification and limitations: docs24/75.
Next: rendered beginner loop and human curriculum acceptance before hosted Learn,
then separately scope durable account path records.

**17 December — CD-08b feature-flagged `interest-pool-v2` Worker activation & additive `0011` migration:**
owner directs proceeding to the next meaningful milestone after `M3-02m`.
Wired the evaluated `interest-pool-v2` candidate retrieval and publisher
diversity ranker behind fail-closed `FEED_RANKING_POLICY=interest-pool-v2`
(keeping `subjects-v1` as the exact active default when unset or unknown).
Added local-only additive migration `db/migrations/0011_feed_policy_v2.sql`
widening `polymatik.feed_batches.policy` CHECK constraint to
`('subjects-v1', 'interest-pool-v2')` without altering `0001`–`0010` or adding
grants. Updated `apps/api/src/feed.ts`, `feed-storage.ts`, `feed-retrieval.ts`
(acyclic import DAG), `index.ts`, and `worker.ts` so policy switches isolate
batch fingerprints (`409 feed_changed` on cross-policy cursors), parameterize
persisted `policy`, and pass `preferences.subjects` to
`postgresInterestAwareFeedCandidates` when enabled. Added 4 TDD tests in
`tests/contracts/feed-policy-flag.test.mjs`. Feed contracts **36/36**,
Miniflare actual `workerd` API runtime **7/7**, offline A/B evaluation
(`0cb313904cf21e364c23fca2e683cc90d758d16ec034e588189c1446179f0f37`,
`feed_model_calls = 0`), `api`/root `tsc`, ESLint, and Prettier pass. Remote
Neon `0011` rollout, `EXPLAIN ANALYZE`, and live flag flip remain gated on
explicit owner SQL/deploy approval. Docs24/70.

**17 December — M3-02m mobile Learn & Study workspace (Udemy / DeepLearning.AI mobile UX):**
owner requests state-of-the-art conventional mobile learning UX modeled on
Udemy and DeepLearning.AI. Added pure TS `apps/mobile/src/learn.ts` (five-step
draft editorial path `functions-to-motion`, deterministic `rateWindowSample`
micro-lab, bounded `checkMobilePractice`, reversible `updateMobileStep` &
`editMobileReflection`, transparent `computeLearningReview`, `computeNextLesson`,
and `computeCompletionSummary`) with zero new packages, lockfile edits, SQL, or
edits to concurrent web Learn files. Preserved session Learn progress/notebook
in `DiscoverySession` across tab switches, built
`apps/mobile/src/components/learn-workspace.tsx`, and mounted it in
`apps/mobile/src/app/(tabs)/learn.tsx`. Includes top course progress bar,
smart **Continue/Review** resume CTA, collapsible prerequisites & outcomes,
3-tab segmented switcher (**`Lesson`** | **`Curriculum`** |
**`Notes & Review`**), interactive Lesson 3 secant-window lab, validated HTTPS
primary readings, inline Concept Checks, reversible status/confidence/revisit
controls, 2,000-char per-lesson reflections, scoped progress/notebook resets,
and a signed-in **Watch later** queue manager (`Up`/`Down`/`Remove`/Open) inside
**Curriculum**. Mobile contracts **20/20**, mobile Jest Expo **31/31** (8
suites), `mobile`/root `tsc`, ESLint, and Prettier pass. Preview deploy, Hermes
export, human curriculum review, and physical Expo Go walkthrough remain open.
Docs24/65/72/74.

**17 December — M1-05m-c mobile private Video Study notes & Watch later queue:**
owner directs proceeding with next implementation after `M2-04m`. Added pure TS
`apps/mobile/src/study.ts` (`parseStudyTimestamp`, `formatStudyTimestamp`,
`toggleQueueId`, `moveQueueId`, `loadMobileStudyNote`, `saveMobileStudyNote`,
`loadMobileStudyQueue`, `saveMobileStudyQueue`) reusing `@polymatik/api-client`
and `@polymatik/domain-types/study` with zero new packages, lockfile edits, SQL,
or backend changes. Exposed encapsulated `loadStudyNote`, `saveStudyNote`,
`loadStudyQueue`, and `saveStudyQueue` on `session.account` in
`discovery-session.tsx` (raw Bearer tokens kept private in `tokenRef`, automatic
`401` wipe). Built `apps/mobile/src/components/video-study.tsx` and mounted it
on `/resources/[id]` exclusively for `Video` resources with 20-item Watch later
toggle, 8,000-char plain-text notes, manual timestamps, independent
**Watched**/**Practiced** marks (never auto-tracking or claiming mastery),
tombstone deletion, `409 study_limit` handling, and draft-preserving
`409 study_conflict` **Reload account copy** recovery. Study & mobile contracts
**30/30**, mobile Jest Expo **29/29** (7 suites, `49.6s`), `mobile`/root `tsc`,
ESLint, and Prettier pass. Preview deploy, Hermes export, and physical Expo Go
walkthrough remain open. Docs24/65/72/74.

**17 December — M2-04m mobile Resource Research deep-dive UI:**
owner directs proceeding with implementation after `M1-05m-b`. Added
`searchMobileEvidence` to `apps/mobile/src/account.ts` (reusing
`@polymatik/api-client` `evidence` and `@polymatik/domain-types/evidence`
`evidenceInput`/`EvidenceResponse` with zero new packages or backend changes),
exposed `session.account.searchEvidence` in `discovery-session.tsx` (keeping
Bearer tokens encapsulated in `tokenRef` with automatic `401` session wipe),
built `apps/mobile/src/components/resource-research.tsx`, and mounted it inside
`apps/mobile/src/app/resources/[id].tsx`. Supports bounded questions (POST body
only, never in URLs or local storage), in-flight **Cancel** (`AbortController`),
**Retry** after cancel or `503` unavailability, clickable validated HTTPS source
and license links with error/Retry handling, `no_evidence` /
`quotation_unavailable` states, always-visible `limitations`, and an honest
signed-out sign-in prompt. Library/evidence/catalog/auth mobile contracts
**45/45**, mobile Jest Expo **26/26** (6 suites, `43.8s`), `mobile`/root `tsc`,
ESLint, and Prettier pass. Preview deploy, Hermes export, and physical Expo Go
walkthrough remain open. Docs24/72/74.

**17 December — M1-05m-b authenticated mobile Library, Interests & For you parity:**
owner directs proceeding after `M1-01m-b`. Added pure TS `apps/mobile/src/account.ts`
(`loadMobileAccountLibrary`, `setMobileAccountSaved`, `loadMobileInterests`,
`saveMobileInterests`, `resetMobileInterests`, `loadMobileFeedPage`,
`setMobileFeedDismissed`, `interestBrowseOrder`, `formatFeedReason`) with zero
new packages. Encapsulated Bearer tokens strictly inside `DiscoverySession`
(`session.account`), keeping raw tokens out of UI components, auto-wiping
account state on sign-out or `401`, and stabilizing `rememberResources` via a
ref (fixing an infinite hydration re-fetch loop caught by Jest Expo). Wired
signed-in **`Explore all` / `For you`** toggle with transparent recommendation
reasons, `FEED_CHANGED` refresh, and persisted dismissals/Undo in
`discovery-screen.tsx`; private Account Library pagination & immediate
cross-tab save visibility in `discovery-screen.tsx` and `/resources/[id]`; and
the 14-subject (up to 5) Interests editor on Profile (`(tabs)/profile.tsx`).
Anonymous session saves stay strictly separated when signed out. Library &
mobile contracts **39/39**, mobile Jest Expo **24/24** (5 suites), `mobile`/root
`tsc`, ESLint, and Prettier pass. Preview deploy, Hermes export, and on-device
verification remain open. Docs24/72/74.

**17 December — M1-01m-b live mobile PKCE sign-in, SecureStore session & mounted Bearer API:**
owner approves Option A from `docs/74`. Installed exact SDK 58 bundled modules
(`expo-secure-store@58.0.2`, `expo-web-browser@58.0.6`, `expo-crypto@58.0.7`)
with `pnpm@10.34.2 --ignore-scripts` (all 6 mobile config/toolchain contracts
pass). Mounted `createManagedBearerVerifier` conditionally via
`hasManagedAuthConfig(env)` in `apps/api/src/worker.ts` and added the CSRF-safe
`nativeBearerMutation` rule in `apps/api/src/index.ts` (omitted `Origin` allowed
on non-GET private routes only when `Authorization: Bearer` is present, `Cookie`
is absent, and `verifyBearer` is mounted). Added stateless Web Crypto HMAC +
AES-256-GCM PKCE handoff (`apps/web/src/mobile-auth-handoff.ts` + 4 Next.js App
Router endpoints under `/api/auth/mobile/{start,complete,exchange,sign-out}` —
zero DB migrations or extra secrets, raw tokens never in deep links). Wired
`apps/mobile/src/secure-store.ts`, `apps/mobile/src/auth.ts`,
`discovery-session.tsx`, `(auth)/sign-in.tsx`, and `(tabs)/profile.tsx` with
automatic SecureStore restore, live revocation cleanup, and offline preview
fallback when `EXPO_PUBLIC_AUTH_ORIGIN` is unset. Auth contracts **32/32**,
Miniflare API runtime **7/7**, mobile config/toolchain **6/6**, mobile Jest Expo
**22/22** (4 suites), `api`/`web`/`mobile`/root `tsc`, ESLint, and Prettier
pass. Live deployed preview OAuth check and on-device Expo Go + Hermes export
remain open. Docs24/74.

**17 December — M1-01m-a mobile auth compatibility ADR & bearer-session boundary spike:**
owner directs proceeding after `UI-08 / M1-05m`. Audited `apps/api/src/worker.ts`,
`apps/api/src/index.ts`, `apps/api/src/managed-session.ts`, `packages/api-client`,
and Expo SDK 58 bundled modules (`expo-secure-store@~58.0.2`, `expo-web-browser@~58.0.6`,
`expo-crypto@~58.0.7` — all bundled in Expo Go SDK 58). Authored
`docs/74_MOBILE_AUTH_COMPATIBILITY_ADR.md` recommending opaque Neon Auth
session-token Bearer verification (immediate sign-out revocation, zero 15-min
JWT window, zero new IdP) with trusted-origin PKCE handoff (`polymatik://auth/callback`)
and a Bearer-present + Cookie-absent CSRF rule for non-GET native mutations.
Added additive, **unmounted** `createManagedBearerVerifier` in
`apps/api/src/managed-session.ts`, pure `apps/mobile/src/auth.ts`
(`resolveMobileAuthConfig`, `parseMobileAuthCallbackUrl`, `MobileTokenStore`,
`createMemoryTokenStore`, `loadMobileAccountSummary`), 4 TDD tests in
`tests/contracts/auth-mobile-boundary.test.mjs` (auto-included in `pnpm test`),
and honest catalog-mode/session-saved/appearance status card on Profile
(`apps/mobile/src/app/(tabs)/profile.tsx`). Live `worker.ts`, `index.ts` origin
checks, lockfile, and `/sign-in` remain unchanged pending explicit owner sign-off
for `M1-01m-b`. All auth contracts **29/29**, Miniflare API runtime **7/7**,
mobile Jest Expo **19/19**, `api`/`mobile`/root `tsc`, ESLint, and Prettier
pass. Docs24/74.

**17 December — UI-08 / M1-05m mobile Catalog v2, format filters, virtualized pagination & native resource detail:**
owner directs proceeding with mobile implementation. Upgraded parked `apps/mobile`
from the 4-item static `UI-02` preview to the shared Catalog v2 API contract
(`@polymatik/domain-types/catalog-v2` + `@polymatik/api-client`) with zero new
packages or lockfile changes. Added pure `apps/mobile/src/api.ts`
(`resolveMobileApiConfig`, `loadMobileCatalogPage`, `loadMobileResourceDetail`)
and `apps/mobile/src/catalog.ts` (`mobileSubjectFilters` in 15-subject owner
browse order, 7 `catalogKinds` format filters, `selectMobileResources`,
`isSafeHttpsUrl`), virtualized `FlatList` + horizontal subject/format filter
rails + `Load more resources` cursor pagination + honest unavailable/Retry states
in `discovery-screen.tsx`, bounded session resource memory in
`discovery-session.tsx`, and native stack detail route `/resources/[id]`
(`apps/mobile/src/app/resources/[id].tsx`). Preserves 4-item offline preview when
`EXPO_PUBLIC_API_ORIGIN` is unset and keeps all 5 tabs, `/sign-in`, and
`+not-found` boundaries intact. Added `moduleNameMapper` for `@babel/runtime`
in `apps/mobile/package.json`'s Jest config for pnpm isolated workspace imports.
Mobile Jest Expo **19/19** (3 suites), mobile/API/config/toolchain Node contracts
**18/18**, all repo catalog contracts **68/68**, all 7 `tsconfig.json` checks,
ESLint, Prettier, and OpenAPI check pass. On-device Expo Go iOS/Android rendered,
VoiceOver, Dynamic Type, Hermes export, and native auth (`M1-01` Expo ADR)
remain open. Concurrent `M3-02b` and `0010` edits preserved. Docs24/72.

**17 December — M3-02b learning desk implemented locally:** owner prioritizes the
Learn page. Existing source-linked path gains explicit next-step guidance,
connected outline, review reasons and a bounded reflection notebook with opt-in
browser storage, stale-write recovery and export. Default404/draft/noindex gates
remain. No account path schema, SQL, ranking/provider change or deployment.
Tests and runtime limitations: docs24/73. Next: rendered beginner-journey and
human curriculum review before hosted Learn; scope account path records after
that acceptance. Shared study0010 development rollout remains separate.

**16 December — account study retained child SQL gate closed:** owner reports
fixed child br-muddy-bar-zayn69jl, immutable0010 checksum, committed/verified,
migration_applied=false, real restricted logins/concurrency tested, fixtures
removed and source/private preservation. Shared development/deployment remain
false. Accepted receipt in docs68; file-only reconciliation/limits in docs24.
Do not rerun accepted child SQL, rollback rehearsal or previous inventory probes.
Next ticket: prepare the separate shared-development rollout review and bounded
operator/tests before requesting its distinct privileged authorization; then
browser two-tab/account-switch/sign-out and hosted acceptance. No shared apply
mode/command or new SQL authority is inferred. Earlier study blockers are history;
preserve the separate CD-04a/CD-07/CD-08a work and remaining provider gates.

**15 December — CD-04a offline human-review queue & digest-bound publication planner:**
owner selects option 1 (`CD-04a`) and requests push/deploy when done. Added
file-only review/planning layer under `services/agent/src/polymatik_agent/discovery/`:
`review.py` (`CoverApprovalRef`, `ReviewDecisionRecord`, `PublicationPlan`,
`compute_candidate_digest`, `load_review_manifest`, `build_publication_plan`,
`write_publication_plan`), `review_cli.py` (strict `--plan`-only CLI, no apply
mode), 4 TDD tests (`test_discovery_review.py`), and `docs/71`. Enforces
exact SHA-256 digest binding per candidate, explicit `resource-covers/<id>/cover-vN.webp`
cover approval (`cover_license_verified=True`), held/existing catalog identity
conflict checks (`155` canonical / `6` held), duplicate/unresolved decision
rejection, fail-closed `ready_for_apply=False` on any conflict, and deterministic
2-run `plan_sha256` digests with zero DB writes, sockets, or paid APIs. Python
170/170, Ruff lint/format, `review_cli --help` (`-W error`), and all 4 offline
Python evals (24/24 contract, 6/6 graph, 10/10 baseline, 20/20 evidence) pass.
Docs24/71.

**15 December — CD-08a interest-aware candidate retrieval and publisher diversity:**
owner selects option 1 after CD-07 baseline. Implemented additive, unmounted
`apps/api/src/feed-retrieval.ts` (`interest-pool-v2`: 60/20/20 primary/secondary/
exploration quota pool in `selectInterestAwarePool` & parameterized
`postgresInterestAwareFeedCandidates`, plus `rankFeedV2` with calibrated `-1/-1.5`
publisher diversity and explicit `subjects-v1` fallback), offline A/B + ablation
harness (`tests/evaluation/feed-ab-comparison.mjs`), and 4 TDD contract tests
(`tests/contracts/feed-retrieval-v2.test.mjs`, auto-included in `pnpm test`).
Ablation caught and fixed two early design defects (10k secondary-match starvation
and overly aggressive publisher penalty). Against unchanged `subjects-v1` on the
frozen CD-07 14-profile dataset: `pool_recall` rises `74.19% → 100%` (149),
`25.23% → 77.83%` (`3.08×` at 1k), and `2.90% → 12.35%` (`4.26×` at 10k);
`Precision@10` `+0.0571 / +0.1357`; `NDCG@10` `+0.0129 / +0.0305`; adjacent
publisher repetition `10.32%/12.70% → 0.00%`; zero regressions or leakage.
Active runtime/DB stays `subjects-v1` (preserving `0005` `CHECK (policy = 'subjects-v1')`).
Feed contracts 32/32, API/root `tsc`, ESLint and Prettier pass. Docs24/70.

**15 December — CD-07 offline growing-pool recommendation evaluation:**
owner authorizes running the recommended offline recommendation benchmark before
the next implementation milestone. Added frozen 14-profile synthetic fixture set
(`tests/evaluation/feed-growing-pool-fixtures.json`), offline benchmark harness
(`tests/evaluation/feed-growing-pool.mjs`) exercising unchanged
`postgresFeedCandidates()`, `rankFeed()` (`subjects-v1`), and `persistedFeedPage()`
across `149 / 1,000 / 10,000` synthetic catalogs, and 2 TDD contract tests
(`tests/contracts/feed-growing-pool.test.mjs`, auto-included by `pnpm test`).
Quantifies baseline pool starvation under the fixed 100-item round-robin cap
(`pool_recall_of_relevant` drops `74.19% → 25.23% → 2.90%`; starvation rises
`25.81% → 74.77% → 97.10%` while `15/15` subject coverage and all zero-leakage,
explanation, and `FEED_CHANGED` cursor invariants hold). All 28/28 feed contract
tests, root `tsc`, ESLint, and Prettier pass; `feed-baseline.mjs` and ranking
logic remain untouched. Zero API keys, SQL, or deploys. Report & evidence:
`docs/69` and `docs/24`. Preserves existing 15 December `0010` inventory work.

**15 December — inventory timeout isolation:** latest owner retry fails before
database access with NEON_CLI_TIMEOUT. Earlier committed child0010 remains.
Added read-only --check-inventory with fixed CLI/source/child step labels and
no connection-string retrieval or SQL; normal apply labels credential calls too.
Shared CLI failure classifier preserves explicit auth/cache/network signals
before a later timeout, without treating successful login output as missing auth.
Related145/145 and final focused55/55, root types/lint/format pass (docs24).
Agent diagnostic remains blocked at cli-version/NEON_CLI_NOT_CACHED. Next: owner
read-only diagnostic receipt from docs68; no migration replay or new approval.

**15 December — child0010 committed, verification recovery prepared:** owner
receipt reports verification failure after commit, with fixture cleanup and
preservation confirmed. No child reapply/rollback. Added allowlisted step/reason/
SQLSTATE diagnostics through cleanup and moved the first writer's pause to before
COMMIT, after its mutation is prepared and its actual lock acquired. Same observed
waiter/conflict gates and application deadlines. Original remote cause unknown;
the prior verifier discarded it. Study37/37, root types, repository lint pass;
format result and evidence in docs24. Next is the same already-approved child
verification retry (docs68), then separate shared rollout review. No new SQL ran.

**14 December — M1-05d child rollout operator prepared; remote proof blocked:**
new `study-rollout.mjs`/`study-verify.mjs` bind exact child/endpoint/0010 checksum,
atomic migration ledger, preservation, true restricted LOGIN, database-observed
concurrent writers, two-user/unsigned isolation and exact fixture cleanup. No
runtime/CI hook or shared apply mode. Node410/410 before final safe diagnostics,
final focused14/14, root/six workspace types, ESLint/format pass. Owner explicitly
approves retained child scope (docs68); direct attempt stops during inventory
before SQL, read-only diagnostic `NEON_CLI_NOT_CACHED`. Normal-terminal command
is in docs68. Do not repeat the accepted rollback rehearsal. Next: actual child
receipt, then separately reviewed shared-development rollout/application journey.
GitHub code checkpoint is independent; live provider pilot stays closed.

**14 December — CD-03a connection-bound HTTP acceptance closure:** owner directs
the next bounded implementation. The prior DNS-only check could not bind the
actual connection. Added a stdlib HTTPS transport pinned to validated addresses,
TLS/Host preservation, peer receipt enforcement, capped reads, whole-inspection
deadline and socket shutdown on cancellation. Tests exercise actual HTTP parsing
over fake sockets/TLS, redirects, private/changed peers, credential denial,
protocol errors and timeouts; no external traffic or live adapter enabled.
Python166/166 and all four offline evaluations pass; exact evidence in docs24/67.
Live CD-03b still requires the provider/model/cap decision in docs67.

**14 December — owner 0010 rollback receipt accepted:** child rehearsal on
br-muddy-bar-zayn69jl reports verified restricted-role SQL, fixture rollback,
source/private preservation and no migration commit/shared change. Do not rerun
this accepted gate. Restricted-login/concurrency proof and persistent child/shared
rollouts remain open and require separately reviewed scope. No agent SQL ran.
Docs24/65 supersede earlier pending owner-terminal statements below.

**8 December — CD-03a provider review packet and offline SSRF HTTP guardrails:**
owner directs proceeding with the next safe bounded step while live provider
selection and monetary caps remain unapproved. Authored `docs/67` (candidate
search provider comparison, original-source HTTP inspection policy, M3-04
specialist deferrals, and `CD-03b` owner authorization checklist) and implemented
stdlib-only `services/agent/src/polymatik_agent/discovery/http_guard.py`
(`PilotBudgetGate`, `SafeHttpInspectionPolicy`, `resolve_and_validate_host`,
`GuardedHttpInspector`) with 5 TDD tests (`test_discovery_http_guard.py`).
Enforces fail-closed live pilot authorization/monetary caps, hop-by-hop SSRF and
DNS-rebinding IP checks, 512 KiB byte cap, content-type allowlist, CAPTCHA/paywall
refusal without bypass, cookie/auth stripping, and transient `429`/permanent `403`
classification integrated with `DiscoveryGraphRunner`. Zero live network calls,
new dependencies, SQL, or credentials. Python 147/147, Ruff lint/format, offline
evals (6/6 graph, 24/24 contract, 10/10 baseline, 20/20 evidence) and Prettier
pass. Live pilot (`CD-03b`) stays strictly gated on owner sign-off of provider,
evaluator model, and hard USD cap (`docs/67`). Exact evidence: `docs/24`.

**8 December — CD-02 offline LangGraph discovery workflow and dry-run CLI:**
owner authorizes continuing from CD-01. Implemented separate bounded 10-stage
LangGraph `StateGraph` (`discovery-graph-v1`) under
`services/agent/src/polymatik_agent/discovery/` (`providers.py`, `graph.py`,
`runner.py`, `cli.py`) using injected offline doubles (`SearchAdapter`,
`InspectionAdapter`, `CorroborationAdapter`, `EvaluatorAdapter`), leaving
`graph.py` (`m0-05-v1`), `app.py`, `evidence*.py`, and all catalog/SQL files
untouched. Enforces fail-closed scope/provider validation, preflight action
capture, HTML/secret sanitization, deterministic post-evaluation gate override,
linked transient `429` retry vs non-retried permanent `403`, budget exhaustion
with honest shortfalls, cancellation/wall-clock timeout, logging-failure block,
ambient tracing suppression, and `--dry-run` CLI default. Added 10 TDD tests
(`test_discovery_graph.py`), 6-scenario offline graph eval harness
(`tests/evaluation/run_discovery_graph.py`) with 2-run repeatability, and CI
registration. Python 142/142, Ruff lint/format, offline evals (10/10 baseline,
20/20 evidence, 24/24 discovery contract, 6/6 discovery graph), CLI dry-run,
CI/workspace foundation 16/16 and Prettier pass. Zero live APIs, SQL, installs,
Git writes or deployments. Exact evidence: `docs/24` and `docs/66`. Next bounded
ticket: `CD-03` (provider/terms/budget pilot review — requires explicit owner
approval before enabling any live provider), separate from pending `0010`
normal-terminal rollback rehearsal.

**8 December — CD-00 reconciliation and CD-01 offline discovery research contract:**
owner authorizes transferring reusable Mercor capstone standards, policies and
evaluation fixtures into Polymatik AI without modifying the capstone workspace or
reimporting integrated catalogs. CD-00 read-only reconciliation confirms `HEAD`
`3c6e84c`, `155` canonical catalog identities (`149` public + `6` held covers
preserved across Run 1/2 staging and Run 3 candidates), and `0010` child rollback
still awaiting owner normal-terminal execution. CD-01 implements reconciled
`discovery-policy-v1` / `discovery-rubric-v1` standards (`docs/66`), strict Python
Pydantic models, deterministic rubric/eligibility gates, SSRF-safe canonical
identity/held-overlap guards, bounded JSONL action capture with preflight/read-back,
file-only review export, and a 24-case offline calibration/holdout evaluation harness
wired into CI. Zero external APIs, SQL, catalog reimports or deployments. Exact
checks/limits: `docs/24` and `docs/66`. Next bounded ticket: `CD-02` (offline
LangGraph discovery graph with injected provider/model doubles), separate from the
pending `0010` normal-terminal rehearsal.

**7 December — 0010 isolated rehearsal authorized:** owner approves the concrete
child-only rollback scope in docs65. Agent first attempt stops at branch inventory,
before database/DDL; no migration or fixtures start. Retain a source-defined CLI
reason in the wrapper, with credential-free regression tests. The same approved
scope needs no repeat permission. No shared apply or production authority follows
from it; real SQL acceptance remains open. Exact follow-up receipt: docs24/65.

**5 December — M1-05c private video study:** local shared/OpenAPI contracts,
revisioned notes/queue repository, authenticated API/BFF and opt-in account editor
are prepared. Browser copies require explicit review and Save; conflicts retain
drafts and deletion tombstones prevent stale resurrection. Additive 0010 and the
fixed-child rollback-only rehearsal are prepared, not run. New table grants and
temporary role membership require a separate decision under AGENTS; no apply mode,
live SQL or deployment. Docs24/65 bind checks and remaining restricted-login,
concurrency, rendered/Google and hosted gates. Do not repeat accepted 0001–0009.

**4 December — web control finish:** owner requests consistent padding, better
button design and appropriate icons across the app. Shared actions now work
outside a parent wrapper, compact controls have comfortable targets/wrapping,
and local SVGs plus the current owner-downloaded Google mark identify actions.
This is a presentation refinement of existing web journeys; native remains
parked. No auth handler/API/SQL change. Regression/build evidence and open visual
review: docs24/64. It does not accept prior curriculum or playback gates.

**4 December — discovery/video push checkpoint:** bundle the accepted catalog
operator, format discovery, browser study workspace and locally gated Learn
draft. The preview build now tests its actual isolated web artifact against a
synthetic local API before deployment. Nine bounded smoke reads verify formats,
video study SSR, unsigned denial and closed hosted Learn; terminal-page format
validation has a regression fix. No new SQL, dependency, workflow or deployment.
Results, remaining browser/editorial gates and copyable push commands: docs63.

**4 December — M3-02a first path editorial preview:** owner continues docs60 and
requests smaller clicked-resource banners. A five-step Mathematics-to-Physics
draft has shared versioned contracts, linked primary readings, original practice
checks, deterministic secant illustration, reversible states and optional browser
progress. Server-only exact preview flag enables `/learn`/navigation; public
default remains404/no curriculum publication. Only the ignored local flag changes.
Detail-art alone is capped560×280. No API/SQL/provider/ranking change. Coverage,
human-review packet, commands and acceptance: docs24/62. Human editorial review,
rendered workflow and future private account persistence are not closed by tests.

**3 December — ordered candidate rollout and learning experience plan:** owner
authorizes persistent empty 0007/0008 before 0009/publication, isolated child
before shared development. The new explicit operator passes 359 root tests,
root types, ESLint and affected formatting. Agent child attempt fails before
database access at NEON_CLI_NOT_CACHED; no committed migration/import. Owner
normal-terminal child receipt now succeeds with committed 0007/0008/0009,
95 inserted, public149, restricted login and private preservation verified,
ten aliases/three held overlaps and empty evidence. Child gate is closed; do not
repeat it or the old rollback-only probe. Owner shared-development receipt now
also succeeds on br-noisy-poetry-zaka8dav with the same plan/public149/private
preservation and restricted-login proof. Both ordered SQL gates close; no repeat.

**M1-05a — complete content-format discovery flow:** owner directs implementation
of docs60. Local selectors/search combine before public and private pagination,
with explicit For you scope, old-session compatibility, validated share/return
URLs and optional bounded public page restoration. Browser saves filter only
their resolved saved resources. Six focused and root365 tests pass; root/web
types, lint/format and final web build pass; actual API/built-web workerd26/26
pass. First compatibility failures are corrected without weakening assertions.
No DB,
classification, account-Library API or ranker change. Browser host unavailable;
rendered mobile/keyboard/themes and live signed-in walkthrough remain open.

**M1-05b — video study workspace:** local notebook and ordered Watch later use
the existing provider/catalog. Browser storage is explicit and separate from
accounts; manual timestamps and independent Watched/Practiced flags do not claim
automatic playback or mastery. Bounded validation, stale-revision refusal,
download/retry/deletion and source fallback are implemented. Tests and open
rendered gates are recorded in docs24; account schema design is in
[docs61](61_VIDEO_LEARNING_WORKSPACE.md), with no migration authority implied.

Owner additionally requests excellent UI/UX, beginner polymathic learning,
seamless videos, format filters, adaptive progression, a personal idea graph and
adaptive diagrams. The inspected, source-linked [experience plan](60_POLYMATH_LEARNING_AND_EXPERIENCE_PLAN.md)
orders coherent deliverables under M1/M2/M3: complete filter UX, video workspace,
one reviewed beginner path, explicit adaptation, then sourced graph/diagrams.
These are planned and do not close unfinished live SQL, playback or research gates.
Continue one acceptance-testable ticket at a time within those checkpoints.

**1 December — M2-01f isolated Python writer accepted by owner:** corrected
fixed-child editor rehearsal succeeds with 0007/0008, editor_verified=true,
rollback and source/private preservation confirmed. No committed migration,
shared change, real corpus or reader LOGIN proof. Actual synthetic Python writer
workflow gate closes; no repeat of unchanged accepted probes. Next is a separately
reviewed restricted-reader/retrieval and rights-cleared pilot plan, followed by
explicit persistent development rollout. Receipt/limits: docs/24/57.
Earlier pending writer SQL statements below are historical.

**1 December — editor connection correction:** owner authorized and attempted
M2-01f child probe; connection fails before editorial SQL and preservation passes.
Agent-local libpq CA input is absent; platform roots are available. Shared TLS
helper provides temporary local trusted roots when no configured/default roots
exist, preserves verify-full and explicit configuration, and cleans up. Fixed
safe reason/phase/not-started diagnostics replace the ambiguous connection output.
336 Node / 122 Python / 21 focused checks pass. Remote cause/editor SQL acceptance
remains open; retry is within the now owner-approved same child scope. Docs/24/57.

**1 December — M2-01f editorial operator prepared:** idempotent staging, complete
stored-document checks, digest/expected-pointer activation and terminal withdrawal
are implemented behind transaction/savepoint boundaries, unmounted from runtime.
Separate fixed-child Python driver rehearsal has no apply mode and no real corpus.
Root 334/334, Python 116/116 and offline 20/20 pass. New privileged rehearsal needs
separate explicit approval; automatic approval review rejected the attempted run.
No live editor SQL, shared apply, credential/config or deployment change occurred.
Reviewable scope/commands and next SQL gate: docs/57; exact checks: docs/24.

**1 December — M2-01e isolated SQL accepted by owner:** fixed-child 0007/0008
rehearsal completes every fixture phase. Restricted reader uses GIN; operator
is non-leakproof. Rollback and checked source/private preservation pass. Neither
migration is committed; no shared change or corpus import. Actual reader LOGIN/
Python-driver SQL remain unverified. Do not repeat the unchanged accepted probe.
Next: idempotent draft staging and digest-bound activation with rollback-only
integrity/conflict/withdrawal tests; shared rollout remains separate. Docs/24/56.
Earlier pending statements below are historical for this isolated SQL gate.

**1 December — M2-01e GIN correction prepared:** owner child probe confirms
rollback/preservation and isolates EVIDENCE_GIN_UNUSABLE. Additive 0008 appends
a query condition to existing RLS; adapter scopes/resets it during ranking.
0001–0007 remain unchanged; no new authority or disabled index assertion. Node
329/329, Python 104/104 and offline evidence 20/20 pass; real SQL/GIN acceptance
is pending the same rollback-only child command. Docs/04/22/24/56.

**30 November — M2-01e isolated evidence rehearsal prepared:** fixed-child, checksum-guarded
rollback-only 0007 DDL/FTS/RLS/withdrawal probes and deterministic orchestration
regressions are implemented. No database command ran. Privileged child execution
needs an explicit owner decision; no shared apply, corpus import or runtime login.
See docs/56 and docs/24. M2-01/02 remain incomplete.

**30 November — subject collection order:** owner requests a foundations-to-life
progression. Feed filters/index now follow Mathematics, Physics, Computing,
Engineering, Chemistry, Biology, Psychology, Sociology, Economics, Politics,
History, Philosophy, Metaphysics, Literature, Art. Preserve canonical persisted
arrays, fourteen account choices and cap five; Engineering is browse-only with
honest empty results. Loading shell uses the configured catalog mode, avoiding
the old three-subject flash. No migration, catalog relabeling or ranking-policy
change. Behavior: docs/48; exact checks/remaining rendered gate: docs/24.

**30 November — M2-01d preparation and account-entry correction:** owner defers
five-subject rendered testing and requests continuation, then points out hidden
sign-in entry. Implement public header Sign in / dedicated `/sign-in`, reusing
managed Google/onboarding and safe recovery. Prepare registered-but-unapplied
0007, separate NOLOGIN public-evidence reader, immutable sources/versions/passages,
FTS/GIN schema, restricted Python adapter and file-only digest plan. Driver install
is owner-confirmed. No migration/import/activation/hosting change is accepted.
Next: reviewed fixed-child transactional rehearsal and staging/activation operator;
real SQL/FTS relevance, corpus permissions and rendered/hosted gates remain open.
Scope and commands: docs/55. Full M2-01/02 are not complete.

**28 November - five subjects before evidence storage:** owner explicitly raises
subject capacity to five (not granular topics). Coordinate v2 validation and
onboarding/Profile with new 0006; preserve immutable 0001-0005, existing selections,
RLS/grants, skip/reset and the current taxonomy. Fixed-child rehearsal, separate
shared-development rollout and rendered save/reload/edit checks are required
before deployment. No live SQL or hosted activation is inferred from local tests.
Details/commands: docs/54. Persistent evidence storage from docs/53 resumes next;
no corpus import, source permission upgrade, model or hosting change is included.

**27 November — connected resource research checkpoint:** owner clarifies that
substantial work means a complete product workflow rather than more isolated
helpers. M2-01c/M2-04a connects resource questions through web/BFF/API/Python,
short-lived body-bound gateway identity, shared OpenAPI/runtime validation and
attributed source inspection with cancel/retry and account recovery. Local
package/runtime and connected workerd/HTTP verification use synthetic evidence;
real rights-cleared corpus, PostgreSQL FTS/pgvector and a Python deployment target
remain dependencies. No inferred permissions, production change or model call.
Full M2 remains incomplete. Scope/commands/rollback: docs/53; actual checks: docs/24.

**27 November — M2-01b resource evidence boundary:** owner continues implementation
and asks for copyable commands when execution is blocked. Add a protected Python
resource-scoped evidence read, server-only repository contract and read-only
catalog rights inventory. No real corpus permission is inferred from the ten
staging permission-verified labels. Gateway identity, reviewed text/labels and
Neon FTS/pgvector adapter remain unimplemented; earlier live/rendered gates remain
open. Scope/commands: docs/52; actual checks: docs/24.

**27 November — owner authorizes M2 evidence foundation:** implement the related
registry, artifact/locator integrity, citation and offline reference retrieval
slices as M2-01a. No model/provider/index deployment or live corpus import. Current
work does not accept earlier rendered/live Library or dismissal gates. Full
M2-01/02 remain incomplete until rights-cleared corpus review, human labels,
measured FTS/pgvector retrieval and generation. Scope and next sequence: docs/51;
actual checks: docs/24.

**25 November — owner authorizes a related Library journey bundle:** implement
resource-to-account Save, dedicated account Library navigation and safe detail
return links against the existing private API. Six focused checks, root 299/299,
affected types/generation/lint/format, web build, API runtime 7/7 and built web
18/18 pass. Rendered and combined live acceptance remain open. No migration/provider/ranking work.
Prior dismissal build, API 7/7 and built web 18/18 now pass; rendered/live gates
remain deferred and open. Owner continuation supersedes the earlier hold on all
new feature work, without accepting incomplete UI checks. See docs/43 and 24.

**25 November — durable account dismissals:** API/BFF/client and For you Set
aside, Undo and paginated individual restoration are prepared against existing
0005. No migration is needed. Root/affected-package types, OpenAPI, lint/format
and four focused contracts pass after correcting a test tuple type. Final web
build, built-Worker and rendered/live acceptance remain open; do not advance to
another feature or claim this milestone delivered yet. See docs/50 and docs/24.

**24 November — persisted batch API slice:** owner reports 0005 applied and
verified on shared development, rehearsal child unchanged and private data
preserved. The new Worker feed uses the private restricted Hyperdrive repository,
retains its response contract/ranking, reuses a 24h batch across verified sessions
and only reads on continuation. Changed/expired input returns refresh; unavailable
storage fails closed. No repeated SQL or approval. Durable dismiss/restore
contract/UI follows as a separate smallest ticket. Live API/hosted acceptance is
still required; this is not inferred from migration or deterministic fixtures.
Implementation/evidence/limits: docs/49 and docs/24.

**23 November — M1-04b feed storage foundation:** owner requests continuation.
Prepared additive 0005, one 24h/100-item active batch per account, private capped
dismissals/individual restore, reviewed-only loads preserving original positions,
transaction-scoped identity/serialization and restricted grants. Repository is
unmounted. No automatic schema/setup/deploy action or active endpoint/UI change.
Owner's 24 November rehearsal reports 0005 applied and verified on the isolated
child, source unchanged and private data preserved. Shared development unchanged.
Prepared a separate explicit shared-development operation, requiring the accepted
child checksum before DDL and restricted SQL/preservation checks afterward.
Owner authorized shared application by running the command; it stopped at branch
inventory with NEON_CLI_FAILED before SQL. Updated runner uses the cached pinned
CLI without npm downloads and distinguishes failure categories. Retry the same
approved operation; live shared acceptance remains open. Earlier CLI
failure cause remains unknown and does not require repeating the accepted child.
Existing search cleanup is preserved. Review/commands: docs/49; tests: docs/24.
Next: approved shared-development rollout and live verification, then private
API/BFF/UI integration and rendered cross-visit/account-isolation verification.

**23 November — web navigation simplification:** owner asks the next implementation
and why Search duplicates the existing catalog input. The next bounded UI ticket
consolidates it into Discover / Explore all, keeps device Library search scoped,
preserves old Search return links/filter state, and updates mobile web navigation.
No change to feed ranking/persistence, APIs, auth, migrations or native screens.
Current source baseline is 1a7dc96; no hosted delivery is inferred from local Git.
Decision/evidence: docs/22 and docs/24. Follow with the persisted-feed/dismissal
ticket after current rendered/development-preview acceptance, not a second
speculative search service.

**23 November — M1-04a subject-aware Discover:** owner authorizes implementation
and a master push, and requests a standard README. For you uses independently
verified account interests, bounded deterministic relevance/diversity, reasons,
stable pagination and per-visit exclusions. Explore all retains the complete
public catalog. Welcome opens For you; Profile retains editing. No migration,
provider, model call, stored batch or cross-device dismissal history is added.
This is the first testable M1-04 slice, not completion of the full feed roadmap.
See docs/48 for policy/rollback and docs/24 for checks and browser/delivery gates.
Git metadata is read-only; do not bypass it to push. Preserve docs/prompt.md.
After accepted delivery, persisted batches/dismissals require separately reviewed
schema, isolation tests and evaluation. Contextual cited questions about saved
items remain a later specialized-learning milestone.

**22 November — shared taxonomy accepted; fourteen-choice application rollout:**
owner apply succeeds on dev-auth-working with matching child checksum, unchanged
private data/protections and child, all fourteen round trips, cap/skip/reset,
two-user/unsigned isolation and retained Library. No repeat migration or grant.
Local v2 account OpenAPI/domain validators and the shared welcome/Profile form
now use the same fourteen-subject order as browse. Legacy v1 remains strict.
Descriptions, selected/3 status and two-digit row markers cover all choices.
Current-source full suite 257/257, API workerd 6/6, built web 18/18, affected
types, generation, lint/format and web build pass. Browser startup is blocked
by cached Firefox protocol mismatch and Chromium Session closed. Next is owner
rendered save/edit/reload/skip/reset/theme acceptance, checkpoint push and exact
hosted verification. No new screenshot or hosted acceptance is claimed.
Exact evidence and remaining live Google/hosted gates: docs/24. New subject
content curation and preference ranking are separate tickets.

**22 November — shared taxonomy CLI diagnosis:** owner development apply returns
`NEON_CLI_FAILED`. Underlying cause and shared application remain unverified.
Accepted child rehearsal is retained. Fixed-phase/commit-state diagnostics now
cover the initial branch inventory too; next step is the read-only owner branch
list in docs/47, followed by repair of the actual CLI failure. Keep preference
choices at seven; no speculative SQL, grants or repeated migration. Docs/24.

**21 November — optional welcome and resource usability.** Google success now
lands on `/onboarding`; confirmed selection/skip and returning-account handling
reuse private Profile preferences. Breadcrumb links, Open source, prominent
descriptions and format-specific guidance improve resource details. Browse adds
Chemistry, Art, Metaphysics, Politics, History, Literature and Economics; new
filters can be empty. Persisted choices remain seven until a separately reviewed
0004 taxonomy migration and contract rollout. No data migration ran. Scope,
dependencies and the owner’s specialized-workflow requirement: docs/46. Exact
tests and browser limits: docs/24. Ranking/mastery/AI orchestration are unchanged.

Next dependency: apply the accepted taxonomy migration to shared development,
then expand account API/OpenAPI and welcome/Profile choices together. No new
subject content import is included.

**21 November — taxonomy database preparation:** additive 0004, baseline-drift
guards, ordered checksums, SQL rollback probes and an explicit fixed-child-only
runner are prepared. Owner-run child rehearsal now passes with existing data,
Library and isolation preserved; shared development is unchanged. The explicit
`--apply-development` command requires the matching child ledger before changing
only dev-auth-working. Full plan, risks and owner-terminal command: docs/47.
Root suite 255/255 and types/lint/format pass. The seven-choice app remains intact
until shared application and subsequent contract rollout. Evidence: docs/24.

**17 November — resource counter presentation and onboarding verification.**
Owner requests removing catalog numbering from thumbnails and checking subject
onboarding/editing after skip. Remove resource-row ordinal gutters and clip the
initial art's obsolete counter footer in the shared list/detail/Library image
presentation. Reviewed source bytes/hashes, IDs and database remain unchanged.
Expanded Profile skip/resume/save/edit/reload, three-choice cap and two-account
isolation pass synthetic browser and actual built-Worker BFF checks. This does
not add a first-run wizard, granular topics or ranking. Next onboarding ticket:
make the initial optional subject-selection journey discoverable after sign-in,
reusing Profile preferences; keep topics/thinkers/intent separate. No new provider,
migration or real-account changes. Exact results/remaining gates: docs/24/44.

**Expanded hosted checkpoint accepted:** owner commit `6c977da`, CI #12, both OS
checks/deployment and all six v2 smoke checks pass. Browser traverses 11 hosted
pages/54 resources and decodes all 54 covers; seven subjects/six formats. Current
thumbnail changes are not included in that deployed artifact. Docs/24.

**16 November — owner requests expanded collection import and activation.**
Prepared reviewed-subset tooling and 54 accepted static covers; six illustrations
are held. Import 56 hidden additions separately from publication of the accepted
54 total; retain originals/private data. Legacy catalog SQL now explicitly
filters its four identities. Owner's live isolated-child rehearsal now passes:
56 new drafts, 54 public, six held, seven subjects/six formats, legacy four and
private isolation preserved. The owner's subsequent `--apply` on dev-auth-working
also passes: 0003, staging/publication, actual restricted public/legacy APIs,
expanded Library/interests isolation and private-data preservation. Local v2 is
configured; hosted preview remains v1 pending real local acceptance.
Neon preflight returns NEON_CREDENTIAL_ACCESS in this agent session. Docs/45
provides the normal-terminal apply/verify/activation sequence; docs/24 separates
local tests from live acceptance. Compatibility code must deploy before shared
database publication; v2 preview configuration stays inactive until verification.

**Compatibility prerequisite accepted:** owner-pushed `3e97973`, CI #11, both full
OS checks jobs and six development-preview smoke checks pass. Exact deployed
versions are in docs/24. `--apply` is now accepted. Next is local acceptance and
the separate preview v2 activation push. Real local HTTP/BFF, 54 cover decodes,
Book/Video details, device save round trip and responsive appearances now pass.
Owner's added theme-flash fix runs saved appearance before hydration; unit/runtime,
types/lint/build checks pass. Prepared the v2 flag from the matching receipt.
Agent isolated packaging is blocked by ancestor ACL; checked CI packaging and
exact hosted delivery remain gates. Do not repeat
the accepted rehearsal or treat this v1 deployment as expanded acceptance.

**16 November — preview #10 smoke recovery before cover QA.** Both complete CI
OS jobs pass after the CSV fix. Deployment succeeds, but resource-detail smoke
fails on a real HTTP 200 unavailable screen. Prepared web-to-API service binding
and stronger home/detail content checks; local verification is in docs/24.
Do not claim hosted recovery before the new commit deploys and passes smoke and
rendered acceptance. No migrations/imports or expanded catalog activation.

**15 November — CI #9 recovery precedes the next catalog ticket.** Both CI OS
jobs fail three staging tests because Git normalized the checksummed review CSV
to LF. The local original is intact. A byte-preserving attribute and regression
are prepared; local full tests pass 225/225. Owner must stage the original CSV
explicitly, commit/push the fix and verify the new CI run. No checksum edits,
app changes, imports or deployment. Evidence and exact prerequisite: docs/24.

**15 November — Ticket 4b: expanded private Library and interests implemented.**
Additive v2 contracts/API/BFF/clients and opt-in Profile UI support five-entry
account pages, unavailable saved references, explicit reviewed browser-copy
batches and seven subjects with a three-choice cap. v1 shapes/configuration and
private/device data are preserved. Deterministic checks and configured built
Worker tests pass; Firefox verifies synthetic pagination/copy/reload/interests/
account changes. Owner's normal-terminal web build, API 6/6, web 17/17 and API
packaging dry run (239.52 KiB / 49.76 KiB gzip) now pass, closing those local
gates despite the agent sandbox ACL. Expanded live SQL and hosted acceptance
remain open. Commands/evidence/rollback: docs/45 and 24. No migration/import, asset
delivery, provider/config change, push or deployment. Next smallest ticket is 5,
individual cover QA; live writes/publication remain separately authorized.

**14 November — Ticket 4a: public web and device Library implemented.**
Explicit server v2 mode, bounded same-origin catalog reads, five-entry pages,
seven subjects, accurate formats/details and independent device-save resolution
replace finite preview gates only for the expanded client. Existing v1/account
contracts, saved IDs, preview configuration and publication state are preserved.
Agent web/config/account checks pass 57/57 and built Miniflare/workerd checks pass 16/16;
the owner's standard Wrangler run also passes 16/16 (20,584 ms), closing the
ordinary-runtime gate despite the agent's earlier sandbox ACL failure. Chrome verifies
pagination/save/reload, seven subjects, search/themes, 320/360/768/1440px layout,
image failure and basic keyboard focus with synthetic data. Remaining accessibility/
live-data gates and exact commands are in docs/24 and 45. Next is 4b:
account Library and seven-subject interests, before any publication. No import,
asset delivery, migration, deployment or master push in this slice.

**14 November — Ticket 3 verification passes; next is Ticket 4 web integration.**
Owner's real restricted-login read-only API/SQL probe passes on the accepted
isolated child, default Wrangler runtime passes 5/5, and API packaging dry run
passes (227.35 KiB / 47.72 KiB gzip). No deployment. Retain expanded-data/cover
review and rendered/hosted gates. Next migrate web pagination/domain and saved-ID
handling with an explicit catalog API mode: only the isolated branch has 0003,
and the current preview connection must not be silently repointed or given a
fallback. Preserve browser storage, account privacy and old wire compatibility.
No repeat migration or verification command is needed for this accepted slice.

**14 November — Ticket 2 isolated rehearsal passes; Ticket 3 versioned API.**
Owner output confirms 0003 on dev-catalog-expansion / br-muddy-bar-zayn69jl,
endpoint ep-muddy-brook-za10nkn1: schema rollback probes, restricted login,
two-user/unsigned isolation and original/private/source preservation all pass.
No imports/assets/deployment. Implement the next API slice as /v2/resources with
strict five-item keyset pages, filters, canonical alias detail and approved cover
projection; preserve old /v1 and Library contracts until Ticket 4 migrates clients.
OpenAPI/generated client evolve together. The later owner verification above
passes the read-only API/SQL and normal Wrangler runtime/packaging gates.
No new DB writes, configuration repoint, push or deployment authorized here.

**14 November — isolated catalog rehearsal authorized; owner run pending.**
The named `dev-catalog-expansion` data clone, child-only 0003 and rollback/real
restricted-login probes are approved. The explicit command in docs/45 is ready;
agent CLI access fails with EPERM at the Neon login directory. No remote branch
or SQL change ran. Finish this live Ticket 2 gate before Ticket 3 API/pagination.
Do not repoint the preview connection, import/publish resources, upload covers,
push or deploy during this rehearsal. Source/private preservation remains to be
proved by the actual command, not inferred from local mocked tests.

**14 November — catalog integration Ticket 2 prepared; live DB gate OPEN.**
Owner ran Ticket 1's dry run and requested the next implementation. Additive 0003
and an ordered checksummed registry now prepare seven subjects/six kinds, hidden
defaults, secondary subjects, private provenance, aliases and approved cover
selection. Existing interest selection cap stays three. Legacy setup helpers
share checksum loading but never auto-apply 0003. A source-file-only plan command
and rollback SQL rehearsal are provided; no SQL/provider/asset/deployment change
ran. Mock/structural checks are not real PostgreSQL/RLS acceptance. Next gate:
approve and verify an isolated development endpoint, execute the reviewed schema
rehearsal and restricted-login probes. API/client pagination remains Ticket 3.
Details, command, alternatives and rollback: docs/45; actual checks: docs/24.

**14 November — catalog integration Ticket 1: validated editorial staging.**
Owner reviewed Ticket 0 and authorized implementation. Scope is the portable
validator and deterministic zero-write proposal only: preserve four historical
resources, stage 56 drafts, retain aliases/provenance/secondary subjects and keep
all art pending review. Tests: tests/spikes/catalog-staging.test.mjs, included by
the existing root test glob. Commands, boundaries and next dependencies: docs/45.
No application/API/schema change, database write, asset delivery, push or deploy.
Next is preparing additive migration 0003, not editing applied 0001/0002. API
compatibility, interests and both Libraries must evolve together later. UI-06/07
rendered checks and the interrupted dependency-repair acceptance remain open.

**14 November — current ticket UI-07 / M1-02a: optional subject onboarding.**
Owner explicitly defers UI-06 rendered acceptance and requests the next stage.
Implement only account subject choices with skip/edit/reset, strict shared
taxonomy/contract, private persistence and an accessible Profile form. Owner
separately approved and applied migration 0002 and limited new-table privileges;
the live restricted-login interests/isolation probe passes on 14 November. No ranking,
mastery, thinkers/works/intent or mobile implementation. UI-06 and hosted checks
remain open; do not mark either ticket complete. Scope and setup: docs/44.
Owner requests the GitHub push after this milestone; current terminal checks and
the explicitly deferred rendered/hosted checks retain their separate statuses.

**13 November — preceding ticket UI-06: private account Library and Profile panel.**
Owner requests continued web/backend implementation and client quality, with
docs/prompt.md's cross-subject learning, adaptation, evidence-based progress and
specialist/human-review goals retained. Smallest next slice: authenticated
Library list/save/remove, same-origin BFF and an explicit browser-copy panel.
Saving is interest, not mastery. Device Save/Library remain local. Account
isolation, empty/loading/retry/expired states, scope/origin/body validation and
idempotence are tested. The owner applied the development-only DELETE grant and
passed the actual restricted-login save/read/remove and isolation probe on
13 November. Rendered/browser acceptance remains open.
Source scope/setup/rollback: docs/43. Mobile remains parked. Subsequent tickets:
interest onboarding, reviewed catalog expansion and deterministic ranking, then
grounded learning events/progress. No recommendation or mastery score is invented.

**Hosted baseline:** run #7 succeeds for b0dc950 on Windows/Linux and preview
deployment/smoke. This is the previous source, not UI-06 acceptance. Local UI-06
Library contracts 10/10 and Worker checks 20/20 pass; aggregate root tests are
147/148 due to the unchanged installed Expo terminal-color link. Do not alter
generated links or omit that CI test. No new push/deployment has run.

**12 November corrected deployment scope:** no Vercel project is connected to
Polymatik. Owner explicitly authorizes master-push deployment to the Cloudflare
development preview; production audit is for later production promotion.
GitHub deploy-preview depends on existing checks and uses only preview configs,
stable repository secrets and bounded post-deploy smoke checks. Next: configure
the two GitHub secrets, commit/push and verify delivery. Local .codex/.agents/.aws
remain ignored; no deployment has run (docs/42).

**12 November preview preparation:** owner reports the real Hyperdrive ID; live
configuration readback is pending. Separate web/API preview configs and a
build-only packaging command now pin the intended account, development database
binding and exact HTTPS origins. Local configuration/build artifacts remain
separate. Hosted auth secret, Neon trusted origins, publication gate and hosted
smoke/CPU proof remain open; no app deployment or Git write ran. See docs/42.

**12 November packaging result:** owner confirms build:preview:check completes
both dry runs. TLS readback shows require; other target/cache fields are not in
the shared excerpt. Local private cookie-secret preparation now preserves an
existing file and prints no value; eight config/secret tests pass. Next owner
action is the exact preview trusted origin on dev-auth-working; secret upload
is reserved for the reviewed deployment, followed by live acceptance (docs/42).

**11 November owner continuation — UI-05 + Cloudflare Free preview:** owner
confirms the requested SQL-backed web functional checks all work and selects
Cloudflare Free. Continue web/backend first, mobile parked. UI-05 separates
Clear filters from restoring set-aside items, preserves view context and adds
explicit recovery controls. Focused 31/31, built Miniflare web 14/14, types/lint
and build pass; new rendered control review is open. Next release preparation is
docs/42: actual account/binding identity, hosted auth origins and free-tier CPU
proof before a development preview. No Git push, provision or deployment ran;
production audit and candidate/artifact/workflow gates remain open.

**11 November SQL checkpoint:** the owner executed the reviewed restricted-role
setup. Migration checksum, actual polymatik_app login, catalog 4/4 and two-user
RLS isolation/unsigned denial pass (docs/41). The ROLE_BYPASSES_RLS setup blocker
is resolved. Owner also confirms the restarted postgres-mode Worker returns the
four resources with HTTP 200, matched by request ID in curl and Worker logs.
Agent DB/Worker follow-up is sandbox-blocked. Next: web Discover/details and
existing save/theme rendered checks before the next ticket. No production change
or deployed Hyperdrive pooling/caching proof is implied.

**10 November continuation:** owner authorizes the M0-06 development product
schema/catalog slice followed by UI quality/UX refinement. Migration, private
isolation probe, Hyperdrive adapter and guarded local launcher are prepared;
agent checks pass, owner live PostgreSQL proof is pending (docs/41). Discover and
Profile polish is implemented against the existing API shape; rendered review is
open (docs/32). These do not mark M0-06 or the rendered UI gates complete. Next
action is the owner setup/probe, then PostgreSQL-backed HTTP and UI review.

**10 November managed-auth checkpoint:** owner confirms Google sign-in on
dev-auth-working. UI-04 now includes independent managed-session verification
at the API and the same-origin `/api/account/me` read. Agent configured workerd
test passes with mocked Neon (two identities and revocation); owner now confirms
live signed-in access and denial in an unsigned browser. Explicit old-session
revocation and persisted name checks remain open. Mobile remains parked. Next,
resume M0-06 on the chosen Neon development path: product schema/migration and
catalog fixtures before interest/feed persistence. No production migration is
authorized by this checkpoint. Older dated status below is historical.

**27 October owner continuation:** current smallest ticket is **UI-04 web
Profile + Better Auth/Google boundary** (docs/39), using Workers → Hyperdrive →
Neon PostgreSQL, with pgvector retained for the later retrieval ticket. Mobile
stays parked. UI-03's rendered verification debt remains open;
this continuation does not mark that gate passed. No Docker database setup is
required for the selected Neon development path. Live auth still requires a
reviewed development schema and private provider configuration.

Owner's scoped offline dependency repair, four web configuration checks,
13 auth tests and complete five-stage web build pass on 27 October. Agent
test-managed workerd contracts pass **4 API + 13 web**, including Profile SSR
and unconfigured-account boundaries. The React link blocker is resolved; do not
repeat installs. Owner standard Wrangler API **4/4**, web **13/13** and API
packaging dry run now pass. Rendered Profile checks and live Neon/Google
acceptance remain open. The managed API helper's unused auth
branch emits browser-externalization warnings, so this is not PostgreSQL auth
runtime proof. See docs/39 for the current setup and docs/24 for evidence limits.

Web Discover UI first, then mobile (23 October 2026). See the accepted owner
reprioritization in docs/22 and acceptance scope in docs/36. M0-06 is deferred
at the Docker engine prerequisite; M0 remains incomplete. UI-01 requires source
provenance, filter/save failure tests, responsive themes and browser evidence.
No live catalog, account or recommendation service is implied.

On 25 October the owner selected resource details and asked to finish a meaningful
web checkpoint including backend before focusing on mobile. Current ticket is
**UI-03 web resource details + read-only preview catalog API** (docs/38). Mobile
resource work is parked; database/authenticated persistence remains separate.

Current follow-up connects Discover to `/v1/resources` using the existing typed
client. API membership/order controls the collection; empty and unavailable are
distinct, and the browser Library remains local during outages. Source checks
and supplemental Worker checks pass; owner standard rerun and rendered checks
for this changed source remain open. Evidence policy: `docs/evidence/README.md`.

Navigation follow-up preserves each collection's subject/search context in tab
session storage, so detail return and reload can restore the user's place.
Bounded validation and blocked-storage fallback are covered by contracts;
rendered round-trip acceptance remains part of UI-03's open browser gate.
Loading reliability follow-up bounds decoded web API bodies at 64 KiB, with
abort/oversize cancellation and actual Worker gzip-body checks. Minimal local
compression diagnosis isolates buffering below application code; docs/38.
The explicit test-managed Miniflare mode now passes API 3/3 and web 11/11 with
no skips. Default Wrangler packaging/startup and rendered browser checks stay
distinct; no runtime assertions were removed or loosened.

Recovery follow-up after b823e72 keeps app navigation/appearance in resource
loading, error, unavailable and 404 screens. Final scoped checks and supplemental
built-Worker checks pass; the owner also reports the updated standard web suite
11/11 passing, no skips. Rendered UI and local compressed loading remain open.
See `docs/evidence/ui-03-recovery/` and docs/38 before treating the earlier owner
11/11 as evidence for newer changes.

| Client ticket | Status / next verification |
|---|---|
| UI-03 web resource details + catalog API | Catalog/details, filter context and bounded reads implemented. Direct managed runtime: API 3/3 and web 11/11, no skips; 25 web units, three config contracts, build/lint/all types pass. Browser acceptance, fresh default Wrangler packaging/startup and prior mobile dependency-link issue remain open. Mobile stays parked; docs/38. |
| UI-01 web Discover | Owner confirms navigation, sun/moon appearance and Library saves surviving reload. Save retry preserves intent (8 discovery contracts pass). Focus-target/search semantics and all 9 dev HTTP contracts pass on 25 October. Root/web types pass. Responsive, keyboard, screenshot and screen-reader checks remain open; docs/36. |
| UI-02 Expo Discover | Owner's cached frozen install, terminal regression and SDK 58 iOS/Android export pass; owner confirms iPhone startup/navigation/Library/appearance on 25 October. Earlier agent SDK 58 native tests: 15 pass. No further install needed. Android runtime, VoiceOver, larger-text and visual evidence remain open; docs/37. Next: finish UI-01 web persistence/retry and visual checks. |

## Milestone M0 — Prove the stack (Week 1–2 indicative)

Current client slice: UI-03 (docs/38) is in progress under the owner's explicit
web/backend priority. Its gate does not claim completion of M0 database/auth work.

**23 October 2026:** M0-01's local gate passed. M0-02's local development
gate passed: maintained Worker contracts/build, packaging dry run and
owner-confirmed counter interaction. Deployment compatibility, extended browser
checks and remote CI remain unverified. Owner authorizes **M0-03** next and has
an iPhone with Expo Go. Shared tokens/mobile scaffold and corrected dependencies are installed. Lint,
full typechecks, 26 Node tests and seven native Router tests pass on Node
24.22.1. Owner-run iOS/Android Hermes exports passed; generated files and source
hashes are verified. The owner confirms the requested iPhone checks, passing
M0-03's local gate. **M0-04 source checks pass:** genuine type generation, lint,
full typechecks and 38 root tests. Two owner-run native Worker tests and the
source-matched packaging dry run now pass, completing M0-04's local gate.
**M0-05's local gate passed:** 27 Python tests, 10 structural offline cases,
static/lock checks and real loopback smoke. The owner defers **M0-06** and prioritizes **UI-01 web Discover**, then mobile. Milestone M0
is incomplete; see the evidence ledger and docs/33.

| Ticket | Action | Evidence / acceptance | Dependencies |
|---|---|---|---|
| **M0-01** | Inspect environment; create monorepo skeleton, `AGENTS.md`, docs, CI baseline, `.gitignore`, pnpm/uv scaffolds. | `pnpm lint/typecheck/test` and `uv run pytest` skeleton pass; capture versions and output; no secrets. | none |
| M0-02 | Scaffold Next.js on Cloudflare; vinext vs OpenNext compatibility spike. | Real Worker preview/deploy with route, auth placeholder, SSR and streaming proof; ADR chooses path. | M0-01 |
| M0-03 | Scaffold Expo app, Expo Router, Android/iOS launch path on real device or simulator, common tokens. | Native startup, auth route navigation; iOS testing plan if device not accessible. | M0-01 |
| M0-04 | Cloudflare product Worker API + versioned OpenAPI + generated client shared by both UIs. | `/v1/health`, 401/403/422 fixtures; client contract test. | M0-02/03 |
| M0-05 | Python FastAPI + LangGraph tiny deterministic graph + LangSmith opt-in trace. | Test-only mock LLM; real trace when keys authorized; failures don't require key in CI. | M0-01 |
| M0-06 | Local PG+pgvector, migrations, typed seed data, user isolation fixtures. | migrations repeatable, test 2 users, unauthorized private query denied. | M0-04/05 |
| **GATE M0** | Authenticated or simulated local-only end-to-end call from web/Expo → API → agent; two run modes: no keys CI vs authorized staging. | Recorded commands, screenshot, trace ID, security tests; documented provider/runtime choices. | all M0 |

## Milestone M1 — Discovery-first product (Weeks 3–5 indicative)
| Ticket | Action | Evidence / acceptance | Dependencies |
|---|---|---|---|
| M1-01 | Select and implement identity provider after compatibility ADR; verified auth on web/Expo/API/Python. | session lifecycle; unauthorized/cross-user tests. | M0 |
| M1-02 | Taxonomy and interest/thinker/work onboarding with edit/delete. | profile persisted and synced, skips supported, accessible forms. | M1-01 |
| M1-03 | Curated seed catalog with source rights/metadata and quality flags. | >=30 carefully checked seed records or enough to test recommendations; no fake source IDs. | M0-06 |
| M1-04 | Deterministic candidate ranking, diversity, persisted feed batches, cursor API. | seeded relevance fixtures, no duplicates, cold start, dismiss exclusion, cost measurements. | M1-02/03 |
| M1-05 | Premium responsive Next.js feed and Expo virtualized feed with save/dismiss/why. | real device/screen reader + visual snapshots; no agent on scroll. | M1-04 |
| **GATE M1** | User chooses interest → consumes eligible content → saves/dismisses → revisits on both clients. | Golden E2E, authz, p95 first benchmark, UX review. | all M1 |

## Milestone M2 — Grounded AI research (Weeks 6–8)
| Ticket | Action | Evidence / acceptance |
|---|---|---|
| M2-01 | Licensed corpus source registry, normalization/chunking, pgvector + FTS. | retrieval fixtures, source ID/locator integrity. |
| M2-02 | Hybrid retrieval and evidence-bound generator with no-answer behavior. | Recall@5 + citation support labels; failure examples. |
| M2-03 | LangGraph read-only tool registry, budgets, checkpoint, trace spans, streaming/cancellation. | prompt injection denial, bounded tool calls, resumption and traces. |
| M2-04 | Resource → research deep-dive UI on web and Expo. | clickable validated source citations, cancellation/retry states. |
| **GATE M2** | Saved item → cited research → follow-up; no source hallucination or tenant leak. | annotated eval baseline, end-to-end pass. |

## Milestone M3 — Memory, learning and interests (Weeks 9–11)
| Ticket | Action | Evidence / acceptance |
|---|---|---|
| M3-01 | Explicit/inferred memory schema, approval/correction/delete, profile-aware agent context. | cross-user negative tests, corrected memory honored, revocation. |
| M3-02 | One deterministically graded learning assessment and record. | saving a post does not increment mastery; answer explained. |
| M3-03 | Track recommendation feedback and regenerate feed based on consented preferences. | labeled comparison with static baseline, no repeated dismissed items. |
| M3-04 | External connector feasibility spike X API/YouTube policy, quotas and pricing. | formal ADR; no silent scraping. |
| **GATE M3** | User returns to better-informed feed and agent remembers approved context, can delete it. | quality+privacy+cost evidence. |

## Milestone M4 — X bookmark import (P1 after feasibility)
M4-01 OAuth PKCE read-only connection and consent; M4-02 async sync+dedupe+token protection; M4-03 interest extraction+confirmation UI; M4-04 delete/disconnect/purge; M4 gate: real authorized user sync and private deletion tests, provider budget and rights review. If X API access unavailable, use manually added interests and compliant opt-in import; keep interface optional.

## Milestone M5 — Systems Explorer (P1)
M5-01 pin/review Anatomy skill and build curated token-bucket figure; M5-02 pure model with invariant tests; M5-03 reviewed manifest/asset build pipeline; M5-04 accessible web viewer+Expo fallback; M5-05 schema-allowlisted agent interactions. Gate: deterministic simulation, visual regression, source accuracy, performance/accessibility and manual scene review.

## Milestone M6 — Beta, commercial signal and collaboration (P1/P2)
M6-01 security/threat/model reviews and restore drill; M6-02 staged load tests and alerts; M6-03 usability and A/B baseline vs existing learning workflow; M6-04 privacy and content policy audit; M6-05 creator/sharing experiment only after demand. Gate: beta quality score, operating cost, retention and independent learning signals. Defer payments and realtime collaboration until explicit demand.

## Ticket template (copy per change)
```markdown
### TICKET: <id> — <title>
**Preconditions:** <passed gates>
**Scope:** <smallest deliverable>  **Out of scope:** <explicit>
**Requirements:** FR-/NFR-/INV- IDs
**Tests written first:** <paths and expected failures>
**Implementation:** <paths/boundaries>
**Acceptance:** <observable, reproducible checks>
**Security/privacy:** <negative scenarios>
**Metrics:** <latency/cost/eval expected evidence>
**Rollback:** <feature flag/migration/reversion>
**Actual results:** <record during work; not prefilled>
```

## Learning-through-building track
M0 cloud-native runtime and contracts; M1 recommendation system and product instrumentation; M2 agent harness, retrieval, tracing and evaluation; M3 memory and adaptive feedback; M4 API connector and OAuth; M5 deterministic simulations and visualization; M6 distributed reliability/cost. Maintain engineering notes and tradeoff explanations for portfolio.


### M1-03d — Candidate collection and video experience (1 December 2026)

Owner steers next work to catalog/catalog_candidates.json and video UX. Local v2 contracts, file-only plan, rollback-only SQL rehearsal preparation, cover-free/Poem layouts, source-preserving video flow and balanced bounded candidate selection are implemented. [Scope, commands and acceptance](58_CANDIDATE_CATALOG_AND_VIDEO.md). No real SQL/publication ran. Root 344/344, focused 43/43, managed API 7/7; final built-web, lint/types and packaging results are in docs/24.

**2 December follow-up:** owner approves the fixed-child rollback-only catalog
rehearsal. Agent execution fails; the read-only CLI probe reports
NEON_CLI_NOT_CACHED. Owner normal-terminal run now passes: 95 entries/ten aliases,
149 temporary public resources, three held overlaps preserved, rollback verified
and source unchanged; no committed migration/import. Restricted login remains
unverified. Do not repeat the accepted probe. Persistent ordering/publication
remains separately reviewed in docs59.

### M1-03e — Ten-item content pages (2 December 2026)

Owner requests ten items per page. Local Explore all, For you and account Library
now use ten by default, retaining smaller explicit catalog/Library requests,
short final pages, independent identity checks and existing cursor navigation.
The five-subject cap remains. Shared contracts/OpenAPI/client and SQL validation
are updated together. Root 349/349, built API/web 26/26, affected types, ESLint and
web build pass. No DB migration or deployment; rendered acceptance remains open.
Evidence and final supplementary-check limitation: docs24/58.

Both ordered development rollouts in
[docs59](59_CATALOG_DEVELOPMENT_ROLLOUT_REVIEW.md) are now owner-verified;
do not repeat them. The permanent operator is locally prepared/tested and
owner-verified through actual restricted logins on both targets;
the old rollback-only child catalog rehearsal is accepted;
restricted product-login verification is accepted on both development targets.
Reader LOGIN/pilot and rendered/hosted gates remain open.
