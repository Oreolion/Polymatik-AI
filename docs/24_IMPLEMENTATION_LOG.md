# 24 — Implementation Status and Evidence Ledger

### 2026-12-29 — `0015` + `0016` + Catalog Batch 04 Neon Rollout, `/sign-in` Google OAuth `422` Fix & Live Preview Deploy

Owner authorized executing the guarded Neon child → shared-dev rollout
(`0015` shelves + `0016` `Science Fiction` + 14 Batch 04 resources), preview
API/Web deploy, `/sign-in` Google OAuth failure diagnosis/fix, and Neon agent
skills + MCP server installation against HEAD `d83ea20` (`master`).

Implemented & fixed:
- **`/sign-in` Google OAuth `422` fix (`apps/web/src/managed-auth-request.ts`, `tests/contracts/auth-managed.test.mjs`):**
  - Reproduced live in headless Chrome against `polymatik-web-preview`: `/sign-in`
    posted `errorCallbackURL: "/sign-in?authError=1"` to `/api/auth/sign-in/social`
    and received `HTTP 422` (causing `@neon/auth/next` to throw into
    `beginGoogleSignIn`'s catch block with `"Google sign-in could not be reached. Please try again."`),
    while `/profile` (`errorCallbackURL: "/profile?authError=1"`) returned `200 OK`.
  - Updated `prepareManagedAuthRequest` to allow both exact same-origin error
    paths (`'/profile?authError=1'` and `'/sign-in?authError=1'`), defaulting to
    `'/profile?authError=1'` when omitted and rejecting all other URLs with `422`.
  - Added regression assertions in `tests/contracts/auth-managed.test.mjs`.
- **Rollout operator alignment (`scripts/catalog-batch04-rollout.mjs`):**
  - Aligned `resolveBranchUris` with `dev-privacy-rollout.mjs` (`connection-string`
    `--endpoint-type read_write --no-pooled --ssl verify-full` validated via
    `activationConnection(raw, targetName, role)`), updated
    `verifyRestrictedCatalogBatch04` to paginate with real opaque cursors via
    `catalogQuery`, and updated the pre/post state guard to assert byte-for-byte
    immutability on all non-catalog tables while enforcing exact `+inserted` row
    counts (and unchanged digest on retry) for `content_items`,
    `catalog_editorial`, and `resource_covers`.
- **Neon agent tooling (`skills-lock.json`, gitignored `.agents/skills/`, local `~/.gemini/config/mcp_config.json`):**
  - Installed Neon MCP server globally for Antigravity with OAuth (`https://mcp.neon.tech/mcp`,
    no API key minted/stored on disk).
  - Installed and updated project Neon skills (`neon`, `neon-auth`, `neon-postgres`)
    into gitignored `.agents/skills/` and refreshed `skills-lock.json` to v2
    (`commit: 7fe7e4b6a1f8782c4c7f479f26c61bba45707fbb`).

Agent-run macOS execution & live verification (29 December 2026, Node `v24.16.0`):
- **Neon child rollout (`node scripts/catalog-batch04-rollout.mjs --apply-child`):**
  `br-muddy-bar-zayn69jl`, `commit_state: "committed"`,
  `applied_migrations: ["0015", "0016"]`, `inserted: 14`, `verified_existing: 0`,
  `plan_sha256: "07b2dfea8d550de5cc058d13fa33f75577ddf73ebb9b6c6da2513bcfb442be44"`,
  `restricted_login_verified: true`, `scifi_items_visible: 2`,
  `batch_items_verified: 14`, `held_entries_denied: 6`,
  `public_catalog_count: 163`, `production_changed: false`.
- **Neon shared development rollout (`node scripts/catalog-batch04-rollout.mjs --apply-development`):**
  `br-noisy-poetry-zaka8dav` (after re-verifying child `br-muddy-bar-zayn69jl`),
  `commit_state: "committed"`, `applied_migrations: ["0015", "0016"]`,
  `inserted: 14`, `verified_existing: 0`, `restricted_login_verified: true`,
  `scifi_items_visible: 2`, `batch_items_verified: 14`,
  `held_entries_denied: 6`, `public_catalog_count: 163`,
  `production_changed: false`.
- **Preview artifact packaging & checkpoint smoke (`scripts/cloudflare-preview.mjs` + `tests/integration/preview-checkpoint.test.mjs`):**
  `polymatik-api-preview` (`391.84 KiB / 77.18 KiB gzip`),
  `polymatik-web-preview` (`1651.01 KiB / 471.21 KiB gzip`, `172` assets),
  real `workerd` checkpoint smoke **1/1 passed**.
- **Live Cloudflare preview deploy:**
  - `polymatik-api-preview` (`https://polymatik-api-preview.remyoreo11.workers.dev`):
    Version ID `785451c3-241c-45a4-b336-8d84680ecf74` (`7 ms` startup).
  - `polymatik-web-preview` (`https://polymatik-web-preview.remyoreo11.workers.dev`):
    Version ID `20d8cb18-fb73-41cb-bbd4-6e223a13c92a` (`20 ms` startup, `21`
    new/modified static assets uploaded including all 14 Batch 04 WebP covers).
- **Live preview smoke (`node scripts/smoke-cloudflare-preview.mjs` + live probes):**
  - Official smoke: **9/9 passed** (`api-health`, `api-catalog`, `web-home` with
    all 16 subjects including `Science Fiction`, `web-detail`, `api-unsigned`,
    `web-unsigned`, `web-learn-preview`, `api-videos`, `web-video-detail`).
  - Live probes: `POST /api/auth/sign-in/social` with
    `errorCallbackURL: "/sign-in?authError=1"` → **`200`**; evil redirect →
    **`422`**; `GET /v2/resources?subject=Science%20Fiction&limit=10` → `2`
    items with WebP covers; Batch 04 covers → **`200 image/webp`**;
    `/resource/scifi-frankenstein` → **`200`**; unsigned `/v2/shelves` and
    `/api/account/v2/shelves` → **`401`**.

Environment status:
- **Neon Child (`br-muddy-bar-zayn69jl`) & Shared Dev (`br-noisy-poetry-zaka8dav`):**
  committed at `0016` with `163` public catalog items (`6` held denied).
- **Preview (`polymatik-api-preview` + `polymatik-web-preview`):** live & smoke-verified.
- **Production (`main`):** untouched.

### 2026-12-28 — Catalog Batch 04 (14 Illustrated Resources + `Science Fiction` Category + `0016` SQL + Guarded Rollout Operator + Standard `README.md`)

Owner approved staging a fresh catalog batch via the `CD-01`/`CD-04a` workflow
with mixed non-repetitive source/museum and bespoke thumbnails, adding the
**`Science Fiction`** category, building the guarded Neon child → shared-dev
rollout operator, and updating `README.md` to standard README format against
HEAD `0b95ba7` (`master`).

Implemented:
- **`Science Fiction` category (16th catalog subject):**
  - Added `'Science Fiction'` to `catalogSubjects` and `subjectBrowseOrder` in
    `packages/domain-types/src/catalog-v2.ts`, updated `packages/domain-types/openapi/v1.json`
    and regenerated `packages/domain-types/src/api.generated.ts` via `pnpm generate:api`,
    and added `"Science Fiction"` to `services/agent/src/polymatik_agent/discovery/models.py`
    and `cli.py`. Kept `persistedSubjects` (`14` account interest choices)
    unchanged.
  - Added additive local-only migration `db/migrations/0016_catalog_science_fiction.sql`
    (SHA-256 `fab43d9367e171d7025017090eea3d3fb83bd94c8af91cbd4f5eb5f1c0924869`)
    validating baseline `catalog_topic_v9` / `catalog_secondary_v4` constraints
    before widening them to `catalog_topic_v16` / `catalog_secondary_v16`
    (16 catalog subjects including `'Engineering'` and `'Science Fiction'`).
- **Staged Batch 04 (`catalog/batch-04/**`, 14 verified resources + 1 blocked lead):**
  - Live HTTPS inspection with verified TLS recorded contemporaneously in
    `catalog/batch-04/source_actions.jsonl` (15 actions with response SHA-256).
    One blocked lead (`loc.gov/item/2003626410/`, HTTP 403) honestly recorded in
    `rejected_candidates.csv` without fabricated scores; one duplicate
    (`missing.csail.mit.edu` matching `semester`) caught by `CD-01` and
    replaced with `computing-crafting-interpreters`.
  - Exported via `export_run_package` (`candidate_review_manifest.json`,
    `resource_evaluations.csv`, `rejected_candidates.csv`, `run_summary.json`)
    and planned via `review_cli --plan` → `catalog/batch-04/publication_plan.json`
    (`ready_for_apply: true`, `approved_count: 14`, `conflict_count: 0`,
    `plan_sha256: 07b2dfea8d550de5cc058d13fa33f75577ddf73ebb9b6c6da2513bcfb442be44`,
    file SHA-256 `702825942d87e0759cb7fb22ea07ec29827695c9b51e2ab10fda11479cbe7f6b`).
  - **Mixed non-repetitive `1200×800` WebP covers (`apps/web/public/resource-covers/<id>/cover-v1.webp`):**
    9 verified open-license source/museum images (Met Open Access CC0: Hokusai
    *Great Wave*, 1291 Brass Astrolabe, Inness *Autumn Oaks*, David *The Death
    of Socrates*, Friedrich *Two Men Contemplating the Moon*, Turner *Whalers*;
    NASA Public Domain: Artemis I Liftoff; OpenStax CC-BY 4.0: Mendeleev 1869
    periodic table and DNA double helix) + 5 distinct bespoke full-bleed
    editorial artworks (cyanotype feedback blueprint, copper analog circuit,
    Swiss Bauhaus risograph, Japanese linen pipeline grid, spacetime light-cone
    chronometer; zero `"FIELD NOTES"` overlays). Visually verified in
    `catalog/batch-04/COVER_QA_CONTACT_SHEET.jpg`.
- **Guarded Neon rollout operator & tests (`scripts/catalog-batch04-rollout.mjs`, `tests/contracts/catalog-batch04.test.mjs`, `tests/spikes/catalog-batch04-rollout.test.mjs`):**
  - File-only `--plan` mode plus guarded `--apply-child` (`br-muddy-bar-zayn69jl`)
    and `--apply-development` (`br-noisy-poetry-zaka8dav`, requires verified
    child first). Applies ordered `0015` (shelves) + `0016` (`Science Fiction`)
    + 14 Batch 04 resources (`149 → 163`) atomically in `READ COMMITTED` with
    idempotent retry checks, private-data fingerprinting, and restricted
    `polymatik_app` verification. Refuses production/custom targets.
- **Standard `README.md` & synthetic feed eval fix (`README.md`, `tests/evaluation/feed-growing-pool.mjs`):**
  - Rewrote `README.md` into a concise standard product/developer README
    (removing raw internal milestone/dev-process narration while linking to
    `docs/00`, `docs/20`, and `docs/24`).
  - Decoupled synthetic publisher skew in `buildSyntheticCatalog()` from
    multiples of 4 so 16-subject offline A/B evaluations remain unbiased.

Agent-run macOS verification (28 December 2026, Node `v24.16.0`):
- `node scripts/catalog-batch04-rollout.mjs --plan`: **passed** (`batch_entries: 14`, `expected_total_public: 163`, `production_allowed: false`, `database_inspected: false`).
- `pnpm test`: **518/518 passed** (including `catalog-batch04.test.mjs` and `catalog-batch04-rollout.test.mjs`).
- Real `workerd` runtime (`api-runtime.test.mjs` + `web-runtime.test.mjs`): **28/28 passed** (`first SSR: 22ms`, `repeat SSR: 19ms`).
- Mobile Expo Jest (`pnpm --filter mobile test`): **38/38 passed** (`11/11` suites).
- `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm check:api`, `pnpm build:web`: **0 errors**.
- Immutable historical packages (`assets/catalog_staging.json`, `catalog/catalog_candidates.json`): **unchanged**.

Environment status & next gate:
- **Local:** Batch 04 + `Science Fiction` + `0015`/`0016` + guarded rollout operator staged and verified locally.
- **Neon / Preview / Production:** **unchanged** (`0015`, `0016`, and Batch 04 have NOT yet been executed against Neon child, shared dev, or production; awaiting explicit owner authorization to run `--apply-child` → `--apply-development` + preview deploy).

### 2026-12-28 — Handoff V2 Order 4: Shelf Management (Rename, Delete, Multi-Shelf, Conflict Recovery) & Expo Mobile Parity

Owner approves proceeding with Order 4 from
`docs/POLYMATIK_BOOKSHELVES_AND_LEARNING_AGENT_HANDOFF_V2.md` against HEAD
`c4ad463` (`master`).

Implemented with zero new SQL migrations (reusing local-only
`db/migrations/0015_account_shelves.sql` `deleted_at`/`slot` tombstone columns):
- **Shared domain contract (`packages/domain-types/src/shelves.ts`):**
  - Added `ShelfRenameInput`, `ShelfDeleteInput`, `ShelfDeleteResult`,
    `shelfRenameInput`, `shelfDeleteInput`, `isShelfDeleteResult` (rejects
    leaked `user_id`), and `{ kind: 'shelf', shelfId }` route matching in
    `shelfTarget()`.
- **API, client & Web BFF (`apps/api/src/shelf-storage.ts`, `apps/api/src/index.ts`, `packages/api-client/src/index.ts`, `apps/web/src/shelves-api.ts`, `apps/web/src/account-shelves.ts`, `apps/web/app/api/account/v2/shelves/[id]/route.ts`):**
  - Implemented `rename()` and `remove()` in `postgresShelfStorage` with forced
    RLS, revision CAS (`409 shelf_conflict`), and generic non-disclosing `404`
    for non-owners. Deleting a shelf removes only that shelf's `user_shelf_items`
    rows and tombstones the shelf (`deleted_at = now(), slot = NULL`) so the
    50-shelf slot is reclaimed while `saved_items` and all memberships on other
    shelves remain completely intact.
  - Wired `PATCH /v2/shelves/{id}` and `DELETE /v2/shelves/{id}` with
    route-template-only logging (`/v2/shelves/{id}`).
- **Web `My shelves` management (`apps/web/app/account-shelves.tsx`, `apps/web/app/globals.css`):**
  - Inline shelf rename preserving the unsent `renameDraft` across `409
    SHELF_CONFLICT` and `Reload shelves` so concurrent second-device edits never
    silently overwrite or discard learner input.
  - Explicit inline delete confirmation explaining that only the shelf grouping
    is removed while saved Library items, other shelf memberships, and study
    notes remain intact.
  - Multi-shelf visibility (`Also on: <other shelves>`) on shelf item rows.
- **Expo Mobile parity (`apps/mobile/src/shelves.ts`, `apps/mobile/src/components/discovery-session.tsx`, `apps/mobile/src/components/account-shelves.tsx`, `apps/mobile/src/components/discovery-screen.tsx`):**
  - Native Bearer client (`loadMobileShelves`, `createMobileShelf`,
    `renameMobileShelf`, `deleteMobileShelf`, `addMobileShelfItem`,
    `removeMobileShelfItem`) with pre-network validation and 401 session
    expiry handling.
  - Opt-in `MobileAccountShelves` mounted on signed-in Library (collapsed by
    default, zero implicit `/v2/shelves` reads, hidden when signed out, aborts
    requests and clears state immediately on sign-out or account change,
    supports multi-shelf add, draft-preserving `409` rename conflict recovery,
    and `Alert.alert` delete confirmation preserving saves & other shelves).
- **Tests (`tests/contracts/shelves.test.mjs`, `tests/contracts/shelves-mobile.test.mjs`, `apps/mobile/tests/mobile-shelves.test.tsx`, `tests/helpers/expanded-accounts.mjs`, `tests/helpers/verify-order4-shelves-browser.mjs`, `package.json`):**
  - Wired `tests/contracts/shelves*.test.mjs` into `pnpm test`.

Agent-run macOS verification (28 December 2026, Node `v24.16.0`):
- `tests/contracts/shelves*.test.mjs`: **6/6 passed** (including cross-device
  Web cookie + Mobile Bearer second-device read, concurrent edit `409` conflict
  recovery, multi-shelf retention, delete retention, and Bob isolation).
- Mobile Expo Jest (`pnpm --filter mobile test`): **38/38 passed** (`11/11`
  suites including `apps/mobile/tests/mobile-shelves.test.tsx`).
- Real Chrome CDP Order 4 walkthrough (`node tests/helpers/verify-order4-shelves-browser.mjs`):
  **passed** against the real built Web Worker (`multi-shelf-membership →
  second-device-conflict-draft-preserved → reload-recovery-and-rename →
  explicit-delete-retains-other-shelf-and-save → mobile-360-zero-overflow →
  bob-isolation`; `0px` overflow, `0` console/page errors; screenshots visually
  inspected under `.cache/verification/order-4-shelves/`).
- Real Chrome CDP Order 3 regression (`verify-order3-shelves-browser.mjs`):
  **passed**.
- `pnpm test`: **514/514 passed**.
- Real `workerd` runtime (`api-runtime.test.mjs` + `web-runtime.test.mjs`):
  **28/28 passed** (`first SSR: 23ms`, `repeat SSR: 17ms`).
- `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm check:api`, `pnpm build:web`: **0 errors**.

Environment status & next step:
- **Local:** Order 4 complete across Web + API + Expo Mobile (full Web/Mobile
  shelf parity).
- **Neon / Preview / Production:** `0015_account_shelves.sql` remains
  **local-only** and has NOT been applied to Neon child, shared development, or
  production; awaiting explicit owner authorization for a guarded Neon child →
  shared-dev rollout + preview deploy, or continuing to **Order 5** (manual
  books & reading states).

### 2026-12-27 — Handoff V2 Order 3: Private Named Bookshelves (`My shelves` on Web + Local-Only `0015` Migration)

Owner approves proceeding with Order 3 from
`docs/POLYMATIK_BOOKSHELVES_AND_LEARNING_AGENT_HANDOFF_V2.md` against HEAD
`c684e61` (`master`).

Implemented:
- **Shared domain contract (`packages/domain-types/src/shelves.ts`, exported as `@polymatik/domain-types/shelves`):**
  - Bounds (`SHELF_MAX_COUNT = 50`, `SHELF_MAX_ITEMS = 100`,
    `SHELF_NAME_MAX_LENGTH = 80`), `normalizeShelfName`, validated input/body
    parsers (`shelfCreateInput`, `shelfItemAddInput`, `shelfItemRemoveInput`,
    `shelfTarget`, `shelfBody`), and strict `isShelfSummary` /
    `isShelfListSnapshot` rejecting leaked `user_id` fields.
- **Local-only additive SQL migration (`db/migrations/0015_account_shelves.sql`, SHA-256 `60cc7b4bdec9f5c3b3720736acf1af76be339290158a2fc48a53f7c810ef4da6`):**
  - `polymatik.user_shelves` (`slot 0..49`, `UNIQUE (user_id, slot)`,
    `UNIQUE (shelf_id, user_id)`, forced RLS, `SELECT,INSERT,UPDATE` granted to
    `polymatik_app`).
  - `polymatik.user_shelf_items` (`PRIMARY KEY (shelf_id, content_id)`,
    composite FKs `(shelf_id, user_id) REFERENCES polymatik.user_shelves(shelf_id, user_id)`
    and `(user_id, content_id) REFERENCES polymatik.saved_items(user_id, content_id) ON DELETE CASCADE`,
    forced RLS, `SELECT,INSERT,UPDATE,DELETE` granted to `polymatik_app`).
  - Updates `polymatik.purge_own_account()` (`CREATE OR REPLACE FUNCTION`) so
    zero-arg atomic GDPR purge removes `user_shelf_items` and `user_shelves`
    before `saved_items`.
  - **Environment status:** prepared locally only; **NOT applied to Neon child,
    shared development, or production** (awaiting explicit owner rollout approval).
- **API, client & Web BFF (`apps/api/src/shelf-storage.ts`, `apps/api/src/index.ts`, `apps/api/src/worker.ts`, `packages/api-client/src/index.ts`, `apps/web/src/shelves-api.ts`, `apps/web/src/shelves-server.ts`, `apps/web/app/api/account/v2/shelves/**`):**
  - `GET /v2/shelves`, `POST /v2/shelves`, `POST /v2/shelves/{id}/items`, and
    `DELETE /v2/shelves/{id}/items/{contentId}` with `library:read`/`library:write`
    scopes, CSRF origin check, `x-polymatik-account` isolation, revision CAS
    (`409 shelf_conflict`), idempotent duplicate add, and generic errors
    (`404 not_found`, `409 item_not_saved`) that never disclose another owner's
    resources. Membership removal never deletes `saved_items`.
- **Web `My shelves` UI (`apps/web/src/account-shelves.ts`, `apps/web/app/account-shelves.tsx`, `apps/web/app/library-view.tsx`, `apps/web/app/globals.css`):**
  - Mounted opt-in on `/library` behind `Open my shelves` (zero implicit
    private reads). Degrades gracefully on `503` without disturbing Account
    Library saves. Supports creating named shelves, adding from owned saved
    Library items (idempotent duplicate add), opening/hiding shelf contents,
    removing membership while preserving underlying saves/notes, `409` conflict
    reload, and immediate state clearing on account switch (`key={accountId}`).
- **Tests & browser verification (`tests/contracts/shelves.test.mjs`, `tests/helpers/expanded-accounts.mjs`, `tests/helpers/verify-order3-shelves-browser.mjs`, `package.json`):**
  - Contract suite wired into `pnpm test` covering owned save add, duplicate
    add idempotence, cross-user shelf/item isolation, unsaved item rejection,
    `409` CAS conflict, and membership removal retaining the underlying save.

Agent-run macOS verification (27 December 2026, Node `v24.16.0`):
- `tests/contracts/shelves.test.mjs`: **4/4 passed**.
- Real Chrome CDP Order 3 walkthrough (`node tests/helpers/verify-order3-shelves-browser.mjs`):
  **passed** against the real built Web Worker (`collapsed-default →
  create-shelf → add-owned-save → idempotent-duplicate-add → reload-persistence →
  mobile-360 → remove-membership-retains-save → bob-isolation`; `0px` overflow,
  `0` iframes, `0` console/page errors; screenshots visually inspected at
  `.cache/verification/order-3-shelves/order3-shelf-populated-desktop.png` and
  `order3-shelf-mobile-360.png`).
- Real Chrome CDP Order 2 regression (`verify-order2-suggested-next-browser.mjs`):
  **passed**.
- `pnpm test`: **512/512 passed**.
- Real `workerd` runtime (`api-runtime.test.mjs` + `web-runtime.test.mjs`):
  **28/28 passed** (`first SSR: 24ms`, `repeat SSR: 17ms`).
- `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm check:api`, `pnpm build:web`: **0 errors**.

Platform parity gap & next step:
- Web Order 3 (`list`, `create`, `add`, `remove`) is complete locally; shelf
  rename/delete, multiple-shelf workflows, second-device conflict recovery, and
  Expo mobile parity are intentionally scoped to **Order 4**.
- `0015_account_shelves.sql` remains local-only pending explicit owner review
  for a guarded Neon child → shared-dev rollout.

### 2026-12-27 — Handoff V2 Order 2: Memory-Informed Suggested Next & Disabled-Memory Exclusion

Owner approves proceeding with Order 2 from
`docs/POLYMATIK_BOOKSHELVES_AND_LEARNING_AGENT_HANDOFF_V2.md` against HEAD
`44ef074` (`master`).

Implemented with zero new SQL migrations (reusing `0013` Memory and `0007`
Interests):
- **Shared deterministic recommendation engine (`packages/domain-types/src/next-recommendation.ts`, exported as `@polymatik/domain-types/next-recommendation`):**
  - `selectNextRecommendation` (`memory-next-v1`) delegates exclusively to
    `selectAgentMemoryContext()` from `@polymatik/domain-types/memory`,
    guaranteeing globally paused Memory (`memory_enabled: false`), per-item
    `disabled`/`profile` scopes, expired items, deleted items, and overridden
    unconfirmed items are excluded before scoring and never appear in reasons
    or provenance.
  - Confirmed corrected Memory overrides inferred items of the same kind;
    semantic Memory avoids repeating introductory concepts while preferring
    deeper/transfer candidates; bookmarks never imply competence; paused or
    empty Memory falls back cleanly to learning gaps, declared interests, and
    balanced exploration.
  - Supports explicit steering controls (`too_advanced`, `already_know`,
    `less_like_this`, `helpful`) and returns transparent `whyDetails` +
    `matchedMemory` provenance (or `primary: null` when no eligible candidate
    remains).
- **Web `Suggested next` UI (`apps/web/src/suggested-next.ts`, `apps/web/app/suggested-next.tsx`, `library-view.tsx`, `learning-inquiry.tsx`, `globals.css`):**
  - Mounted opt-in (`Open suggested next`, zero implicit private reads) on
    `/library` (`03 / SUGGESTED NEXT`) and inside `/learn`'s Inquiry Studio
    account sync panel.
  - Renders `Memory active` / `Memory paused (excluded)` / `No active memory
    used` badge, expandable `Why this?` disclosure with direct links to
    `Profile → Memory & interests`, `Too advanced` / `Already know this` /
    `Less like this` / `Helpful` buttons, `Refresh with latest Memory`, and
    immediate state clearing on account switch (`key={accountId}`).
- **Tests, offline A/B evaluation & CI (`tests/contracts/next-recommendation.test.mjs`, `tests/evaluation/next-recommendation-fixtures.json`, `tests/evaluation/run_next_recommendation_eval.mjs`, `tests/helpers/expanded-accounts.mjs`, `tests/helpers/verify-order2-suggested-next-browser.mjs`, `package.json`, `.github/workflows/ci.yml`):**
  wired contract tests into `pnpm test` and offline A/B eval into CI.

Agent-run macOS verification (27 December 2026, Node `v24.16.0`):
- Offline A/B evaluation (`node tests/evaluation/run_next_recommendation_eval.mjs`):
  **8/8 passed** (`+3` over no-memory baseline `5/8`, `no_leak: true` on every
  case, `model_calls: 0`, fixture SHA-256
  `045621b394b619e298f1e4d35b6d16180b91f62758d3f5e18fb1347dcf5cf62f`).
- Real Chrome CDP Order 2 walkthrough (`node tests/helpers/verify-order2-suggested-next-browser.mjs`):
  **passed** against the real built Web Worker (`collapsed-default →
  no-memory-baseline → approved-memory-shifts-suggestion → why-this-provenance →
  steering-controls → paused-memory-strictly-excluded → mobile-360 →
  bob-isolation`; `0px` overflow, `0` iframes, `0` console/page errors;
  screenshots visually inspected under `.cache/verification/order-2-suggested-next/`).
- Real Chrome CDP Order 1 regression (`verify-order1-inquiry-browser.mjs`): **passed**.
- `pnpm test`: **508/508 passed**.
- Real `workerd` runtime (`api-runtime.test.mjs` + `web-runtime.test.mjs`):
  **28/28 passed** (`first SSR: 24ms`, `repeat SSR: 17ms`).
- `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm check:api`, `pnpm build:web`: **0 errors**.

### 2026-12-27 — Handoff V2 Order 1: Pilot Explanation & Application Studio (`feedback-oscillation`)

Owner approves proceeding with Order 1 from
`docs/POLYMATIK_BOOKSHELVES_AND_LEARNING_AGENT_HANDOFF_V2.md` against HEAD
`9463664` (`master`).

Implemented with zero new SQL migrations (reusing `0012` JSONB learning-path
storage, `0013` Memory API, and `0014` export/purge):
- **Shared domain contract & deterministic rubric (`packages/domain-types/src/learning-evidence.ts`, exported as `@polymatik/domain-types/learning-evidence`):**
  - Pilot lesson (`feedbackPilotLesson`, `FEEDBACK_PILOT_ID = 'feedback-oscillation'`,
    `FEEDBACK_RUBRIC_VERSION = 'feedback-oscillation-rubric-v1'`) centered on
    *"Why can a system that corrects errors still oscillate?"*, original
    explanation of negative feedback, optional thermostat prior-knowledge
    prompt, closed-by-default hints, Stage 1 Explanation (`oscillation-explanation`),
    Stage 2a Delayed Thermostat (`delayed-thermostat`), and Stage 2b Queue
    Transfer (`queue-transfer`).
  - `evaluateExplanationAttempt`: records `independent` vs `hinted` assistance,
    separate self-reported confidence, criterion-level `met`/`partial`/`missing`
    feedback, and explainable follow-up routing (`error-only → delayed-thermostat-exercise`;
    `error+delay → queue-transfer-exercise`; `uncertain/incorrect → revisit-feedback-loop`
    preserving uncertainty without penalty; transfer checks both mechanism and
    analogy limit).
  - `applyLearnerCorrection` (preserves original verbatim attempt while storing
    disagreement/note), bounded `appendLearningAttempt` (max 20 attempts), and
    `proposeMemoryFromEvidence` (canonical `'goal' | 'semantic'` + `'agent_context'`,
    strictly optional and reviewable).
- **Backward-compatible `LearnPathRecord` extension (`packages/domain-types/src/learn-account.ts`):**
  added optional `evidence?: readonly LearningEvidenceAttempt[]` within the
  existing 32 KiB JSONB cap; all legacy `0012` records without `evidence` stay
  valid and invalid/injected payloads fail closed.
- **Web Explanation & Application Studio (`apps/web/src/learning-inquiry.ts`, `apps/web/app/learning-inquiry.tsx`, `learning-journey.tsx`, `globals.css`):**
  mounted `#inquiry-studio` on `/learn` with Living Atlas styling, opt-in
  browser CAS storage, explicit signed-in account sync
  (`/api/account/v2/learn/paths/feedback-oscillation`, `409 LEARN_CONFLICT`
  draft preservation), Memory review card (edit, approve via
  `POST /api/account/v2/memory/items`, or decline while keeping session
  follow-ups usable), and immediate clearing of prior-account state on account
  switch.
- **Tests, offline evaluation & CI (`tests/contracts/learn-inquiry.test.mjs`, `tests/evaluation/inquiry-fixtures.json`, `tests/evaluation/run_inquiry_eval.mjs`, `tests/helpers/learn-account-browser.mjs`, `tests/helpers/verify-order1-inquiry-browser.mjs`, `package.json`, `.github/workflows/ci.yml`):**
  wired `tests/contracts/learn*.test.mjs` into `pnpm test` and added
  `run_inquiry_eval.mjs` to GitHub Actions CI.

Agent-run macOS verification (27 December 2026, Node `v24.16.0`):
- Offline rubric evaluation (`node tests/evaluation/run_inquiry_eval.mjs`):
  **8/8 passed** (`+7` over static baseline `1/8`, `model_calls: 0`,
  `rubric_version: feedback-oscillation-rubric-v1`, fixture SHA-256
  `d36173d1a1e50cd33012adf20c4707efec254d61141656d4e7c8aeaccd22c7e6`).
- Real Chrome CDP Order 1 walkthrough (`node tests/helpers/verify-order1-inquiry-browser.mjs`):
  **passed** (`prior-knowledge → error-only → delayed-thermostat → disagreement →
  hints-assisted → independent-retry → queue-transfer → memory-decline-and-approve →
  account-sync → fresh-device-resume → mobile-360 → bob-isolation`; `0px`
  overflow, `0` iframes, `0` console/page errors; screenshots visually inspected
  under `.cache/verification/order-1-inquiry/`).
- Real Chrome CDP Learn + Library regression (`node tests/helpers/verify-m3-02d-m1-05e-browser.mjs`):
  **passed** across `1440/768/360/320px` light & dark (`0px` overflow).
- `pnpm test`: **502/502 passed**.
- Real `workerd` runtime (`api-runtime.test.mjs` + `web-runtime.test.mjs`):
  **28/28 passed** (`first SSR: 23ms`, `repeat SSR: 17ms`).
- Mobile Jest Expo (`pnpm test:mobile`): **10/10 suites, 36/36 passed**.
- `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm check:api`, `pnpm build:web`: **0 errors**.

### 2026-12-26 — Handoff V2 Order 0: Signed-in `save → study → return` Browser Reproduction, `/library` 10-Item Bugfix & Study Resume

Executed Order 0 from `docs/POLYMATIK_BOOKSHELVES_AND_LEARNING_AGENT_HANDOFF_V2.md`
against HEAD `6189262` (`master`) using real headless Chrome CDP against the
built Next.js Cloudflare Worker (`startAccountWebWorker()`).

Observed breaks & smallest fixes delivered:
- **Critical `/library` break for 6+ saved resources (`apps/web/src/account-library-v2.ts`, `apps/web/app/account-library-v2.tsx`):**
  `readLibraryPage` still validated `value.items.length > (input.limit ?? 5)`
  even though `LIBRARY_PAGE_LIMIT` is `10` (`packages/domain-types/src/account-v2.ts`).
  Any signed-in learner saving a 6th resource immediately hit a `502` error on
  `/library`. Switched the default check to `LIBRARY_PAGE_LIMIT` (`10`), updated
  stale UI copy (`five at a time` → `ten at a time`), and added an 8-item
  default-page regression test in `tests/contracts/library-v2.test.mjs`.
- **Broken return-to-study transition (`apps/web/src/resource-navigation.ts`, `resource-detail-view.tsx`, `resource-video.tsx`, `video-notebook.tsx`, `account-study.tsx`, `globals.css`):**
  returning from `/library` (`Continue learning` → `Open lesson & notes →` or a
  saved Video) left `AccountStudy` collapsed (`open = false`), unloaded
  (`note = null`), and buried below the empty browser-only notebook. Added
  `shouldAutoResumeAccountStudy(returnTo)` (`true` only for `'account-library'`),
  promoted and auto-loaded `AccountStudy` above the fold on `from=account-library`
  returns while keeping Discover visits closed with zero implicit private reads
  and zero private data in SSR HTML. Preserved `from=account-library` on Account
  Watch later links (`account-study.tsx`) and corrected stale `"browser-only"`
  video footer copy (`resource-detail-view.tsx`).
- **Stale documentation reconciled (`README.md`):** replaced the outdated
  `"Mobile implementation is parked"` notice with the verified cross-platform
  status (Web, Cloudflare API, Expo Mobile 36/36 tests, Neon `0001`–`0014`).
- **Regression harness (`tests/helpers/verify-save-study-return-browser.mjs`, `tests/contracts/study-return.test.mjs`):**
  added end-to-end real-Chrome CDP verification covering Discover privacy
  boundary → Save to account → Study note/timestamp/Watched save → Account Watch
  later add → fresh-storage `/library` return → immediate above-the-fold note &
  timestamp resume → update & reload persistence → `360px` mobile layout →
  `alice`/`bob` cross-account isolation.

Exact remaining gaps mapped for subsequent Handoff V2 tickets:
- **Non-Video study notes (Order 6):** `video_notes` / `apps/api/src/study.ts`
  and `ResourceDetailView` currently support private study notes only for
  `kind === 'Video'` (Articles, Books, Chapters, Courses, Interactives, Poems
  have no saved question/locator surface yet).
- **Resource detail saved-state awareness (minor):** `ResourceAccountSave`
  starts in `'idle'` on every page load (idempotent `PUT`, no extra read on
  Discover, but shows `"Save to account"` again on revisit).
- **Independent explanation, rubric feedback & assistance level (Order 1):**
  `Learn` currently has bounded numeric concept checks and freeform reflections,
  not yet the pilot feedback-oscillation explanation & delayed-thermostat
  transfer exercise with recorded assistance level, rubric feedback, and
  follow-up routing.
- **Memory-driven next suggestion (Order 2)** and **Private named bookshelves
  (Orders 3–4):** not yet wired into Library/Learn UI.

Agent-run macOS verification (26 December 2026, Node `v24.16.0`):
- `node tests/helpers/verify-save-study-return-browser.mjs`: **passed**
  (`0px` overflow at `1440px` & `360px`, `0` iframes, `0` console/page errors;
  screenshots visually inspected under `.cache/verification/order-0-save-study-return/`).
- `pnpm test`: **486/486 passed** (including `study-return.test.mjs` and
  `library-v2.test.mjs` 8-item regression).
- Real `workerd` runtime (`api-runtime.test.mjs` + `web-runtime.test.mjs`):
  **28/28 passed** (`first SSR: 27ms`, `repeat SSR: 22ms`).
- Live preview smoke (`node scripts/smoke-cloudflare-preview.mjs` against
  deployed `6189262`): **9/9 passed**.
- `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm build:web`: **0 errors**.

### 2026-12-26 — `M6-04a` Self-Service Account Data Export & Atomic Privacy Purge (Web + Mobile + API + Additive `0014` SQL + CI Eval Gate)

Owner directs proceeding with the next meaningful production-readiness
implementation. Addressed the explicit MVP privacy-deletion release blocker in
`docs/16_SECURITY_PRIVACY_AND_COMPLIANCE.md` (GDPR Art. 17/20, Apple App Store
Guideline 5.1.1(v), Google Play Data Safety) locally with zero new packages and
zero remote DB writes.

Implemented locally:
- **Shared privacy contract (`packages/domain-types/src/privacy.ts`, exported as `@polymatik/domain-types/privacy`):**
  bounded `AccountExportArchive` (`account-export-v1`, max 256 KiB, never
  exposes internal `user_id` or auth credentials), strict `AccountDeleteInput`
  requiring exact confirmation phrase `DELETE MY ACCOUNT`, and
  `AccountPurgeResult` with per-table row counts.
- **Local-only additive SQL (`db/migrations/0014_account_privacy_purge.sql`, SHA-256 `56e40e94ef260eea7daf94e2a5ca19e89f5b42c205cf0a2ef736d31f417089d2`):**
  defines zero-argument `SECURITY DEFINER` function `polymatik.purge_own_account()`
  with `SET search_path = pg_catalog, polymatik`. Reads only transaction-local
  `current_setting('polymatik.auth_subject', true)` (raises `42501` if unset),
  acquires per-subject advisory lock, deletes all private child rows across all
  11 product tables (`saved_items`, `user_interests`, `feed_batch_items`,
  `feed_batches`, `feed_dismissals`, `video_queue_items`, `video_queues`,
  `video_notes`, `learning_path_records`, `user_memories`,
  `user_memory_settings`), marks `polymatik.users.deleted_at = now()`,
  `REVOKE ALL FROM PUBLIC`, and `GRANT EXECUTE TO polymatik_app` — preserving
  `0001`–`0013` and keeping `polymatik_app` free of raw `DELETE`/`UPDATE` on
  `users` and tombstone tables.
- **Product API, Worker & shared client (`apps/api/src/privacy-storage.ts`, `index.ts`, `worker.ts`, `packages/api-client/src/index.ts`):**
  added `GET /v2/account/export` (`profile:read`, `BEGIN READ ONLY` under RLS)
  and `POST /v2/account/delete` (`library:write` + `interests:write`, CSRF
  origin / native Bearer mutation guard, `x-polymatik-account`, confirmation
  phrase validation) with route-template-only logging.
- **Web BFF & `Profile → Data & Privacy` (`apps/web/src/privacy-api.ts`, `privacy-server.ts`, `account-privacy.ts`, `apps/web/app/api/account/v2/privacy/{export,delete}/route.ts`, `apps/web/app/account-privacy.tsx`, `profile-view.tsx`, `globals.css`):**
  opt-in `05 / DATA & PRIVACY` section on signed-in Profile supporting portable
  JSON export (`polymatik-account-export.json`) and a collapsible permanent
  deletion danger zone requiring `DELETE MY ACCOUNT` + confirm dialog, then
  invoking `signOut()` automatically.
- **Mobile `Profile → Data & Privacy` parity (`apps/mobile/src/privacy.ts`, `apps/mobile/src/components/account-privacy.tsx`, `discovery-session.tsx`, `profile.tsx`, `apps/mobile/tests/mobile-privacy.test.tsx`):**
  encapsulated `exportAccountData` and `deleteAccountData` on `session.account`
  (automatic Neon session revocation + `SecureStore` wipe after purge), native
  `Share.share` export + confirmation-gated in-app deletion.
- **Guarded `0014` rollout operator & CI hardening (`scripts/dev-privacy-rollout.mjs`, `tests/spikes/dev-privacy-rollout.test.mjs`, `.github/workflows/ci.yml`):**
  pinned `0014` rollout script (`--plan`, `--apply-child`, `--apply-development`,
  two-user purge isolation + `42501` subject-guard probe, production excluded)
  and added `tests/evaluation/run_memory_eval.py` to GitHub Actions CI.

Agent-run macOS Neon `0014` rollout & production UI polish (26 December 2026, Node `v24.16.0`):
- **Neon `0014` child rehearsal (`node scripts/dev-privacy-rollout.mjs --apply-child`):**
  `br-muddy-bar-zayn69jl` (`ep-muddy-brook-za10nkn1`) — `commit_state: "committed"`,
  `migrations_applied: ["0014"]`, `restricted_login_tested: true`,
  `subject_guard_tested: true`, `export_tested: true`,
  `purge_isolation_tested: true`, `fixtures_removed: true`,
  `production_changed: false`.
- **Neon `0014` shared development (`node scripts/dev-privacy-rollout.mjs --apply-development`):**
  `br-noisy-poetry-zaka8dav` (`ep-muddy-lab-za9hvwfl`) — `commit_state: "committed"`,
  `migrations_applied: ["0014"]`, `restricted_login_tested: true`,
  `subject_guard_tested: true`, `export_tested: true`,
  `purge_isolation_tested: true`, `fixtures_removed: true`,
  `production_changed: false`.
- **Production UI preview-note removal (Web + Mobile):**
  removed `EARLY PREVIEW` badge, Learn `<small>Preview</small>`, Discover
  `"A small window into Polymatik AI"` callout (in expanded catalog mode),
  `"THE PREVIEW COLLECTION"` → `"THE COLLECTION"`, `"Editorial preview · human
  curriculum review pending"` banner and draft wording in `learning-journey.tsx`,
  `Learn preview — Polymatik AI` → `Learn — Polymatik AI` (keeping `noindex`
  until human curriculum review), mobile `Draft preview` badge in
  `learn-workspace.tsx`, signed-in mobile `previewNote` callout and
  `"Search the preview collection"` → `"Search the catalog"` in
  `discovery-screen.tsx`, and preview-era copy in `apps/mobile/src/app/(tabs)/profile.tsx`.
  Updated matching assertions in `tests/contracts/web-runtime.test.mjs`,
  `scripts/smoke-cloudflare-preview.mjs`, and `apps/mobile/tests/discovery.test.tsx`.
- **Handoff V2 imported:** copied `POLYMATIK_BOOKSHELVES_AND_LEARNING_AGENT_HANDOFF_V2.md`
  into `docs/POLYMATIK_BOOKSHELVES_AND_LEARNING_AGENT_HANDOFF_V2.md`.
- **Full verification after UI polish:**
  - Root contract & spike tests (`pnpm test`): **484/484 passed**.
  - Real `wrangler`/`workerd` runtime (`api-runtime.test.mjs` + `web-runtime.test.mjs`): **28/28 passed** (`first SSR: 20ms`, `repeat SSR: 19ms`).
  - Mobile Jest Expo (`pnpm test:mobile`): **10/10 suites, 36/36 tests passed**.
  - Headless Chrome CDP (`node tests/helpers/verify-m3-02d-m1-05e-browser.mjs`): **passed** across `1440/768/360/320px` light & dark (`0px` overflow, `0` console/page errors).
  - Python (`pytest` + `run_memory_eval.py`): **176/176 passed**, memory eval **7/7** (`+3` over static baseline `4/7`, `model_calls: 0`).
  - `pnpm format`, `pnpm lint` (ESLint `--max-warnings=0` + Prettier), `pnpm typecheck` (all 7 configs), `pnpm check:api`, and `pnpm build:web`: **0 errors**.

Remaining owner-gated steps:
- Verify GitHub Actions preview deploy smoke after push; run live signed-in
  walkthrough of export + delete on a disposable test account.
- Human curriculum sign-off before lifting `/learn` `noindex`; `M2-03` evidence
  reader LOGIN + `EVIDENCE_HYPERDRIVE` + CC-BY 4.0 pilot; `CD-03b` (`docs/67`).
- Next ticket: **Order 0** from `docs/POLYMATIK_BOOKSHELVES_AND_LEARNING_AGENT_HANDOFF_V2.md`
  (reproduce signed-in save → study → return flow and record exact gaps).

### 2026-12-24 — `M3-01m` Mobile Profile Memory Parity & `0013` Neon Child + Shared-Dev Rollout Verified

Owner approves finishing `M3-01m` mobile controls, executing the guarded `0013`
Neon rollout on child and shared development, and pushing the milestone.

Implemented & verified:
- **Mobile `Profile → Memory` parity (`apps/mobile/src/memory.ts`, `apps/mobile/src/components/account-memory.tsx`, `discovery-session.tsx`, `apps/mobile/src/app/(tabs)/profile.tsx`):**
  encapsulated Bearer calls (`loadMemory`, `updateMemorySettings`,
  `createMemoryItem`, `patchMemoryItem`, `deleteMemoryItem`) in
  `DiscoverySession` with automatic `401` session wipe and zero raw tokens in UI.
  Mounted opt-in collapsible `PERSONAL MEMORY` controls on signed-in `Profile`
  (zero implicit mount fetch; pause/resume agent memory, add confirmed memory,
  `Confirmed` vs `Inferred (%)` badges + provenance, `Confirm`, inline
  `Correct`, `Disable/Enable for agent`, `Delete` confirmation, and `409`
  conflict → `Reload account memory` recovery; zero new packages).
- **Guarded `0013` rollout operator (`scripts/dev-memory-rollout.mjs`, `tests/spikes/dev-memory-rollout.test.mjs`):**
  during isolated child rehearsal, real PostgreSQL caught `position(chr(0) in
  value) = 0` (`SQLSTATE 54000: null character not permitted` on first INSERT);
  removed redundant `chr(0)` from `db/migrations/0013_account_memory.sql`
  (PostgreSQL `text` natively forbids NUL bytes), reset the empty rehearsal
  tables on `br-muddy-bar-zayn69jl`, re-pinned `CHECKSUM_0013`
  (`4a078575b7ec0cb8c50d93801d6c625a0c6e6fcc4e49ac7d4e80d51df7c7bce9`), and
  executed both rollouts cleanly:
  - **Child rehearsal (`dev-catalog-expansion` / `br-muddy-bar-zayn69jl`, `ep-muddy-brook-za10nkn1`):**
    `committed`, `migrations_applied: ["0013"]`, `restricted_login_tested: true`,
    `rls_isolation_tested: true`, `cas_conflict_tested: true`,
    `tombstone_tested: true`, `delete_rejected: true`, `fixtures_removed: true`,
    `production_changed: false`.
  - **Shared development (`dev-auth-working` / `br-noisy-poetry-zaka8dav`, `ep-muddy-lab-za9hvwfl`):**
    `committed`, `migrations_applied: ["0013"]`, `restricted_login_tested: true`,
    `rls_isolation_tested: true`, `cas_conflict_tested: true`,
    `tombstone_tested: true`, `delete_rejected: true`, `fixtures_removed: true`,
    `production_changed: false`.
- **Tests & checks (24 December 2026, Node `v24.16.0`, Python `3.12.16`):**
  - Memory + mobile memory + rollout tests (`memory*.test.mjs`, `dev-memory-rollout.test.mjs`): **8/8 passed**.
  - Mobile Jest Expo (`pnpm test:mobile`, including new `mobile-memory.test.tsx`): **9/9 suites, 34/34 tests passed**.
  - `pnpm lint`, `pnpm typecheck` (all 7 configs), `pnpm check:api`: **0 errors**.

### 2026-12-24 — `M3-01` Explicit & Inferred Memory Schema, Approval/Correction/Delete & Profile-Aware Agent Context (Local)

Owner directs proceeding with the next unblocked backlog implementation (`M3-01`,
governed by `docs/09_MEMORY_AND_PERSONAL_INTELLECTUAL_MODEL.md`).

Implemented locally (no remote SQL rollout, provider change, package install, or deploy):
- **Shared memory contract (`packages/domain-types/src/memory.ts`, exported as `@polymatik/domain-types/memory`):**
  bounded `MemoryItem`, `MemoryListSnapshot`, `MemoryCreateInput`,
  `MemoryPatchInput`, `MemoryDeleteInput`, `MemorySettingsUpdate`, and
  `AgentMemorySnippet` (never exposes `user_id` in client JSON; max 100 active
  items, 240-char values, 120-char `source_ref`, control-char rejection).
  Added deterministic `selectAgentMemoryContext()` enforcing global
  `memory_enabled`, `agent_context` scope, expiration, snippet/char budgets
  (`<= 8` snippets / `<= 1600` chars), and strict confirmed precedence over
  unconfirmed inferred items of the same kind.
- **Local-only additive SQL (`db/migrations/0013_account_memory.sql`):**
  creates `polymatik.user_memory_settings` and `polymatik.user_memories` with
  forced RLS (`ENABLE` + `FORCE ROW LEVEL SECURITY`), 100-slot cap (`0..99`),
  soft-delete tombstones releasing slots (`deleted_at`), invariant
  `origin = 'inferred' OR confirmed = true`, `REVOKE ALL FROM PUBLIC`, and
  tombstone-only `GRANT SELECT,INSERT,UPDATE TO polymatik_app` (preserving
  `0001`–`0012` untouched).
- **Product API, Worker & shared client (`apps/api/src/memory-storage.ts`, `apps/api/src/index.ts`, `apps/api/src/worker.ts`, `packages/api-client/src/index.ts`):**
  transaction-local RLS (`polymatik.auth_subject`), advisory lock, revision CAS
  (`409 memory_conflict`), 100-item `409 memory_limit`, `user_corrected`
  upgrade on value correction, and soft-delete tombstones across
  `GET /v2/memory`, `PUT /v2/memory/settings`, `POST /v2/memory/items`, and
  `PATCH`/`DELETE /v2/memory/items/{id}` with route-template-only logging.
- **Web BFF & `Profile → Memory` controls (`apps/web/src/memory-api.ts`, `memory-server.ts`, `account-memory.ts`, `apps/web/app/api/account/v2/memory/**`, `apps/web/app/account-memory.tsx`, `profile-view.tsx`, `globals.css`):**
  same-origin cookie/Origin/`x-polymatik-account` BFF routes and opt-in
  collapsible `04 / PERSONAL MEMORY` controls in Profile (zero implicit fetch on
  mount; supports pause/resume global agent memory, add explicit memory,
  `Confirmed` vs `Inferred` badges + provenance, `Confirm`, inline `Correct`,
  per-item `Disable/Enable for agent`, `Delete`, `Export JSON`, and `409
  MEMORY_CONFLICT` reload recovery).
- **Profile-aware Python agent context & deterministic offline evaluation (`services/agent/src/polymatik_agent/memory.py`, `graph.py`, `app.py`, `services/agent/tests/test_memory.py`, `tests/evaluation/memory-fixtures.json`, `tests/evaluation/run_memory_eval.py`):**
  optional `memory_provider` wired into `GraphRunner` and `create_app` using
  only the verified `Principal.user_id` (never client JSON or tool args),
  fail-closed `MemoryIsolationError` on cross-user contamination, prompt
  injection filtering, bounded non-instructional data framing, and full
  usability when memory is disabled.

Agent-run macOS checks (24 December 2026, Node `v24.16.0`, Python `3.12.16`):
- Memory & API contracts (`tests/contracts/memory.test.mjs`, `api.test.mjs`, `api-client.test.mjs`): **21/21 passed** (`memory.test.mjs` 4/4, registered in root `pnpm test`).
- Built API + Web `wrangler`/`workerd` runtime (`api-runtime.test.mjs` + `web-runtime.test.mjs`): **28/28 passed** (API 7/7 + Web 21/21, `first SSR: 19ms`).
- Python agent `pytest` (`services/agent/tests`): **176/176 passed** (`5.30s`), Ruff check + format clean.
- Deterministic offline evaluation (`tests/evaluation/run_memory_eval.py`, fixture SHA-256 `ee2fcb7436812d02c840b2a80d7d17e1d0d7d411f2f9209d15b5b5280707191d`): **7/7 passed** vs static no-memory baseline **4/7** (`delta: +3`, `model_calls: 0`); `tests/evaluation/run_baseline.py` **10/10 passed** (`decision: "pass"`).
- `pnpm lint` (ESLint `--max-warnings=0` + Prettier), `pnpm typecheck` (all 7 configs), `pnpm check:api`, and `pnpm build:web`: **0 errors**.

Remaining gates for `M3-01`:
- Reviewed Neon child → shared-dev rollout & restricted-login verification of
  `db/migrations/0013_account_memory.sql` (explicit owner SQL approval required).
- Rendered browser walkthrough of `Profile → Memory` against real preview after
  rollout + deployment.

### 2026-12-24 — `M3-02d` & `M1-05e` Headless Chrome Rendered Acceptance, Account Learn Conflict Hardening & macOS Workspace Recovery

Owner requests cleaning up accidental local npm `wrangler` / `package-lock.json`
artifacts (installing `wrangler` globally instead) and proceeding with the
recommended `M3-02d` / `M1-05e` browser acceptance work.

Workspace cleanup & code fixes:
- Restored `package.json`, removed untracked `package-lock.json` and stale flat
  npm `node_modules`, installed `wrangler` and `pnpm@10.34.2` globally, and
  restored workspace dependencies with `pnpm install --frozen-lockfile --ignore-scripts`.
- `apps/web/app/learning-journey.tsx`: hardened `AccountLearn` `onApply` so
  explicitly loading or reloading an account snapshot clears stale per-step
  `answer`/`feedback`, exits any active review overlay, and syncs the URL
  `?step=<current>` parameter.
- `apps/web/app/account-learn.tsx`: froze `Save to account` and `Clear account
  record` while `conflict` is active until explicit `Reload account copy`
  completes (eliminating duplicate Load/Reload buttons), and added explicit
  `UNAUTHORIZED` / `ACCOUNT_CHANGED` messaging on `handleClear`.
- Added `tests/helpers/learn-account-browser.mjs` (synthetic loopback harness
  mounting the real `LearningJourney` + `AccountLearn` components with `alice` /
  `bob` / `signed-out` sessions, CAS revisions, remote-update conflict injection,
  and fresh-device simulation; no live auth or DB) and
  `tests/helpers/verify-m3-02d-m1-05e-browser.mjs` (Node 24 built-in WebSocket +
  local Chrome CDP runner; zero new packages).

Agent-run macOS checks (24 December 2026, Node `v24.16.0`, Chrome `158.0.8127.108`):
- Headless Chrome CDP (`node tests/helpers/verify-m3-02d-m1-05e-browser.mjs --preview`):
  - **`M3-02d` Learn Studio + Account Sync (synthetic loopback):** passed across
    `1440×900`, `768×1024`, `360×800`, `320×640` in light & dark themes (`0px`
    horizontal overflow, `0` iframes, `0` console/page errors). Verified 5-step
    *From a rule to a moving world* path, Step 3 secant micro-lab (`h = 1, 0.5,
    0.1, 0.01` → `5, 4.5, 4.1, 4.01` vs limiting rate `4`), invalid/valid
    practice checks without auto-completion, reflections/confidence/revisit,
    `LearningReview` hidden-support & keep-checks flow, keyboard focus movement
    to `#learning-step-title`, cross-device `alice` Save/Load with stale-input
    clearing, `409 LEARN_CONFLICT` draft preservation + Save freeze + `Reload
    account copy`, tombstone `Clear account record`, `alice`/`bob` isolation,
    and zero-request `signed-out` state.
  - **`M1-05e` Account Library Continue learning shelf (synthetic loopback):**
    passed across all 4 viewports × light/dark (`0px` overflow, `0` console/page
    errors). Verified explicit open, canonical links + distinct `missing-video`
    state, reorder, removal (focus → `#account-watch-title`), conflict freeze &
    refresh recovery, `metadata-outage` distinction, `Hide queue` (focus → `Open
    account Watch later`), and `alice` → `bob` private row clearing.
  - **Live Cloudflare preview rendered check (`https://polymatik-web-preview.remyoreo11.workers.dev/learn` & `/library`, unauthenticated):**
    passed (`robots: noindex, nofollow`, Step 3 live readout `4.01`, signed-out
    `Open account sync` prompt, `0` console/page errors, `0px` overflow at
    `1440px` & `360px`). Screenshots visually inspected under ignored
    `.cache/verification/m3-02d-m1-05e/`.
- Live Cloudflare preview HTTP smoke (`node scripts/smoke-cloudflare-preview.mjs`): **9/9 passed**.
- Learn + Study contracts (`catalog-learning-*`, `learn-*`, `study*`): **47/47 passed**.
- Full root contracts (`pnpm test` 469/470 in sandbox + `resource-detail.test.mjs` loopback 3/3): **470/470 passed**.
- Built-web Worker runtime (`pnpm build:web` + `node --test tests/contracts/web-runtime.test.mjs` on real `wrangler`/`workerd`): **21/21 passed** (`first SSR: 19ms`, `repeat SSR: 17ms`).
- Mobile Jest Expo (`pnpm test:mobile`): **8/8 suites, 32/32 tests passed**.
- `pnpm lint` (ESLint `--max-warnings=0` + Prettier) and `pnpm typecheck` (all 7 configs): **0 errors**.

Remaining open gates (not replaced by synthetic/unauthenticated Chrome checks):
- Interactive signed-in Google OAuth browser session & physical Expo Go
  cross-device walkthrough against deployed preview (`M3-02d` / `M1-05e`).
- Human curriculum sign-off before lifting `/learn`'s `draft-1` / `noindex` gate.
- Owner-gated `M2-03` (`polymatik_evidence_reader` LOGIN + `EVIDENCE_HYPERDRIVE`
  + CC-BY 4.0 pilot text) and `CD-03b` live discovery pilot (`docs/67`).
- Deploying the two local `learning-journey.tsx` / `account-learn.tsx` conflict
  hardening fixes to `polymatik-web-preview` (no deploy or Git write ran here).

### 2026-12-18 — Web `/learn` UI Studio Refinement (Living Atlas Alignment)

Owner requests elevating the `/learn` UI/UX to be on par with the Living Atlas
reference pages across the app (Discover, Sign-in, Resource Detail, Library) and
modern learning studio standards.

Refined (`apps/web/app/learning-journey.tsx`, `apps/web/app/learning-desk.tsx`,
`apps/web/app/account-learn.tsx`, `apps/web/app/globals.css`):
- **Asymmetric Editorial Hero (`learning-hero`):** paired the Source Serif 4
  title/lead/draft note on the left with a top-accented Path Overview card on
  the right holding the smooth pill progress meter (`X of 5 steps marked
  complete`) and collapsible *Before you start* / *What you will explore*
  disclosures.
- **Refined Learning Desk & Connected Ribbon (`learning-desk`):** added pill
  subject/count badges, subtle card framing, semantic completion indicators
  (`✓ Completed`, `In progress`), and reduced-motion-safe hover lift.
- **Sticky Framed Path Syllabus & Elevated Lesson Canvas (`learning-layout`):**
  framed the sticky outline with a header, circular step numbers (`01`–`05` /
  `✓`), and bold titles; elevated the active lesson into a `--surface` studio
  sheet with a teal top border, status pill, Learning Objective callout box,
  comfortable `64ch` reading prose, tactile primary-reading cards, pill controls
  and metric readout tiles on the Step 3 secant micro-lab, framed practice check
  with highlighted feedback, and structured reflection studio.
- **Calm Storage & Account Sync Band (`learning-storage-band`):** relocated
  Browser progress storage and Account learning sync into a balanced 2-column
  card band cleanly below the active lesson workspace (fixing button/status
  alignment and eliminating pre-lesson utility clutter while preserving all
  privacy, conflict-recovery, and accessibility guarantees).

Agent-run Windows checks & live deploy (18 December 2026):
- Learn contracts (`catalog-learning-path`, `catalog-learning-desk`,
  `catalog-learning-review`, `learn-web-account`, `learn-account`): **21/21 passed**.
- Built-web `web-runtime.test.mjs` (`--test-name-pattern="Learn"` on real
  `workerd`): **1/1 passed** (`4.26 s`).
- TypeScript (`apps/web/tsconfig.json` + root `tsconfig.json`) & Prettier: **0 errors**.
- Preview packaging & real `workerd` checkpoint smoke (`scripts/cloudflare-preview.mjs`):
  passed (`3808.33 KiB / 715.11 KiB gzip`, `checkpoint smoke 1/1`).
- Live deploy: `polymatik-web-preview` deployed Version ID
  `4e61a2a3-4048-40b2-96c5-41ae9853f513` (`11 ms` startup, 6 modified static
  assets uploaded); `node scripts/smoke-cloudflare-preview.mjs` passed **9/9**
  (`web-learn-preview` `200`, `808 ms`).

### 2026-12-18 — Web `/learn` Preview Activation (`draft-v1`) & Web Account Learn Sync (`M3-02d` Web UI)

Owner approves Option 2: enable `/learn` on `polymatik-web-preview` and connect
the web Learn workspace to `/api/account/v2/learn/paths/[id]` so signed-in web
and mobile share the exact same durable `functions-to-motion` progress and
reflections.

Implemented:
- `apps/web/src/account-learn.ts`: same-origin browser BFF client
  (`accountLearnPath`, `AccountLearnError`, bounded `49152`-byte read,
  `x-polymatik-account` header, `isLearnPathResult` validation) plus pure
  `toLearnPathRecord` / `mergeLearnPathRecord` converters across all 5 shared
  step IDs (`functions`, `average-change`, `smaller-windows`, `accumulation`,
  `motion`).
- `apps/web/app/account-learn.tsx`, `apps/web/app/use-learning-notebook.ts`,
  `apps/web/app/learning-journey.tsx`: opt-in collapsible `Open account sync`
  panel (`Save to account`, `Load from account`, `Clear account record`,
  draft-preserving `409 LEARN_CONFLICT` → `Reload account copy`); zero
  background requests or mastery claims; `noindex` and human-review-pending
  draft banner preserved.
- `apps/web/deploy/preview/wrangler.json`, `scripts/cloudflare-preview.mjs`,
  `scripts/smoke-cloudflare-preview.mjs`: enabled `LEARNING_PATH_PREVIEW="draft-v1"`
  on `polymatik-web-preview` only (default remains closed `404` when unset; API
  or unknown values rejected), and upgraded preview smoke to verify
  `web-learn-preview` (`200`, `noindex`, `Open account sync`, no `<iframe>`).
- Tests: `tests/contracts/learn-web-account.test.mjs` (2 tests), updated
  `tests/contracts/web-config.test.mjs`, `tests/contracts/web-runtime.test.mjs`,
  and `tests/integration/preview-checkpoint.test.mjs`.

Agent-run Windows checks & live deployment (18 December 2026):
- Contracts: `learn-web-account.test.mjs` **2/2**, `learn-account.test.mjs` **4/4**,
  `catalog-learning-path.test.mjs` **5/5**, and preview config tests in
  `web-config.test.mjs` passed (note: 1 existing Windows sandbox symlink test in
  `web-config.test.mjs` hits sandbox `EPERM` on `AppData\Local\Temp`).
- TypeScript (`apps/web/tsconfig.json` + root `tsconfig.json`), ESLint
  (`--max-warnings=0`), and Prettier: **0 errors**.
- Preview packaging & real `workerd` checkpoint smoke (`node scripts/cloudflare-preview.mjs`):
  passed (`3490.00 KiB / 665.24 KiB gzip`, `env.LEARNING_PATH_PREVIEW="draft-v1"`,
  checkpoint smoke `1/1`).
- Live Cloudflare deploy: `polymatik-web-preview`
  (`https://polymatik-web-preview.remyoreo11.workers.dev`) deployed Version ID
  `099928ba-1cbf-401f-990b-689161b988fa` (`12 ms` startup, 5 modified static
  assets uploaded).
- Live preview smoke (`node scripts/smoke-cloudflare-preview.mjs`): **9/9**
  passed including `web-learn-preview` (`200`, `665 ms`); live homepage probe
  confirmed `{"has_learn_link":true,"has_coming_later":false}`.

### 2026-12-18 — `0012` Neon Child & Shared-Dev Rollout, Preview API/Web Deploy & Mobile Hermes Export

Owner authorizes executing the next action list (`0012` Neon child → shared-dev
rollout, preview API + web deploy, commit & push).

Added:
- `scripts/dev-learn-rollout.mjs` + `tests/spikes/dev-learn-rollout.test.mjs`:
  bounded operator pinning `0012_account_learn_paths.sql` SHA-256
  (`8d11b3c64bdf7ceb3c891a1b14e93b9924e609d61e00b54adad4b7aa8229fb04`), verifying
  non-default/non-protected branch safety (`production_allowed: false`), applying
  atomically under advisory lock, validating RLS/policy/grants, running live
  restricted `polymatik_app` login + cross-tenant RLS isolation + CAS conflict +
  tombstone + `DELETE` rejection (`42501`) + fixture cleanup.

Agent-run Windows checks & live execution (18 December 2026):
- Operator unit tests & `--plan`: `node --test tests/spikes/dev-learn-rollout.test.mjs`
  → **2/2 passed**; ESLint `--max-warnings=0` & Prettier → **0 errors**.
- Neon child rollout (`node scripts/dev-learn-rollout.mjs --apply-child`):
  `br-muddy-bar-zayn69jl` (`ep-muddy-brook-za10nkn1`), `commit_state: "committed"`,
  `migrations_applied: ["0012"]`, `restricted_login_tested: true`,
  `rls_isolation_tested: true`, `cas_conflict_tested: true`,
  `tombstone_tested: true`, `delete_rejected: true`, `fixtures_removed: true`,
  `production_changed: false`.
- Neon shared development rollout (`node scripts/dev-learn-rollout.mjs --apply-development`):
  `br-noisy-poetry-zaka8dav` (`ep-muddy-lab-za9hvwfl`), `commit_state: "committed"`,
  `migrations_applied: ["0012"]`, `restricted_login_tested: true`,
  `rls_isolation_tested: true`, `cas_conflict_tested: true`,
  `tombstone_tested: true`, `delete_rejected: true`, `fixtures_removed: true`,
  `production_changed: false`.
- Preview packaging & local `workerd` checkpoint smoke (`node scripts/cloudflare-preview.mjs`):
  passed (`polymatik-api-preview` `323.47 KiB / 66.71 KiB gzip`,
  `polymatik-web-preview` `3173.32 KiB / 615.46 KiB gzip`, checkpoint smoke `1/1`).
- Live Cloudflare preview deploy:
  - `polymatik-api-preview` (`https://polymatik-api-preview.remyoreo11.workers.dev`):
    deployed Version ID `43d99347-41fc-4577-88fc-650928b82efa` (`10 ms` startup,
    `FEED_RANKING_POLICY=interest-pool-v2`).
  - `polymatik-web-preview` (`https://polymatik-web-preview.remyoreo11.workers.dev`):
    deployed Version ID `6b1cad01-6ce2-4e9b-869d-874c90314af1` (`26 ms` startup,
    6 modified static assets uploaded).
- Live preview smoke (`node scripts/smoke-cloudflare-preview.mjs` + Learn/Library probes):
  **9/9** passed (`api-health`, `api-catalog`, `web-home`, `web-detail`,
  `api-unsigned`, `web-unsigned`, `web-learn-closed`, `api-videos`,
  `web-video-detail`) plus **4/4** probes (`api-learn-unsigned` `401 no-store`,
  `api-learn-forged` `401 no-store`, `web-learn-bff-unsigned` `401 no-store`,
  `web-library-page` `200 private, no-cache, no-store`).
- Mobile Hermes bundle export (`expo export --platform ios --platform android`):
  passed (`2.9MB` Android `entry-80c46e297dcefc3ce297334361642a88.hbc`,
  `2.8MB` iOS `entry-7fe80b50efaa921bb5d3f23b41a74a4c.hbc`).

Open owner-gated items remain:
- Provisioning restricted `polymatik_evidence_reader` LOGIN + dedicated
  `EVIDENCE_HYPERDRIVE` binding + human-reviewed CC-BY 4.0 pilot text (`M2-03`).
- Live browser & Expo Go interactive walkthroughs + human curriculum review
  before lifting the hosted `/learn` gate.

### 2026-12-18 — M2-02 / M2-03 Direct PostgreSQL Evidence Reader & Pilot CLI + M3-02d Cross-Platform Durable Account Learn Sync

Owner directs proceeding with items 2 (`M2-02 / M2-03`) and 4 (`M3-02d`).
Inspected `0007_evidence_storage.sql`, `0008_evidence_query_policy.sql`,
`0010_account_study.sql`, `apps/api/src/{worker,index,study,evidence-gateway}.ts`,
`packages/{domain-types,api-client}`, `apps/web/src/study-{api,server}.ts`,
`apps/mobile/src/{learn,study}.ts`, and `services/agent/src/polymatik_agent/evidence*.py`.
Preserved all concurrent uncommitted web Watch-later queue shelf files untouched
and made zero package installs, zero remote SQL executions, zero deployments,
and zero edits to immutable migrations `0001`–`0011`.

Implemented:
- **`M2-02 / M2-03` (Direct PostgreSQL Evidence Reader & Rights-Cleared Pilot CLI):**
  - `apps/api/src/evidence-postgres.ts`: privilege-separated `postgresEvidenceReader`
    and `workerEvidenceReader` strictly binding to dedicated optional
    `EVIDENCE_HYPERDRIVE` (`polymatik_evidence_reader` role; never reuses
    `HYPERDRIVE`). Executes `BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`,
    sets `set_config('polymatik.evidence_query', $1, true)`, enforces per-source
    quotation caps (`<= 5` total, `<= 2` per source, `<= 240` chars/quote,
    `<= 1000` chars/source), distinguishes `quotation_unavailable` vs `no_evidence`
    vs `evidence`, and validates via `isEvidenceResponse`.
  - `apps/api/src/worker.ts`: falls back from `evidenceGateway(env)` to
    `workerEvidenceReader(env, ctx)` when `EVIDENCE_SERVICE_ORIGIN` is unset.
  - `services/agent/src/polymatik_agent/evidence_pilot.py`: file-only
    `PilotCandidate`, `build_pilot_package`, `inspect_pilot_package`, and
    `--plan` CLI compatible with `evidence_cli.validate_package` and
    `EvidenceEditor` (fails closed on pending rights or checksum tamper; zero DB writes).
  - Tests: `tests/contracts/evidence-postgres.test.mjs` (3 tests),
    `services/agent/tests/test_evidence_pilot.py` (2 tests).
- **`M3-02d` (Cross-Platform Durable Account Learn Sync):**
  - `packages/domain-types/src/learn-account.ts` (+ `./learn-account` export in
    `packages/domain-types/package.json`): bounded `LearnPathRecord` (<= 20 steps,
    <= 2,000-char reflection, <= 32 KiB JSONB), `LearnPathSnapshot`, `LearnPathUpdate`,
    `learnPathTarget`, `learnPathBody`, and strict validators.
  - `db/migrations/0012_account_learn_paths.sql` (local-only, unapplied):
    `polymatik.learning_path_records` with forced RLS `own_learning_path_records`,
    50-path slot cap (`0..49`), 32 KiB JSONB cap, tombstone NULL record CHECK,
    and limited `SELECT, INSERT, UPDATE` grant to `polymatik_app`.
  - `apps/api/src/learn-storage.ts`, `apps/api/src/index.ts`, `apps/api/src/worker.ts`:
    `postgresLearnStorage` + `workerLearnStorage` and authenticated
    `GET/PUT /v2/learn/paths/{id}` (`library:read`/`library:write`, `409 learn_conflict`
    CAS, `409 learn_limit` at 50 paths, tombstone support, `no-store`).
  - `packages/api-client/src/index.ts`: typed `learnPath(id, update?, token?, signal?)`.
  - `apps/web/src/learn-api.ts`, `apps/web/src/learn-server.ts`,
    `apps/web/app/api/account/v2/learn/paths/[id]/route.ts`: same-origin cookie +
    `x-polymatik-account` BFF proxy (zero edits to concurrent web UI files).
  - `apps/mobile/src/learn-account.ts`, `apps/mobile/src/components/discovery-session.tsx`,
    `apps/mobile/src/components/learn-workspace.tsx`: explicit signed-in
    **Account sync** card in `Notes & Review` (`Save to account`, `Load from account`,
    `Clear account record`, and draft-preserving `409 learn_conflict` →
    `Reload account copy`; zero background writes; zero mastery scoring).
  - Tests: `tests/contracts/learn-account.test.mjs` (4 tests) and 3rd Expo Router
    test in `apps/mobile/tests/mobile-learn.test.tsx`.

Agent-run Windows checks (18 December 2026):
- Node contracts: `node --test tests/contracts/evidence-postgres.test.mjs tests/contracts/evidence-workspace.test.mjs tests/contracts/learn-account.test.mjs tests/contracts/learn-mobile.test.mjs tests/contracts/api-client.test.mjs tests/contracts/study-mobile.test.mjs tests/contracts/study-storage.test.mjs tests/contracts/study-api.test.mjs tests/contracts/study-web.test.mjs` → **31/31 passed** (`23.7s`).
- OpenAPI drift check: `node scripts/generate-api.mjs --check` → `OpenAPI generation is current.`
- Miniflare API Worker runtime: `POLYMATIK_RUNTIME=miniflare node --test tests/contracts/api-runtime.test.mjs` → **7/7 passed** (`4.16s`).
- Python evidence pilot & suites: `..\..\.venv\Scripts\python.exe -m pytest --basetemp ../../.cache/pytest-tmp tests/test_evidence_pilot.py tests/test_evidence.py tests/test_evidence_editor.py tests/test_evidence_postgres.py` → **49/49 passed** (`1.37s`); Ruff `check` & `format --check` → **0 errors**.
- TypeScript (`tsc --noEmit`): `packages/domain-types`, `packages/api-client`, `apps/api`, `apps/web`, `apps/mobile`, and root `tsconfig.json` → **0 errors** across all 6 configs (also fixing the 4 JSDoc errors in `tests/contracts/evidence-postgres.test.mjs`).
- ESLint (`--max-warnings=0` on new `.mjs` tests) & Prettier → **0 errors**.
- Mobile Jest Expo (all 8 suites): `node node_modules/jest/bin/jest.js --runInBand --watchman=false --cacheDirectory ../../.cache/jest-mobile-v3 --forceExit` → **8/8 suites, 32/32 tests passed** (`142.88s`).

Open owner-gated steps:
- Provisioning restricted `polymatik_evidence_reader` LOGIN + dedicated `EVIDENCE_HYPERDRIVE` binding + human-reviewed CC-BY 4.0 OpenStax pilot text for live `M2-03` indexing.
- Explicit owner SQL approval to apply & verify `db/migrations/0012_account_learn_paths.sql` on Neon child → shared-dev, plus optional preview deploy & human curriculum review before hosted `/learn`.

### 2026-12-18 — M1-05e account Library Continue learning shelf

Owner directs proceeding after the Learn desk/review checkpoint. Inspected the
clean working tree, README/source of truth, backlog, architecture, accepted
shared-development0010/0011 receipts, existing Library/session controls,
account-study adapters, queue contracts, metadata resolver and Worker fixtures.
Used the frontend-design skill to preserve the current visual language. Plan:
reuse account Watch later in Library, test explicit reads, revisions, identity,
cancellation and metadata recovery before implementation, then built Worker
integration and rendered review. Scope/alternatives/files/risks/rollback: docs76.

Implemented an account-bound shelf/controller, explicit Open/Hide, ordered
resume links, reorder/removal and recovery. Canonical metadata never rewrites
stored identities. No optimistic writes or automatic retry after conflict or
uncertain acknowledgement. Session change clears private rows; late results
cannot restore disposed state. No note reads, automatic completion, playback
history, browser persistence, ranking or curriculum change. Shared contracts,
immutable SQL and lockfiles are unchanged.

Agent-run Windows / Node24.22.1 checks (18 December):

- TDD missing-module failure captured in `.cache/library-queue-red.txt`.
  Focused controller/actual-component checks initially **8/8**, then added the
  in-flight Hide/write/reopen check; final study contracts **24/24** via
  `node --test tests/contracts/study*.test.mjs`,
  `.cache/library-queue-study-tests.txt`.
- The initial root `node node_modules/typescript/bin/tsc -p tsconfig.json` and
  web workspace TypeScript check pass; captured
  `.cache/library-queue-final-types.txt` and
  `.cache/library-queue-final-web-types.txt`. Adding the cancellation test exposed
  TypeScript's retained null narrowing across an awaited method; the assertion
  now checks the complete reopened snapshot. Final root rerun has no shelf
  errors, but fails on four typing errors in concurrently added
  `tests/contracts/evidence-postgres.test.mjs` (untyped `passageRows` default and
  resulting `never[]`). Captured `.cache/library-queue-close-types.txt`.
  This separate work is preserved; the whole-repository type gate stays open.
- Repository ESLint passes (`node node_modules/eslint/bin/eslint.js .
  --max-warnings 0`), `.cache/library-queue-final-eslint.txt`. Final affected
  format/diff checks: `.cache/library-queue-close-style.txt`. Markdown is
  intentionally excluded by the repository's existing `.prettierignore`.
- Actual web `vite build` passes, `.cache/library-queue-build.txt`.
  Initial built-worker check failed because the resource-to-Library link was
  inside a client-only editor; moved it into the visible study section and
  rebuilt. No assertion was removed or deadline changed. Final
  `POLYMATIK_RUNTIME=miniflare node --test tests/contracts/web-runtime.test.mjs`
  passes **21/21**, `.cache/library-queue-runtime.txt`.
  Shelf integration uses actual adapters/BFF/API and deterministic Neon/storage
  doubles, proving accepted removal preserves the independent note/tombstone
  and a mismatched expected account exposes no private rows. This is not live
  Neon/Google/browser acceptance.
- `node tests/helpers/library-queue-browser.mjs --build-only` passes actual
  component bundle/startup preflight, `.cache/library-queue-bundle.txt`.
  Initial helper accessed `window.fetch` too early for that preflight; moved
  capture into the browser effect. No shim bypass or rendered claim.

Computer Use attempted `cua.getState()`: native pipe missing and browser access
host unavailable. No browser surfaces, screenshot or keyboard/responsive/live
queue walkthrough were available. Synthetic review command is in docs76
(`http://127.0.0.1:5194/`); actual signed-in development route is `/library`.
Rendered/live acceptance stays open. No AI/evaluation delta applies. No SQL,
provider, install, Git write/push or deployment ran for this ticket. Concurrent
evidence-reader/Python pilot edits appeared during verification and are preserved
outside this ticket; no completion or deployment claim is made for that work.

Next: rendered Library → video → notes → Library acceptance and existing Learn
curriculum review, then separately scope durable account path progress.

### 2026-12-17 — Preview mobile PKCE `social/init` fix & live `interest-pool-v2` activation

- **Mobile PKCE handoff live fix (`apps/web/src/mobile-auth-handoff.ts`):**
  live probing caught `GET /api/auth/mobile/start` returning `502` because
  Neon Auth `/sign-in/social` returns its own `/neondb/auth/sign-in/social/init?token=...`
  redirect URL before redirecting to `accounts.google.com`. Updated
  `isGoogleAuthorizeUrl` to allow `accounts.google.com` or the configured
  `NEON_AUTH_BASE_URL` `/sign-in/social/init` path, added regression test in
  `tests/contracts/auth-mobile-handoff.test.mjs` (**3/3** pass), and
  redeployed `polymatik-web-preview` (`df6b47ea-6944-4a0f-8177-cd106dd2bb51`).
  Live probe confirmed `302` redirect to `social/init`, `polymatik_mobile_pkce`
  cookie set, and `cache-control: no-store`.
- **Preview `interest-pool-v2` activation (`apps/api/deploy/preview/wrangler.json` & `scripts/cloudflare-preview.mjs`):**
  set `FEED_RANKING_POLICY=interest-pool-v2`, updated preview config validator,
  and redeployed `polymatik-api-preview` (`d4680621-2cd7-4d59-a3f9-fef605d02a4d`).
  `node scripts/smoke-cloudflare-preview.mjs` passed **9/9**.

### 2026-12-17 — Preview deployment, Hermes export & shared-dev `0010`/`0011` Neon rollout

Owner authorizes preview deployment, Hermes export check, and Neon
`0010`/`0011` rollout.

Added:
- `scripts/dev-study-feed-rollout.mjs`: bounded operator applying pending
  `0010` (`27579b279e4058f2d48514fb3cfbf4687909a87ffd2d8f9eb9c58bbfafa24b4e`)
  and `0011` (`048c3c0f2cb4f7b1afabfe76ca966267064052cc74a84c5c9171dbdae54e0b19`)
  on `rehearsal` (`br-muddy-bar-zayn69jl`) or `development`
  (`br-noisy-poetry-zaka8dav`) with checksum ledger checks, restricted
  `polymatik_app` login + concurrent writer verification, `feed_batches_policy_check`
  verification, and `EXPLAIN (ANALYZE, FORMAT JSON)` on
  `postgresInterestAwareFeedCandidates`. Production strictly excluded.
- `tests/spikes/dev-study-feed-rollout.test.mjs`: 2 unit tests covering plan
  pinning, atomic `0010`+`0011` / `0011`-only application, and constraint
  verification.

Agent-run Windows checks & live execution (17 Dec 2026):
- Preview packaging & local `workerd` checkpoint smoke: `node scripts/cloudflare-preview.mjs`
  passed (with workspace-local `.cache` Wrangler log/config env).
- Live Cloudflare preview deploy:
  - `polymatik-api-preview` (`https://polymatik-api-preview.remyoreo11.workers.dev`)
    deployed (`c4f5e3d1-3f1d-4154-bd17-f5825045437c`).
  - `polymatik-web-preview` (`https://polymatik-web-preview.remyoreo11.workers.dev`)
    deployed (`d3c90df4-f8de-43c5-bf8f-4e4bc0e36123`).
- Live preview smoke: `node scripts/smoke-cloudflare-preview.mjs` passed
  **9/9** (`api-health`, `api-catalog`, `web-home`, `web-detail`, `api-unsigned`,
  `web-unsigned`, `web-learn-closed`, `api-videos`, `web-video-detail`), plus
  mobile auth boundary probes (`/api/auth/mobile/start` `422`, `/exchange` `422`,
  `/v1/me` forged Bearer `401`, all `cache-control: no-store`).
- Mobile Hermes export: `expo export --platform ios --platform android --max-workers 2`
  passed (`2.8MB` iOS / `2.9MB` Android `.hbc` bundles).
- Rollout unit tests: `node --test tests/spikes/dev-study-feed-rollout.test.mjs tests/spikes/study-rollout.test.mjs`
  passed **21/21**.
- Neon child rollout (`--apply-child` on `br-muddy-bar-zayn69jl` / `ep-muddy-brook-za10nkn1`):
  `commit_state: "committed"`, `migrations_applied: ["0011"]`,
  `feed_policy_constraint_verified: true`, `study_restricted_login_tested: true`,
  `study_concurrency_tested: true`, `study_fixtures_removed: true`,
  `interest_pool_explain`: `pool_count: 100`, `execution_time_ms: 1.97`,
  `planning_time_ms: 4.64`, `actual_rows: 101`, `production_changed: false`.
- Neon shared-development rollout (`--apply-development` on `br-noisy-poetry-zaka8dav` / `ep-muddy-lab-za9hvwfl`):
  `commit_state: "committed"`, `migrations_applied: ["0010", "0011"]`,
  `feed_policy_constraint_verified: true`, `study_restricted_login_tested: true`,
  `study_concurrency_tested: true`, `study_fixtures_removed: true`,
  `interest_pool_explain`: `pool_count: 100`, `execution_time_ms: 1.35`,
  `planning_time_ms: 1.06`, `actual_rows: 101`, `production_changed: false`.

Open gates: optional `FEED_RANKING_POLICY=interest-pool-v2` activation on
`polymatik-api-preview`, browser/Expo Go interactive Google sign-in &
study/learn walkthrough, human curriculum review before hosted `/learn`, and
`CD-03b` live discovery pilot.

### 2026-12-17 — M3-02c web learning review workspace

Owner says proceed after the learning desk. Inspected the actual working tree,
README/source of truth, backlog, existing path/notebook/journey/preview helper
and tests. Preserved child0010 reconciliation and concurrent mobile/CD08b feed
work, including its separate0011 preparation. This ticket makes no SQL change
or claim about the remote state of those parallel features.

New learning-review.ts freezes the selected existing path examples with visible
reasons, validates input through checkPractice, retains support/check ordering,
allows skip/navigation and merges only explicitly attempted outcomes. The merge
refuses stale attempted practice state as a whole; completion/current step,
confidence/reflections and unattempted examples are preserved. New TSX review
component provides an intentional-input question workspace, on-demand worked
support/reflections, existing HTTPS readings, summary, leave/unload warnings and
optional recording. Raw inputs remain in component memory. The desk/journey mount
review mode and scoped responsive styles reuse existing controls/tokens.

Changed files: new apps/web/src/learning-review.ts and
apps/web/app/learning-review.tsx; learning-desk.tsx, learning-journey.tsx,
globals.css; new catalog-learning-review.test.mjs; additive web-runtime Learn
expectations; README, AGENTS and docs04/20/24/73/75. The large journey indentation
diff comes from wrapping the existing lesson in the review/lesson conditional;
the source-backed lesson content and five numeric exercises are unchanged.

Tests written first; missing-module failure in .cache/learning-review-red.txt.
Agent Windows/Node24.22.1 results:

- Six new model/actual-component SSR tests, plus the existing nine path/notebook
  tests: 15/15 pass; .cache/learning-review-tests.txt. Covers fixed selection,
  bounds/executable input, support/check ordering, stale atomic refusal and
  preservation of status/current/unattempted outcomes, malformed version/identity,
  and actual TSX markup with notes/answers/support closed before intent. The
  first SSR assertion assumed lower-case maxLength serialization; a
  case-insensitive attribute check retains the same value/requirement.
- Root TypeScript and web TypeScript exit0;
  .cache/learning-review-root-types.txt and learning-review-web-types.txt.
- Repository ESLint exit0; .cache/learning-review-eslint.txt. Existing config
  covers JS/MJS; TS/TSX are checked by TypeScript, not claimed linted by ESLint.
  Affected seven-file Prettier check exits0;
  .cache/learning-review-format-check.txt. git diff --check passes.
- Actual standalone client bundle and Node-global-free startup preflight exit0;
  .cache/learning-review-bundle.txt. It stops at DOM entry and is not a rendered
  workflow or keyboard check.
- Actual web build exits0 and prints Build complete;
  .cache/learning-review-build.txt. Final built-web suite in the existing explicit
  POLYMATIK_RUNTIME=miniflare mode passes21/21 on Miniflare/workerd;
  .cache/learning-review-runtime.txt. Includes actual Learn review launch controls,
  draft/default404/noindex, source/video availability, private/unsigned boundaries,
  hydration graph, streaming and outage behavior. Third-party services remain
  deterministic doubles. No earlier build result substitutes for this run.

Computer Use initialization first reports an inactive/reset kernel. The next
inventory request was not executed: automatic approval review hit the account
usage limit. It was a review failure, not an unsafe-action determination. No
alternate browser route was used to bypass it, and no new screenshot, rendered
review, native confirmation, responsive or keyboard-flow acceptance is claimed.
docs75 provides the copyable actual-client preview and full built-worker commands.

No new learning material, question generator, model/provider, database contract,
dependency or recommendation change; no AI/ranking eval delta is applicable.
Bounded work is five examples and five24-character input strings. No polling or
network request is added per check. Risks are memory loss on forced close/SPA
navigation, shared-browser progress privacy and support order being an interaction
record rather than a validated recall measure. Revert only the review modules,
mount/launch controls and scoped styles to roll back; existing path/notebook keys
remain compatible. No Git write/push, SQL, install or deployment occurred here.
Next exact ticket: rendered learner/curriculum review of the complete lesson →
reflection → review → revisit loop before hosted Learn, then separately scope
durable account path records.

### 2026-12-17 — CD-08b feature-flagged `interest-pool-v2` activation & additive `0011_feed_policy_v2.sql`

Owner directs proceeding to the next meaningful milestone after `M3-02m`.
Wired `CD-08a`'s evaluated `interest-pool-v2` retrieval and publisher diversity
ranker behind the fail-closed Worker feature flag `FEED_RANKING_POLICY` while
preserving `subjects-v1` as the exact active default. No remote SQL or
deployment ran.

Added / updated:
- `db/migrations/0011_feed_policy_v2.sql`: local-only additive migration
  widening `polymatik.feed_batches.policy` CHECK constraint from
  `policy = 'subjects-v1'` to `policy IN ('subjects-v1', 'interest-pool-v2')`;
  preserves `0001`–`0010` immutable migrations, RLS, and grants.
- `apps/api/src/feed.ts` & `apps/api/src/feed-retrieval.ts`: added
  `isFeedRankingPolicy` and fail-closed `resolveFeedRankingPolicy(env)`,
  kept an acyclic module graph by moving `rankFeedV2`/`rankFeedWithPolicy` into
  `feed.ts` (re-exported by `feed-retrieval.ts`), and added optional `policy`
  support to `persistedFeedPage` incorporating `policy` into the SHA-256 batch
  fingerprint so policy toggles and rollbacks never mix batches.
- `apps/api/src/feed-storage.ts`: parameterized optional `policy` on
  `postgresFeedStorage.batch(...)` (default `'subjects-v1'`, validated before
  connecting).
- `apps/api/src/index.ts` & `apps/api/src/worker.ts`: wired `feedPolicy` and
  2-arg `feedCandidates(input, interests)` so `FEED_RANKING_POLICY=interest-pool-v2`
  selects `postgresInterestAwareFeedCandidates(catalogV2Query)` while default
  `subjects-v1` keeps `postgresFeedCandidates(catalogV2Query)` unchanged.
- Tests & docs: added `tests/contracts/feed-policy-flag.test.mjs` (4 Node
  tests) and updated `docs/70_INTEREST_AWARE_FEED_RETRIEVAL.md`.

Agent-run Windows checks (17 Dec 2026):
- TDD Red: `node --test tests/contracts/feed-policy-flag.test.mjs` failed with
  missing `resolveFeedRankingPolicy` export.
- Feed contracts: `node --test tests/contracts/feed*.test.mjs` passed **36/36**
  (`4.6s`).
- Miniflare API runtime: `POLYMATIK_RUNTIME=miniflare node --test tests/contracts/api-runtime.test.mjs`
  passed **7/7** (`11.6s`).
- Offline A/B & ablation evaluation: `node tests/evaluation/feed-ab-comparison.mjs`
  confirmed exact deterministic digest
  `0cb313904cf21e364c23fca2e683cc90d758d16ec034e588189c1446179f0f37`
  (`feed_model_calls = 0`, zero regressions).
- TypeScript, lint & format: `tsc --noEmit` (`apps/api` + root),
  `eslint . --max-warnings 0`, and Prettier passed.

Open gates: explicit owner SQL approval to apply `0011_feed_policy_v2.sql` on
Neon, real Neon `EXPLAIN ANALYZE`, and preview deployment with
`FEED_RANKING_POLICY=interest-pool-v2` remain open.

### 2026-12-17 — M3-02m mobile Learn & Study workspace (Udemy / DeepLearning.AI mobile UX)

Owner requests upgrading the mobile Learn & Study experience to conventional
state-of-the-art mobile learning UX modeled on Udemy and DeepLearning.AI. Built
with zero new packages, lockfile edits, SQL, or changes to concurrent web Learn
files (`apps/web/app/learning-*`, `docs/73`).

Added / updated:
- `apps/mobile/src/learn.ts`: pure TS model mirroring the verified five-step
  draft Mathematics-to-Physics editorial path (`functions-to-motion`),
  deterministic `rateWindowSample` (`h = 1, 0.5, 0.1, 0.01`), numeric
  `checkMobilePractice`, reversible `updateMobileStep` & `editMobileReflection`
  (2,000-char plain-text cap), transparent `computeLearningReview`,
  `computeNextLesson`, and `computeCompletionSummary`.
- `apps/mobile/src/components/discovery-session.tsx`: added session-scoped
  `session.learn` state (`progress`, `notebook`, `setActiveLesson`,
  `updateStep`, `editReflection`, `resetProgress`, `clearNotebook`) so switching
  tabs or opening companion catalog resources never loses in-session notes or
  lesson state.
- `apps/mobile/src/components/learn-workspace.tsx` &
  `apps/mobile/src/app/(tabs)/learn.tsx`: built Udemy/DeepLearning.AI-style
  mobile Learn & Study workspace featuring top progress bar (`X of 5 lessons
  completed`), smart **Continue / Review** resume CTA with explicit reason,
  collapsible prerequisites/outcomes, 3-tab segmented switcher (**`Lesson`** |
  **`Curriculum`** | **`Notes & Review`**), Lesson 3 interactive rate-window
  micro-lab, validated HTTPS primary source readings (`isSafeHttpsUrl` +
  `Linking.openURL` + error feedback), inline numerical Concept Checks with
  worked explanations, reversible status/confidence/revisit pills, per-lesson
  reflection notebook, two-step Clear notebook confirmation + independent Reset
  path progress, and a signed-in **Watch later** video study queue manager
  (`Up`/`Down`/`Remove`/Open via `/v2/study/queue`) inside **Curriculum**.
- Tests & docs: created `tests/contracts/learn-mobile.test.mjs` (2 Node tests),
  created `apps/mobile/tests/mobile-learn.test.tsx` (2 Expo Router Jest tests),
  and updated `apps/mobile/README.md`.

Agent-run Windows checks (17 Dec 2026):
- TDD Red: `node --test tests/contracts/learn-mobile.test.mjs` failed with
  `ERR_MODULE_NOT_FOUND` for absent `apps/mobile/src/learn.ts`.
- Mobile contracts: `node --test tests/contracts/learn-mobile.test.mjs tests/contracts/study-mobile.test.mjs tests/contracts/library-mobile.test.mjs tests/contracts/catalog-mobile.test.mjs tests/contracts/auth-mobile*.test.mjs`
  passed **20/20** (`1.7s`).
- Mobile Jest Expo (all 8 suites): `mobile-learn.test.tsx` (2/2),
  `mobile-study.test.tsx` (3/3), `mobile-research.test.tsx` (2/2),
  `mobile-account.test.tsx` (2/2), `mobile-auth.test.tsx` (3/3),
  `catalog-detail.test.tsx` (4/4), `discovery.test.tsx` (8/8),
  `navigation.test.tsx` (7/7) → **31/31 passed** (`8/8` suites).
- TypeScript: `tsc --noEmit` passed for `apps/mobile` and root `tsconfig.json`.
- Lint & format: `eslint . --max-warnings 0` and Prettier passed.

Open gates: preview deployment of `apps/api` + `apps/web` mobile auth routes,
shared-development `0010` study migration rollout, Hermes export
(`pnpm build:mobile:check`), human curriculum review, and physical Expo Go
iOS/Android walkthrough remain open.

### 2026-12-17 — M1-05m-c mobile private Video Study notes & Watch later queue

Owner directs proceeding with next implementation after `M2-04m`. Completed
native mobile parity for all live v2 account study endpoints
(`GET/PUT /v2/study/notes/{id}` and `GET/PUT /v2/study/queue`) reusing
`@polymatik/api-client` and `@polymatik/domain-types/study` with zero new
packages, lockfile edits, SQL, or backend changes.

Added / updated:
- `apps/mobile/src/study.ts`: pure TS helpers (`parseStudyTimestamp`,
  `formatStudyTimestamp`, `toggleQueueId`, `moveQueueId`, `loadMobileStudyNote`,
  `saveMobileStudyNote`, `loadMobileStudyQueue`, `saveMobileStudyQueue`)
  enforcing strict client bounds (8,000-char plain-text notes, 0..86,400s manual
  timestamps, 20-slot unique Watch later queue) before network calls and
  separating `ready`, `conflict`, `limit`, `invalid`, `not-found`,
  `unauthenticated`, `unavailable`, and `aborted` outcomes.
- `apps/mobile/src/components/discovery-session.tsx`: exposed encapsulated
  `session.account.loadStudyNote`, `saveStudyNote`, `loadStudyQueue`, and
  `saveStudyQueue` keeping raw Bearer tokens private in `tokenRef` with
  automatic `401` session wipe.
- `apps/mobile/src/components/video-study.tsx` &
  `apps/mobile/src/app/resources/[id].tsx`: built and mounted `VideoStudy`
  strictly when `resource.kind === 'Video'`, supporting signed-out sign-in
  prompt, signed-in Watch later toggle (`N / 20`), revisioned notes/timestamps,
  independent **Watched**/**Practiced** toggles (explicitly never tracking
  playback or claiming mastery), tombstone deletion, `409 study_limit` feedback,
  and draft-preserving `409 study_conflict` recovery (**Reload account copy**).
- Tests & docs: created `tests/contracts/study-mobile.test.mjs` (3 Node tests
  against real `createApi` + `createManagedBearerVerifier`), created
  `apps/mobile/tests/mobile-study.test.tsx` (3 Expo Router Jest tests), and
  updated `apps/mobile/README.md`.

Agent-run Windows checks (17 Dec 2026):
- TDD Red: `node --test tests/contracts/study-mobile.test.mjs` failed with
  `ERR_MODULE_NOT_FOUND` for absent `apps/mobile/src/study.ts`.
- Contracts: `node --test tests/contracts/study*.test.mjs tests/contracts/library-mobile.test.mjs tests/contracts/catalog-mobile.test.mjs tests/contracts/auth-mobile*.test.mjs`
  passed **30/30** (`0.9s`).
- Mobile Jest Expo (all 7 suites): `mobile-study.test.tsx` (3/3),
  `mobile-research.test.tsx` (2/2), `mobile-account.test.tsx` (2/2),
  `mobile-auth.test.tsx` (3/3), `catalog-detail.test.tsx` (4/4),
  `discovery.test.tsx` (8/8), `navigation.test.tsx` (7/7) → **29/29 passed**
  (`7/7` suites, `49.6s`).
- TypeScript: `tsc --noEmit` passed for `apps/mobile` and root `tsconfig.json`.
- Lint & format: `eslint . --max-warnings 0` and Prettier passed.

Open gates: preview deployment of `apps/api` + `apps/web` mobile auth routes,
shared-development `0010` study migration rollout, Hermes export
(`pnpm build:mobile:check`), and physical Expo Go iOS/Android walkthrough remain
open.

### 2026-12-17 — M2-04m mobile Resource Research deep-dive UI

Owner directs proceeding with implementation after `M1-05m-b`. Built the native
Expo Resource Research deep-dive UI on `/resources/[id]` reusing the existing
authenticated `POST /v2/evidence/search` contract (`@polymatik/api-client`,
`@polymatik/domain-types/evidence`) with zero new packages, lockfile edits, or
backend changes.

Added / updated:
- `apps/mobile/src/account.ts`: added `searchMobileEvidence` and
  `MobileEvidenceResult` validating Bearer tokens and `evidenceInput` locally
  before network calls and separating `ready`, `invalid`, `unauthenticated`,
  `unavailable`, and `aborted` outcomes.
- `apps/mobile/src/components/discovery-session.tsx`: exposed
  `session.account.searchEvidence(input, signal?)` keeping raw Bearer tokens
  encapsulated in `tokenRef` and wiping account state on `401`.
- `apps/mobile/src/components/resource-research.tsx` &
  `apps/mobile/src/app/resources/[id].tsx`: built and mounted `ResourceResearch`
  with POST-only bounded questions (`maxLength={500}`, never stored in URLs or
  local storage), in-flight **Cancel** (`AbortController`), **Retry** after
  cancel or `503` unavailability, clickable validated HTTPS source and license
  links (`isSafeHttpsUrl` + `Linking.openURL` + error/Retry), honest
  `no_evidence` / `quotation_unavailable` messages, always-displayed
  `limitations`, state reset on resource change or sign-out, and an honest
  signed-out sign-in prompt.
- Tests & docs: added 4th Node contract test in
  `tests/contracts/library-mobile.test.mjs`, created
  `apps/mobile/tests/mobile-research.test.tsx` (2 Expo Router Jest tests), and
  updated `apps/mobile/README.md`.

Agent-run Windows checks (17 Dec 2026):
- TDD Red: `node --test tests/contracts/library-mobile.test.mjs` failed with
  missing `searchMobileEvidence` export in `apps/mobile/src/account.ts`.
- Contracts: `node --test tests/contracts/library*.test.mjs tests/contracts/evidence-workspace.test.mjs tests/contracts/catalog-mobile.test.mjs tests/contracts/auth-mobile*.test.mjs`
  passed **45/45** (`1.6s`).
- Mobile Jest Expo (all 6 suites): `mobile-research.test.tsx` (2/2),
  `mobile-account.test.tsx` (2/2), `mobile-auth.test.tsx` (3/3),
  `catalog-detail.test.tsx` (4/4), `discovery.test.tsx` (8/8),
  `navigation.test.tsx` (7/7) → **26/26 passed** (`6/6` suites, `43.8s`).
- TypeScript: `tsc --noEmit` passed for `apps/mobile` and root `tsconfig.json`.
- Lint & format: `eslint . --max-warnings 0` and Prettier passed.

Open gates: preview deployment of `apps/api` + `apps/web` mobile auth routes,
Hermes export (`pnpm build:mobile:check`), and physical Expo Go iOS/Android
rendered, VoiceOver, and signed-in research walkthrough remain open.

### 2026-12-17 — M1-05m-b authenticated mobile Account Library, Interests & For you parity

Owner directs proceeding after `M1-01m-b`. Connected signed-in `apps/mobile`
screens to the verified SecureStore Bearer session and existing v2 account
contracts (`@polymatik/api-client`, `@polymatik/domain-types/account-v2`,
`@polymatik/domain-types/feed`) with zero new dependencies or backend changes.

Added / updated:
- `apps/mobile/src/account.ts`: pure TS client wrappers (`loadMobileAccountLibrary`,
  `setMobileAccountSaved`, `loadMobileInterests`, `saveMobileInterests`,
  `resetMobileInterests`, `loadMobileFeedPage`, `setMobileFeedDismissed`,
  `interestBrowseOrder`, `formatFeedReason`) validating bearer tokens locally
  before network calls and separating `unauthenticated`, `changed` (`409
  feed_changed`), `invalid`, `not-found`, `unavailable`, and `aborted` outcomes.
- `apps/mobile/src/components/discovery-session.tsx`: exposes `session.account`
  keeping raw Bearer tokens encapsulated in `tokenRef`, hydrating Interests and
  Account Library IDs on sign-in, wiping account state immediately on sign-out
  or `401`, and stabilizing `rememberResources` via `savedSetRef` (fixing a real
  hydration re-fetch loop caught during Jest integration testing).
- `apps/mobile/src/components/discovery-screen.tsx` & `src/app/resources/[id].tsx`:
  adds signed-in **`Explore all` / `For you`** toggle on Discover with
  transparent recommendation reasons, `FEED_CHANGED` refresh recovery, and
  persisted `PUT/DELETE /v2/feed/dismissals/{id}` with Undo; routes signed-in
  saves/removals to the private Account Library with immediate cross-tab
  visibility in eagerly mounted `NativeTabs`; keeps anonymous session saves
  strictly separate when signed out.
- `apps/mobile/src/app/(tabs)/profile.tsx`: adds signed-in **Your subjects**
  editor (14 persisted subjects in owner browse order, 5-subject cap, Save and
  Reset actions).
- Tests & docs: `tests/contracts/library-mobile.test.mjs` (3 Node tests against
  real `createApi` + `createManagedBearerVerifier`),
  `apps/mobile/tests/mobile-account.test.tsx` (2 Expo Router Jest tests), and
  `apps/mobile/README.md`.

Agent-run Windows checks (17 Dec 2026):
- TDD Red: `node --test tests/contracts/library-mobile.test.mjs` failed with
  `ERR_MODULE_NOT_FOUND` for absent `apps/mobile/src/account.ts`.
- Library + mobile catalog + mobile auth contracts: `node --test tests/contracts/library*.test.mjs tests/contracts/catalog-mobile.test.mjs tests/contracts/auth-mobile*.test.mjs`
  passed **39/39** (`2.1s`).
- Mobile Jest Expo (all 5 suites): `mobile-account.test.tsx` (2/2),
  `mobile-auth.test.tsx` (3/3), `catalog-detail.test.tsx` (4/4),
  `discovery.test.tsx` (8/8), `navigation.test.tsx` (7/7) → **24/24 passed**
  (`5/5` suites, `52.0s`).
- TypeScript: `tsc --noEmit` passed for `apps/mobile` and root `tsconfig.json`.
- Lint & format: `eslint . --max-warnings 0` and Prettier passed.

Open gates: preview deployment of `apps/api` + `apps/web` mobile auth routes,
Hermes export (`pnpm build:mobile:check`), and physical Expo Go iOS/Android
rendered, VoiceOver, and signed-in walkthrough verification remain open.

### 2026-12-17 — M1-01m-b live mobile PKCE sign-in, SecureStore session & mounted Bearer API

Owner explicitly approves Option A (`docs/74`) to proceed with `M1-01m-b`.

Installed & wired:
- Exact SDK 58 bundled modules installed with `pnpm@10.34.2 --ignore-scripts`:
  `expo-secure-store@58.0.2`, `expo-web-browser@58.0.6`, `expo-crypto@58.0.7`
  (`apps/mobile/package.json` + `pnpm-lock.yaml`).
- `apps/api/src/managed-session.ts`, `worker.ts`, `index.ts`: exported
  `hasManagedAuthConfig(env)`, conditionally mounted `verifyBearer` in
  `worker.ts`, and allowed omitted `Origin` on non-GET private mutations only
  when `Authorization: Bearer` is present, `Cookie` is absent, and
  `verifyBearer` is mounted.
- `apps/web/src/mobile-auth-handoff.ts` + 4 Next.js App Router endpoints
  (`/api/auth/mobile/start`, `/complete`, `/exchange`, `/sign-out`): stateless
  HMAC-SHA256 PKCE cookie + 90-second AES-256-GCM encrypted exchange code
  (derived from existing `NEON_AUTH_COOKIE_SECRET`; raw tokens never placed in
  deep links; strict `accounts.google.com` redirect check; server-side
  `/sign-out` revocation). Existing web `/api/auth/[...all]` untouched.
- `apps/mobile/src/secure-store.ts`, `auth.ts`, `discovery-session.tsx`,
  `(auth)/sign-in.tsx`, `(tabs)/profile.tsx`: hardware-backed SecureStore
  persistence (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`), `expo-crypto` PKCE S256
  generation, `WebBrowser.openAuthSessionAsync` system-browser sign-in,
  automatic token verification & revoked-token cleanup on mount, and live
  **Continue with Google** / **Sign out** UI when `EXPO_PUBLIC_AUTH_ORIGIN` and
  `EXPO_PUBLIC_API_ORIGIN` are configured (preserving honest offline placeholder
  when unset).
- Tests: `tests/contracts/auth-mobile-handoff.test.mjs` (3 Node tests),
  `apps/mobile/tests/mobile-auth.test.tsx` (3 Expo Router Jest tests).

Agent-run Windows checks (17 Dec 2026):
- TDD Red: `node --test tests/contracts/auth-mobile-handoff.test.mjs` failed
  with `ERR_MODULE_NOT_FOUND` for absent `apps/web/src/mobile-auth-handoff.ts`.
- All auth contracts: `node --test tests/contracts/auth*.test.mjs` passed
  **32/32** (`59.6s`).
- Mobile config & toolchain contracts: `node --test tests/contracts/mobile-config.test.mjs tests/contracts/mobile-toolchain.test.mjs`
  passed **6/6** (confirming exact SDK 58 peer/bundled-module compatibility and
  intact `terminal-link` / `supports-color` links).
- Miniflare API Worker runtime: `POLYMATIK_RUNTIME=miniflare node --test tests/contracts/api-runtime.test.mjs`
  passed **7/7** (`38.2s`).
- Mobile Jest Expo (all 4 suites): `mobile-auth.test.tsx` (3/3),
  `catalog-detail.test.tsx` (4/4), `discovery.test.tsx` (8/8),
  `navigation.test.tsx` (7/7) → **22/22 passed** (`4/4` suites).
- TypeScript: `tsc --noEmit` passed across `apps/api`, `apps/web`,
  `apps/mobile`, and root `tsconfig.json`.
- Lint & format: `eslint . --max-warnings 0` and Prettier passed.

Open gates: web preview deployment (`deploy-preview`) is required before live
hosted `/api/auth/mobile/*` endpoints exist on `polymatik-web-preview.remyoreo11.workers.dev`;
on-device Expo Go iOS/Android Google sign-in + sign-out revocation and Hermes
export (`pnpm build:mobile:check`) remain to be confirmed after deployment.
Next mobile feature ticket: wire authenticated mobile Account Library,
Interests, and personalized **For you** feed using the verified Bearer token.

### 2026-12-17 — M1-01m-a mobile auth compatibility ADR & bearer-session boundary spike

Owner directs proceeding after `UI-08 / M1-05m`. Inspected `apps/api/src/worker.ts`,
`apps/api/src/index.ts`, `apps/api/src/managed-session.ts`,
`packages/api-client/src/index.ts`, `docs/39_WEB_AUTH_AND_PROFILE.md`, and
`apps/mobile/node_modules/expo/bundledNativeModules.json`. Confirmed:
1. `apps/api/src/worker.ts` mounts cookie-only `verifySession` (not `verifyBearer`).
2. `apps/api/src/index.ts:246` rejects non-GET private mutations without an
   allowed browser `Origin`, requiring an explicit CSRF-safe Bearer-only-no-Cookie
   rule before live native writes.
3. Expo Go SDK 58 bundles `expo-secure-store@~58.0.2`, `expo-web-browser@~58.0.6`,
   and `expo-crypto@~58.0.7` (zero custom native build required).

Added / updated:
- `docs/74_MOBILE_AUTH_COMPATIBILITY_ADR.md`: full compatibility ADR comparing
  opaque revocable Bearer revalidation vs 15-min EdDSA JWT vs second IdP, with
  explicit owner approval checklist for `M1-01m-b`.
- `apps/api/src/managed-session.ts`: extracted shared `revalidateOpaqueCookie`
  and added additive, **unmounted** `createManagedBearerVerifier(env, options?)`
  with strict token character/length validation blocking cookie-header injection
  before contacting Neon Auth. `worker.ts` and `index.ts` remain untouched.
- `apps/mobile/src/auth.ts`: pure TS `resolveMobileAuthConfig`,
  `parseMobileAuthCallbackUrl` (accepts only `polymatik://auth/callback?code=...&state=...`,
  rejects raw tokens/fabricated params/foreign schemes/state mismatches),
  `MobileTokenStore`, `createMemoryTokenStore`, and `loadMobileAccountSummary`.
- `apps/mobile/src/app/(tabs)/profile.tsx`: displays honest catalog mode
  (connected vs offline 4-item preview), session Library saved count, and
  appearance toggle while keeping sign-in honestly gated.
- `tests/contracts/auth-mobile-boundary.test.mjs`: 4 TDD tests (auto-included
  in `pnpm test` via `tests/contracts/auth*.test.mjs`).

Agent-run Windows checks (17 Dec 2026):
- TDD Red: `node --test tests/contracts/auth-mobile-boundary.test.mjs` failed
  with `ERR_MODULE_NOT_FOUND` for absent `apps/mobile/src/auth.ts`.
- All auth contracts: `node --test tests/contracts/auth*.test.mjs` passed
  **29/29** (`26.3s`), including two-user isolation, immediate revocation,
  cookie-injection blocking, expiry/outage fail-closed, and callback validation.
- Miniflare API Worker runtime: `POLYMATIK_RUNTIME=miniflare node --test tests/contracts/api-runtime.test.mjs`
  passed **7/7** (`12.6s`).
- Mobile Jest Expo (all 3 suites): `catalog-detail.test.tsx`, `discovery.test.tsx`,
  `navigation.test.tsx` → **19/19 passed** (`55.5s`).
- TypeScript: `tsc --noEmit` passed for `apps/api`, `apps/mobile`, and root
  `tsconfig.json`.
- Lint & format: `eslint . --max-warnings 0` and Prettier passed.

Mandatory stop gate: `M1-01m-b` live mobile sign-in requires explicit owner
approval to install `expo-secure-store`, `expo-web-browser`, and `expo-crypto`,
mount `createManagedBearerVerifier` + the Bearer-only-no-Cookie origin rule on
`apps/api`, and add the PKCE handoff route on `apps/web`. Zero packages,
lockfiles, live routes, SQL, or Git writes changed.

### 2026-12-17 — UI-08 / M1-05m mobile Catalog v2, combined filters, pagination & native resource detail

Owner directs proceeding with mobile implementation. Inspected `apps/mobile`,
`docs/33`, `docs/37`, `packages/api-client`, `packages/domain-types/catalog-v2`,
and `apps/api/src/index.ts` (confirming native requests without a browser
`Origin` header are accepted on public `/v2/resources` routes). Preserved all
concurrent `M3-02b` learning-desk and `0010` child-receipt edits untouched.

Added / updated:
- `apps/mobile/src/api.ts`: pure TS `resolveMobileApiConfig`,
  `loadMobileCatalogPage`, and `loadMobileResourceDetail` (retaining
  `loadApiHealth`, zero RN runtime imports).
- `apps/mobile/src/catalog.ts`: `mobileSubjectFilters` (15-subject owner browse
  order when connected), `mobileKindFilters` (7 formats when connected),
  `selectMobileResources` (primary + `secondary_subjects`, format, text,
  `savedOnly`, `dismissed`), `isMobileResourceId`, `isMobileResource`, and
  `isSafeHttpsUrl`.
- `apps/mobile/src/components/discovery-session.tsx`: resolves `apiConfig` on
  mount and remembers up to 256 validated `CatalogEntry | PreviewResource` items
  in session memory (preserving saved items for Library and immediate detail
  rendering; explicitly session-only, zero account sync).
- `apps/mobile/src/components/discovery-screen.tsx`: virtualized `FlatList`
  replacing unvirtualized card `ScrollView`, horizontal Subject & Content-Type
  filter rails (`>= 44px` touch targets), `AbortController`-cancelled live
  Catalog v2 fetching, `Load more resources` cursor pagination, honest
  `unavailable` + `Retry catalog` state, detail navigation links, preserved
  external **Open source** with error/Retry, and fixed UTF-8 mojibake.
- `apps/mobile/src/components/discovery-icon.tsx`: added `chevron` and `refresh`
  native symbols (`expo-symbols`).
- `apps/mobile/src/app/resources/[id].tsx` & `apps/mobile/src/app/_layout.tsx`:
  native stack Resource Detail screen with breadcrumb metadata, source/publisher/
  note/secondary-subject attribution, honest external-browser video notice,
  session Save toggle, validated HTTPS **Open original source** + Retry, and
  `not-found` / `unavailable` recovery.
- `apps/mobile/package.json`: added `jest.moduleNameMapper` for
  `@babel/runtime/*` (zero dependency/lockfile changes) after Jest caught a real
  pnpm isolated-linking resolution error when transforming sibling workspace
  `packages/domain-types/src/catalog-v2.ts`.
- Tests & docs: `tests/contracts/catalog-mobile.test.mjs` (4 Node tests against
  real `createApi`), `apps/mobile/tests/catalog-detail.test.tsx` (4 Expo Router
  tests), `apps/mobile/README.md`, and `docs/72_MOBILE_CATALOG_V2_AND_DETAILS.md`.

Agent-run Windows checks (17 Dec 2026):
- TDD Red run: `node --test tests/contracts/catalog-mobile.test.mjs` failed with
  `ERR_MODULE_NOT_FOUND` for absent `apps/mobile/src/catalog.ts`.
- Node mobile/API/config/toolchain contracts: `node --test tests/contracts/catalog-mobile.test.mjs tests/contracts/api-client.test.mjs tests/contracts/mobile-config.test.mjs tests/contracts/mobile-toolchain.test.mjs`
  passed **18/18** (`6.6s`).
- All repo catalog contracts: `node --test tests/contracts/catalog*.test.mjs`
  passed **68/68** (`15.5s`).
- Mobile Jest Expo suite (all 3 files with workspace-local `TEMP` and warm cache):
  `tests/catalog-detail.test.tsx` (4/4), `tests/discovery.test.tsx` (8/8),
  `tests/navigation.test.tsx` (7/7) → **19/19 passed** (`3/3` suites).
- TypeScript: `tsc --noEmit` passed across root + all 6 workspaces (`mobile`,
  `api`, `web`, `api-client`, `domain-types`, `ui-tokens`).
- Lint, format & OpenAPI: `eslint . --max-warnings 0`, Prettier `--check` on all
  touched mobile/test/doc files, and `node scripts/generate-api.mjs --check`
  passed.

Limits / open gates: JavaScript Jest Expo tests do not prove native iOS/Android
rendering, VoiceOver, Dynamic Type layout, Hermes bundle export (`pnpm
build:mobile:check`), or live device networking against
`https://polymatik-api-preview.remyoreo11.workers.dev`. Native mobile auth
(`M1-01` Expo OAuth/SecureStore ADR) and persistent device storage remain
separate future tickets. No backend, SQL, lockfile, Git write, or deploy change.

### 2026-12-17 — M3-02b learning desk, local implementation

Owner explicitly prioritizes advancing the Learn page and learning experience.
Inspected current Git status (HEADdfc66b7), README/source of truth, path manifest,
contracts, journey, Learn route/gate, styles and existing tests. Preserved the
seven-file child0010 receipt reconciliation, committed CD04a/CD07/CD08a work and
concurrent mobile changes. No shared-development study SQL is inferred. The
unimplemented test draft for that earlier operator is preserved in ignored
.cache/study-development-test.deferred.mjs rather than registered as working code.

Added learning-desk.ts (bounded browser record, review/continue rules and export),
learning-desk.tsx and use-learning-notebook.ts; mounted them in the existing
journey and extended theme/token-based responsive styles. Added four model tests
in catalog-learning-desk.test.mjs, eight SSR Learn expectations and an actual
component browser helper. README, architecture, backlog, docs62/73 and checkpoint
describe local capabilities and remaining gates. No path/source/numerical content,
API contract, provider, package, database, CI workflow or ranking change.

Tests written first: catalog-learning-desk fails with missing module, captured
.cache/learning-desk-red.txt. Agent Windows/Node24.22.1 checks:

- Focused notebook/path tests: 9/9 pass; .cache/learning-desk-tests.txt. Covers
  explicit resume/review decisions, immutable/reversible edits, bounds/version,
  hostile plain text, stale/corrupt/blocked storage, export, reset isolation and
  escaped-text write/read round trip. Existing five arithmetic checks stay.
- Web TypeScript exits0; .cache/learning-desk-web-types.txt. Focused root test
  types exit0 using ignored .cache/learning-desk-tsconfig.json extending the
  unchanged root settings; .cache/learning-desk-focused-types.txt.
- Repository ESLint exits0 (.cache/learning-desk-repo-eslint.txt). Its existing
  configuration covers JS/MJS; it does not lint TS/TSX. An initial explicit TS
  file invocation produced ignored-file warnings, not a TS lint pass. TS/TSX
  are checked by web TypeScript. Affected Prettier exits0;
  .cache/learning-desk-format-final.txt (all eight affected source/test files).
- Standalone actual client bundle/startup preflight exits0;
  .cache/learning-desk-bundle.txt. Stops at DOM entry and proves no Node-global
  startup dependency; this does not prove DOM rendering or interactions.
- Web build exits0 and reports Build complete; .cache/learning-desk-build.txt.
  Final build after the CSS/control-text finish also exits0 and reports Build
  complete; .cache/learning-desk-build-final.txt.
- Default Wrangler suite cannot start: esbuild reports Access is denied reading
  an ancestor directory and cannot resolve the API entry. No application request
  acceptance follows from that attempt; .cache/learning-desk-runtime.txt.
- Existing explicit POLYMATIK_RUNTIME=miniflare mode passes 21/21 against the
  real built Worker with deterministic local upstreams, retaining all assertions
  and request budgets; .cache/learning-desk-runtime-miniflare.txt. Final rebuilt
  artifact rerun also passes21/21; .cache/learning-desk-runtime-final.txt. Includes new
  Learn controls, default404/query denial, draft/noindex, sources, optional video,
  signed-out/private boundaries, hydration graph and outage handling.
- Initial root TypeScript was blocked by concurrently changing mobile tests;
  .cache/learning-desk-root-types.txt preserves the initial intermediate errors.
  Final root TypeScript now exits0 after those concurrent edits resolve;
  .cache/learning-desk-root-types-final.txt. No mobile files were edited by this
  ticket and no mobile fix is attributed to it. Full workspace recursive types
  and mobile tests are not claimed by the root/web checks.

Computer Use skill read, first initialization timed out, then inventory reports
empty apps/browsers with native list_apps timeout and browser access host
unavailable. No screenshot, rendered responsive/theme/keyboard, multi-tab or
download interaction acceptance is claimed. Copyable local fixture and built-web
commands, review sequence and rollback: docs73. No extra provider/library, network
request or learner tracking is added. At most five bounded records are processed;
save debounce500ms; no AI/offline ranking evaluation delta is applicable.

Remaining risk: shared-browser privacy, storage loss/non-atomic cross-tab updates,
memory-only work loss on forced close/SPA navigation, unreviewed curriculum and
unverified rendered usability. Existing draft gate remains; no hosted Learn
expansion, SQL, install, Git metadata write, push or deployment ran. Revert only
the scoped client/style additions while retaining notebook keys to recover data.
Next specific ticket: rendered beginner-journey/curriculum review, then design
revisioned account path records separately from the pending shared-study rollout.

### 2026-12-16 — owner retained child0010 SQL receipt accepted

Owner reports a successful --check-inventory (CLI8.23.1, no database passwords/SQL)
followed by the already-approved --apply-child command. The complete receipt in
docs68 binds br-muddy-bar-zayn69jl, migration0010 and SHA256
27579b279e4058f2d48514fb3cfbf4687909a87ffd2d8f9eb9c58bbfafa24b4e. It reports
commit_state=committed, migration_applied=false, verified=true, real restricted
LOGIN/concurrency tested, fixtures removed, source unchanged and private data
preserved. Shared development changed=false and deployed=false. This closes the
retained child and actual LOGIN/concurrent-writer SQL gates. Do not repeat those
accepted operations or the historical rollback/cache/inventory probes.

Evidence is owner-reported normal-terminal output, not agent-run remote SQL.
Inspected clean working tree at local HEADdfc66b7 and actual README/source of
truth/backlog/checkpoint/docs65/68/architecture. Preserved the later CD-04a review
planner and CD-07/CD-08a feed work. File-only validation compares this supplied
receipt with studyRolloutPlan's current fixed child/migration/hash and every
acceptance flag. Ignored evidence files:
.cache/study-child-accepted-2026-12-16.json and
.cache/validate-study-acceptance.mjs; validation output is captured in
.cache/study-child-acceptance-validation.txt. The receipt itself carries no exact
code commit/runtime, so the local reconciliation does not invent that binding.

README, docs04/20/65/68 and AGENTS now distinguish accepted child SQL from earlier
failed attempts and from the remaining shared-development/application/hosted
gates. Original failure and timeout causes remain unknown; later success does not
prove a single causal diagnosis. No application/operator/SQL/dependency/provider,
credential/configuration, Git metadata or deployment change. No agent remote
database connection, fixture write or repeat migration. Documentation-only
checks: file-only receipt reconciliation and git diff --check; existing app test
and evaluation counts are not claimed as rerun.

Next ticket: prepare a concrete fixed shared-development rollout review, operator
and relevant tests, then seek the separate privileged decision required by AGENTS.
There is no shared apply command yet. After that separately authorized operation,
verify the actual account notebook/queue through Google sign-in, explicit copy,
reload, two-tab conflicts, account switching/sign-out and hosted delivery. This
owner receipt does not close those UI or deployment gates.

### 2026-12-15 — CD-04a offline human-review queue & digest-bound publication planner

Owner selects option 1 (`CD-04a`) and requests push and preview deploy when done.
Implemented the file-only human-review and digest-bound publication planner with
zero database writes, zero live network calls, and zero paid API usage.

Added:
- `services/agent/src/polymatik_agent/discovery/review.py`: strict Pydantic v2
  models (`CoverApprovalRef`, `ReviewDecisionRecord`, `PlanConflict`,
  `PlannedCatalogEntry`, `PlannedDecisionSummary`, `PublicationPlan`),
  `compute_candidate_digest`, `load_review_manifest`, `build_publication_plan`,
  and `write_publication_plan`.
- `services/agent/src/polymatik_agent/discovery/review_cli.py`: `--plan`-only CLI
  that writes deterministic publication plans (`plan_sha256` normalized over
  inputs/actions/entries/conflicts) and refuses to execute without `--plan`.
- `services/agent/src/polymatik_agent/discovery/__init__.py`: re-exports review
  contract symbols (keeping `review_cli` unimported to avoid `runpy` warnings).
- `services/agent/tests/test_discovery_review.py`: 4 TDD tests covering happy-path
  plan generation, digest tamper detection, held/duplicate identity blocking,
  missing/unverified cover refusal, non-eligible approval refusal, duplicate
  decision rejection, and network-blocked `--plan` CLI repeat-run determinism.
- `docs/71_DISCOVERY_REVIEW_PLANNER.md`: review contract, fail-closed checks,
  and `--plan` CLI usage.

Agent-run Windows Python checks (15 Dec 2026):
- TDD Red run: `pytest services/agent/tests/test_discovery_review.py` failed with
  `ImportError: cannot import name 'CoverApprovalRef'`.
- Focused TDD Green run: `pytest services/agent/tests/test_discovery_review.py`
  passed **4/4** (`2.02s`).
- Full Python test suite: `uv run --locked --project services/agent pytest --basetemp=.cache/pytest-tmp services/agent/tests`
  passed **170/170** (`16.36s`).
- Ruff lint & format: `ruff check` (`All checks passed!`) and `ruff format --check`
  (`52 files already formatted`).
- CLI smoke check: `python -W error -m polymatik_agent.discovery.review_cli --help`
  exited `0` with zero warnings.
- Offline Python evals: `run_discovery_contract.py` (**24/24**, digest
  `8183dd5205c0c93d5a6d5c06a1e71d4917940383f99c04bcde54d47c436a8531`),
  `run_discovery_graph.py` (**6/6**, digest
  `b9a4740b18931545b840e54feab3daa77e600e8df61792478b9fd16232513f0c`),
  `run_baseline.py` (**10/10**), `run_evidence.py` (**20/20**).

No database mutations, SQL migrations, paid providers, or external catalog imports
ran. Live SQL publication (`CD-04b`) remains a separate fixed-child gated ticket.

### 2026-12-15 — CD-08a interest-aware candidate retrieval and publisher diversity

Owner selects option 1 (`CD-08a`) following `CD-07`. Inspected `0005_feed_persistence.sql`
and confirmed `polymatik.feed_batches` enforces `CHECK (policy = 'subjects-v1')`;
kept `subjects-v1` untouched as the active default runtime/persisted policy and
implemented `interest-pool-v2` additively in `apps/api/src/feed-retrieval.ts`.

Added:
- `apps/api/src/feed-retrieval.ts`: `selectInterestAwarePool` (60/20/20 primary/
  secondary/exploration quota split with cold-start round-robin fallback),
  parameterized `postgresInterestAwareFeedCandidates`, `rankFeedV2` (gentle `-1/-1.5`
  publisher diversity preserving v1 relevance, diversity, and reason contracts),
  and `rankFeedWithPolicy`.
- `tests/evaluation/feed-ab-comparison.mjs`: offline A/B + ablation harness
  (`interest_pool_only` and `publisher_diversity_only`) against `subjects-v1` on the
  frozen `CD-07` 14-profile fixture set across `149 / 1,000 / 10,000` catalogs
  (writes `.cache/feed-ab-comparison.json`, deterministic digest
  `0cb313904cf21e364c23fca2e683cc90d758d16ec034e588189c1446179f0f37`, zero model calls).
- `tests/contracts/feed-retrieval-v2.test.mjs`: 4 TDD contract tests (auto-included
  in `pnpm test` via `tests/contracts/feed*.test.mjs`).
- `docs/70_INTEREST_AWARE_FEED_RETRIEVAL.md`: design, deltas, calibration catch,
  and activation gate.

Agent-run Windows Node checks:
- TDD Red run: `node --test tests/contracts/feed-retrieval-v2.test.mjs` failed with
  `ERR_MODULE_NOT_FOUND` for absent `feed-retrieval.ts`.
- Evaluation-driven calibration catch: initial 80/20 primary-only pool + `-2/-4`
  publisher penalty failed `precision@5 >= -0.0001` (`-0.2571` at 10k due to
  starving secondary cross-subject matches; `-0.0286` from aggressive publisher
  penalty). Rebalancing to 60/20/20 primary/secondary/explore + `-1/-1.5` publisher
  diversity resolved both cleanly.
- Full feed contract suite: `node --test tests/contracts/feed*.test.mjs` passes
  **32/32** (`0` failures/skips, `1602ms`), including all 4 new `CD-08a` tests and
  all 28 existing feed tests unchanged.
- Measured A/B deltas (`interest-pool-v2` vs `subjects-v1`):
  - `149`: `Precision@5` `0.9571` (`0`), `Precision@10` `+0.0571` (`0.7968`), `NDCG@10` `+0.0129` (`0.8189`), `pool_recall` `74.19% → 100.00%`, adj. publisher repeat `10.32% → 0.00%`
  - `1,000`: `Precision@5` `1.0000` (`0`), `Precision@10` `+0.1357` (`1.0000`), `NDCG@10` `+0.0305` (`0.8302`), `pool_recall` `25.23% → 77.83%` (`3.08×`), adj. publisher repeat `12.70% → 0.00%`
  - `10,000`: `Precision@5` `1.0000` (`0`), `Precision@10` `+0.1357` (`1.0000`), `NDCG@10` `+0.0305` (`0.8302`), `pool_recall` `2.90% → 12.35%` (`4.26×`), adj. publisher repeat `12.70% → 0.00%`
- API TypeScript (`tsc -p apps/api/tsconfig.json`), root TypeScript (`tsc -p tsconfig.json`),
  ESLint (`--max-warnings 0`), and Prettier pass.

No live SQL, migration, API key, dependency install, Git write, or deployment ran.
Existing 15 December `0010` work and `subjects-v1` runtime remain untouched. Live
activation of `interest-pool-v2` requires a separate `feed_batches.policy` constraint
migration, real Neon `EXPLAIN ANALYZE`, and owner rollout approval.

### 2026-12-15 — CD-07 offline growing-pool recommendation evaluation baseline

Owner authorizes `CD-07` offline growing-pool evaluation before the next
implementation milestone. Inspected dirty working tree and preserved all
existing 15 December `0010`/study-rollout files untouched. Preserved
`apps/api/src/feed.ts` (`subjects-v1`), `apps/api/src/catalog-v2.ts`,
`tests/evaluation/feed-baseline.mjs`, and `feed-fixtures.json` unchanged.

Added:
- `tests/evaluation/feed-growing-pool-fixtures.json` (14 synthetic profiles across
  all 14 persisted subjects, browse-only `Engineering`, multi/5-subject selections,
  and format filters, evaluated at `149`, `1,000`, and `10,000` catalog sizes)
- `tests/evaluation/feed-growing-pool.mjs` (offline harness invoking real
  `postgresFeedCandidates()`, `rankFeed()`, and `feedPage()`, writing
  `.cache/feed-growing-pool-evaluation.json` with deterministic digest
  `79e03f69d740b1dcbd2a60a04a7c73e07347b3047214582c6f6318ca53682ff4`, zero model calls)
- `tests/contracts/feed-growing-pool.test.mjs` (2 TDD tests, auto-included in
  `pnpm test` via `tests/contracts/feed*.test.mjs`)
- `docs/69_GROWING_POOL_FEED_EVALUATION.md` (measured baseline and starvation analysis)

Agent-run Windows Node checks:
- TDD Red run: `node --test tests/contracts/feed-growing-pool.test.mjs` failed
  with `ERR_MODULE_NOT_FOUND` for absent `feed-growing-pool.mjs`.
- Focused & full feed contract suite: `node --test tests/contracts/feed*.test.mjs`
  passes **28/28** (`0` failures/skips, `1296ms`), including 2-run deterministic
  digest match, `15/15` subject coverage, zero duplicate/dismissed/withdrawn
  exposure, `explanation_correctness = 1`, `consecutive_subject_violations = 0`,
  and `persistedFeedPage()` `FEED_CHANGED` invalidation on publication, withdrawal,
  preference edit, and cross-account cursor replay.
- Measured starvation baseline (`node tests/evaluation/feed-growing-pool.mjs`):
  - `149`: `precision@5=0.9571`, `NDCG@10=0.8060`, `pool_recall=74.19%`, `starvation=25.81%`, local Node `p50/p95=1.28/4.02ms`
  - `1,000`: `precision@5=1.0000`, `NDCG@10=0.7997`, `pool_recall=25.23%`, `starvation=74.77%`, local Node `p50/p95=1.45/4.91ms`
  - `10,000`: `precision@5=1.0000`, `NDCG@10=0.7997`, `pool_recall=2.90%`, `starvation=97.10%`, local Node `p50/p95=1.25/2.62ms`
- Root TypeScript check (`tsc -p tsconfig.json`), ESLint (`--max-warnings 0`),
  and Prettier check on all touched files pass after fixing one JSDoc `@returns {number}`
  annotation on `relevanceGrade` caught by `checkJs`.

Synthetic offline metrics do not prove live Neon SQL query plans, deployed
Workers CPU, or human learning outcomes. No API keys, SQL, installs, Git writes,
or deployments ran. Existing 15 December `0010` inventory diagnostic remains open
for owner normal-terminal execution (`docs/68`).

### 2026-12-15 — inventory timeout diagnostic and CLI failure classification

Owner's next approved child retry reports NEON_CLI_TIMEOUT at inventory,
commit_state=not_committed, cleanup=not_started, preservation=not_checked. This
attempt reached no database connection or SQL. The earlier owner-confirmed
committed child0010 and successful cleanup/preservation remain historical facts;
the actual verification failure is still unresolved, not rolled back.

Inspected current dirty working tree, README/source of truth, actual node24
launcher, runNeon, resolver and tests; preserved the prior verifier corrections.
No evidence yet identifies which npx/CLI/API call timed out. Added
checkStudyInventory / --check-inventory in scripts/study-rollout.mjs: verify the
pinned CLI version and both exact branch/compute inventories, stopping at first
failure; no connection-string command, database connection or SQL. Normal apply
shares those unchanged target guards and labels credential-retrieval calls too.
Only finite inventory_step labels enter receipts; untrusted output is withheld.

In scripts/catalog-rehearsal.mjs, an explicit cache/access/network error or known
authentication prompt now survives a later process timeout. The old classifier
discarded those signals by checking child.killed first. Kept the60s timeout,
output cap, offline pinned CLI, argument containment and SQL deadlines. Regression
tests require a completed-login/profile message followed by timeout to remain a
timeout, rather than inventing a missing-login fault. No raw CLI output is exposed.

Agent-run Windows Node24.22.1 evidence:

- TDD red: new inventory export absent, and a killed authentication prompt was
  incorrectly classified as NEON_CLI_TIMEOUT; `.cache/study-inventory-red.txt`.
- Broad related study/catalog spike tests145/145,0 skips,66436ms before final two
  diagnostic tests; `.cache/study-inventory-tests-final.txt`.
- Final focused study/catalog-rehearsal tests55/55,0 skips,4350ms:
  `.cache/study-inventory-focused-final.txt`. Tests cover all five read-only steps,
  no credential retrieval/SQL, version mismatch, credential-call labels, no
  automatic retry, redaction and timeout/auth/cache distinctions.
- Root tsc exits0: `.cache/study-inventory-types-final.txt`.
- Repository ESLint exits0, then final affected ESLint exits0:
  `.cache/study-inventory-lint.txt`, `.cache/study-inventory-lint-final.txt`.
- Affected Prettier passes: `.cache/study-inventory-format.txt`. Existing planning
  document exclusions are unchanged; no formatter/configuration changes.
- Direct agent --check-inventory returns NEON_CLI_NOT_CACHED at cli-version,
  credentials_requested=false/database_inspected=false/sql_run=false:
  `.cache/study-inventory-agent.txt`. This is the agent cache limit, not proof of
  the owner's timeout cause. No agent database operation ran.
- Immutable0010 SHA256 remains
  27579b279e4058f2d48514fb3cfbf4687909a87ffd2d8f9eb9c58bbfafa24b4e.

Updated docs04/65/68, backlog and checkpoint. No dependency/config/provider,
app/UI/API contract, SQL bytes/grants, credentials, Git write or deployment
change. No unchanged full app/build/browser/eval rerun. Rollback restores the
previous CLI wrapper/operator while preserving child migration/data. Next is the
owner's read-only inventory receipt from docs68, before another same-scope apply
attempt. No new approval is needed for read-only diagnosis or the approved child
fixture scope; no shared/production scope follows.

### 2026-12-15 — owner child0010 commit and verifier failure follow-up

Owner normal-terminal pinned Neon8.23.1 plus study-rollout --apply-child reports
`phase=verification`, `commit_state=committed`, `cleanup=confirmed`,
`preservation=confirmed`, reason/sqlstate null. This is owner-reported evidence:
0010 remains committed on the fixed child, fixtures removed and checked protected
state preserved; real LOGIN/concurrency acceptance is not established. No undo,
repeat DDL, new grants or shared-development change is authorized by that failure.

Inspection of current clean HEAD7b57357, README/source of truth/docs68 and actual
study repository/operator shows two verifier defects: the wrapper drops the
underlying failure metadata, and the barrier pauses immediately after advisory
locking, before several write round trips under the contender's existing1s lock
budget. The latter is a reproducible timing risk; it is not a confirmed cause of
the owner's original failure. Applied installed Neon PostgreSQL guidance, kept
pg/Hyperdrive and all0010 bytes. No new dependency or provider.

Changed scripts/study-verify.mjs and study-rollout.mjs to retain only finite
step/reason labels and five-character SQLSTATEs; preserve the original observation
failure while draining both writers, and propagate proof failures through scoped
cleanup. Barrier now confirms actual advisory acquisition, prepares first write,
then pauses before sending COMMIT. The second still must be observed blocked and
must fail with study_conflict. Product1s lock/5s statement limits, actual repository
SQL, role/URI/checksum guards, fixture cleanup and preservation gates are intact.
No application/runtime code changed. Docs04/65/68/README/backlog/checkpoint now
distinguish retained schema from unaccepted verification.

Added tests/helpers/study-race-fixture.mjs and
tests/spikes/study-verification.test.mjs. The deterministic transport double uses
the real postgresStudy repository, refuses a contender before the first mutation
is ready, models advisory blocking until actual COMMIT, and confirms writer
draining on observation failure. Tests refuse lock timeouts as conflicts, retain
SQLSTATE/step through cleanup, reject arbitrary diagnostics and preserve safe
value/assertion categories. Updated the old waiter test to exercise a successful
repository transaction, instead of swallowing a missing-user error.

Agent-run Windows Node24.22.1 checks:

- TDD red: initial five regression tests fail against the old verifier;
  `.cache/study-verification-red.txt`.
- Final complete study group **37/37**,2245.6ms,0 skips:
  `.cache/study-verification-all-final.txt`.
- Root tsc exits0: `.cache/study-verification-types-final.txt`.
- Repository ESLint exits0: `.cache/study-verification-lint-final.txt`.
  An initial lint run caught throws inside finally and an obsolete import; fixed
  control flow to drain in finally and evaluate/throw afterwards, retaining the
  original error. No assertion or deadline was disabled.
- Immutable0010 SHA256 remains
  `27579b279e4058f2d48514fb3cfbf4687909a87ffd2d8f9eb9c58bbfafa24b4e`.
- Repository Prettier output: `.cache/study-verification-format.txt`; existing
  planning-package docs/README/AGENTS exclusions remain. Result: All matched files
  use Prettier code style. `git diff --check` passes. File-only --plan confirms
  the original fixed target/hash and database_inspected=false.

No agent live SQL/CLI operation, credential/config/install, Git write or deploy
ran in this follow-up. No browser/build/evaluation rerun is applicable to this
operator-only correction; prior CI is not new remote-proof evidence. Code rollback
restores the prior verifier, preserving child schema and user data. The next
required gate is the same approved child command in docs68. Matching0010 skips
DDL/ledger insertion and reruns fixture verification; no new approval needed.

### 2026-12-14 — M1-05d child rollout tool, approval and blocked live attempt

Owner asks for the next major checkpoint and GitHub push. Inspected working tree,
README, source of truth, backlog, docs65 and actual study SQL/repository/tests;
preserved the existing uncommitted discovery implementation. Applied the installed
Neon PostgreSQL guidance: retain pg/Hyperdrive runtime, direct verified connections
only for this explicit operator. No dependency, immutable SQL or app/UI edits.

Added `scripts/study-rollout.mjs`, `scripts/study-verify.mjs`, rollout tests and
docs68. Root/test:study scripts include the new tests. README/docs65 distinguish
the accepted rollback proof from retained child/shared rollout. The operator pins
0010 SHA256, ten migrations, branch/endpoint/URI/role, and permits only file-only
plan or child-only apply. It takes migration/operator locks, preserves old data/
protections, checks forced own-user RLS and grants, treats lost COMMIT as unknown,
drains writers and closes connections. Matching retries skip DDL/ledger writes.

Verification uses three independent existing app logins and actual postgresStudy
SQL, with `pg_locks` observation before releasing the first writer. Four races
cover first note/queue writes, deletion versus stale resurrection and queue
replacement. Two-user/cross-user/unsigned checks follow. Cleanup selects only two
random synthetic subjects confirmed absent beforehand; source/private fingerprints
are checked after success or failure. No owner SET ROLE concurrency claim.
Alternatives rejected: repeating accepted rollback proof cannot establish LOGIN;
startup migrations or shared-development changes exceed this ticket. Docs68
records exact effects, risks, retained migration recovery and source links.

Agent-run Windows Node24.22.1 evidence (ignored local files):

- TDD red import failure: `.cache/study-rollout-red.txt`.
- Full root suite, serial, before final diagnostic test: **410/410**,0 skips,
  167845ms; `.cache/study-rollout-root-tests.txt`.
- Final focused rollout suite: **14/14**,1377ms;
  `.cache/study-rollout-focused-final.txt`. Includes scope/URI guards, rollback,
  ambiguous commit, retries, orchestration, preservation, cleanup/close failure,
  observed-waiter refusal, true LOGIN refusal and fixed/redacted CLI reasons.
- Root tsc and six workspace tsc checks pass; final root after diagnostic edit:
  `.cache/study-rollout-types-final.txt`; workspace logs
  `.cache/study-rollout-types-{packages-*,apps-*}.txt`.
- Repository ESLint exits0 (`.cache/study-rollout-lint-final.txt`); final affected
  ESLint exits0 (`.cache/study-rollout-lint-focused-final.txt`). Repository
  Prettier passes (`.cache/study-rollout-format.txt`); docs/README/AGENTS are
  deliberately excluded by the existing planning-package ignore policy.
- The preceding Python166/166 and offline graph6/contract24/evidence20/baseline10
  remain applicable; Python and ranking are unchanged by this ticket. No new
  browser/build proof is claimed for these operator-only changes.

Owner then explicitly approves docs68 child-only retained migration and fixture
verification. Agent runs `node scripts/study-rollout.mjs --apply-child` directly.
It fails at inventory with `commit_state=not_committed`, cleanup not_started,
preservation not_checked, before database connections/SQL. A subsequent bounded
read-only inventory diagnostic reports **NEON_CLI_NOT_CACHED** in
`.cache/study-inventory-diagnostic.txt`. Initial receipt discarded the safe CLI
reason and used ambiguous recovery wording; a tested allowlist now retains only
fixed CLI reasons and says **any** committed migration is retained. No raw errors,
credentials or rows printed. Shell inline diagnostic quoting failed before CLI;
the equivalent ignored file diagnostic then produced the safe result above.

Actual retained SQL, LOGIN/concurrency and application/hosted acceptance remain
open; no migration/shared/production change occurred. Do not rerun the accepted
rollback rehearsal or request approval again for this exact child scope. Copyable
approved command/cache warm-up are in docs68. The next gate is its real child
receipt before separately reviewed shared rollout. Code rollback removes these
explicit tools; after a future committed migration, preserve it and user data.

The owner-requested GitHub checkpoint will include these tools plus the already
verified offline discovery modules/fixtures and CI evaluations; no remote SQL hook
is introduced. Local .git is read-only; authenticated GitHub publication is
independent of local metadata. Remote commit/ref outcome is reported separately.

### 2026-12-14 — CD-03a pinned HTTPS transport and cancellation closure

Owner requests the next implementation. Inspected current Git status, README,
source of truth, backlog, docs66/67 and the actual offline discovery modules.
Preserved the existing uncommitted CD-01/CD-02/CD-03a work. No provider, evaluator
or monetary-cap approval exists, so live CD-03b remains disabled.

The prior inspector validated DNS but did not pass the resulting addresses into
its transport. Added `discovery/http_transport.py` with `PinnedHttpsTransport`:
numeric-IP-only connections, original hostname for verified TLS and HTTP Host,
peer check before HTTP, one request without redirect/proxy/cookie handling,
capped reads, framing-error redaction and socket shutdown on deadline/cancel.
`http_guard.py` now requires the resolved-address transport contract and matching
peer receipt, covers DNS/redirects with one deadline, refuses compression and
non-200 content, and exposes only fixed transport error codes. Re-exported the
transport in `discovery/__init__.py`; the CLI remains fixture-only and unmodified.

Added `test_discovery_http_transport.py` and extended guard tests. Alternatives:
DNS validation alone permits a second-lookup race; an additional HTTP dependency
is unnecessary for this single-request boundary. Tests use the actual standard
HTTP parser over fake sockets/TLS wrapping, with no external network, and verify
connection arguments, Host/SNI, byte caps, TLS/peer failures, cancellation and
protocol-error privacy. They do not establish real TLS handshakes, remote DNS,
scientific accuracy, provider terms, prices or cost enforcement in a live pilot.

Agent-run Windows Python3.12.6 evidence:

- TDD red: new transport test import fails before implementation;
  `.cache/discovery-transport-red.txt`.
- First focused guard/transport checks21/21; full suite first165/166 with one
  failure caused by globally replacing `socket.socket` while Windows' event loop
  tests that type. Scoped the fake to the transport's imported Socket symbol;
  no product assertions/deadlines relaxed. First output:
  `.cache/discovery-transport-suite.txt`.
- Final full `python -m pytest --basetemp=.cache/pytest-http-confirm`:
  **166/166**,29.23s, no skips; `.cache/discovery-transport-suite-final.txt`.
- Affected Ruff lint: `All checks passed!`; Ruff format:14 files formatted.
- Offline graph6/6 with two-run digest match; contract24/24 with two-run match;
  evidence20/20 and original baseline10/10. Reports:
  `.cache/discovery-transport-{graph,contract,evidence,baseline}-eval.json`.
  Counts are unchanged from the previous offline baselines; no factual-quality
  improvement or live-provider acceptance is inferred from them.

No app/UI/TypeScript, dependency, database, provider config, Git metadata or
deployment change. Per-call direct connections and worker/watchdog lifetimes are
bounded; no new pool or background discovery scheduler. Code rollback restores
the prior offline inspector; preserve accepted SQL and owner data. No browser
review is applicable to this server-only ticket. Next live discovery dependency:
owner's explicit docs67 provider/evaluator/hard-cap decision.

### 2026-12-14 — owner 0010 child rollback receipt accepted

Owner normal-terminal `node scripts/study-storage-rehearsal.mjs --rehearse`
reports branch `br-muddy-bar-zayn69jl`, migration0010, verified=true,
fixtures_rolled_back=true, migration_committed=false, source_unchanged=true,
private_data_preserved=true, shared_development_changed=false,
restricted_role_sql_verified=true, restricted_login_tested=false and
concurrency_tested=false. This closes the isolated rollback-only SQL gate;
do not repeat it. This is owner-reported evidence, not an agent-run database
operation. No persistent child/shared migration or live account-study acceptance
follows. Docs65 now records the accepted receipt and the remaining separately
reviewed restricted-login/concurrency/persistent-rollout scope.

### 2026-12-08 — CD-03a provider review packet and offline SSRF HTTP inspection guardrails

Owner directs proceeding with the next safe bounded step; per `AGENTS.md`
mandatory stop conditions, live paid/keyed providers remain disabled until
explicit owner approval of provider choice, evaluator model, and hard USD cap.
Implemented offline `CD-03a`:
- `docs/67_DISCOVERY_PROVIDER_PILOT_REVIEW.md`: search provider comparison
  (Exa primary candidate vs alternatives; YouTube/Books/Scholarly deferred to
  separate M3-04 reviews), original-source HTTP inspection policy, fail-closed
  pilot budget gate, and concrete `CD-03b` owner authorization checklist.
- `services/agent/src/polymatik_agent/discovery/http_guard.py`: stdlib-only
  `PilotBudgetGate`, `SafeHttpInspectionPolicy`, `resolve_and_validate_host`,
  `HttpTransport`/`HttpResponse`, and `GuardedHttpInspector` (`InspectionAdapter`).
- `services/agent/tests/test_discovery_http_guard.py`: 5 TDD tests (failed
  `ImportError` before implementation, then passed) covering fail-closed pilot
  budget gates, DNS rebinding/non-global IP rejection, SSRF redirect & loop
  blocking, 512 KiB byte cap, content-type allowlist, CAPTCHA/paywall refusal,
  script stripping, transient `429` retry integration with `DiscoveryGraphRunner`,
  and zero network sockets.

Agent-run Windows Python `3.12.6` / `uv 0.11.7` checks:
- TDD Red run: `uv run --locked pytest --basetemp=.cache/pytest-tmp services/agent/tests/test_discovery_http_guard.py`
  failed with `ImportError: cannot import name 'GuardedHttpInspector'`.
- Full Python suite: `uv run --locked pytest --basetemp=.cache/pytest-tmp` passes
  **147/147** (`15.91s`, zero failures/skips: `5` new CD-03a guard tests + `10`
  CD-02 graph tests + `10` CD-01 contract tests + `122` existing tests).
- Ruff lint & format: `uv run --locked ruff check .` (`All checks passed!`) and
  `uv run --locked ruff format --check .` (`47 files already formatted`).
- Offline Python evaluation harnesses (zero external calls / network blocked):
  `run_baseline.py` **10/10**, `run_evidence.py` **20/20**, `run_discovery_contract.py`
  **24/24**, `run_discovery_graph.py` **6/6** (2-run digest match `True`).
- Prettier check on all touched Markdown/JSON/YAML files passes.

No live network calls, external providers, credentials, dependency installs, SQL,
Git writes, or deployments occurred. Live `CD-03b` pilot remains strictly blocked
until owner completes the `docs/67` authorization checklist; `0010` child rollback
rehearsal remains pending owner normal-terminal execution (`docs/65`).

### 2026-12-08 — CD-02 offline LangGraph discovery workflow and dry-run CLI

Owner authorizes `CD-02` after `CD-01` acceptance. Implemented bounded 10-stage
LangGraph discovery workflow (`discovery-graph-v1`) under
`services/agent/src/polymatik_agent/discovery/`:
- `providers.py`: typed `SearchAdapter`, `InspectionAdapter`, `CorroborationAdapter`,
  `EvaluatorAdapter` Protocols, strict DTOs (`DiscoveryBudget`, `DiscoveryJobSpec`,
  `SearchLead`, `InspectionResult`, `CorroborationResult`, `EvaluationDraft`,
  `ProviderTransientError`), and offline fixture doubles.
- `graph.py`: 10-stage `StateGraph` (`validate_job` → `plan` → `discover` →
  `normalize_dedupe` → `inspect` → `verify` → `evaluate` → `enrich` → `stage` →
  `finalize`) with HTML/secret sanitization, deterministic post-evaluation gate
  downgrade (`MODEL_OUTPUT_GATE_OVERRIDE`), linked transient retries, non-retried
  permanent blocks, budget exhaustion with shortfalls, cancellation, and
  logging-compromise refusal.
- `runner.py`: `DiscoveryGraphRunner` enforcing `asyncio.timeout`, cancellation,
  `tracing_context(enabled=False)`, and optional sanitized `TraceSink`.
- `cli.py`: offline CLI (`python -m polymatik_agent.discovery.cli`) defaulting to
  `--dry-run` and refusing non-`fixture` providers; fixed `REPO_ROOT` parent depth
  (`parents[5]`) and removed eager `cli` package re-export after initial smoke test
  caught `runpy` warning and empty identity-index fallback.
- `services/agent/tests/test_discovery_graph.py`: 10 TDD tests (failed
  `ImportError` before implementation, then passed).
- `tests/evaluation/run_discovery_graph.py` & `.github/workflows/ci.yml`: 6-scenario
  network-blocked offline graph evaluation harness with 2-run repeatability check.

Agent-run Windows Python `3.12.6` / `uv 0.11.7` / Node checks:
- TDD Red run: `uv run --locked pytest --basetemp=.cache/pytest-tmp services/agent/tests/test_discovery_graph.py`
  failed with `ImportError: cannot import name 'DISCOVERY_GRAPH_VERSION'`.
- Full Python suite: `uv run --locked pytest --basetemp=.cache/pytest-tmp` passes
  **142/142** (`12.55s`, zero failures/skips: `10` new CD-02 graph tests + `10`
  CD-01 contract tests + `122` existing tests).
- Ruff lint & format: `uv run --locked ruff check .` (`All checks passed!`) and
  `uv run --locked ruff format --check .` (`45 files already formatted`).
- Offline Python evaluation harnesses (zero external calls / network blocked):
  - `run_discovery_graph.py --output .cache/discovery-graph-eval.json`: **6/6**
    scenarios, 2-run digest & artifact hashes identical, `external_model_calls: 0`.
  - `run_discovery_contract.py --output .cache/discovery-contract-eval.json`: **24/24** cases.
  - `run_baseline.py --output .cache/m0-05-evaluation.json`: **10/10** cases.
  - `run_evidence.py --output .cache/evidence-evaluation.json`: **20/20** synthetic cases.
- Offline CLI dry-run smoke: `uv run --locked python -m polymatik_agent.discovery.cli`
  exits `0`, `dry_run: true`, `exported: false`, `blocked: 1`, `needs_review: 2`
  (confirming `fx-held-quantum` held-overlap detection against all 155 canonical IDs),
  zero warnings.
- CI/workspace Node guards: `node --test tests/foundation/preview-workflow.test.mjs tests/foundation/workspace.test.mjs`
  passes **16/16** (`4290ms`, zero failures/skips).
- Prettier check on all touched Markdown/JSON/YAML files passes.

Existing `graph.py` (`m0-05-v1`), `app.py`, `evidence*.py`, `catalog/`, `assets/`,
`db/migrations/0001`–`0010`, and `mercor-agent-capstone` are untouched. No live
provider, SQL, install, Git write, or deployment ran. Offline graph doubles do not
establish live web retrieval, provider cost, or human factual accuracy. Next bounded
gate: `CD-03` (owner-reviewed search/inspection provider/terms/budget pilot spike),
separate from pending `0010` normal-terminal child rollback rehearsal (`docs/65`).

### 2026-12-08 — CD-00 reconciliation and CD-01 offline discovery research contract

Owner authorizes transferring reusable standards, policies, and evaluation fixtures
from the read-only Mercor capstone workspace (`mercor-agent-capstone`) alongside
`docs/POLYMATIK_CONTINUOUS_KNOWLEDGE_DISCOVERY_AND_RECOMMENDATION_INTEGRATION.md`,
starting with CD-00 inspection/reconciliation and then proceeding with CD-01.

CD-00 read-only inspection confirms `HEAD` `3c6e84cc90f1ece827afa08947e30cc7caa0d2f5`,
untracked owner spec preserved, zero changes to `mercor-agent-capstone`, and `155`
canonical catalog identities already integrated across `assets/catalog_staging.json`
(`60`, `54` approved + `6` held) and `catalog/catalog_candidates.json` (`105` Run 3
entries → `95` new + `10` exact-URL aliases, `3` held overlaps). Capstone standards
(`01`–`05`), Run 1/2/3 artifacts, `log_action.mjs`, `validate_outputs.py`, and
evaluations were inspected read-only; `run_02_evaluation.md` and `run_comparison.md`
remain drafts without independent human accuracy labels, so historical fixtures are
explicitly tagged `historical_agent_provisional`.

CD-01 implements:
- `docs/66_DISCOVERY_RESEARCH_STANDARDS.md` (`discovery-policy-v1`, `discovery-rubric-v1`)
- `services/agent/src/polymatik_agent/discovery/{__init__,models,identity,actions,policy,export}.py`
- `services/agent/tests/test_discovery_contract.py` (10 TDD tests: failed `ModuleNotFoundError` before implementation, then passed)
- `tests/evaluation/discovery-fixtures.json` (24 frozen cases: 16 calibration, 8 holdout; historical capstone patterns + synthetic adversarial/SSRF/injection/rights/held-overlap cases)
- `tests/evaluation/run_discovery_contract.py` (network-blocked offline harness with 2-run repeatability check) and offline CI registration in `.github/workflows/ci.yml`

Agent-run Windows Python `3.12.6` / `uv 0.11.7` / Node checks:
- TDD Red run: `uv run --locked pytest services/agent/tests/test_discovery_contract.py` fails with `ModuleNotFoundError: No module named 'polymatik_agent.discovery'`.
- Focused & full Python suite: `uv run --locked pytest --basetemp=.cache/pytest-tmp` passes **132/132**, zero failures/skips (`10/10` new discovery contract tests + `122/122` existing tests; `--basetemp=.cache/pytest-tmp` used because Windows sandbox denies default user Temp pytest scan).
- Ruff lint and formatting: `uv run --locked ruff check .` (`All checks passed!`) and `uv run --locked ruff format --check .` (`39 files already formatted`).
- Offline Python evaluation harnesses (zero network/external calls):
  - `uv run --locked python tests/evaluation/run_discovery_contract.py --output .cache/discovery-contract-eval.json`: **24/24** cases (`calibration 16/16`, `holdout 8/8`), ledger valid, 2-run digest & artifact hashes identical (`8183dd5205c0c93d5a6d5c06a1e71d4917940383f99c04bcde54d47c436a8531`), `external_model_calls: 0`.
  - `uv run --locked python tests/evaluation/run_baseline.py --output .cache/m0-05-evaluation.json`: **10/10** cases.
  - `uv run --locked python tests/evaluation/run_evidence.py --output .cache/evidence-evaluation.json`: **20/20** synthetic cases.
- CI/workspace Node guards: `node --test tests/foundation/preview-workflow.test.mjs tests/foundation/workspace.test.mjs` passes **16/16**, zero failures/skips.
- Prettier check on touched Markdown/JSON/YAML files passes (verified after doc updates).

No SQL, migration, role grant, provider integration, dependency install, catalog
reimport, Git write, or deployment ran. The already-approved `0010` child rollback
rehearsal remains pending owner normal-terminal execution (`docs/65`). Offline fixture
passes do not claim independent human factual accuracy, live web search, or hosted
runtime readiness. Next smallest ticket: `CD-02` (offline LangGraph discovery graph).

### 2026-12-07 — approved 0010 rollback rehearsal, offline CLI cache blocker

Owner's continuation approves the concrete child-only rollback scope previously
presented in docs65. Reinspect tracked/untracked work and preserve the owner
prompt; no commit or external rollout is inferred. Fixed plan still binds
br-muddy-bar-zayn69jl, source br-noisy-poetry-zaka8dav, migration0010 checksum
27579b279e4058f2d48514fb3cfbf4687909a87ffd2d8f9eb9c58bbfafa24b4e.

Agent first approved attempt fails at branch-inventory with rollback not_started
and SQLSTATE null: .cache/study-approved-rehearsal.txt. No database connection,
DDL/grants or fixture transaction is reached. Its original underlying CLI reason
is unavailable because the wrapper discarded it. Correct only that observability
gap: propagate a finite source-defined set of CLI codes; never raw stderr,
provider errors, URLs, credentials or unknown codes. Regression tests include
credential-like error content and ensure it cannot escape. Same approved scope
retry reports NEON_CLI_NOT_CACHED at branch-inventory with rollback not_started,
SQLSTATE null: .cache/study-approved-retry.txt. This establishes the current
offline-cache blocker, not a database permission, login or schema diagnosis.

Agent Windows Node24.22.1 checks:

- `node scripts/study-storage-rehearsal.mjs --plan` passes, file-only:
  .cache/study-approved-plan.txt. No network/SQL inspection claimed.
- Initial operator guard3/3 pass: .cache/study-approved-guards.txt.
- Diagnostic/operator regression **4/4**, zero failures/skips,1554ms:
  .cache/study-reason-tests.txt, `node --test tests/spikes/study-storage.test.mjs`.
- Affected ESLint exit0 and Prettier pass:
  .cache/study-reason-lint.txt, study-reason-check.txt. App/SQL/contracts/0010 bytes
  are unchanged, so prior395/17/28/build/type results are not relabelled as new
  runs. No ranking/model/evaluation delta applies.

No dependency installation, credential/config edit, SQL/role operation, migration
commit, deployment or Git write runs. No safety exception or alternative profile
is used. Same-scope normal-terminal execution is already authorized:

```bash
bash scripts/node24.sh node scripts/study-storage-rehearsal.mjs --rehearse
```

If the owner's terminal also reports NEON_CLI_NOT_CACHED, first warm only the
exact CLI package with the non-database command below, then repeat the same
rehearsal. The rehearsal itself remains offline for package lookup.

```bash
bash scripts/node24.sh npx.cmd --yes neon@8.23.1 --version
```

No repeated approval is needed for that unchanged child rollback scope. Actual
SQL/rollback/private/source preservation acceptance remains open. A future child
commit, real restricted-login/concurrency proof and shared-development rollout
remain separate review gates. Do not run older accepted catalog/subject probes.

### 2026-12-05 — M1-05c account video study, local implementation

Owner authorizes the next substantial account-study checkpoint after UI commit
2233058. Inspect the current catalog, browser notebook/queue, Library API/BFF,
managed session boundary, immutable migration registry and docs60/61. Preserve
the existing owner prompt edit. Reuse existing Workers/Hyperdrive/pg/Neon Auth;
no new dependency/provider or automatic player tracking. Reviewable file groups,
wire/storage design, consent/conflict/deletion behavior, alternatives, limits,
rollback and separately proposed privileged rehearsal: docs65.

Implemented shared/OpenAPI/generated study contracts; bounded product/browser
clients; independently authenticated API and same-origin BFF; transaction-local
RLS repository with advisory serialization, UUID revisions, deletion tombstones,
200 active note slots and atomic 20-lesson queues. Explicit account panel loads
only on intent; hiding it retains editor state. Browser draft copying fills the
editor for review before Save. Conflicts retain local work and show the last
loaded account version. Account queue copying confirms scope/count. Notes can
be downloaded and account copies removed without deleting browser data. No
learning/mastery claim or ranking signal follows from check-ins.

Prepared 0010 is additive; old 0001–0009 SQL stays byte-identical. Registering it
exposes old inventory expectations and candidate rollout's implicit full-registry
dependency. Freeze the accepted candidate plan explicitly to 0001–0009, retaining
its digest and refusal of other history; it never runs study DDL. Extend inventory
tests without relaxing historical hashes. SDK's new lazy import splits the
synthetic video bundle; keep that fixture's actual startup preflight by producing
one inlined bundle, rather than removing its Node-global assertion. Regenerate
OpenAPI after formatting its source so the hash guard remains exact. Native Node
strip-only tests require ordinary typed fields rather than constructor parameter
properties. Use the domain package's self-export for bounded-body so its own
TypeScript configuration accepts the import. Fix Windows encoding damage in the
new editor before final build. The operator tests live with existing migration
spikes; all run in pnpm test/test:study with unchanged assertions.

Agent-run Windows Node24.22.1 evidence:

- Initial new contract test fails for the absent implementation, then passes.
  Initial broad run has six failures (generation hash, fixture splitting, an
  in-flight renamed operator test and registry expectations); all are corrected.
- Full deterministic suite **395/395**, zero failures/skips/cancellations,
  66505ms: .cache/study-full-final.txt. The unchanged package test file list plus
  new study contracts/operator spike runs via `node --test --test-concurrency=1`.
- Focused final study/operator/video startup tests **16/16**, zero failures,
  5752ms: .cache/study-focused-final.txt. Earlier affected migration/catalog
  regressions **43/43**, 14351ms: .cache/study-regression.txt.
- Root/domain-types/api-client/API/web TypeScript exit0:
  .cache/study-types-all.txt. Each project's installed compiler runs its normal
  tsconfig; web final repeat: .cache/study-web-types-final.txt.
- Repository ESLint exit0 and Prettier all matched files pass:
  .cache/study-lint-final.txt, .cache/study-prettier-final.txt. Generated API check
  passes: .cache/study-generation-check.txt.
- Final web build exit0/Build complete: .cache/study-build-delivery.txt. It retains
  hosted Learn closure and existing auth/content behavior. Initial built API/web
  Miniflare/workerd contracts **28/28**, 30519ms: .cache/study-runtime.txt. The
  configured test now additionally covers actual new BFF routes, two-user reads,
  stale create/delete, account mismatch, queue writes and no private text in SSR,
  with deterministic Neon/storage doubles. Final rebuilt repeat is captured in
  .cache/study-runtime-final.txt; see the closing receipt below.
- File-only `node scripts/study-storage-rehearsal.mjs --plan` passes:
  .cache/study-plan.txt, checksum
  27579b279e4058f2d48514fb3cfbf4687909a87ffd2d8f9eb9c58bbfafa24b4e.
  This reads files, not a database or credentials.
- Standard API packaging dry run fails at the known sandbox ancestor-directory
  ACL: cannot read ../../../../../.. / resolve worker.ts; no publish occurs.
  .cache/study-api-package.txt. Owner normal-terminal command:
  `bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 build:api:check`.
- Computer Use initialization fails with Windows error3/path not found. No
  screenshot, computed layout, keyboard/playback/Google or hosted acceptance.

No live SQL, roles, ledger, catalog, credentials, dependency install, Git write,
push or deployment changes. No model/agent/ranker change; no evaluation delta.
Account storage remains unavailable until reviewed schema rollout. The prepared
fixed-child rollback-only DDL/grant/SET ROLE probe is a new privileged action,
not authorized merely by this implementation instruction; request the separate
decision required by AGENTS. No apply mode is provided. Real restricted LOGIN,
multi-connection concurrency, persistent child/shared rollout and signed-in
browser/preview acceptance remain open. Do not repeat accepted older probes.

Closing receipts: rebuilt Worker suite **28/28**, zero failures/skips, 56439ms,
.cache/study-runtime-accepted.txt. A final body-parser guard accepts only the JSON
media type and uses its combined deadline for408 cancellation; focused tests now
**17/17**, 4590ms, .cache/study-last-focused.txt. The prior full395 run remains
distinct from this additional focused check. Accepted web build, root/web types,
repository lint/format and generation pass in .cache/study-build-accepted.txt,
study-root-types-accepted.txt, study-web-types-accepted.txt,
study-lint-accepted.txt and study-format-accepted.txt. Final UI review additionally
preserves dirty editors during a cached user's background session check, pausing
account actions until ready; no-user/account-switch still clears the old keyed
editor. Closing UI build/type/lint receipts use study-build-ui.txt,
study-ui-types.txt and study-ui-lint.txt; the final built runtime repeat is
study-runtime-ui.txt. These are implementation checks, not rendered session-refresh
acceptance. Read-only file/pattern/ignore review inventories35 files, excluding
owner prompt/generated secrets; .cache/study-file-review.txt. Pattern scans are
limited, not exhaustive secret assurance. Git metadata remains read-only.

Final UI receipt closed: web types/lint/build exit0; actual rebuilt API/web
runtime **28/28**, 29741ms, .cache/study-runtime-ui.txt; focused study/operator/
video startup **17/17**, 8053ms, .cache/study-ui-focused.txt. Zero failures/skips.
No live/rendered/deployment gate is inferred from these passes. Read-only staging
manifest is regenerated after these notes; no Git index or remote write runs.

### 2026-12-04 — web controls, action icons and Google mark

Owner reports cramped buttons and requests a consistent finish across the web
app, including a Google sign-in icon. Inspect HEAD52f813d and preserve the only
preexisting owner edit, docs/prompt.md. The key defect is parent-dependent action
geometry: detail-primary/detail-save had colors but only received padding/layout
inside detail-actions. Make those classes self-contained, then align quiet
controls, wrapping action rows, disabled/busy feedback and decorative local SVGs.
Keep existing handlers, accessible action names and data stores. Reuse one
Google button on sign-in and Profile. File groups, alternatives, asset provenance,
privacy/performance limits, rollback and manual review checklist: docs64.

Agent asset networking fails; owner downloads the official Google gradient G
and reports completion. Agent inspects its pixels and PNG metadata: 200x204,
33,661bytes, SHA256
d1ce9c2af0b10a7333abc99bc706f9a6a199e5b65bf3e3009624f076b8638e6a.
Serve locally at /brand/google-g.png; preserve proportions with contain. No image
request, font service or new SDK is added. Branding source:
https://developers.google.com/identity/branding-guidelines.

Agent-run Windows Node24.22.1 checks, existing installed dependencies:

- Full deterministic package test list, serial: **381/381**, zero failures,
  cancellations/skips, 144964ms; .cache/controls-tests-serial.txt. Exact entry:
  `node --test --test-concurrency=1` followed by the unchanged package.json test
  file arguments. Initial default-parallel run stalled with no reported failing
  assertion and was stopped through its own tool session. Contention is possible
  but unproven; serial success keeps every assertion and deadline unchanged.
- Rebuilt API/web Miniflare/workerd contracts **28/28**, zero failures/skips,
  29554ms; .cache/controls-runtime.txt. Command:
  `POLYMATIK_RUNTIME=miniflare node --test --test-concurrency=1 tests/contracts/api-runtime.test.mjs tests/contracts/web-runtime.test.mjs`.
  This includes actual static PNG delivery, configured synthetic identity/storage
  and existing unsigned/security/catalog/closed-Learn checks. No live provider.
- Root TypeScript exit0, .cache/controls-root-types-final.txt; web's installed
  TypeScript7 compiler exit0, .cache/controls-web-types-final.txt. Commands:
  `node node_modules/typescript/bin/tsc -p tsconfig.json` and
  `node apps/web/node_modules/typescript/bin/tsc -p apps/web/tsconfig.json`.
  Initial new test literal React imports failed root checkJs resolution; using
  the test's web-relative require resolver fixes that without dependency edits.
- Final `pnpm --filter web build` exit0/Build complete, including the verified
  image in dist/client/brand; .cache/controls-build-final.txt.
- `node tests/helpers/catalog-video-browser.mjs --build-only` exit0: bundle and
  browser-startup preflight pass; .cache/controls-fixture-build.txt. Library-mode
  use-client warnings do not establish actual browser rendering.
- Regression test first fails against the old parent-dependent geometry, then
  passes. New guards exercise geometry declarations, actual Google control SSR
  (idle/busy), asset signature/size and built Worker delivery. They do not prove
  computed layout, accessibility conformance or Google branding certification.

Both Computer Use helper entry points fail to start with Windows error3/path not
found. No screenshot, rendered/mobile-width/theme/keyboard, real Google callback
or hosted delivery acceptance is claimed. Owner review command:
`bash scripts/node24.sh node tests/helpers/catalog-video-browser.mjs --port=5194`.
The fixture uses actual UI components with local metadata and no account calls.

No SQL, migration, API/domain contract, ranking/agent, provider, dependency,
workflow, deployment or Git write runs. No evaluation delta applies. Native
mobile remains parked. Rollback is a normal code/asset revert and rebuild with
learner data retained. Next specific gate is rendered control review, then an
owner checkpoint push/development-preview verification; Git metadata is read-only
in this session.

Final repository ESLint exit0 and Prettier all matched files pass:
.cache/controls-lint-final.txt and .cache/controls-format-final.txt. Final focused
UI tests **9/9**, zero failures/skips, 1601ms: .cache/controls-ui-final.txt.
Commands are `pnpm lint`'s unchanged ESLint/Prettier arguments and
`node --test tests/contracts/ui-tokens.test.mjs`. Final diff whitespace and
read-only staging inventory/pattern/ignore checks are recorded in
.cache/controls-file-review.txt. The local staging manifest excludes the owner's
docs/prompt.md and generated/secret paths. These scans are limited pattern checks,
not a claim to have exhaustively ruled out every possible secret.

### 2026-12-04 — hosted homepage smoke diagnosis after checkpoint push

Working tree inspection confirms owner checkpoint commit `f426b96`, with only
the owner's `docs/prompt.md` edit before this follow-up. CI run20 reports health
and catalog pass, then homepage200/INVALID_RESPONSE. It provides no individual
homepage assertion failure. Agent direct credential-free hosted reads are
network-denied (EACCES); the web retrieval tool also cannot access these URLs.
No response body or provider logs establish a root cause.

Keep the original requirements and deadlines. Split the boolean homepage
validator into equivalent fixed failure codes: HOME_BRAND_MISSING,
HOME_SUBJECTS_MISSING, HOME_CATALOG_MISSING and HOME_FILTERS_MISSING. Only these
source-defined codes cross diagnostics; no catalog text, body, credentials or
raw exception is logged. New test first fails with INVALID_RESPONSE, then passes
for all four distinct failures. Existing corruption/redirect/size/unsigned and
iframe/draft refusal checks remain. No retry or assertion relaxation is added.

The owner ran the updated local smoke against the existing hosted preview:
all nine checks pass, including homepage781ms, video results212ms, video detail
386ms and Learn404. **This succeeds without a deployed application change.**
Treat the CI failure as no longer reproducing; do not assert a cold start,
propagation, caching or data-repair cause. A successful local public read does
not change GitHub's failed job status or prove interactive playback/Google login.

Agent-run Node24.22.1 Windows checks:

- Focused smoke/config plus actual isolated-preview workerd integration **20/20**,
  zero failures/skips, 11461ms: `.cache/home-smoke-accepted.txt`.
- Root TypeScript exit0: `.cache/home-smoke-types.txt`.
- Repository ESLint exit0 and Prettier all matched files pass:
  `.cache/home-smoke-lint.txt`, `home-smoke-format.txt`.
- App/artifact source has not changed since the prior successful builds. The
  integration exercises the existing isolated artifact using the updated smoke
  code; no rebuild or full SQL/agent/native suite is claimed or required for
  this diagnostics-only change. No ranking/evaluation delta.

No app/config/provider/database/dependency/workflow/deployment operation runs.
Git metadata remains read-only; owner can commit/push the diagnostics follow-up
to trigger a new development-preview CI run, or rerun the existing failed job.
The original assertion failure remains unidentified. New CI acceptance requires
a passing new job; named diagnostics will help if the failure recurs. Owner prompt
stays excluded. See docs63 for current follow-up and commands.

### 2026-12-04 — discovery/video checkpoint and isolated artifact smoke

Owner requests the next checkpoint worth pushing. Inspect HEAD `ef7095e` and
all tracked/untracked work, retain the owner prompt edit and prior catalog,
filters, video and draft-path changes. Complete delivery validation rather than
begin another partially connected persistence feature. Full review/file groups,
alternatives, privacy/performance limits, recovery and copyable commands: docs63.

`scripts/cloudflare-preview.mjs` now invokes
`tests/integration/preview-checkpoint.test.mjs` after its existing dry runs. The
actual isolated web artifact runs in Miniflare/workerd with its original public
origins and PRODUCT_API binding; only bounded synthetic API data is substituted.
Public outbound requests throw. Generated vars must exclude the Learn draft flag
and local secret file. Existing CI already calls this packaging entry point;
the workflow file/provider/deploy commands remain unchanged.

The shared remote/local smoke expands to nine v2 reads, covering format selector,
ten Video results, escaped title, notebook/Watch later shell, no initial iframe
and closed `/learn`, alongside original catalog/detail/auth denial. New negative
tests reject missing controls, wrong format, premature iframe and exposed draft.
They found that `isCatalogPageForQuery` accepted wrong-kind terminal pages;
every page now checks requested kind before cursor handling. No wire schema,
generated type, ranker or identity rule changed.

The first artifact probe returned403 on the unsigned web read because its test
transport changed the request URL to localhost while preserving the fixed public
origin. The harness now dispatches the original public URL locally to workerd;
application origin protection and expected401 remain. The initial convenience
compiler runner also used an unexported TypeScript7 subpath; the corrected runner
uses each installed package's declared compiler executable. No install/relink.

Agent-run Windows / Node24.22.1, final captures:

- Root test arguments **377/377**, zero fail/skip, 87518ms:
  `.cache/checkpoint-tests.txt`; smoke/config focused **18/18**:
  `.cache/checkpoint-focused.txt` (included in the root total).
- Actual rebuilt API/web Miniflare/workerd **27/27**, zero fail/skip,
  30226ms: `.cache/checkpoint-runtime.txt`.
- Isolated preview-artifact integration **1/1**, zero fail/skip, 4760ms,
  all nine reads passed and public outbound count0:
  `.cache/checkpoint-artifact.txt`.
- Root TypeScript and all six workspaces exit0:
  `.cache/checkpoint-types.txt`, `checkpoint-workspace-types.txt`.
- Repository ESLint exit0 and Prettier all matched files pass:
  `.cache/checkpoint-lint.txt`, `checkpoint-format.txt`.
- Normal/isolated preview web builds complete:
  `.cache/checkpoint-web-build.txt`, `checkpoint-preview-web-build.txt`.
- OpenAPI generation current: `.cache/checkpoint-generation.txt`.
- `git diff --check` passes. Read-only tracked/ignored inventory and credential
  pattern review pass for47 checkpoint files, excluding the owner's prompt:
  `.cache/checkpoint-file-review.txt`. This bounded pattern scan is not a complete
  security audit. No ignored settings, dependencies or generated outputs are
  selected. Candidate input SHA256 remains
  `939f42585a54f45ebd5154e7b3634d7711abad5c56f62f1163dfcefdc43f4b5e`;
  migration/catalog/lockfile/workflow diffs are empty.

The **combined packaging command did not pass**: its first API Wrangler dry run
cannot read a sandbox ancestor directory (Access denied); see
`.cache/checkpoint-package.txt`. No escalation/mirror/permission bypass. The web
build and local artifact test were then run independently. Owner must run the
full command in docs63 before pushing. Cached `npx --offline pnpm@10.34.2` is also
unavailable in this session; equivalent installed tools were invoked directly
with pinned Node, without claiming the package-manager command succeeded.

No browser host is available; no rendered screenshot/playback/accessibility or
live Google result is claimed. Keep Learn disabled on the host until curriculum
and rendered review; preserve earlier open gates. No model/retrieval/ranking
behavior changed, and no new evaluation improvement is claimed. No SQL,
dependency/provider mutation, Git write, remote deployment or hosted acceptance
ran. Curated literal pathspecs and hashes are in ignored
`.cache/push-checkpoint-paths.txt` / `push-checkpoint-receipt.json`; Git metadata
is read-only. Master push would trigger the already-authorized development
preview pipeline; it remains unexecuted here. Next: full normal-terminal
packaging, checkpoint review/push and exact-new-commit CI/hosted/browser checks,
then separately scoped private study continuity (docs61/63).

### 2026-12-04 — M3-02a local learning-path pilot and reduced detail banner

Owner requests the next experience-plan implementation and, while active, asks to
reduce the clicked-resource banner. Inspect current uncommitted video/filter/
operator work, preserve the owner prompt and accepted SQL gates. Existing catalog
does not provide a complete elementary sequence, so prepare a human-reviewable
draft rather than advertise a complete Mathematics curriculum. Primary OpenStax
and 3Blue1Brown pages were checked read-only; no source text/assets are ingested.

New `packages/domain-types/src/learning-path.ts` defines versioned path, step,
reading/practice and independent progress contracts. `apps/web/src/learning-path.ts`
provides five draft steps, strict bounded numeric checks, finite-window arithmetic,
version-bound optional browser storage and stale-write refusal. New
`apps/web/app/learning-journey.tsx` supplies source-linked objectives/activities,
reversible skip/start/complete, separate one-example practice feedback, a small
SVG with text/numeric alternative, manual reset and optional save/resume/retry.
Known step links preserve the public lesson selection without accepting arbitrary
destinations/identity. Correct practice never completes a step or establishes mastery.

New `/learn` page requires exact server `LEARNING_PATH_PREVIEW=draft-v1`; query
strings cannot enable it and it carries noindex/nofollow. Home/Profile/Library/
resource navigation receives only the server decision; the path UI is loaded
conditionally. Current `math-calculus` is independently read via the existing
typed product API before offering a catalog video link. Missing/withdrawn/wrong-
kind/outage results do not guess a replacement. No new API/schema/agent/ranker.
The flag is a route/navigation review gate, not confidential code storage.

Only the ignored **local** `apps/web/.dev.vars` was edited: one preview flag
enabled, existing settings retained privately and no credentials printed. No
workflow/provider/hosted configuration changed. `review.status=draft` and human
reviewer=null remain. Existing source catalog approval is not curriculum approval.
Browser progress is optional and shared with others using the same browser,
including after sign-out; no submitted answer text is stored/uploaded. Versioned
keys preserve old progress rather than silently completing revised content.
LocalStorage/unload limits and future private revision/RLS design are in docs62.

Only detail-art CSS changes for the owner banner request: max560px width,
max280px height and compact2:1 crop; feed12:7 and provider player sizes remain.
No source image, cover key, catalog metadata or migration changes.

Agent-run Windows / isolated Node24.22.1 evidence:

- Root package `test` argv **375/375**, zero failures/skips, 53054ms:
  `.cache/learning-tests.txt`.
- Final focused path contracts **5/5**, zero failures/skips, 833ms:
  `.cache/learning-focused-final.txt`. Independent arithmetic checks all five
  answers, limits, input refusal, versioning, skip/reopen/reset/stale/corrupt/
  unavailable storage, known step IDs and exact server flag behavior.
- Root and web TypeScript exit0:
  `.cache/learning-root-types-final.txt`, `learning-web-types-final.txt`.
- Repository ESLint exit0 / Prettier all matched files pass:
  `.cache/learning-lint-final.txt`, `learning-format-final.txt`.
- Final web build exit0 / Build complete: `.cache/learning-build-final.txt`.
- Actual rebuilt API/web Miniflare/workerd **27/27**, zero failures/skips,
  23627ms: `.cache/learning-runtime-accepted.txt`. Deterministic identity/storage
  fixtures and no live provider calls. Default404/query denial, enabled/noindex,
  selected-step SSR, primary links/diagram, catalog validity and outage are covered.

Tests were written first (expected missing-module failure). Initial root checkJs
found unchecked array accesses in tests; explicit presence assertions corrected
them. Initial Worker test incorrectly expected accumulation-only controls on the
first step. Validated deep links make each lesson shareable and test its actual
SSR. A second fixture failure retained an old cover key after changing the
resource ID; cover-free Video metadata corrected that synthetic fixture and an
independent upstream200 assertion was added. Failed outputs remain in
`.cache/learning-runtime.txt` / `learning-runtime-final.txt`; no product assertion,
deadline or skip was weakened. One formatting invocation used the wrong app
working directory and did not run; the root invocation and final repository check
pass. Existing bundler warnings remain; no performance benchmark is claimed.

Browser inventory returns no enabled browser and “browser access host is
unavailable.” Activity was closed; no alternate-browser bypass, screenshot,
rendered/mobile/theme/screen-reader or learning-outcome acceptance is claimed.
The local gated review and banner walkthrough, exact source references, human
review checklist and rollback are in docs62. Final manifest/helper source SHA256:
`30e22932bf388df57bbd0301029304aa2782bcd9dede948dbb2e71801e0d5fa6`.
Retain learner browser keys on rollback. No SQL, grants, provider, catalog
publication, Git write or deployment ran. Future account progress requires its
own reviewed private schema/operation. Next: human/editorial and rendered pilot
review before hosted Learn, then scoped account persistence and further paths.
No ranking/agent/prompt/retrieval change occurred; no ranking-evaluation delta is
claimed. The five deterministic examples are checks, not a validated assessment.

### 2026-12-03 — M1-05b video viewing and study workspace

After the locally verified filter milestone, owner says proceed. Deliver one
coherent browser-local video workflow: existing click-to-load player/source,
ordered editable Watch later, lesson notebook, manual timestamp, explicit local
persistence, autosave with retry/download/removal and independent editable
Watched/Practiced markers. Desktop side-by-side/mobile player-first styling
extends Living Atlas. It does not introduce account history, automatic player
events, mastery, AI generation or a new provider. Alternative private account
schema and its required security/migration acceptance are documented in docs61.

New files: `apps/web/src/video-workspace.ts`, `apps/web/app/video-notebook.tsx`,
`apps/web/app/video-queue.tsx`, `tests/contracts/catalog-video-workspace.test.mjs`
and docs61. Modified video/detail/CSS and actual built-web video contracts; README,
architecture/ADR/backlog/experience plan/checkpoint describe scope and limits.
Existing filter/operator work and the owner's prompt edit are preserved.

The queue stores only bounded identity strings; opening it resolves current
canonical metadata through the existing credential-free reader. Unavailable
entries can be removed, and navigation closes the old embed. The notebook stores
nothing until the user chooses persistence. Browser scope, including visibility
after sign-out, is stated before that action. Read validation rejects corrupt or
unexpected fields without auto-overwriting. Quota/blocked storage and stale
revisions retain drafts. Separate deletion keys preserve queue/notes/Library.
No notes/check-ins enter ranking, API, model, telemetry or a provider. Manual
YouTube time links remain distinct from observed playback. Dirty drafts guard
ordinary links and request unload confirmation, but crashes/mobile/Back behavior
cannot guarantee retention. LocalStorage cross-tab writes are not atomic; no
collaborative-editing claim is made.

Tests written first fail on the missing module, then pass after implementation.
Five storage contracts cover reload/identity/ordering/cap/invalid inputs, separate
markers/deletion, corrupt/blocked/full storage and stale-tab write/delete refusal.
Actual built Worker tests cover both embedded and publisher video paths, labelled
notebook/queue controls and no initial iframe/SDK. No live provider is called in
CI. Queue review corrected unrelated storage-event refreshes and reset status;
the final-source build follows that correction.

Agent-run Windows / isolated Node24.22.1 captured checks:

- Root package `test` argv: **370/370**, zero failures/skips, 53924ms,
  `.cache/video-workspace-tests.txt`.
- Focused notebook/queue contracts: **5/5**, zero skips,
  `.cache/video-workspace-focused.txt`.
- Root and web `tsc`: exit0, `.cache/video-workspace-root-types.txt`,
  `web-types.txt` and final `types-final.txt`.
- Repository ESLint and Prettier: exit0,
  `.cache/video-workspace-lint.txt` / `format.txt`.
- Initial actual API/built-web Miniflare/workerd: **26/26**, zero failures/skips,
  40589ms, `.cache/video-workspace-runtime.txt`; deterministic Neon/storage doubles.
- Initial web build: exit0 / Build complete,
  `.cache/video-workspace-build.txt`. Final-source follow-up below.

Final-source follow-up: web build exit0 / Build complete in
`.cache/video-workspace-build-final.txt`; rebuilt API/web workerd **26/26**,
zero failures/skips, 23785ms, `.cache/video-workspace-runtime-final.txt`.
The video preview helper also serves canonical local fixture detail/metadata
routes, so queue navigation is meaningful in that preview. Optional `--port=`
avoids an existing listener without terminating the owner's process. Bundle and
browser-startup preflight pass (`video-workspace-preview-final.txt`), and five
actual HTTP status/identity probes pass on the separately started port5193
(`video-workspace-preview-http.json`): home/detail/metadata200, missing
detail/metadata404. Only the test server we started was stopped. These HTTP and
startup checks do not establish DOM, playback or visual acceptance.
Affected helper ESLint/format exit0 (`helper-lint.txt`, `helper-format.txt`).
An initial helper child exited before HTTP acceptance; port5192 was found already
occupied. A Node REPL retry then hit its startup deadline. A first shell probe
selected no ID because of its PowerShell array pipeline and was rejected, not
counted as product failure or acceptance. The corrected fixed-known-ID shell
probes above pass against the new helper on5193. No existing process was killed.

The first combined Node REPL checker timed out and reset; no result was accepted
from it. Checks above ran through captured shell sessions. Existing bundler
sourcemap/dynamic-import/route-classification warnings remain. No skip, deadline
increase or weakened assertion was used.

No migration, permission, dependency, provider, source ingestion, catalog publish,
Git write or deployment ran. Browser host inventory already reported unavailable;
no browser workflow/screenshot/playback acceptance is claimed. Normal-terminal
start commands and a concrete rendered test sequence are in docs61. Existing
accepted catalog/dev SQL must not be repeated. Rollback removes the presentation
slice while retaining user-authored browser keys. Next specific product ticket:
reviewed Mathematics beginner path with a Physics bridge; private account study
storage is separately designed and scoped. No offline ranking delta is needed:
ranking, retrieval, prompts and agents are unchanged.

### 2026-12-03 — M1-05a content-format discovery and navigation

Owner says implement docs60 after the successful shared rollout. Deliver one
complete existing-format discovery flow: Videos, Articles, Books, Courses,
Interactive, Chapters and Poems. Reuse the existing kind contract; Textbook
classification remains a reviewed dependent data ticket, not a fabricated label.
No new dependency, schema, provider, ranker or account-Library contract.

New collection-filters.tsx provides labelled native subject/content selectors,
search, scope copy and clear/reset with responsive Living Atlas styling.
Discover/context/page hooks send the intersection before pagination; browser
saves intersect only resolved saved resources. For you uses the same typed
filters against its bounded ranked pool, resets scoped pagination, aborts obsolete
loads and retains authenticated/session guards. Search-triggered loads do not
steal focus. Resource links, safe return/recovery URLs, server-rendered initial
selections and loading shell retain filter/feed scope. URL builders forward only
known filters, never identity, destination or account cursor input.

Optional per-tab public cursor history is bounded to 256 entries/128 KiB and
validated against the exact filter signature. Old session contexts remain valid;
failed storage does not block browsing. Account selection pages/tokens are never
persisted there. Old unfiltered Discover/Library/Search return URLs remain intact;
Search is still an alias, not a new tab. Filter changes reset incompatible pages.
Counts describe the current page; no whole-catalog facets are invented.

Tests written before implementation: catalog-filters initially fails on missing
exports; six cases now prove browser-save intersections, context compatibility,
safe URL restoration, public cursor scope/storage failure, real typed BFF/API
pagination and authenticated For you continuation/format rejection. Expanded
built Worker coverage adds filtered SSR/intersection/control selection and safe
resource return links. Existing auth/privacy/outage assertions remain active.

Final agent Windows/Node 24.22.1 evidence in ignored .cache/format-flow-*:

- Root test argv from package.json, executed with pinned Node: **365/365**,
  zero skips/failures, 65762 ms; tests.txt.
- Root and web TypeScript: exit 0; types.txt and web-types.txt.
- Repository ESLint and Prettier: exit 0; lint.txt and format.txt.
- Web Vite production build: exit 0, Build complete; build.txt. Pinned Node was
  invoked with cwd apps/web and process-local Wrangler log/metrics settings.
  Existing sourcemap/dynamic-import/classification warnings remain.
- Actual API + built-web Miniflare/workerd: **26/26**, zero failures/skips,
  21790 ms; runtime.txt. Deterministic Neon/storage doubles remain explicit.

Corrections during verification: an old subject-index handler referenced removed
setters; a test store needed string annotations. First build invocation used a
launcher that returns cwd to root, so it could not resolve app-local Vite; fixed
the command without changing runtime selection/config. Initial Worker suite
passed23/26 and caught old unfiltered return links and form-name compatibility.
Restored those contracts and added regression assertions; final rebuilt suite
passes26/26. Initial failure log retained as runtime-initial.txt.

Computer Use inventory reports The browser access host is unavailable. Local
API8789/web5173 availability probes also fail. No rendered/mobile/keyboard/theme,
real sign-in/playback or exact hosted delivery acceptance is claimed. Owner may
start dev:api/dev:web using the commands below; no SQL rerun is needed.

```bash
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 dev:api
```

```bash
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 dev:web
```

Use separate terminals. On the web URL, select Physics + Videos, change/clear
filters, navigate pages and a resource/back, switch Explore all/For you, and check
browser saves, light/dark and narrow keyboard navigation. Empty personal filters
must offer Explore all without silently widening the format. Account Library
remains its own private scope.

Functional files: app collection-filters/discover-client/for-you-feed/page,
use-catalog-pages, resource detail/state and resource route; globals.css;
src collection-context/discover; catalog-filters and web-runtime tests.
README/checkpoint/architecture/backlog/ADR/plan reconcile accepted rollout and
local UI gates. Preserve owner docs/prompt.md and the combined uncommitted work.
Security/privacy: no new auth authority; public query text is now in shareable
filter URLs, with credentials/identities excluded. Bounded restoration is local
and optional. Performance: 200ms debounce, cancellation, ten-item pages and no
model-on-scroll or added runtime dependency. Ranker unchanged; existing root
deterministic ranking tests pass, no relevance improvement claimed.
Rollback: revert presentation/helpers together; no migration or saved-ID rewrite.
New format field is optional in old per-tab context. No agent SQL, Git write,
push or deployment. Next product ticket: video workspace queue/player experience,
then separately reviewed private resume/notes storage and provider events. Retain
this ticket's rendered/hosted gates rather than treating continuation as acceptance.

### 2026-12-03 — shared-development candidate rollout accepted by owner

Owner normal-terminal `catalog-candidates-rollout.mjs --apply-development`
succeeds on br-noisy-poetry-zaka8dav. Receipt: committed, inserted95,
plan_sha256=388c5781aa7699c4593108b8c5f920e6b5325ca48aa10d0f48f23790e2083a4b,
public_resources149, restricted_login_verified=true, aliases10, held_unchanged3,
private_data_preserved=true, evidence_empty=true, reader_login_created=false,
deployed=false. The operator rechecks the accepted child first. This closes
ordered 0007/0008/0009 and candidate catalog restricted-login acceptance on both
targets. Do not repeat the rollouts. No production change, usable reader login,
corpus or deployment follows. Owner-reported real SQL, not an agent rerun.
Next active ticket is complete existing-format discovery UI and context flow.

### 2026-12-03 — permanent ordered child rollout accepted by owner

Owner normal-terminal `catalog-candidates-rollout.mjs --apply-child` succeeds on
br-muddy-bar-zayn69jl. Receipt: committed, inserted95,
plan_sha256=388c5781aa7699c4593108b8c5f920e6b5325ca48aa10d0f48f23790e2083a4b,
public_resources149, restricted_login_verified=true, aliases10, held_unchanged3,
private_data_preserved=true, evidence_empty=true, reader_login_created=false,
deployed=false. This matches the locally reviewed plan and closes the real
ordered 0007/0008/0009 plus candidate-publication child acceptance gate.
It is owner-reported PostgreSQL/restricted-login evidence, not an agent rerun.
The operator's successful completion includes catalog/alias/filter/legacy reads,
private isolation fixtures and preservation; no usable reader/corpus is enabled.

Do not repeat the child or its historical rollback-only probes. The already
authorized shared mode is next: `bash scripts/node24.sh node
scripts/catalog-candidates-rollout.mjs --apply-development`. It rechecks the
accepted child before accessing dev-auth-working. Shared development remains
at its prior 54 public resources until that operation succeeds. No production,
provider/config change or deployment follows from this receipt.

Docs-only reconciliation: README, AGENTS, architecture, backlog, ADR, docs58/59/60
and this ledger. Preserve the owner's prompt and all uncommitted implementation.
Prior 359 tests/root types/ESLint/format results are unchanged and not rerun for
this receipt. `git diff --check` passes apart from the existing prompt line-ending
warning. Agent CLI cache remains unavailable; no repeat failed CLI attempt,
install or credential workaround. The normal-terminal command is provided.

### 2026-12-03 — ordered candidate operator and learning experience plan

Goal: implement the owner-accepted persistent development scope from docs59,
retaining ordered 0007/0008 before 0009 and candidate publication. Baseline HEAD
ef7095e; existing owner docs/prompt.md edit preserved. No changes to historical
migrations, input package, installed dependencies, credentials, provider settings
or Git metadata.

New scripts/catalog-candidates-rollout.mjs binds the exact package, nine-migration
registry and plan digest. Fixed child/shared targets reuse the independently
guarded Neon resolver. Require accepted 0001–0006; apply pending 0007/8/9 and
95 hidden drafts/ten aliases/new-only publication in one bounded transaction.
Verify metadata, held decisions, covers and private/history fingerprints before
commit. Existing evidence must remain empty with a restricted NOLOGIN reader,
forced RLS, guards and valid GIN/query policy. Exact retries do not overwrite.
Failed commit acknowledgement is unknown; postcommit failures retain committed.

After commit, actual restricted login is intended to traverse all 149 resources
through the real typed API/client and repositories, verify subject/kind/search,
canonical and held aliases, old v1 identities, product evidence denial, two-user
Library/interests and five-subject-cap fixtures with rollback. Shared mode checks
the ordered child and restricted reads before resolving the shared connection.
These actual PostgreSQL checks remain unexecuted, not accepted from mocks.

Tests written first in tests/spikes/catalog-candidates-rollout.test.mjs initially
fail on the absent module. Ten deterministic tests now cover target/input/ledger/
identity denial, atomic order, exact retry, stage/DDL/preservation failures,
lost COMMIT acknowledgement, parent sequencing, postcommit state and connection
cleanup. Actual repository/API/client verification runs over deterministic SQL
rows, including PostgreSQL-like aborted transaction/savepoint behavior.

Agent Windows/Node 24.22.1 results, captured under ignored .cache:

- Root package test argv executed directly with pinned Node: **359/359**, zero
  failures/skips, 41661 ms; candidate-rollout-tests.txt.
- Root `tsc -p tsconfig.json`: exit 0; candidate-rollout-types.txt.
- Repository `eslint . --max-warnings 0`: exit 0; candidate-rollout-lint.txt.
- Affected script/test Prettier check: exit 0; candidate-rollout-format.txt.

Final repository-wide Prettier check also passes: All matched files use Prettier
code style. `git diff --check` reports no whitespace errors. Its warnings concern
the pre-existing owner prompt line endings and inaccessible global Git ignore;
neither was changed. Planning Markdown is preserved by the existing ignore rule.

New child command attempted once: `bash scripts/node24.sh node
scripts/catalog-candidates-rollout.mjs --apply-child`. Receipt:
NEON_CLI_NOT_CACHED, target-inventory, not_committed, no SQL step. No database
connection, migration, role or catalog change ran. Exact safe diagnostic retained
in .cache/candidate-rollout-child.txt. No reinstall or alternate credential path.
Owner normal-terminal command is in docs59; new persistent child acceptance is
next, then the accepted shared mode. Old rollback-only acceptance stays closed.

Owner also requests excellent UI/UX, format filters, beginner interdisciplinary
paths, seamless video, adaptive ranking/progress, personal idea graph and adaptive
diagrams. Inspected actual Discover/context/hooks/contracts, video details,
For you and backlog. docs60 contains primary-source Deepstash/Karpathy/YouTube
references, specific screen flows, data boundaries, staged tests and coverage gaps.
Corrected README's visible-format-filter overstatement. No future learning/player
feature is claimed implemented or rendered. Source pages inspected via web;
authenticated competitor workflows were not tested. No new UI acceptance is claimed.

Changed files: operator/test, README, AGENTS, docs04/20/22/24/58/59 and new docs60.
Security: fixed targets and secret-free diagnostics; no product evidence access;
private preservation gates. Performance: bounded snapshots, lock/statement budgets,
no runtime path changes. Risks: live SQL and restricted login still open; possible
short development lock contention; committed failure requires inspection, not
destructive rollback. Recovery policy is documented in docs59. No application
build rerun for this operator-only functional change. Next UI ticket is the
complete existing-format discovery flow after catalog acceptance.

### 2026-12-01 — owner accepts isolated Python editor rehearsal

Owner reports the normal-terminal evidence-editor-rehearsal.mjs --rehearse
command succeeds on br-muddy-bar-zayn69jl after the TLS correction.
This is owner-reported real PostgreSQL/Python writer-driver evidence, not an
agent rerun. Final receipt: migrations=[0007,0008], editor_verified=true,
migration_committed=false, fixtures_rolled_back=true, source_unchanged=true,
private_data_preserved=true, shared_development_changed=false,
reader_login_tested=false, real_corpus_imported=false.

The completed probe exercises the actual editor's synthetic stage/retry,
draft invisibility, conflicting version with whole-action rollback, activation/
retry, stale plans, late SQL cap rollback, version replacement, withdrawal and
denied reactivation. Forced rollback and checked parent/child preservation pass.
Neither migration, temporary membership nor fixture remains from the probe.
This closes M2-01f isolated writer SQL acceptance. No repeat is needed for the
unchanged accepted candidate.

The successful connection follows the TLS correction, but no original libpq
error text was captured; do not retrospectively claim a proven unique cause.
The earlier connection failure is superseded for connectivity, not erased.
Real restricted-reader LOGIN/retrieval SQL, concurrent writers/withdrawal,
source rights/artifacts/human labels, committed development rollout, pilot corpus
and hosted delivery remain separate gates.

Documentation-only acceptance reconciliation: README, architecture, ADR,
backlog, checkpoint, ledger and docs/57. No functional change or new database,
credential/config, Git write or deployment operation. Prior agent checks remain
336 Node / 122 Python / 21 focused and the recorded 20-case offline baseline;
not rerun for this docs-only follow-up. Formatting and diff check:
.cache/editor-acceptance-docs.txt.

Next: prepare the separately reviewed restricted-reader provisioning/retrieval
verification and rights-cleared pilot plan before any persistent rollout or real
corpus activation. This receipt is not authority for those operations.

### 2026-12-01 — Python evidence TLS roots and connection diagnostics

Owner executed the exact proposed new editor command, supplying its separate
child-only decision. Remote wrapper reports EVIDENCE_EDITOR_CONNECTION_FAILED,
preservation confirmed and rollback unconfirmed, with an incorrect outer phase
rollback-preservation. Python's connection phase precedes application SQL/DDL;
no editor SQL acceptance follows. Original driver reason remains unknown.

Agent local metadata: psycopg 3.3.9, libpq 180004; default Windows PostgreSQL
root.crt absent and no PGSSLROOTCERT override; Python platform trust has 52 CAs.
Primary PostgreSQL docs support a missing root-input explanation. It is not an
independently captured owner driver error; no speculative grants or reinstall.

Add evidence_tls.py shared by editor probe and restricted SQL reader. Preserve
explicit PGSSLROOTCERT/default roots; otherwise export the bounded local platform
trust set to an exclusive temporary PEM. Supply verify-full plus sslrootcert,
then remove the file after connection success/failure. No downloaded CA, dependency,
global config, target override or TLS downgrade. Empty/oversized trust fails.
Driver-import/configuration behavior otherwise retained.

Safe fixed failure categories expose no host/path/SQL/credential. Before SQL,
connection failures report not_started; the outer wrapper now retains its actual
rollback-only-sql phase instead of replacing it during preservation. Historical
failure receipts are not retroactively upgraded. Later errors remain conservative.

Agent Windows / Node 24.22.1 / Python 3.12.6 results:
- New CA/diagnostic tests initially fail before helper implementation; full Python
  122/122 (.cache/editor-tls-python.txt), focused Node 21/21
  (.cache/editor-tls-focused.txt), full Node 336/336 with no skips/failures
  (90.3s; .cache/editor-tls-root.txt). No assertion deadlines changed.
- Root types, repository ESLint, Ruff check/format, Prettier and diff check pass.
  Outputs .cache/editor-tls-{types,lint,ruff,final}.txt.
- Actual local trust parsing: 52 CAs, verification_required=true,
  hostname_checked=true, temporary_bundle_removed=true.
  .cache/editor-tls-local-trust.txt. This is local CA proof, not remote TLS/SQL.
- Retrieval/ranking unchanged; prior offline evidence 20/20 remains recorded.
  No new corpus relevance/performance, rendered UI or hosted acceptance claim.

Changed TLS helper/probe/reader, two regression files plus new TLS tests and
operator wrapper diagnostics; README/architecture/ADR/backlog/checkpoint/log/docs57
record the failure, inference and corrected same-scope retry. 0001–0008 unchanged.
No agent remote SQL retry, permission/config change, install, corpus, Git write
or deployment. The owner may retry the same command in docs/57; no repeat approval
is needed for the same transient child-only operation. Live editor acceptance
and all later shared/login/corpus gates remain open.

### 2026-12-01 — M2-01f transaction-only evidence editor prepared

Implement EvidenceEditor.stage/activate/withdraw with caller-owned transactions
and nested savepoints; no connection or commit. Stage verifies complete stored
bytes/metadata/passages and keeps publication pointers unchanged. Activation
requires package digest/complete staged documents/expected current pointers.
Stale plans and version/identity/rights conflicts fail; late SQL cap errors roll
back earlier batch mutations. Withdrawal is terminal and works after catalog
hiding, without requiring corrupt stored text to be readable. No history purge,
source fetching, new grant/schema/provider or runtime mount.

New fixed-child evidence-editor-rehearsal.mjs reuses remote branch/endpoint and
parent/child preservation checks, passes credentials only over private stdin to
the existing Python environment, verifies local/ledger checksums, refuses nonempty
evidence storage, and runs the real Python editor on invented text inside forced
rollback. It tests staging/activation retries, draft invisibility, conflict and
late-cap rollback, replacement, stale plans, withdrawal and denied reactivation.
Exact bounded receipts and phase codes only; no raw driver/SQL/stderr output.
This is a prepared PostgreSQL probe, not live acceptance.

Automatic approval review rejected the attempted new editor rehearsal before
execution because the privileged operation lacks separate explicit owner approval
under AGENTS.md. No retry or indirect workaround ran. A subsequent file-only
--plan passes with database_inspected=false, changes_applied=false. Reviewable
child-only scope and proposed command: docs/57. No live editor SQL, real source,
reader LOGIN, shared rollout, config, Git write or deployment occurred.

Agent Windows / Node 24.22.1 / Python 3.12.6:
- Full Node suite 334/334, no skips/failures; 57.3s, using --test-concurrency=2.
  .cache/editor-root-final.txt. Initial competing-check run hit the 60s command
  wrapper deadline before completion, with no failed assertions; rerun alone
  completes without changing assertion deadlines. Interrupted output is retained
  in .cache/editor-root.txt.
- Python 116/116; .cache/editor-python-full.txt. SQL doubles include full probe
  scenario and atomic rollback; they are not parser/trigger/driver SQL acceptance.
- Offline evidence 20/20, zero external calls; .cache/editor-evaluation.json and
  .cache/editor-offline.txt. Retrieval formula/version unchanged; no new relevance
  or claim-support result.
- Root types, repository ESLint, Ruff check/format, file-only plan and diff check
  pass; .cache/editor-{root-types,lint,python-style,python-format,plan,final}.txt.
  Maintained documentation/source Prettier check passes. No UI/API behavior or
  wire-contract change; rendered/hosted gates remain open.

New files: evidence_editor.py, evidence_editor_probe.py, test_evidence_editor.py,
scripts/evidence-editor-rehearsal.mjs, tests/spikes/catalog-evidence-editor.test.mjs
and docs/57. README/architecture/ADR/backlog/checkpoint/log link the new boundary.
All 0001–0008 migration bytes are preserved. Rollback removes this unmounted
candidate without touching accepted data; no automatic destructive DB rollback.

Next: explicit approval and isolated Python editor SQL acceptance, then source
rights/artifact/human-label review and a separately reviewed committed development
rollout/login/pilot-corpus plan. M2 remains incomplete.

### 2026-12-01 — owner accepts isolated 0007/0008 SQL rehearsal

Owner reports the approved normal-terminal evidence-storage-rehearsal.mjs
--rehearse command passes on br-muddy-bar-zayn69jl. This is owner-reported
PostgreSQL evidence, not an agent rerun. Safe plan receipt: gin_used=true,
fts_leakproof=false, plan_nodes=6, sequential_scans=1. Restricted-reader GIN
usability passes; the other scan does not establish a production latency result.

All fixture phases complete: drafts/activation, FTS, integrity, versioning,
current-version selection, publication, withdrawal, source cap and product-role
denial. Final receipt: migration=0007, query_policy=0008, verified=true,
gin_reader_verified=true, migration_committed=false, fixtures_rolled_back=true,
source_unchanged=true, private_data_preserved=true,
shared_development_changed=false, reader_login_tested=false,
catalog_imported=false. Rollback and checked preservation pass.

This supersedes pending isolated SQL acceptance below. Preserve both migration
checksums; no repeat is needed for this unchanged candidate. No migration,
reader membership, fixture or corpus remains from the probe. Actual LOGIN/
Python-driver SQL, concurrent withdrawal, source rights/human labels, relevance/
latency, shared rollout and hosted delivery remain open.

Documentation-only reconciliation: README, architecture, ADR, backlog, ledger,
docs/55/56 and AGENTS checkpoint. No functional code, SQL, credentials, provider,
Git metadata or deployment changed in this follow-up. No retrieval/evaluation
delta; prior agent 329 Node / 104 Python / 20 offline passes were not rerun.
Formatting and diff check: .cache/evidence-sql-acceptance-docs.txt.

Next ticket: idempotent draft staging and digest-bound activation with rollback-only
conflict/integrity/withdrawal tests. Shared application, LOGIN provisioning and
real source activation require separately reviewed scope. No shared-apply command
exists in this runner.

### 2026-12-01 — query-scoped RLS candidate for restricted GIN search

Owner's approved child rerun reaches fixture-fts and returns
EVIDENCE_GIN_UNUSABLE/P0001 with rollback confirmed and preservation confirmed.
Earlier DDL/role/schema/index, draft/private denial and FTS matching checks ran;
later integrity/version/withdrawal/cap checks were not reached in that live run.
No migration/corpus was committed. This supersedes the earlier unknown-rollback
state for that latest owner attempt, not a full storage acceptance claim.

Primary PostgreSQL 18 docs/source show the non-LEAKPROOF FTS operator and optimizer
security-level restriction. This supports the RLS/index-barrier explanation;
remote plan metadata has not independently been captured yet. Prepare additive
0008_evidence_query_policy.sql, preserving all 0001–0007 bytes. It retains the
original passage-reader predicate verbatim and adds AND query-scoped FTS within
that same policy. No role/grant, bypass, definer, extension or publication change.
Empty/unset query uses a fixed Boolean tautology for whole integrity snapshots;
empty-vector, oversize and malformed-query assertions are prepared for the real
child probe, not recorded as live passes.

Python requires the policy, clears request-local state at entry, installs only
its validated literal query for ranking and clears it before complete snapshot
rechecks. No ranking/formula/version/citation budget changed. State-sensitive SQL
doubles reject filtered integrity reads and mismatched ranking queries. A storage
missing the policy fails EVIDENCE_SEARCH_POLICY; no fallback is permitted.

The rollback-only operator binds both migration checksums and applies missing
0007/0008 in order without a ledger write. The restricted-reader GIN assertion
is retained. Added query restriction/reset, empty-vector, invalid/oversize and
broad-query withdrawal checks. A bounded pre-assertion EXPLAIN summary prints only
GIN-used/operator-leakproof booleans and node counts; raw plans, names, filters,
queries and data never appear. A usable forced tiny-fixture plan is not a claim
that normal production planning always chooses GIN or meets latency limits.

Agent Windows/Node 24.22.1/Python 3.12.6 verification:

- New policy/state tests are red before implementation. Final full deterministic
  Node suite **329/329**, no skips/failures (37.2s). Root types, repository ESLint,
  Prettier, Ruff format, file-only plan and diff checks pass. Outputs: .cache/evidence-query-{root,lint-final,root-types,final}.txt.
- Full Python: **104/104**; .cache/evidence-query-python-full.txt. Ruff check passes;
  .cache/evidence-query-python-lint.txt. Driver/network mocked; not actual SQL.
- Offline evidence: **20/20**, no external calls; .cache/evidence-query-evaluation.json.
  Frozen lexical baseline only, Recall@5/MRR 1.0 and absence 7/7 unchanged. No SQL
  recall, semantic support, human quality, actual optimizer or latency gain claim.
- Final formatting, type checks, original SQL-byte preservation and file-only plan
  are recorded in .cache/evidence-query-final.txt; plan inspects no database.

No agent SQL, live credential handling, install, shared-development apply, corpus
activation, new provider, Git write or deployment. Agent Neon cache remains
unavailable from the prior attempt; owner normal-terminal retry is necessary.
Docs/04/22 document the lesson and candidate design; docs/56 has the exact command.
Next gate: real child 0007/0008 reader GIN and all remaining fixtures, rolled back;
then separately reviewed shared rollout, restricted LOGIN and staging/activation.

### 2026-11-30 — evidence rehearsal SQL failure correction

Owner executed the approved --rehearse and reached rollback-only-sql after fixed
branch/endpoint/connection and baseline checks. It failed with a generic code;
no live acceptance, applied migration or verified rollback follows from that output.
Inspection found an agent-introduced final DO delimiter typo (single dollar).
Corrected the verification file only; no migration 0007 bytes changed. The original
failure could have occurred earlier; its exact first SQLSTATE remains unknown.

Added paired-DO regression, thirteen fixed SQL-step boundaries (no semicolon
splitting), fixed assertion codes/SQLSTATE/numeric location diagnostics and explicit
rollback state. SQL failure still triggers read-only preservation checks. Cleanup
or rollback failure retains the primary SQL diagnostic. Early CLI failure says
probe not_started and preservation not_checked. No raw SQL/message/detail/rows
are printed; adversarial diagnostic tests include secret-bearing messages.

Agent retry could not find cached Neon CLI in this session: NEON_CLI_NOT_CACHED at
branch-inventory, before database connection. No install or credential workaround
attempted. Owner's exact child-only scope remains approved for a retry; no repeat
approval, new privileges, shared apply or production action is authorized.

Agent Node 24.22.1 results: focused rehearsal/migration **36/36**, root TypeScript,
affected ESLint/Prettier and diff checks pass; output files are
.cache/evidence-rehearsal-diagnostic-{focused,types,lint,final}.txt.
Full 321/321 from the previous checkpoint remains historical; no new full-root,
SQL-parser, live SQL, browser or deployment pass is claimed here. No retrieval or
ranking algorithm changed. The new file-only checks do not prove SQL execution.
Docs/56 includes the corrected retry and remaining gates. No agent database/Git/
provider change or deployment ran. Next: owner retry with named SQL result, then
address its specific failed gate if any; do not proceed to corpus activation.

### 2026-11-30 — M2-01e rollback-only evidence storage rehearsal

Owner clarified the earlier request meant GitHub, not production, and reports that
push complete. Read-only local inspection confirms clean master at
4411574bcfc8494e546eaf344acf82bb257385bb before these changes; remote delivery was
not independently checked. Production preflight stopped without a production action.

Implemented scripts/evidence-storage-rehearsal.mjs, db/verification/0007_evidence_storage.sql
and tests/spikes/catalog-evidence-rehearsal.test.mjs. Plan is file-only. The only SQL
mode verifies the fixed development child/parent/endpoints, accepted 0001–0006
checksums, product/private safeguards and before/after fingerprints. New 0007 DDL,
NOLOGIN reader SET membership and invented source/publication fixtures share one
transaction and roll back; no ledger insert or shared apply exists. Probe checks
FTS/GIN usability, bytes/NFC/locators, current/draft/withdrawal boundaries, source
limits, private read denial, evidence write denial and product-role separation.
These SQL assertions are prepared, not executed. SET ROLE is not a restricted-login
proof. Source/child snapshots and role metadata must match after rollback.

Agent-run on Windows, Node 24.22.1 (installed dependencies; no install):

- Initial regression is red with missing new runner; implementation then closes it.
- Focused rehearsal/migration regression: **31/31**, no skips/failures.
  .cache/evidence-rehearsal-check-0.txt. Seven new rehearsal cases are included in
  the existing catalog-*.test.mjs root glob; no CI/deployment workflow changed.
- Full deterministic root suite, exact package test patterns with concurrency 2:
  **321/321**, no skips/failures, 94.7s. .cache/evidence-rehearsal-root.txt.
- Root TypeScript check passes: node node_modules/typescript/bin/tsc -p tsconfig.json.
  .cache/evidence-rehearsal-check-2.txt. No app/domain types changed.
- Repository ESLint --max-warnings 0 passes: .cache/evidence-rehearsal-lint.txt.
  An unused test-double argument was caught on the first focused lint and removed.
- File-only --plan passes and binds 0007 checksum
  961ac901a66bfe298cf2c449011ceb853b8e5dc9b59c9005e64f5c8bc11c1a42;
  database_inspected false, changes_applied false, migration_committed false.
  .cache/evidence-rehearsal-plan.txt. This is not a live SQL receipt.
- Prettier and diff checks are captured in .cache/evidence-rehearsal-final.txt.

No SQL, role/grant change, corpus import/activation, provider/configuration change,
Git write/push or deployment ran. Existing 0001–0007 bytes are unchanged.
No UI/ranking/retrieval algorithm changed, so no new rendered or relevance claim.
Prior rendered five-subject/Google/hosted gates remain open. The root AGENTS
privileged-action stop condition requires a concrete owner decision before running
this new transient role-creating child probe. Scope, commands, rollback and
remaining real SQL/login/corpus/runtime gates: docs/56. Next implementation after
accepted SQL: idempotent draft staging and separately reviewed digest-bound activation.

### 2026-11-30 — foundations-to-life subject browsing order

Owner requests Mathematics, Physics, Computing/Engineering, Chemistry, Biology
and continuation through connected disciplines. Feed filters and collection index
now share `subjectBrowseOrder`: Mathematics → Physics → Computing → Engineering →
Chemistry → Biology → Psychology → Sociology → Economics → Politics → History →
Philosophy → Metaphysics → Literature → Art. All subjects stays first; Computing
appears once. Existing flat controls/themes/keyboard behavior remain. Collection
labels now use 09/10/11 rather than 09/010/011.

Canonical catalog/storage order stays independent. Extracted the existing fourteen
`persistedSubjects` for account forms, validators, feed reasons/storage and SQL
verification probes; five-choice cap and old arrays/rows are preserved. Engineering
is added only to public catalog/For you filter contracts and generated types,
with an empty-page path before content exists. No Engineering preference or
interest reason can be forged. The feed matcher now finds a supported selected
primary subject rather than returning a broader catalog-only type; scoring and
curated tie breaks remain unchanged. Engineering publication/account selection
still require a separately reviewed database-taxonomy rollout. No SQL or content
reclassification ran.

The new exact-order test was red before the presentation list existed. Built
runtime initially failed at Engineering: the first streamed homepage shell still
used the legacy three-subject defaults. Home fallback now takes the actual
configured catalog mode, keeping the expanded subject list during loading. The
same strict assertion passes without removing checks or changing budgets.

Agent results, Windows / Node **24.22.1**, Vite **8.3.5**, vinext **1.3.0**:

- Focused catalog/Library/feed/evaluation **34/34**;
  `.cache/subject-order-focused.txt`. Covers exact browse and legacy order,
  canonical saved arrays, empty Engineering API page, rejected Engineering
  preference and valid Mathematics-based reason on a synthetic Engineering item.
- Full root **314/314**, no skipped/failing tests;
  `.cache/subject-order-root-summary.txt`, full output in the existing runner's
  `.cache/subject-capacity-root-tests.txt` (current test script, concurrency two).
- Explicit Miniflare/workerd API + built web **26/26**;
  `.cache/subject-order-runtime.txt`. Asserts exact order in served filters/index,
  two-digit labels, empty Engineering BFF result and existing account boundaries.
- Final web build **Build complete**;
  `.cache/subject-order-web-build.txt`. Existing framework sourcemap/chunk and
  sandbox Wrangler log warnings remain; build exits successfully.
- Root/web/API/domain/client typechecks, ESLint, Prettier, OpenAPI generation/check
  and `git diff --check` pass (captured tool output). Initial typecheck caught
  catalog-only versus supported-preference reason types; fixed with the bounded
  selected-subject lookup, without casts or widening stored reasons.
- Fixed 70-resource synthetic feed evaluation passes: ranked Precision@5
  **0.8667**, NDCG@5 **0.8997**, five-subject Precision@5 **1.0** and valid reasons;
  `.cache/feed-evaluation.json`. Existing deterministic policy remains; no new
  user-relevance, scientific hierarchy or quality improvement is claimed.

Files: domain catalog/account/feed and OpenAPI/generated contracts; web Discover
model/component/Home fallback and interests' unchanged supported-choice source;
API feed matcher/storage reason validator; taxonomy probe's supported-choice loop;
catalog/Library/feed/built-runtime tests; README, ADR/backlog/design/docs/48 and
updated scoped commit commands in docs/55. No migration/grant/provider/import,
publication, Git write, push or deployment. Existing pending storage/five-subject
work remains intact. Owner defers rendered checks; served HTML/HTTP proof is not
keyboard/theme/visual acceptance. Normal terminal commands remain in docs/55;
next storage ticket is the reviewed isolated 0007 rehearsal, not repeated 0006 SQL.

### 2026-11-30 — visible sign-in journey and prepared PostgreSQL evidence reader

Owner requests continuation and defers five-subject rendered acceptance, then
identifies the missing landing sign-in entry. Added header Sign in / verified Your
account, `/sign-in` editorial page, managed Google registration/sign-in, anonymous
exit, existing-session state and caught failure recovery. Profile shares the
fixed-local-callback launch helper; onboarding recovery points to Sign in. No
provider/auth setting or local secrets change. Public SSR has no private identity.

Prepared registered **0007**, never executed: source state/current-version pointer,
immutable rights-reviewed original/normalized versions and exact passages, simple
FTS/GIN, FORCE RLS and separate NOLOGIN `polymatik_evidence_reader`. Only new
evidence/view reads are granted to that role; product role gets no new authority.
Python opt-in restricted async SQL repository validates raw/source/passage/search
integrity, role/private-denial/write-denial, known public resource, capped literal
FTS candidates and final current-policy/publication check. Missing configured SQL
never becomes fixture success. Explicit wire versions distinguish SQL from the
unchanged lexical package reference. File-only package digest/count plan performs
no import, activation or network operation. Existing 0001–0006 bytes preserved.

Owner's `uv add --package polymatik-agent "psycopg[binary]==3.3.9" --no-sync &&
uv sync --all-packages` reports 55 resolved, four installed including psycopg/
binary 3.3.9 and tzdata 2026.6. Manifest/lock changes verified; agent imports both
installed driver distributions at 3.3.9. Earlier agent install attempts failed at
global cache ACL then restricted PyPI sockets; no protected-directory workaround.
LGPL-3.0-only recorded in docs/55; no model or new external provider added.

Tests were red before helper/adapter implementation. Strict JSON date decoding
was corrected after adapter tests failed; original lexical wire-fixture wording
was preserved after the full Python suite caught drift. Migration-order tests now
include prepared 0007; no assertion removed or limit raised. Actual agent results,
Windows / Node **24.22.1** / Python **3.12.6**, installed Vite **8.3.5**, vinext
**1.3.0**, explicit Miniflare/workerd for built HTTP checks:

- Root **312/312**, no skipped/failing tests. Exact full output:
  `.cache/subject-capacity-root-tests.txt`; summary
  `.cache/account-entry-root-summary.txt`. Name is retained from the existing local
  runner, which reads the current root test script with concurrency two.
- Python **102/102**, output `.cache/evidence-storage-python-full.txt`;
  repository Ruff check/format pass. SQL behavior uses deterministic connection
  doubles here, not a live PostgreSQL server or proof of DDL/role/FTS acceptance.
- Built web + connected research **20/20**, output
  `.cache/storage-auth-built-runtime.txt`. Includes landing entry, dedicated
  `/sign-in` SSR without private data or caller-selected external link, existing
  catalog/account boundaries and real web Worker → API Worker → Python HTTP with
  synthetic source withdrawal. This HTTP journey uses the package repository,
  not the unprovisioned PostgreSQL adapter.
- Web build ends **Build complete**, `/sign-in` included, output
  `.cache/account-entry-web-build.txt`. Existing framework sourcemap/chunk warnings
  remain; no build failure. Standard Wrangler API dry-run is not newly claimed.
- Root JS-contract typecheck, affected web/API/domain/client typechecks,
  OpenAPI generation/check, repository ESLint and Prettier pass (captured tool
  output; `.cache/account-entry-root-types.txt`, `.cache/storage-auth-eslint.txt`,
  `.cache/storage-auth-format.txt`). `git diff --check` passes; new 0007 bytes are LF.
- Frozen offline lexical evaluation **20/20**, source Recall@5 **1.0**, MRR **1.0**,
  absence **7/7**, zero external calls; `.cache/storage-reference-evaluation.json`.
  No baseline ranking change or PostgreSQL quality delta is claimed. SQL rank,
  GIN usage, latency and human claim-support labels remain unmeasured.

Computer-use skill read. Two browser-inventory attempts: kernel reset, then helper
startup failure `The system cannot find the path specified (os error 3)`. No UI
input or screenshot occurred. New Google/rendered keyboard/theme/reflow checks
and earlier five-subject UI acceptance remain deferred, not passed. Header loads
the shared managed SDK/session after hydration; its public-visit transfer/latency
cost and layout stability still need rendered performance measurement.

Files: new account entry/sign-in views and `auth-entry.ts`; Discover/Profile/
onboarding/CSS; 0007 and fixed migration registry; `evidence_postgres.py`,
`evidence_storage_plan.py`, runtime/service; owner-updated pyproject/uv.lock;
shared evidence validator/OpenAPI/generated types; auth/evidence/migration/runtime
tests; README, architecture/RAG/backlog/ADR/design continuity and docs/55. Earlier
five-subject working changes remain intact. No SQL, usable reader login, corpus
staging/publication, provider/host configuration, Git write, push or deployment.
`.git` is read-only; no alternate remote-write path used. Next ticket: fixed-child
0007 transactional rehearsal with explicit privilege scope, then idempotent draft
staging/separate digest-bound activation and real rights-cleared corpus labels.
Detailed limits, copyable checks and rollback: docs/55.


### 2026-11-29 - owner accepts shared-development five-subject migration

Owner `subject-capacity.mjs --apply-development` reports accepted child 0006
checksum verified read-only; 0006 applied with capacity five and existing
choices/protections preserved; four/five save/edit, six denied, skip/reset,
two-user and unsigned isolation and retained Library, fixtures rolled back.
Result binds **br-noisy-poetry-zaka8dav / 0006**, verified true, rehearsal child
unchanged true, private data preserved true, shared development changed true.
Owner captures output in ignored `.cache/subject-capacity-development.log`.
The shared SQL gate is accepted. Do not repeat child/shared migration or grants.

Agent subsequently checks only HTTP availability: local API health on 8789 and
web on 5173 are unavailable. This is not a signed-in browser acceptance result.
Copyable normal-terminal start commands and Profile save-five/reload/edit check
are in docs/54. No app/source/schema edits, extra SQL, dependency install, provider
change, Git write or deployment ran in this follow-up. Existing 309/309 root,
45/45 focused, 25/25 Worker checks and owner packaging success remain recorded;
no unnecessary suite rerun for documentation-only acceptance notes. `git diff
--check` passes. Rendered/live application and hosted delivery remain open.


### 2026-11-29 - owner accepts isolated five-subject rehearsal

Owner recovery rerun of `subject-capacity.mjs --rehearse` reports **0006 already
applied; all checksums match**, then four/five-subject save/edit, six denied,
skip/reset, two-user/unsigned isolation and retained Library, with fixtures
rolled back. Reported target **br-muddy-bar-zayn69jl**, migration **0006**,
verified true, source unchanged true, private data preserved true and shared
development changed false. Owner captures output privately in ignored
`.cache/subject-capacity-rehearsal.log`. This closes the isolated SQL gate;
no repeat rehearsal is needed. It does not establish the earlier cleared run's
complete output or shared/hosted application acceptance.

The prior owner API packaging dry run is accepted at 280.09 KiB / 59.23 KiB gzip.
Next: the reviewed separate `--apply-development` operation from docs/54, which
rechecks the accepted child ledger and targets only dev-auth-working, then
signed-in save/reload/edit/skip/reset and rendered validation. Shared apply has
not run in this session. No app code, old SQL, credentials, Git or deployment
changes; only continuity notes updated. No repeated test suite for this evidence
update. `git diff --check` is the documentation check.


### 2026-11-28 - five-subject capacity, development rollout prepared

Owner continues work, then explicitly reprioritizes **five subjects**, not topics.
Initial working tree is clean at e1661b2; prior research work is already committed.
Inspected README/source of truth, backlog, Neon/architecture guidance, interests
form/API/client/contracts, immutable SQL and guarded rollout helpers. Evidence
storage remains next; no storage driver/provider or corpus decision was made.

Updated the shared expanded-account limit to five, v2 OpenAPI and generated types,
onboarding copy, shared Profile/editor counter and checkbox limit. One-to-five is
accepted; six, duplicates, unknowns and inconsistent selected/skipped states are
rejected. v1 keeps its existing three-subject contract. Existing routes and
account guards are reused; no preference truncation or ranking algorithm change.

Prepared **0006_subject_capacity.sql** and scripts/subject-capacity.mjs. The exact
validated original cardinality definition is checked before replacing only that
CHECK. The ordered registry retains all previous SQL bytes. Reused fixed
child/parent/endpoint, checksum, row/protection-preservation and restricted-login
rollout guards. Prepared rollback-only live probe covers four/five save/edit,
six/invalid arrays, skip/reset, two-user and unsigned isolation plus Library.
No automatic SQL is mounted in startup, CI or deployment. A file-only plan ran;
**neither child nor shared migration was executed or accepted**.

Agent Windows / Node 24.22.1, pinned installed dependencies, no installs:

- Initial contract checks failed at the old maxItems=3 and five-subject save.
  `.cache/subject-capacity-red.txt`. Updated contract/API/BFF flow passes with
  five and still denies six. Root suite **309/309**, no skips:
  `.cache/subject-capacity-root-tests.txt`.
- Focused capacity/SQL-adapter/migration/orchestration/contract/feed checks
  **45/45**, no skips: `.cache/subject-capacity-tests.txt`. Unsafe identities,
  baselines, changed checksums/fingerprints, DDL failures and missing accepted
  child cannot report success. These are deterministic doubles, not PostgreSQL
  execution. Existing migration-registry expectations were extended for 0006.
- Root/API/web/domain TypeScript checks pass, including the final web source:
  `.cache/subject-capacity-types.txt`, `-api-types.txt`, `-web-types.txt`,
  `-domain-types.txt`. SQL orchestration tests use the existing spikes layout;
  application PostgreSQL parameterization is covered in contract tests.
- Repository ESLint/Prettier and OpenAPI generation pass:
  `.cache/subject-capacity-eslint.txt`, `-format.txt`, `-generation.txt`.
- Web five-stage build passes: `.cache/subject-capacity-web-build.txt`.
  Rebuilt SSR regression caught a missing space before 5; the JSX was corrected.
  Final API/built-web **25/25**, no skips, in explicit Miniflare/workerd mode:
  `.cache/subject-capacity-built-runtime.txt`. Five-subject BFF write/read,
  sixth-choice denial, rebuilt welcome copy, skip/reset and For you pass with
  deterministic Neon/storage doubles. Real PostgreSQL/rendered proof is pending.
- Existing synthetic feed aggregate is unchanged: precision@5 0.8666667 and
  NDCG@5 0.8997383 versus editorial-order 0.3333333. Added separate five-subject
  case: precision/NDCG 1.0, five subject/format kinds, valid reasons. This leaves
  the comparable old aggregate intact; no real learner/relevance claim follows.
  `.cache/feed-evaluation.json`. No Python/retrieval/generation code changed.
- Agent standard API packaging hit ancestor-directory Access denied:
  `.cache/subject-capacity-api-package.txt`. The owner subsequently reports the
  current checkpoint dry run passed with Wrangler **4.152.0**: **280.09 KiB /
  59.23 KiB gzip**, ending `--dry-run: exiting now.` Packaging is accepted;
  no deployment or database acceptance follows. The earlier 280.04 KiB result
  belongs to the preceding research checkpoint.

Files: shared v2 schema/types/validator; onboarding/shared account editor; new
0006 and capacity runner; existing fixed-target orchestrator/registry; focused
contract/spike/built-runtime/feed tests; package test selection, README, ADR,
backlog, checkpoint and docs/54. No old SQL bytes, assets, lockfiles, secrets,
Auth/provider config, source permissions, database rows, Git metadata or hosted
systems were changed. Git remains read-only; no commit/push/deployment ran.

Remaining: owner fixed-child rehearsal, separate accepted shared-development
rollout and rendered signed-in save/reload/edit/
skip/reset/keyboard/themes. New five-choice UI must not be deployed against the
old database CHECK. No down migration or destructive rollback: preserve four/five
choices once saved and fix forward. Details/commands/risks: docs/54. Persistent
evidence work and prior live/rendered research acceptance remain open.

### 2026-11-27 — connected resource research workflow

Owner clarifies that substantial work means an integrated product capability.
Inspected README/source of truth, working tree, backlog, design/prompt,
catalog/auth/API/client, Python reader and migration helpers. Preserved the
uncommitted evidence foundation. Chose to connect the resource journey instead
of adding another isolated storage helper; architecture/dependencies remain in
docs/53. No dependency install, schema/grant change, source fetch/approval, provider
selection, local secret mutation, Git write or deployment ran.

Implemented the Living Atlas resource question/quotation workspace; strict shared
OpenAPI/domain/client contract; origin/cookie/account-guarded web BFF; verified
API session/scope/current catalog lookup; body-bound 30-second HMAC delegation to
Python; explicit read-only loopback package runtime. Current policy/checksums are
reloaded and withdrawn/corrupt evidence never becomes stale successful data.
Source quotations retain license/attribution/version/locators, with no model answer
or internal review fields. A late-matching-word test exposed prefix-only excerpts;
the correction returns an exact nearby substring within existing quote budgets.
Malformed new verifier-digest fields also failed red tests before shape validation.
Final contract review also caught an overbroad numeric-host rejection: a red/green
fixture now permits DNS names beginning with a digit while still denying IP-literal
links. `.cache/research-url-red.txt` and `.cache/research-wire-tests.txt` record it.

Agent-run Windows, Node **24.22.1**, Python **3.12.6**, installed pinned dependencies:

- New gateway/import tests failed before their modules existed; late-match and
  malformed-verifier regressions failed before implementation. Local red evidence:
  `.cache/research-identity-red.txt`; earlier missing-module/late-match output was
  observed directly, not fabricated as an artifact file.
- Full Node **304/304**, no skips; `.cache/research-root-tests.txt`. Concurrency two
  reduces local process pressure without changing test selection or assertions.
- Full Python **94/94**, no skips; `.cache/research-python-tests.txt`. Ruff check
  and format pass; `.cache/research-python-quality.txt` and
  `.cache/research-python-format.txt`.
- Root/API/web/domain/API-client TypeScript checks pass. Domain self-import fixed
  to the existing exported subpath after package checks caught a disallowed `.ts`
  extension. No config/typecheck relaxation. Outputs: `.cache/research-*-types.txt`.
- Real connected journey plus wire/security contracts **6/6**, no skips:
  `.cache/research-connected-runtime.txt`. Browser-client function calls the
  **actual built web workerd**, API workerd and real Python HTTP with a random
  test-only delegation key. Only Neon/catalog data are doubles. Quote retrieval,
  absence, signature interoperability, revocation, changed account, actual file
  policy withdrawal and corrupt-storage denial pass. All test services stop.
  This is HTTP integration, not a rendered-browser or live PostgreSQL claim.
- API and built web suites **25/25** in explicit Miniflare/workerd mode:
  `.cache/research-built-runtime.txt`. Includes real resource SSR research shell,
  new BFF route, unavailable setup, origin/body/account rejection and prior flows.
- Full five-stage web build passes: `.cache/research-web-build.txt`. New route
  `/api/account/evidence` is present. Existing upstream sourcemap/chunk warnings
  remain; no production Web Vitals/p95 claim. Research queries run on explicit
  submit, with capped reads; no model call is added to feed scrolling.
- Evidence evaluation **20/20**, seven absence cases, synthetic source Recall@5
  and MRR **1.0**, unchanged from the preceding synthetic baseline; no semantic
  quality improvement claimed. `.cache/research-evidence-evaluation.json` binds
  dataset/retriever/reader/runner hashes. Existing graph **10/10**:
  `.cache/research-baseline-evaluation.json`. No network/model/paid evaluation calls.
- Repository ESLint, maintained-source Prettier and generated OpenAPI checks pass;
  `.cache/research-eslint.txt`, `.cache/research-format.txt` and
  `.cache/research-generation.txt`. Secret/config/cache/environment ignore checks
  pass; final diff is reviewed without staging. No immutable catalog CSV/art changed.
- Agent standard Wrangler packaging hit ancestor-directory Access denied:
  `.cache/research-api-package.txt`. The owner subsequently reports the normal-terminal
  `build:api:check` dry run passed with Wrangler **4.152.0**: **280.04 KiB /
  59.21 KiB gzip**, ending `--dry-run: exiting now.` This closes packaging only;
  nothing was deployed and live research remains unconfigured.
- Synthetic actual-form harness builds. Browser host is unavailable; native Chrome
  approval previously timed out. A later browser check was rejected by automatic
  review because the only available Chrome window contained unrelated eStories
  content. No workaround or UI input ran. Owner started the port-5191 harness;
  its standalone `use client` warnings did not prevent startup. No new visual
  screenshot, keyboard/reflow/theme or screen
  reader acceptance is claimed. Copyable harness command and review cases: docs/53.

Files: resource research component/styles; BFF/client/route; API routing/gateway/
scope; OpenAPI/generated/domain/client; Python verifier/runtime/reader/app/tests;
connected and synthetic-browser helpers; CI check plus package script; README,
architecture/ADR/backlog/ledger/checkpoint and docs/53. CI deployment conditions,
provider bindings/secrets and DB remain unchanged. Git metadata is read-only;
scoped owner commit/push commands are provided, not represented as executed.

Security/limits: questions stay out of URLs/storage/logs; no browser cookie reaches
Python; current public resource/source policy is rechecked and malformed data is
denied. HMAC read replay within its short lifetime is allowed. Existing Worker date
does not enable disconnect signals by default, so UI cancellation/explicit signals
and fixed deadlines are proved, not full disconnect-driven server cancellation.
OS file reads are also not preemptible. The package runtime is development-only;
real corpus permission, PostgreSQL FTS/pgvector, reviewed relevance/support labels,
service deployment/concurrency/cost and visual/live gates remain open. Rollback and
next dependency are in docs/53. No full M2 or production readiness claim follows.

### 2026-11-27 — M2-01b resource evidence read, public attribution and review inventory

Owner continues implementation and requires copyable commands for blocked work.
Preserved the uncommitted M2-01a foundation, inspected current app/tests, catalog,
migrations and architecture, and found no artifact-specific license references
in staging's ten permission-verified records. No automatic rights upgrade/import.

Implemented `POST /v1/evidence/search` in the Python service, with strict
`EvidenceInput`/`EvidencePage`/`EvidenceResponse` models and server-configured
`EvidenceRepository`/`EvidenceReader`. Independent verification plus `research:read`
is required; default startup denies access. Current resource association and
rights are rechecked even if a repository returns broad data. Quotations obey
cumulative source budgets, 240 characters/snippet and five citations. Return
explicit no-evidence/quotation-unavailable states; unavailable storage never
becomes empty success. Specific missing-resource error avoids converting backend
KeyError into 404. Deadline/cancellation, concurrency isolation, no-store responses
and fixed-route redacted logging are covered. No model answer is produced.

Shared bounded body/auth helpers preserve existing baseline behavior while denying
ambiguous authorization, duplicate JSON keys and non-JSON constants. The new
read-only staging audit records its source digest, 60 records, counts 10/4/12/34
for permission-verified/recheck/unknown/restricted, and zero inferred evidence
approvals. It does not inspect live publication or separate evidence registries.

Read official MDN/Oscar Levin/Jiří Lebl license statements (links and exact
remaining review in docs/52). Added required public license, attribution and
change notices to rights/citations, optional validated license URLs, automatic
excerpt/normalization notice and exclusion of internal review references. Existing
fictional records updated; no actual source artifact was ingested, permission
approved, migration applied or staging byte changed. No conclusion about licensing
embeddings or artwork follows from those publisher statements.

Final agent-run Windows, Python 3.12.6 / Node 24.22.1 evidence:

- New service/audit imports and public-attribution test failed before implementation.
- Full Python suite **88/88**, zero skips; `.cache/resource-evidence-python-tests.txt`.
  Includes configured ASGI synthetic identities, wrong scope, malformed/oversized
  bodies, source injection, concurrent resources, rights withdrawal, quote caps,
  storage errors, timeout, request cancellation and continued health. These are
  in-process ASGI tests, not live gateway/PostgreSQL or browser acceptance.
- Ruff check/format: pass, 20 Python files; `.cache/resource-evidence-python-quality.txt`.
- Offline evidence **20/20**, seven absence/denial cases, zero external calls;
  `.cache/resource-evidence-evaluation.json`. Broad snapshots deliberately include
  another resource matching all negative terms. Resource scope, quotation budgets,
  public attribution and reference behavior pass. Synthetic source Recall@5/MRR
  remain 1.0; no semantic improvement or real-corpus quality claim. Report binds
  dataset, retriever, service and evaluation-runner hashes. New boundary baseline
  has no prior comparable result; delta null.
- Existing graph baseline **10/10**; `.cache/resource-evidence-control-flow.json`.
- Fictional package: one document/passage, zero writes/network calls, unpublished;
  `.cache/resource-evidence-package.txt`. Staging inventory saved privately as UTF-8
  in `.cache/catalog-evidence-review.json`; catalog bytes unchanged.
- Repository ESLint (`--max-warnings 0`) and maintained-source Prettier pass;
  `.cache/resource-evidence-repository-quality.txt`. Final `git diff --check` passes.

Files: app/shared JSON boundary, evidence reader/registry/CLI/audit and their tests;
expanded evaluation/fixture, README/service/evaluation guidance, docs/04/20/22/24/
51/52 and checkpoint. Existing CI evidence command now exercises the read boundary;
deployment conditions are unchanged. No new dependency, schema, public Worker API,
gateway identity, source fetcher, embedding/model or frontend was connected.
No TS/web build rerun or new screenshot is represented here. Prior UI/live gates
remain open. Rollback removes this read/audit and restores prior helpers; no data
state to undo. Next: reviewed pilot corpus/human labels and isolated FTS/pgvector
repository proof, then gateway and evidence-bound research UI. Git remains
read-only in this session; owner normal-terminal checkpoint commands are needed.

### 2026-11-27 — M2-01a offline evidence foundation

Owner asks to continue the remaining roadmap in coherent batches. Inspected the
clean working tree, README/source of truth, current backlog, architecture/RAG/
agent/evaluation documents, existing Python graph/tests and CI before changes.
The agent remains a two-node deterministic baseline without a research route.
Earlier rendered and combined live Library/dismissal checks remain open.

Implemented related offline slices: immutable rights-aware source registry,
byte-checksummed UTF-8/NFC/LF ingestion, bounded stable passages/locators,
current-policy citation/quote resolution, lexical reference search, bounded RRF,
and a file-only corpus package validator. No new dependency. The validator checks
paths/duplicates/bytes and prints only counts/IDs; it never fetches URLs, runs SQL,
writes artifacts or publishes entries. Private/unapproved sources are excluded.
Current policy/version changes invalidate stored evidence. Citation provenance
and exact quotation are distinct from truth/entailment. The old catalog's metadata
approval is not full-text permission. Scope/limits/rollback/next gates: docs/51.

Tests were red at the missing evidence/CLI module boundaries before implementation.
Final agent-run Windows / Python 3.12.6 checks:

- `.venv/Scripts/python.exe -m pytest -q`: **58/58**, zero skips; includes 31
  new evidence/CLI cases plus the existing baseline. Output:
  `.cache/evidence-python-tests.txt`.
- Ruff check and format over the repository: pass, 15 Python files formatted;
  `.cache/evidence-python-quality.txt`.
- `python tests/evaluation/run_evidence.py --output .cache/evidence-evaluation.json`:
  **20/20 invented structural cases**, seven absence/denial cases, source Recall@5
  and MRR 1.0 on these fixtures; zero external calls. No prior comparable baseline
  (delta null), human-reviewed semantic/claim-support metric or production quality
  estimate. Report binds dataset/implementation hashes and runtime.
- Existing `run_baseline.py`: **10/10**, `.cache/evidence-control-flow-evaluation.json`.
- Checked-in fictional package validates as one document/one passage, local
  validation only, zero writes/network calls and published false:
  `.cache/evidence-package-check.txt`.
- Node 24.22.1 `node --test tests/foundation/*.test.mjs`: **25/25**, zero skips;
  `.cache/evidence-foundation-tests.txt`. The CI checks job adds only the new
  offline evaluation command; deployment authority/conditions are unchanged.
- Repository ESLint (`--max-warnings 0`) and maintained-source Prettier check
  pass: `.cache/evidence-repository-quality.txt`. Final `git diff --check` passes.

Changed files: new evidence/CLI modules and tests, fictional package/evaluation
fixtures and runner; bootstrap import-side-effect coverage; CI evaluation step;
README/service/evaluation guidance, docs/04/10/20/22/24/51 and checkpoint notes.
No public API, schema, model, ranking, browser presentation or provider cutover.
Existing TypeScript/build/runtime acceptance is not represented as rerun here.
No browser workflow changed, so no screenshot is required for this slice.

Remaining: actual source-rights review and catalog association, human-reviewed
development/holdout labels, explicit embedding/provider/runtime decisions, isolated
PostgreSQL FTS/pgvector migration and query proofs, evidence-bound generation and
saved-resource research UI. Real corpus acceptance and earlier UI/delivery gates
remain separate. Rollback removes these additions and CI step; no DB state changes.
No migration, dependency install, Git write, push or deployment ran. Git metadata
is read-only in this session; do not bypass it with an alternate repository.

### 2026-11-25 — owner-authorized account Library journey bundle

Owner asks for consecutive related small implementations rather than stopping
after each small slice. Preserve deferred rendered dismissal checks; do not treat
continuation as UI acceptance. Against owner commit `3714bd5`, this bundle adds
direct account saving on resource details, dedicated `/library` through the
existing session boundary, explicit browser/account scope and safe account return
links. Profile's panel and legacy browser-save URLs remain. No account totals are
guessed from browser counts. A canonical save needs an exact server acknowledgement;
session changes unmount state/abort requests, uncertain failures offer explicit
recovery, and no automatic copy or unbounded private-status scan occurs.

Files: resource-account-save transport/component, library page/view, Discover shell,
detail/recovery components, account Library links, navigation/filter types and CSS;
tests in library-journey and built web-runtime. Existing private APIs, grants and
schema are reused. No OpenAPI, migration, provider, ranking or evaluation changes.
Six focused contracts pass. Final Node 24.22.1 checks pass: full unit/contract
suite 299/299; root/web/API/domain/client TypeScript; OpenAPI generation;
repository ESLint/Prettier; isolated web build; explicit Miniflare API 7/7 and
built web Worker 18/18. New configured Worker assertions cover `/library`'s
anonymous SSR, no leaked account identity, canonical account return navigation,
separate browser action and hydration-safe account shell. These are HTTP/contract
assertions, not rendered interactions. Captured output:
`.cache/library-journey-unit.txt`, `library-journey-quality.txt`,
`library-journey-build.txt` and `library-journey-runtime.txt` in `.cache`.
The checks used `node .cache/verify-library-journey.mjs unit|quality|build|runtime`
with the pinned Node executable; the wrapper runs the existing package commands
without installing dependencies or deploying. `git diff --check` also passes.
Browser verification remains blocked by the Windows browser URL-policy limitation;
do not bypass it. No new screenshot, production change, Git write or deployment.
Rollback reverts this code slice without touching saved data. Next is owner
rendered cross-session save/Library/return review and exact development-preview
delivery before M2 licensed-source retrieval work. Guide: docs/43.

Earlier dismissal follow-up: isolated build completed; API Miniflare 7/7 and built
web Miniflare/workerd 18/18 pass including new BFF dismissal operations. Evidence:
`.cache/dismissal-build.txt` and `.cache/dismissal-runtime.txt`. Combined real
SQL/authenticated HTTP and rendered acceptance remain distinct, open gates.

### 2026-11-25 — dismissal controls prepared; verification incomplete

The current slice adds private dismissal pages, idempotent set-aside/restore
API and same-origin BFF/client contracts, and For you controls with Undo and
individual restore. Explore all retains visit-only controls. Existing 0005 is
reused; no SQL, new grants, provider changes, push or deployment ran. Withdrawn
metadata is redacted while own restoration remains available. Account changes
clear private UI state; uncertain writes do not pretend to succeed.

Owner reported the previous batch API packaging dry run passed at 262.60 KiB /
54.59 KiB gzip. This does not package subsequent dismissal changes. Agent's full
deterministic suite passed 296/296 before the final test typing correction.
Owner's recursive typecheck exposed a test tuple inference error; explicit tuple
types and omission of absent bodies fix it without weakening compiler options.
Afterward root/web/API/domain/client types, OpenAPI generation, repository ESLint
and formatting pass, plus focused dismissal contracts 4/4. Captured quality:
`.cache/dismissal-quality.txt`; earlier full suite `.cache/dismissal-unit.txt`.

Build and rendered controls remain unaccepted: the first web build exited with
3221226505 without diagnostics; the isolated rerun is pending. Firefox exited
before inspection. Combined live API/SQL and hosted delivery remain open. No
ranking change or new evaluation claim. Scope, rollback and limits: docs/50.

### 2026-11-24 — shared SQL accepted; account batch API implemented

Owner reports shared 0005 success on `br-noisy-poetry-zaka8dav`: verified child
checksum, migration applied, restricted-login proof passed, child unchanged and
private data preserved. This closes the shared schema gate; no repeat SQL,
approval or setup command is needed. The earlier CLI failure cause is unproven.

One bounded continuation mounts the existing restricted Hyperdrive feed storage
in the real API Worker and routes `/v2/feed` through `persistedFeedPage`. The
response format/ranking remain; OpenAPI description and generated checksum now
state the first page may create/reuse an account batch. A continuation only reads.
Random stored batch identity plus policy/account/preferences/catalog/filter
fingerprints bind freshness without retaining session credentials. Session
rotation can continue; expiry, replacement or changed input/account rejects old
cursors. Original positions survive excluded/storage-filtered rows. Metadata and
reasons are revalidated against the current bounded ranked pool. Storage/binding
failure is explicit 503, never a successful ephemeral fallback. The ephemeral
helper remains only as the prior baseline test path, not the mounted API.

Changed runtime files: `apps/api/src/feed.ts`, `feed-storage.ts`, `index.ts`,
`worker.ts`; OpenAPI/generated contract; account/storage doubles and
`tests/contracts/feed-persistence.test.mjs`; managed Worker integration assertion.
Docs/22, 48 and 49 record alternatives, privacy, expiry, rollback and limits.
No new SQL, dependency, provider, UI, publication, deployment or Git write ran.
Durable dismissal/read/restore endpoints and controls are the next ticket;
existing dismissals honestly remain visit-only. Native remains parked.

Node 24.22.1 / Windows evidence:

- New missing-export red before implementation. Initial fixture typing/import
  issues corrected without loosening compiler settings.
- Final full root suite **292/292**, zero skips: `.cache/feed-batch-unit.txt`.
  Focused persistence **6/6**: `.cache/feed-batch-persistence-final.txt`. Focused feed/
  repository tests initially passed 18/18 before that extra assertion.
- Root/web/API/domain/client TypeScript, OpenAPI drift, repository ESLint and
  maintained-source Prettier pass: `.cache/feed-batch-quality.txt`. A nullable
  fixture cursor annotation was corrected before this successful run. Final root
  typecheck also passes: `.cache/feed-batch-types-final.txt`.
- Existing 70-resource offline rank evaluation passes unchanged: precision@5
  0.8667 and nDCG@5 0.8997; **zero relevance-policy change** from the prior slice.
  `.cache/feed-evaluation.json` remains synthetic, not live relevance or Workers
  CPU evidence. Persistence still revalidates/ranks at most 100 candidates.

Combined live API/Neon/session and rendered cross-session acceptance remain open;
deterministic storage doubles and migration SQL proof do not establish them.
No UI acceptance or deployment success is claimed.

- Web build passes: `.cache/feed-batch-build.txt`; framework source-map/dynamic
  import warnings remain visible and were not suppressed.
- API plus managed identity **8/8** in explicit Miniflare/workerd mode:
  `.cache/feed-batch-api-runtime.txt`. Valid mocked identity cannot bypass missing
  storage. This does not test a live PostgreSQL socket; Vite emits existing
  Node-module externalization warnings in this harness.
- Built web **18/18** in explicit Miniflare/workerd mode:
  `.cache/feed-batch-web-runtime.txt`. The real BFF crosses to the Node API/storage
  double, paginates and reuses the batch on a fresh request. Not live SQL or
  rendered browser acceptance.
- Standard Wrangler API packaging fails before bundling on the sandbox ancestor
  directory ACL, followed by unresolved Worker entry:
  `.cache/feed-batch-api-package.txt`. Owner normal-terminal `build:api:check`
  requested; packaging remains open. No permission bypass or deploy ran.

The final status/documentation tool calls stalled and were stopped; a subsequent
read confirms the final suite and typecheck success. No migration/deployment
process was involved. Next functional ticket: private dismiss/restore contract
and controls. Keep combined live authenticated API/browser acceptance open; an
old hosted health result is not delivery proof for this implementation.

### 2026-11-24 — shared apply authorized; CLI package lookup bounded

Owner executes the explicit shared-development command, supplying authorization
for that reviewed operation. It fails at branch-inventory with NEON_CLI_FAILED
and development migration committed false, before PostgreSQL access. The earlier
cause is unverified. No repeat approval or child rehearsal is required.

The common CLI bridge now selects the already-cached exact 8.23.1 package using
npx --offline. This prevents package downloads/registry resolution during database
operations; Neon service requests still require networking. Missing cache,
timeout, known transport errors, access and login failures receive distinct
trusted codes, never raw CLI/SQL output. Version, 60s limit and all target/SQL
guards remain unchanged. No automatic retries or migration edits.

Focused tests **39/39**, zero skips: `.cache/feed-cli-offline-tests.txt`. Fake
subprocess events cover error categories without contacting providers; both OS
command specs require offline exact-version lookup and retain argument validation.
During the initial red test, the not-yet-injected runner accidentally launched
a real read-only branch-list subprocess; the agent stopped its own test processes.
No SQL/mutation command was used. Subsequent tests use the injected fake launcher.
No live shared SQL, configuration, deployment or app behavior changed.

Root TypeScript and affected ESLint pass, captured in
`.cache/feed-cli-offline-types.txt` and `.cache/feed-cli-offline-lint.txt`.
Changed-file Prettier and `git diff --check` also pass.

### 2026-11-24 — feed storage child accepted; shared rollout prepared

Owner reports `0005 applied; private feed storage only` and verified JSON for
`br-muddy-bar-zayn69jl`, migration 0005, source unchanged, private data preserved,
shared development unchanged. This is owner-run real PostgreSQL acceptance for
the isolated child, not an active API/UI or deployed feature. Earlier CLI failure
cause remains unknown; no repeat rehearsal is needed.

Prepared `--apply-development` in the same operator. It reuses the fixed target,
endpoint, TLS, role, checksummed-ledger and data-preservation guards; only the
explicit mode can write the parent. The child must contain 0005 before any target
DDL. Missing callbacks and a 0004-only child fail closed. Version-specific phase
reporting now identifies 0005 correctly. Verification uses the same restricted
login and rollback-only SQL proof on the target. Existing 0005 bytes are unchanged.
No production/custom target mode or automatic startup/deploy hook is introduced.

New tests were red for the missing rollout function, then focused tests passed
**38/38**, zero skips: `.cache/feed-storage-rollout-tests.txt`. They cover parent
targeting, accepted child prerequisite, endpoint/identity guards, callback bounds,
preservation failure, postcommit reporting and closing all connections.
Root TypeScript and affected ESLint pass (captured in
`.cache/feed-storage-rollout-types.txt` and `.cache/feed-storage-rollout-lint.txt`);
changed-file Prettier, file-only plan and `git diff --check` pass. The plan confirms
the accepted 0005 checksum and performs no database lookup. No new
live shared-development SQL, config, app endpoint/UI, provider, deployment or Git
write ran. Docs/49 defines the exact operation awaiting a separate privileged
shared-development decision under AGENTS.md. Next after live acceptance is the
API/BFF/UI persistence slice and cross-visit/account-isolation checks.

### 2026-11-24 — owner rehearsal stops before PostgreSQL

Owner reports `Neon CLI failed during branch-inventory` and `child migration
committed: false`. This run cannot reach a database connection, migration or
verification fixture. The earlier silent agent attempt remains unverified.
The CLI cause is still unknown; no login/network/privilege diagnosis is inferred.
Requested the exact direct read-only branch-list command in docs/49.

Fixed a diagnostic gap in `scripts/feed-storage-rehearsal.mjs`: the outer catch
now renders the existing trusted error-code sanitizer, retaining the phase and
commit-state reports while never printing raw CLI/SQL messages or credentials.
Regression tests cover arbitrary/forged error codes, credential-shaped messages
and branch-inventory failure preventing all PostgreSQL/migration callbacks.
No SQL, dependency, provider, deployment or active app change in this follow-up.

Owner's direct branch-list JSON subsequently succeeds: fixed child and expected
parent remain ready, nondefault and correctly related. This proves that direct
operation works in the owner terminal now; it does not establish the cause of
the earlier nested failure or migration acceptance. Next is one guarded runner
retry with the improved diagnostic code. No credential/config reset is justified.
Focused runner/migration tests **35/35** (zero skips), root TypeScript, affected
ESLint, changed-file Prettier and `git diff --check` pass on Node 24.22.1/Windows.
Captured focused output: `.cache/feed-storage-diagnostics-tests.txt`.

### 2026-11-24 — authorized feed-storage rehearsal attempt

Owner authorizes migration 0005 and rollback-only proof on the fixed
`dev-catalog-expansion` child only. The working tree and reviewed SHA-256
`43116f94758021f111f82907b0daf82a2ebf04143f9dc5a69e681b582510b342`
were checked before launch. The agent ran
`bash scripts/node24.sh node scripts/feed-storage-rehearsal.mjs --rehearse`
through Git Bash. It produced no phase or result output and remained stalled;
the agent stopped its own Node processes and the command exited 1. This supplies
no database acceptance evidence and does not prove whether remote SQL ran. The
cause is unverified; do not label it a credential failure without evidence.

Next: owner runs the same checksum-safe command in the normal project terminal
(docs/49). Approval remains valid; no new approval, install, branch creation,
grant workaround or production change is required. Preserve any committed
migration and let the runner verify its checksum on repeat. Prior 280/280 and
quality checks remain implementation evidence, not this live rehearsal's result.
No active API/UI persistence, Git write, deployment or shared-development apply
was performed. This follow-up changes documentation only.

### 2026-11-23 — M1-04b private feed storage foundation prepared

Owner requests continuation after navigation cleanup. Keep that uncommitted work
intact. One prerequisite ticket: prepared storage/repository plus isolated-child
rehearsal. The active For you API/UI remains session-derived and visit-only;
cross-device persistence is not yet activated or accepted. No remote SQL ran.

New files: `apps/api/src/feed-storage.ts`, migration/verification SQL 0005,
`scripts/feed-storage-rehearsal.mjs`, repository/migration tests and docs/49.
Registry appends 0005 and preserves accepted 0001–0004 hashes. The shared fixed
branch/endpoint/preservation harness gains an explicit 0005 rehearsal entry with
required migration and verification callbacks; 0004 checks only its own required
prefix, never auto-applies 0005. Tests cover that future-pending regression.
Operator tests stay in the existing spikes boundary and the root test command
explicitly includes them; no assertions/tests or type strictness are disabled.

Design: one active 24h batch/account, maximum 100 unique ordered IDs/reasons,
no copied work or credentials. Per-account advisory transaction locks serialize
batch/dismissal writes without UPDATE privilege on users. Read snapshots use
repeatable-read and transaction-local identity. Loads exclude currently hidden,
withdrawn, dismissed or reclassified/misattributed resources and keep original
positions. Dismissals persist independently, with an application cap of 500 and
individual idempotent restoration. Changed/expired batches replace only the
account's derived batch; failed writes roll back and close connections.

0005 creates three forced-RLS tables and grants only SELECT/INSERT/DELETE on
batches/dismissals, SELECT/INSERT on items to the existing restricted login.
Composite user/batch foreign keys prevent associating another account's batch.
No UPDATE/TRUNCATE, elevated membership or existing-table privilege change.
Prepared hash: `43116f94758021f111f82907b0daf82a2ebf04143f9dc5a69e681b582510b342`.
Accepted 0004 remains `bd1232b0dbc54a71c318c46279108fcba128f9b2ddf345b253bf8d0d450bddec`.
No startup, API, deploy or existing setup path invokes this migration/repository.

Agent Node 24.22.1 / Windows evidence:

- Expected missing-module red before repository implementation:
  `.cache/feed-storage-red.txt`.
- Complete root suite **280/280**, no skips: `.cache/storage-unit.txt`. Eleven
  focused repository/migration tests plus two new fixed-harness/future-prefix
  checks cover bounds, duplicate/bad seeds, original positions, reviewed-only SQL,
  reuse/refresh, rollback/cleanup, restore, dismissal cap/idempotence, privilege
  guards, atomic/checksummed migration, file-only plan and rejected apply modes.
  Existing rank evaluation passes with no policy/evaluation change.
- Root/web/API/domain/client TypeScript, OpenAPI drift, repository ESLint and full
  maintained-source Prettier pass: `.cache/storage-quality.txt`. Initial fixture
  JSDoc and package-format issues were corrected. New active runtime module is
  typed; administrative script tests follow the existing operator-test layout.
- `node scripts/feed-storage-rehearsal.mjs --plan` succeeds with
  `database_inspected:false`, fixed child target and `active_app_changed:false`.
  `--apply-development` is rejected; no production/shared apply mode exists.
- `git diff --check` passes. No dependency installation or generated-link edit.
  No new active module graph/UI change, so previous built-web 18/18/rendered
  limitations remain separate evidence rather than a new claimed delivery.

Real PostgreSQL syntax, constraints, RLS, expiry and lock behavior are pending.
The prepared restricted-login proof rolls all fixtures back and checks own/other/
unsigned behavior, composite ownership, duplicate/bad position rejection, own
restore, expiry and child cascading. Mock SQL/query-order tests cannot establish
those database properties. No deployed performance/free-plan claim; future API
must still revalidate identity, ownership, current visibility and batch freshness.
Account erasure/retention integration must cover these private rows before any
production release; no production user data is introduced by this unmounted slice.

Gate: explicit owner decision for privileged DDL/new-table grants, under AGENTS.md.
Reviewable exact scope and copyable commands: docs/49. Rehearse only the already
accepted `dev-catalog-expansion` child and preserve parent fingerprints. No live
probe, migration commit, active API/BFF/UI integration, Git write or deployment
has occurred. After child acceptance, prepare reviewed shared-development rollout
and the next private API/UI slice; do not silently claim cross-visit behavior.
Rollback source before activation; preserve applied ledgers/private rows if a
later real rehearsal commits. Never auto-drop tables or reset a branch.

### 2026-11-23 — consolidate duplicate web Search navigation

Owner asks to continue and questions why Search repeats the inputs already in
the discovery/home experience. Actual working tree starts clean at
`1a7dc96b91cfd708860064b917c8d7d4cda87046`. That local commit does not establish
new preview CI/deployment acceptance. Inspection confirms Search uses the same
catalog, filters and pagination; it adds no distinct retrieval capability.

Small acceptance-testable UI slice: remove Search from shared desktop/mobile
primary navigation, retain catalog search in Discover / Explore all and label
Library search as device-only. For you remains the explicit ranked view. Mobile
web changes from five columns to four; existing Learn remains unavailable.
Old #search links open Explore all, restore the legacy Search filters only on
that explicit path, preserve the Library/legacy storage slot, canonicalize the
URL without discarding history state, and request input focus. Old resource
from=search returns still work and say Back to Discover. Unrelated skip/content
anchors never navigate the collection. No saves are deleted or reinterpreted.

Changed files: Discover shell, navigation/context helpers, detail/recovery labels,
mobile CSS, Discover/runtime contracts, README, backlog, design guidance, decision
register and AGENTS. No API/domain contract, schema, role, provider, dependency,
ranking or native change. Alternative was retaining Search for future semantic
research; it can become a distinct destination only when that capability exists.
Decision: docs/22. Rollback reverts this UI checkpoint; existing storage shape,
catalog and private records remain compatible. Legacy search context deliberately
remains in the same versioned per-tab payload; no silent storage migration.

Agent Node 24.22.1 / Windows evidence:

- Expected missing-export red before implementation: `.cache/search-red.txt`.
- Full root command from package.json (`node --test ...`) **267/267**, no skips:
  `.cache/search-unit.txt`. New cases verify hash aliases, safe content anchors,
  nonmutating restoration and isolation of Discover/Library/legacy filter state.
  Ranking/evaluation behavior is unchanged; the existing offline gate still passes.
- `.cache/verify-search.mjs quality`: root/web/API/domain/client TypeScript,
  OpenAPI drift, full repository ESLint and maintained-source Prettier pass:
  `.cache/search-quality.txt`. Focused discovery/detail tests also pass **15/15**.
- Web production build passes: `.cache/search-build.txt`, retaining framework
  sourcemap/chunk/classification warnings. No warning suppression or timeout change.
- Explicit Miniflare/workerd real built web **18/18**: `.cache/search-web.txt`.
  SSR assertions verify both primary menus contain Discover/Library/Profile,
  neither exposes Search, catalog input remains, old Search detail return is
  compatible, and existing configured account/private/outage paths still pass.
  Initial failures identified obsolete Search reachability and an assertion that
  counted streamed fallback plus replacement as one shell. Tests now assert every
  streamed menu and the intended current navigation; no tests were skipped.
- Cached Chromium headless attempt fails because the GPU process cannot start:
  `.cache/search-browser.txt`. A separate software/no-GPU launch also crashes:
  `.cache/search-browser-software.txt`. No native computer-use runtime is callable
  in this session, and no dependency/global browser changes were made. No new
  screenshot, keyboard focus, mobile reflow or theme acceptance is claimed.
- `git diff --check` passes. No SQL, import, deployment, commit or push ran.

Remaining gate: owner browser check on the printed local web URL: Discover / For
you / Explore all, catalog query and subject filters, device Library search,
resource round trip, old /#search, skip-link focus, 320px layout and both themes.
Agent built HTTP checks cannot prove focus/reflow. Git metadata is read-only;
master push and exact resulting development-preview delivery remain external to
this session. Production and mobile are excluded. Next feature ticket remains
persisted feed batches/dismissals with separately reviewed schema and isolation.

### 2026-11-23 — M1-04a personalized Discover and README checkpoint

Owner authorizes subject-aware Discover implementation and master push, then
requests a standard README before pushing. Web/backend only; no production,
database/provider mutation or dependency installation. The previous authorized
welcome/resource/taxonomy work remains in the checkpoint; owner's unrelated
docs/prompt.md edit is preserved and excluded from the proposed stage command.

Implemented explicit For you / Explore all, protected read-only POST /v2/feed,
same-origin account BFF, typed input/page/cursor contracts, deterministic reviewed
ranking and explanations, stable/excluded pagination and stale-session recovery.
Account and session-bound HMAC prevents guessing private preference commitments;
every page rechecks identity, scope and exact origin. Five-row/64 KiB responses,
8192-byte JSON, 100 candidates/exclusions. Account-keyed client state aborts on
unmount; no private feed payload is stored in browser storage. Device saves use
validated resource metadata, remain device-local and retain retry/Undo behavior.
Welcome opens For you; Profile still edits choices after skip. No inferred
knowledge, scroll-time AI, persisted batches or cross-device dismissal history.
The full catalog remains available independently. Detailed scope: docs/48.

README is reorganized around product/status, architecture, prerequisites,
fresh-checkout and Windows commands, SQL/Auth configuration, testing, deployment,
privacy, repository layout, contributions and licensing. All local README links
resolve. Applied migration 0004 SHA-256 is still
`bd1232b0dbc54a71c318c46279108fcba128f9b2ddf345b253bf8d0d450bddec`.
Ignore checks confirm local secrets, evaluation/cache output and browser captures
remain excluded. No credential values were inspected or copied into documentation.

Agent evidence, Node 24.22.1 / Windows:

- Expected missing-module red: `.cache/feed-red.txt`; eight focused contracts
  pass, including origins/scopes/account/session changes, malformed/bounded input,
  response filter/exclusion validation, SQL visibility/101-row sentinel and
  deterministic stable pagination. Complete root suite **265/265**, no skips:
  `.cache/feed-unit.txt`.
- Synthetic offline evaluation: 70 candidates, three explicit-interest profiles;
  mean precision@5 **0.3333 → 0.8667**, nDCG@5 **0.3333 → 0.8997**. Each ranked
  profile retains at least two subjects and formats with valid reasons; cold
  start spans five subjects, absent Chemistry coverage labels exploration.
  `.cache/feed-evaluation.json`. Synthetic relevance labels are a regression
  baseline, not actual-user benefit. Node timing is neither deployed CPU nor a
  free-plan fit claim.
- Root/web/API/domain/client TypeScript, generated OpenAPI drift check, full
  repository ESLint and maintained-source Prettier pass: `.cache/feed-quality.txt`.
- Web production build completes: `.cache/feed-build.txt`. Framework sourcemap,
  chunk and route-classification warnings remain; no warning suppression added.
- Explicit Miniflare/workerd API **7/7**: `.cache/feed-runtime.txt`. New feed
  foreign-origin/forged-bearer checks fail closed before storage. An initial test
  used a managed cookie against unavailable Auth and correctly received 503;
  its deterministic forged-identity probe now uses bearer credentials without
  making a provider call. Configured cookie/auth behavior remains separately
  exercised by account doubles and existing identity contracts.
- Actual built web Worker **18/18**, no skips: `.cache/feed-web-final.txt`.
  Configured synthetic Neon/storage verifies unmatched/matched interests,
  freshness changes, page uniqueness, wrong/forged account denial, no-store,
  For you SSR's nonprivate shell and existing Library/interests regressions.
  Initial legacy-copy failure was fixed by retaining accurate nonpersonalized
  fixture wording, not removing its assertion. These are deterministic doubles,
  not a live Google/Neon browser or SQL-ranking claim.
- API Wrangler dry-run attempted: `.cache/feed-api-package.txt`, fails before
  bundling on sandbox ancestor-directory read ACLs. Explicit runtime bundling
  passes; that does not replace the normal-terminal/CI packaging gate.
- Browser attempt: cached Chromium headless shell crashes at startup; correct
  browser download fails connect EACCES under restricted network
  (`.cache/feed-browser-install.txt`). No new screenshot or rendered acceptance.
  No sandbox escalation, global browser/dependency repair or fake UI acceptance.

Review/remaining gates: bounded deterministic metadata ranking is intentionally
simple; no live traffic relevance or free-plan CPU proof. Preference/catalog
changes invalidate continuation rather than silently mixing pages. Candidate
selection can omit later reviewed items beyond 100, disclosed as limited with
Explore all recovery. Cached prior pages are session-only. Confirm live Google
welcome→For you, new/edited/skipped interests, Next/Previous, dismissal/Undo/save,
account changes, responsive light/dark rendering and keyboard focus. Earlier
deferred UI-06/07 and broader accessibility gates remain open.

Git metadata is explicitly read-only in this session. No commit, master push,
provider mutation or deployment ran; do not use a second repository/remote API
to bypass that boundary. Copyable owner checkpoint commands and staged-file
review are in docs/48. Owner-normal packaging/rendered checks, master push,
both-OS CI and exact resulting preview smoke/account acceptance remain. The old
CI #12 preview is not evidence of this source delivery. Rollback: revert the
application checkpoint or use Explore all; preserve 0004, interests, saves and
the imported catalog. Future persisted batches/dismissals need a separate ticket.

### 2026-11-22 — shared migration accepted; fourteen-subject account rollout

Owner reports normal-terminal `--apply-development` success on
br-noisy-poetry-zaka8dav: accepted child checksum verified read-only, 0004 applied,
existing data/protections preserved, fourteen round trips, three-choice cap,
skip/reset, two-user/unsigned isolation and retained Library; fixtures rolled
back and child unchanged. This closes the shared SQL gate. No repeat migration,
grants or agent remote execution. The earlier CLI error's cause remains unproven.

Local v2 account validators and generated OpenAPI types now share browse's
fourteen-value canonical order. The welcome/Profile component exposes all values,
adds seven descriptions, announces selected/3 count and formats indexes 10–14
correctly. Native checkboxes, cap, save/skip/reset, retry and changed-account
handling are retained. Legacy v1 remains three subjects and fails closed on
unrepresentable saved choices. New subjects need not have reviewed resources;
no ranking, mastery, topic/thinker selection or resource publication is added.

Changed application files: `packages/domain-types/src/account-v2.ts`,
`packages/domain-types/openapi/v1.json`, generated `src/api.generated.ts`, and
`apps/web/app/account-interests.tsx`. Tests expand catalog/Library v2 contracts,
SQL adapter coverage and the built web runtime. Documentation updates README,
architecture, backlog, subject/welcome/migration guides and AGENTS. The operator
runner receives only a comment correction; applied 0004 bytes/hash stay fixed.
Owner's unrelated `docs/prompt.md` edit remains untouched.

Agent Node 24.22.1 evidence:

- Expected rejected-Chemistry contract/BFF failures before implementation:
  `.cache/fourteen-interests-red.txt`.
- Complete root suite **257/257**, zero skips: `.cache/fourteen-unit.txt`.
  All fourteen values round-trip through browser adapter/BFF/API doubles;
  canonical three-choice order and malformed/duplicate/unknown/over-limit choices
  are covered. The old pre-migration rejection assertion was updated only after
  the owner's shared SQL acceptance; its empty-content assertion is retained.
- Root/web/API/domain/client TypeScript, OpenAPI regeneration check, repository
  ESLint and full maintained-source Prettier pass: `.cache/fourteen-quality.txt`.
- Web production build completes: `.cache/fourteen-build.txt`.
- Explicit Miniflare/workerd API **6/6**, built web **18/18**, no skips:
  `.cache/fourteen-runtime.txt`. Configured account test saves Chemistry/Art/
  Politics, verifies canonical response and existing skip/reset/isolation paths.
  Neon/Auth/storage are deterministic doubles; this is not a live Google check.
- `git diff --check` passes; accepted 0004 SHA-256 remains
  `bd1232b0dbc54a71c318c46279108fcba128f9b2ddf345b253bf8d0d450bddec`.

Rendered acceptance is open: this session exposes no Computer Use node runtime;
the cached Playwright CLI/Firefox launch fails with an unsupported protocol
`downloadOptions.legacyInterceptor` property. Existing Chromium also exits with
`Session closed`. Neither attempt produced a screenshot or confirmed form
interaction. No browser/dependency install or project lockfile change. Earlier
seven-choice screenshots do not establish current fourteen-choice acceptance.
Owner local check: all fourteen choices/descriptions, three-choice limit,
save/reload/edit in Profile, welcome skip/return, failed-write recovery, keyboard
and mobile/light/dark reflow. Actual Google-to-welcome and exact hosted artifact
verification remain separate gates.

Security/privacy: unchanged managed identity/origin rechecks and forced RLS;
no new API routes, grants or providers. Performance: seven extra static rows/
descriptions, existing request count and bounded payload/selection limits.
Evaluation delta N/A; no prompt/model/retrieval/ranking change. Rollback keeps
applied SQL and preferences; earlier clients cannot represent new values and
must fail closed, never truncate data. No push or deployment ran; Git metadata
is read-only. Next is rendered owner acceptance and the authorized development
preview checkpoint, then exact hosted verification; production remains separate.

### 2026-11-22 — shared taxonomy CLI failure diagnostics

Owner `--apply-development` reports `NEON_CLI_FAILED`; underlying CLI cause and
shared database state are not verified. No agent remote command or SQL ran.
Moved the initial branch inventory inside the runner's failure/cleanup boundary.
Every CLI failure now reports only a fixed operation phase; commit-state reporting
also covers the first command. Raw CLI output and connection values remain hidden.
There is no automatic retry, login, credential/config change or weakened target
validation. Child rehearsal is still accepted; new preference UI remains gated.

Agent Node 24.22.1 expected-red log: `.cache/taxonomy-cli-red.txt`. Focused taxonomy
and rehearsal tests **26/26**: `.cache/taxonomy-cli-focused.txt`. New failure
injection covers branch/compute inventory and owner/restricted credential lookup,
before/after migration commit, connection cleanup and secret-free diagnostics.
Root TypeScript, repository ESLint and maintained-source Prettier pass; captured
in `.cache/taxonomy-cli-quality.txt`. No new UI/build
or live database acceptance is claimed. Evaluation delta N/A. Next: owner-run
read-only branch inventory to expose the real CLI error; copyable command docs/47.
Do not repeat migration, branch creation or privileges before this evidence.

### 2026-11-21 — child SQL gate accepted; shared development command prepared

Owner-reported real PostgreSQL rehearsal passes on br-muddy-bar-zayn69jl:
0004 applied, fourteen-subject round trips, three-choice cap, skip/reset,
two-user/unsigned isolation and retained Library; fixtures rolled back. Reported
source/private preservation is true and shared-development change is false.
This supersedes the pending child gate below; do not repeat that rehearsal.

Added explicit `--apply-development` to `scripts/subject-taxonomy.mjs`. It requires
the child's matching 0004 ledger before DDL, validates exact branch/endpoint/role
identities, and applies the immutable accepted migration only to dev-auth-working.
Existing data/protections and non-target child snapshots must remain unchanged.
Restricted-login/rollback probes run after commit; later failures report retained
migration state without pretending to undo committed DDL. Connections close on
every path. No config, grants, import, Auth, provider or deployment changes.
The verification SQL's target comment now covers the explicit development target.

Agent Node 24.22.1 evidence:

- Missing-export expected red: `.cache/taxonomy-development-red.txt`.
- Full root deterministic suite **255/255**, no skips:
  `.cache/taxonomy-development-suite.txt`. New tests cover the accepted-child
  prerequisite, fixed shared target/private preservation and post-commit failure.
- Root TypeScript, repository ESLint and full maintained-source Prettier pass:
  `.cache/taxonomy-development-quality.txt`.

No agent remote SQL ran; known credential-directory restrictions were not retried.
Shared development is still pending the owner command documented in docs/47.
Current seven-choice forms deliberately remain intact. After shared success,
the next ticket widens API/OpenAPI and welcome/Profile choices together. No new
UI change or browser/build claim in this runner-only ticket. Evaluation delta:
N/A, no model/retrieval/ranking change. Existing owner prompt edits are preserved.

### 2026-11-21 — fourteen-subject SQL preparation, live gate open

Owner continuation authorizes the next dependency from docs/46. Preserved the
existing dirty welcome/resource work and owner's prompt edit. Read Neon/Postgres
skills and official PostgreSQL constraint/locking and Neon branch references.
No architecture/provider/driver change; Cloudflare Hyperdrive and pg remain.

Prepared registered `0004_subject_taxonomy.sql`, exact normalized baseline-drift
guards, the fixed-child-only `subject-taxonomy.mjs` runner and rollback-only SQL/
restricted-login probes. The runner preserves rows and private protection digests,
bounds locks/timeouts, records the checksum last and rejects wrong branches,
endpoints, identities and ledgers. It reuses the existing child, never creates or
resets a branch. Parent access uses read-only transactions only. No shared apply
option, config writes, publication, grant or managed Auth mutation.

Registering a future migration exposed an older overbroad activation dependency:
catalog operations now require their actual schema through 0003 while validating
all applied checksums. Regression covers pending 0004 with successful mocked
catalog staging/publication. Historical 0001–0003 bytes are unchanged.

Agent Node 24.22.1 checks:

- Expected missing-module red captured in `.cache/taxonomy-red.txt` before code.
- Focused migration/activation/target checks **31/31**:
  `.cache/taxonomy-focused.txt`.
- Full root deterministic suite **252/252**, no skips:
  `.cache/taxonomy-full-suite.txt`. New tests are included in root `pnpm test`.
- Root TypeScript, repository ESLint and full maintained-source Prettier checks
  pass: `.cache/taxonomy-quality.txt`. File-only `--plan` passes without credentials
  or database access and binds checksum
  `bd1232b0dbc54a71c318c46279108fcba128f9b2ddf345b253bf8d0d450bddec`.

These are mocked/preparation results, not PostgreSQL execution evidence. No remote
SQL ran; live syntax, exact Neon definitions, private fingerprints and actual
restricted-login isolation remain unverified until the owner-run child rehearsal.
No repeat attempt against the known-inaccessible Neon credential directory. Scope,
locks, failure handling and copyable owner command: docs/47. Review the live result
before a separately authorized shared-development migration/API/UI expansion.
The current seven-choice form remains working. No new rendered UI in this ticket;
no build or browser rerun is needed for these migration-only source changes.
Evaluation delta: N/A; no model, prompt, retrieval, ranking or mastery changes.
No install, Git write, push or deployment. Production is outside this scope.

### 2026-11-21 — optional welcome, resource context and broader browse subjects

Inspected actual tree at `6c977dace8fb7a1fbee6f3c08810b587cadee953`, retaining
the previous local presentation/docs changes and the owner's `docs/prompt.md`.
Read current instructions, source of truth, design prompt/foundation, journeys,
and actual auth/Profile/catalog/migration contracts. Applied frontend-design
guidance and used Firefox computer interaction for rendered verification.

Google success is constrained to `/onboarding`; shared optional preferences
continue after confirmed save/skip and bypass returning selected/skipped users.
Profile editing remains available. Resource breadcrumbs are actionable, source
descriptions are prominent, Open source replaces Open original, and reading
guidance varies by format. Browse/API subjects add Chemistry, Art, Metaphysics,
Politics, History, Literature and Economics. Existing content/assets, seven saved
preference choices, RLS and ranking remain unchanged. Data dependencies and the
owner’s specialized-workflow requirement are recorded in docs/46.

Node 24.22.1 agent checks (local source, not a hosted artifact):

- Expected red auth-callback contract captured in `.cache/onboarding-red.txt`.
  Focused catalog/auth/interests/detail contracts pass **31/31**:
  `.cache/welcome-resource-units.txt`.
- Complete root deterministic suite passes **241/241**, no skips:
  `.cache/welcome-resource-full-suite.txt`. No reinstall or dependency changes.
- Web production build completes: `.cache/welcome-resource-build.txt`.
  Explicit Miniflare/workerd built-web **18/18** and API **6/6**, with deterministic
  provider/storage doubles: `.cache/welcome-resource-runtime.txt` and
  `.cache/welcome-resource-api-runtime.txt`. Ordinary Wrangler packaging is a
  separate owner/CI check; these are not live Neon/Google or deployed proofs.
- Root/web/API TypeScript, repository ESLint and generated OpenAPI checks pass;
  quality/format logs: `.cache/welcome-resource-quality.txt` and
  `.cache/welcome-resource-format.txt`. Initial fixture typing and a command
  using a nonexistent app-local TypeScript executable were corrected using the
  existing root compiler. No install was needed.
- The new breadcrumb revealed an overly broad old assertion that prohibited
  all current-page links. It now checks collection navigation separately and
  requires a real breadcrumb anchor target in both resource/recovery states.

Firefox against the actual built Worker with local synthetic accounts verified
unsigned recovery, initial selection/save, skip, returning-account bypass,
retained choices on a simulated failed write, and editing in Profile after skip.
Evidence: `.cache/onboarding-{failure,saved,skipped,return,profile-edit}.json`.
Welcome screenshots at 1280 and 390px, dark and mobile light:
`.cache/welcome-desktop.png`, `.cache/welcome-mobile.png`,
`.cache/welcome-mobile-light.png`. The Profile radio changes appearance before
welcome navigation; measured mobile width/scrollWidth are both 390px.

A separate read-only local fixture serves all 54 approved metadata records and
existing cover files, without SQL/provider access. Resource desktop/mobile
screenshots: `.cache/resource-context-desktop.png` and
`.cache/resource-context-mobile.png`. The Book cover decodes to 1200px; summary,
source action and actual breadcrumb keyboard navigation were observed. Chemistry
returns an empty page with Clear filters and no horizontal overflow:
`.cache/new-subject-empty.json`. Source counters remain clipped by the earlier
presentation work; cover bytes are unchanged. A final alignment/recovery-anchor
refinement follows the main screenshot observations; built tests cover it.

No live Google-to-welcome, screen-reader conformance, new subject persistence,
new resource curation, production or hosted-delivery claim. No Git writes, SQL,
provider configuration, asset publication or deployment. Git metadata remains
read-only; owner push and new development CI delivery are pending. Evaluation
delta: N/A; retrieval, model prompts, ranking and mastery are unchanged.

### 2026-11-17 — counter-free resource presentation and subject-preference verification

Inspected tree at owner commit `6c977dace8fb7a1fbee6f3c08810b587cadee953`;
only the owner's `docs/prompt.md` edit was dirty. Preserved it. Read repository
instructions/source of truth, design prompt/foundation, journeys, current catalog
and subject-preference contracts. Scope is the owner's thumbnail-number request
and verification of existing skip/edit behavior, not a new onboarding wizard.

First closed the previous hosted-public gate: read-only GitHub inspection of
[CI #12](https://github.com/Oreolion/Polymatik-AI/actions/runs/43943775716)
confirms both full OS jobs and development-preview deployment pass for that
exact commit. Deployment job `133569972172` reports API
`5c6945b4-95fe-4e26-b44b-7273a3fb6fa8`, web
`2ad32149-b4f1-4385-94f3-688b487c944d`, explicit v2 mode and six successful
smoke checks. Firefox traverses the real hosted BFF: 11 pages, 54 resources and
54 decoded 1200×800 covers, seven subjects/six formats. Evidence:
`.cache/catalog-hosted-ci12-browser.json`. This is public catalog delivery, not
signed-in Google/account acceptance or acceptance of today's uncommitted crop.

Changes:

- `resource-art.tsx` adds a shared image viewport; `globals.css` uses a top-aligned
  12:7 crop to exclude the bottom 100 source pixels of the initial 1200×800 art.
  The obsolete fixed-count footer disappears in Discover, resource details and
  both Library presentations; format/source remain accessible in surrounding
  HTML. Intrinsic dimensions/alt text, lazy/eager behavior and failure states
  stay intact. Source files, package/review hashes and database references are
  unchanged; all 54 asset hashes reverified. Future covers must keep important
  content inside this display crop; no raster rewriting or new assets/provider.
- `discover-client.tsx` removes article ordinal gutters and unused index props,
  with obsolete gutter CSS removed. Page controls/counts remain truthful.
- Built runtime regressions require the shared cover viewport/no ordinal gutter
  and extend v2 interests through skip/reload, resume, edit, invalid-fourth-choice
  refusal and unchanged owner data after a mismatched-account write. Documentation
  distinguishes Profile preference support from the unfinished first-run journey.

Windows/Node 24.22.1 evidence:

| Check | Result and output |
|---|---|
| New built cover regression before implementation | Expected assertion failure; `.cache/cover-footer-red.txt`. |
| Interests/catalog-web unit contracts | **14/14**, zero skips; `.cache/cover-profile-units.txt`. |
| Built web, explicit Miniflare/workerd | **18/18**, zero failures/skips, 19,349 ms; `.cache/cover-profile-runtime.txt`. Deterministic Neon/storage, not live SQL/Google. |
| Ordinary web build | **Build complete**; `.cache/cover-profile-build.txt`. A formatting command initially used the wrong working directory; corrected using the root formatter, no install required. |
| Root/web TypeScript and full ESLint | Pass; `.cache/cover-profile-quality.txt`. Final formatting/diff checks run after documentation updates. |

Final whole-workspace Prettier check passes (`.cache/cover-profile-format.txt`),
and `git diff --check` passes with only existing line-ending advisories.

Browser subject test: real built web/SDK/BFF with the existing deterministic
Neon/Postgres doubles, synthetic Alice/Bob only. Initial browser cookie setup
used the bare test-cookie spelling, which the SDK did not recognize; corrected
the fixture to its expected secure Neon cookie, without application/auth changes.
Verified seven choices; Skip then reload preserves skipped status; choosing
Physics/Philosophy/Sociology after skip saves and reloads; fourth choices disable;
editing Physics to Biology persists after another reload. Bob sees no selections;
Alice's edits remain on returning. No live profile/preference mutation. Evidence:
`.cache/profile-preferences-alice-edited.json`,
`.cache/profile-preferences-bob.json`,
`.cache/profile-preferences-alice-return.json`, and inspected section screenshots
`.cache/profile-subjects-desktop-full.png` /
`.cache/profile-subjects-mobile-full.png`. Native keyboard controls and 390px
reflow work; full accessibility/provider/session acceptance remains open.

Curated local presentation fixture uses the 54 actual approved entries/assets,
not live PostgreSQL. Desktop Book detail and mobile Discover show the crop and
no ordinal gutter; image geometry proves 700/800 source pixels visible, top-aligned
with overflow hidden. Evidence `.cache/cover-counter-layout.json`,
`.cache/cover-no-counter-book-desktop.png`,
`.cache/cover-no-counter-discover-mobile.png`. No horizontal overflow observed.

Answer to the owner's onboarding question: **Profile subject preferences work in
the tested flow, including after skipping**. Current sign-in returns to Profile;
there is no guided first-run wizard, finer topic taxonomy, thinkers/intent step
or preference-based ranking yet. Do not equate the implemented form and SQL
isolation evidence with complete personalized onboarding. Next narrow ticket is
the initial optional subject journey using this existing contract, followed by a
real owner Google/Profile acceptance check. No schema/evaluation delta: AI/ranking
unchanged. No deployment, Git write, SQL or provider mutation in this turn.

Rollback: revert the three presentation files; all assets, identities, reviewed
metadata and private preferences remain intact. Current source changes need a
checked owner push because Git metadata is read-only. Keep the unrelated prompt
edit excluded from that checkpoint.

### 2026-11-16 — shared import accepted, real local catalog verified, appearance flash fix prepared

Owner ran `catalog-activate.mjs --apply` against existing `dev-auth-working` /
`br-noisy-poetry-zaka8dav`, endpoint `ep-muddy-lab-za9hvwfl`. Output confirms
0003 applied, 56 hidden additions staged, four originals unchanged, 60 cover
associations/one alias, then 54 public and six held drafts. Private fingerprints
are preserved. Actual restricted-login public/legacy API checks and rollback-only
expanded Library/interests repeat-save, new choices, two-user/unsigned isolation
and removal checks pass. Matching development receipt is dated
`2026-11-16T17:27:40.988Z`; package/review hashes remain those recorded below.
Local web v2 is configured. Production/Auth/Hyperdrive targets are unchanged.

Agent subsequently verified the owner's running real local services, not the
earlier synthetic repository fixture:

- API 8789: typed HTTP client traverses 11 pages/54 unique approved identities,
  all seven subject filters/six formats, Book/Video detail, six held 404s and
  unchanged four-resource v1 response. No HTTP mutation. Captured result:
  `.cache/catalog-activation-local-http.json`.
- Firefox at web 5173: real same-origin BFF traverses all 11 pages and decodes
  all 54 selected covers at 1200×800, with seven subjects/six formats and no held
  entries. `.cache/catalog-live-browser-covers.json` explicitly records
  `fixture:false`, `liveDatabase:true`. Pagination reaches page 2. Book/Video
  detail render metadata, cover, source/original links. Saved the new Hume Book
  in this browser's device Library and verified it after full navigation; no
  signed-in account mutation. The saved entry remains in this test browser.
- Desktop dark Book screenshot: `.cache/catalog-live-book-dark.png`; mobile
  390px light Video: `.cache/catalog-live-video-mobile-light.png`. Inspected
  both images; no horizontal overflow at desktop/mobile. Light/dark preferences
  persist through full detail/collection navigation. No new Google/session or
  full accessibility acceptance is implied. Initial web connection refusal
  cleared after owner startup progressed; no port/config workaround was needed.

Owner additionally requested fixing the light-theme flash on tab changes.
Inspection found appearance restored only by a post-hydration React effect.
Added `apps/web/src/appearance.ts` with the unchanged storage key and a bounded
head bootstrap accepting only fixed light/dark values. Root layout runs it
synchronously before body content and sets the canvas color in its inline theme
styles. Targeted html `suppressHydrationWarning` accommodates that intentional
pre-hydration attribute; child hydration checks remain. Discover uses the shared
key. Blocked/missing/invalid storage leaves system CSS behavior intact. No cookie,
backend, dependency, preference migration or per-user SSR/cache variation added.
Applied the React performance skill's no-flicker hydration rule. React's
[hydration guidance](https://react.dev/reference/react-dom/client/hydrateRoot)
documents the attribute mismatch escape hatch; it is scoped to html here.

Windows/Node 24.22.1 checks:

| Check | Result and captured output |
|---|---|
| Discovery/appearance/token unit regressions | **16/16**, no skips; `.cache/appearance-unit.txt`. Initial missing-module red: `.cache/appearance-red.txt`. Tests cover explicit values, invalid/missing/blocked storage and head placement. |
| Built web, explicit Miniflare/workerd | **18/18**, no failures/skips, 18,291 ms; `.cache/appearance-web-runtime.txt`. New real SSR assertion requires the inline appearance script before body content. |
| Ordinary web build | **Build complete**; `.cache/appearance-build.txt`. |
| Root/web TypeScript, full ESLint and Prettier | Pass; `.cache/appearance-quality.txt`. First type run found an unchecked regex capture in the new test; added the assertion and reran successfully. |
| Activation/preview transport/configuration regressions | **19/19**, no skips; `.cache/catalog-v2-activation-config-tests.txt`. |
| Isolated preview packaging attempt | **Blocked**, not accepted: API bundler cannot read the sandbox ancestor directory; `.cache/catalog-v2-preview-packaging.txt`. No deploy/upload ran. CI must pass isolated packaging before publishing. |

After real local acceptance, agent ran `catalog-activate.mjs --prepare-preview`
using the matching verified development receipt. Source web preview configuration
changes only `PRODUCT_CATALOG_VERSION` to `v2`, preserving binding/origins/Auth.
Normalized formatting to retain the small reviewable diff. This prepares the
authorized development deployment; it has **not** deployed it. New theme/source
configuration changes need owner commit/push because Git metadata is read-only.
Preserve/exclude the unrelated owner's `docs/prompt.md` edit.

Next gate: checked master push, both CI jobs, isolated packaging, exact-version
v2 smoke and rendered hosted catalog/cover/appearance acceptance. The accepted
run #11 is the old v1 compatibility artifact, not this pending release. No repeat
SQL import, permission setup or dependency install. Rollback the theme code and
preview flag to restore prior UI while retaining expanded rows, saves/interests
and migration history; that does not withdraw public v2 metadata or cached art.

### 2026-11-16 — compatibility checkpoint deployed; shared import now unblocked

Owner committed/pushed `3e9797389f80b1a7523a0d7b2a5e8f4e63526a31`
(Prepare reviewed catalog activation and preview compatibility). Read-only
GitHub inspection of [run #11](https://github.com/Oreolion/Polymatik-AI/actions/runs/43914795453)
confirms both complete Ubuntu/Windows checks jobs and development-preview
deployment pass. Deployment job `133468305115` checks out that exact commit and
reports API version `98ad2d58-e060-4a91-aa23-5254ac97e908`, web version
`32a9d672-d80d-4790-9fc9-5b0670039f6a` and the expected PRODUCT_API service binding.
All six HTTP smoke checks pass: health/catalog/home/detail 200 with content
validation, API/web unsigned account denial 401. The earlier #10 detail failure
does not reproduce on these versions. Captured summary:
`.cache/catalog-activation-ci11.json`. No claim of rendered Google/account or
expanded catalog acceptance follows from these public smoke checks.

The first deployment intentionally remains v1. The reviewed package and receipt
hashes still match; a fresh local `--plan` reports 60 staged identities, intended
54 public, six held, seven subjects/six formats and no applied changes. No
development-activation receipt exists yet. The shared development database and
local/preview v2 activation remain pending. Owner was given the now-unblocked
`--apply` command for the normal terminal, because this agent session's Neon
credential read remains unavailable. Stop only local Polymatik servers first.
After successful verification, restart both servers for local acceptance, then
prepare/push the preview v2 flag and verify that separate deployment.

Git status after the owner's commit contains only the owner's unrelated prompt
edit before these status notes. It remains preserved and excluded. No new
functional code, dependency, provider, database or production change in this
follow-up; no repeated tests needed for this evidence-only update. The last Book
browser check remains unverified after automatic approval review could not
complete due to an account usage limit; prior browser results remain separate.

### 2026-11-16 — reviewed catalog import and accepted isolated activation rehearsal

Scope: owner's request to import and activate the expanded collection on existing
development infrastructure. Inspected the actual dirty tree, immutable handoff,
schema/repositories, versioned contracts, migration runner and deployment path.
Carried forward the pending preview service-binding repair below. Preserved the
owner's unrelated `docs/prompt.md` edit; it is outside this checkpoint's staging.
No new dependencies, providers, AI/ranking changes or production operations.

Full-size inspection of all 60 WebP covers accepts 54 conceptual illustrations
and holds six (`p-quantum`, `p-doppler`, `m-euler`, `c-raft`, `b-transcriptome`,
`y-designs`) for the specific corrections in docs/45. Agent visual QA is not
represented as owner artwork review or source-science validation. The owner's
development request authorizes the reviewed subset. `catalog/initial-review.json`
binds decisions to metadata/art hashes and review identity/time. Package SHA256:
`1f00533dcdce03e111183948d3fb920dc20db28f87cb42f9e3e4a131d7e76afe`;
review SHA256:
`cc86b70c684e1b9e4821dc44130a303b5070a2ceb35ef23b6a6aba7ff8e47de6`.
Original staging data/checksums and applied migration SQL remain unchanged.

Changed file groups:

- `scripts/catalog-activation.mjs` and `catalog-activate.mjs`: fixed existing
  child/development targets, live provider/connection checks, checksummed 0003,
  parameterized hidden staging followed by separate approved publication,
  conflict refusal, idempotence, private fingerprints and restricted-role probes.
  Phase failures report committed work; later failure cannot undo an earlier
  committed migration or staging phase. No startup/CI database mutation.
- `apps/api/src/catalog.ts`: legacy SQL explicitly selects the original four
  IDs before LIMIT, so expanded publication does not break the v1 row guard.
  Deploy this compatibility code before publishing to the shared development DB.
- 54 approved WebP files under `apps/web/public/resource-covers/`, byte-matched
  to source. Held art and masters are excluded from delivered assets. Existing
  static delivery suffices; no bucket/upload command or new resource is needed.
- Local/preview activation requires matching real development verification and
  review hashes. Local changes preserve secrets/API origin with a private backup;
  preview preparation changes only the known catalog flag and never deploys.
  Packaging/smoke understand explicit v2 while source preview remains v1 now.
- Focused activation, legacy SQL, transport and preview smoke regressions plus
  README, architecture, ADR, backlog, operator guide and checkpoint updates.

Agent-run evidence: Windows, Node 24.22.1, installed pinned dependencies, no
install/relink. Deterministic third-party services remain mocked.

| Check | Result and captured output |
|---|---|
| Full root `package.json` test command | **239/239**, zero failures/skips, 50,783 ms; `.cache/catalog-activation-full-tests.txt`. |
| Built web, explicit `POLYMATIK_RUNTIME=miniflare` | **18/18**, zero failures/skips, 21,479 ms; `.cache/catalog-activation-web-runtime.txt`. Real workerd, deterministic Neon/storage; not live Google/Postgres. |
| Focused activation/compatibility/preview tests | **23/23**; `.cache/catalog-activation-focused.txt`; initial red `.cache/catalog-activation-red.txt`. |
| Root/API/web TypeScript, OpenAPI generation, ESLint | Pass, zero lint warnings; `.cache/catalog-activation-quality.txt`. |
| Ordinary web build with accepted static assets | **Build complete**; `.cache/catalog-activation-build.txt`. |
| Full Prettier check | Pass; `.cache/catalog-activation-format-final.txt`. The first aggregate check found formatting in the newly edited catalog test fixture; corrected before this passing check. |

Firefox exercised the real built web against a local catalog repository fixture
containing the exact 54 approved entries, not a live database/session. All 54
covers decode at 1200×800 across 11 pages; seven subjects, six formats, unique IDs
and held-entry exclusion verified. Evidence:
`.cache/catalog-activation-browser-covers.json`. Desktop dark and 390px mobile
light screenshots: `.cache/catalog-activation-discover.png` and
`.cache/catalog-activation-biology-mobile-light.png`. Subject filtering, next-page
navigation and saved Natural Selection in device Library after returning from a
detail page work; no horizontal overflow at 390px. Video detail was verified by
direct navigation with source, format, cover and original link. The tool's click
on a title near the sticky header did not establish navigation; do not count
that interaction as accepted or claim a complete accessibility audit.

**Owner-run live rehearsal accepted, 16 November:**
`bash scripts/node24.sh node scripts/catalog-activate.mjs --rehearse` on
`dev-catalog-expansion` / `br-muddy-bar-zayn69jl`, endpoint
`ep-muddy-brook-za10nkn1`. Owner supplied:

```text
0003 already applied; all checksums match
Draft import: new_drafts=56; unchanged_resources=4; cover_associations=60; aliases=1; private_data_preserved=true
Publication: public_resources=54; changed_publication_rows=54; held_drafts=6; private_data_preserved=true
Restricted public API verification: public_resources=54; held_drafts=6; subjects=7; kinds=6; legacy_resources=4
Expanded Library/interests: repeat save, new subject choices, two-user and unsigned isolation, own removal; fixtures rolled back.
Rehearsal accepted on the existing isolated child. Development parent unchanged.
```

This establishes actual child SQL, publication, repository/client and restricted-
login isolation acceptance. It does not establish hosted cover delivery or actual
Google/account browser behavior. Agent credential preflight still fails with
`NEON_CREDENTIAL_ACCESS`; no credential/permission bypass. Git metadata remains
read-only; no agent commit/push. Preview v2 source flag is still inactive.

Next: owner commits/pushes compatibility/service-binding code and accepted static
files, excluding the unrelated prompt edit; verify new development-preview CI and
smoke. Then owner runs `--apply` on `dev-auth-working`, restarts local API/web and
checks seven subjects/details/saves. After local acceptance, `--prepare-preview`
and a second push activate hosted v2, followed by exact-artifact smoke and rendered
acceptance. Shared-parent migration/import, local v2 flag and hosted expanded
activation have **not** happened yet. No production operation occurred.

Performance/privacy: five-item keyset pages, bounded reads, static covers and
unchanged request deadlines; brief private-table SHARE locks apply only during
operator fingerprint checks. No private rows are edited or exposed by import.
Rollback to v1 preserves rows/saves/interests but does not withdraw public v2
metadata or evict images. Any withdrawal hides identities without deleting saved
references. Ordinary agent Wrangler ancestor-ACL and credential limits remain;
do not describe explicit Miniflare results as ordinary Wrangler or hosted proof.

### 2026-11-16 — preview #10 service transport repair and local catalog diagnosis

Inspected clean working tree at `b411436a86f59c1fa3fcbb9c5ac27c77876178c7`,
repository instructions, architecture, backlog, deployment configuration and
read-only GitHub job logs. [Run #10](https://github.com/Oreolion/Polymatik-AI/actions/runs/43737844558)
passes both complete Windows/Ubuntu checks jobs, confirming the prior CSV repair.
It deploys API `da6d47c0-06ae-4e48-bf9f-bffcefbbcc9c` and web
`30110508-f38e-4811-bf14-c94af83fc013`, but detail smoke fails content validation
despite HTTP 200. Those deployed versions are not accepted as healthy.

Read-only Firefox inspection shows the real unavailable-resource screen. Public
API detail returns the valid original; web home and detail omit its content.
Evidence: `.cache/preview-detail-inspection.json` and
`.cache/preview-smoke-before.png`. Web used the public workers.dev API origin
without a service binding, contrary to the documented same-zone routing path.
Cloudflare MCP is unauthenticated here: the exact provider exception is unknown;
neither error 1042 nor CPU exhaustion was observed or established.

Changed file groups and behavior:

- Web preview Wrangler configuration binds `PRODUCT_API` to the existing
  `polymatik-api-preview`. Packaging validates the exact binding/target and rejects
  extra targets or overrides in source and generated configurations.
- `product-api.ts` selects the service Fetcher, preserves its receiver and rejects
  unexpected origins, embedded credentials and automatic redirects. Missing or
  broken workers.dev bindings fail closed without public-network fallback.
  Local loopback HTTP retains its existing behavior and five-second/64 KiB bounds.
- Account me/Library/interests routes and the expanded account server share that
  configuration. Managed Auth transport, cookie/origin policies, independently
  verified API identity and tenant isolation remain intact.
- Preview smoke still makes six credential-free reads with unchanged deadlines
  and budgets. Home now requires all four API-validated titles; detail requires
  its title, About section and original URL. Branding/metadata-only recovery
  responses fail, even with status 200.
- Transport, packaging, smoke and built-Worker regressions cover these paths.
  Test helpers exercise public and configured private calls through a service
  binding with public API network access denied. README, architecture, backlog,
  deployment guide and checkpoint record the scope and open delivery gate.

Alternatives rejected: weakening the smoke assertion, public-network fallback,
changing account verification or silently activating the expanded catalog. The
existing HTTP service binding supplies the required Worker-to-Worker path;
no new provider, paid plan or external dependency is introduced. See
[HTTP service bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/http/)
and [routing restrictions](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

Agent checks on Windows, Node 24.22.1 and installed pinned dependencies:

| Check | Result and captured output |
|---|---|
| Root `package.json` test command, CI environment | **228/228**, zero skips, 111,329 ms; `.cache/preview-binding-full-tests.txt`. |
| Built web runtime, explicit `POLYMATIK_RUNTIME=miniflare` | **18/18**, zero skips, 43,840 ms; `.cache/preview-binding-runtime-final.txt`. Real workerd, deterministic Neon/storage; not live Google/Postgres. |
| Root and web TypeScript | Pass; `.cache/preview-binding-types.txt`, `.cache/preview-binding-web-types.txt`. |
| Full ESLint and configured Prettier check | Pass, zero warnings; `.cache/preview-binding-quality.txt`. |
| Ordinary web build | Pass; `.cache/preview-binding-build.txt`. |
| Isolated preview web build | Pass; `.cache/preview-binding-isolated.txt`. Generated binding validates and local secrets are excluded; nothing deployed. |
| Focused transport/smoke/account tests | **22/22**; `.cache/preview-binding-units.txt`. Initial red transport/smoke output: `.cache/preview-transport-red.txt`. |

One initial runtime run overlapped the isolated preview build. The build cleared
shared ordinary output, causing two asset/bootstrap failures; the new service
and account cases already passed. Serialized the builds, restored ordinary
output and reran the complete runtime suite: 18/18 above. Historical failure is
retained in `.cache/preview-binding-runtime.txt`; no assertion or deadline was
weakened. Future artifact builds and dependent runtime checks must be sequential.

Latest owner question also prompted local inspection. `apps/web/.dev.vars`
points to `http://127.0.0.1:8789` and has no catalog-version override. Firefox
shows three subjects and Collection unavailable; both local API probes fail to
connect. These are separate causes: default v1 has three subjects, while the
stopped API prevents resource cards loading. Attempted `catalog-db.mjs serve`
using the existing restricted development connection, without migrations. It
exits on this session's known ancestor-directory ACL during Wrangler bundling;
the local API was not restored. Owner should run pinned `dev:api` in the normal
terminal and reload web. No dependency repair is indicated. Seven-subject v2
activation and new catalog import require their remaining docs/45 gates; no
local secret file, database target or catalog mode was changed as a shortcut.

Security/privacy: binding transport retains all auth boundaries and no new
credentials enter source, logs or public responses. Performance: no extra
product requests, retries or raised budgets; deployed free-tier CPU behavior
remains unmeasured for this repair. No AI/ranking change or evaluation delta.
No migration, import/publication, cover upload, secrets/provider mutation,
deployment, commit or push occurred. Git metadata is read-only in this session.
Ordinary Wrangler verification of this repair remains for the owner's terminal
or new CI run; explicit Miniflare results are not represented as Wrangler results.

Next: owner commits/pushes the coherent repair; verify the exact new CI deployment
smoke and rendered home/detail/account delivery before claiming hosted recovery.
Then resume Ticket 5 cover QA, followed by separately authorized catalog import
and runtime activation. Rollback is reverting the transport/config/tests together;
that restores the known preview routing failure. No database rollback is needed;
retain existing user saves, interests and applied migration checksums.

### 2026-11-15 — CI #9 catalog checksum failure; byte-preservation fix

Inspected clean working tree at `bc067a239442cdfe43a9c91e4dacf2c691cf521f`,
README/source of truth, workflow and full remote job logs through read-only
GitHub access. [Run #9](https://github.com/Oreolion/Polymatik-AI/actions/runs/43714630971)
failed `pnpm test` on both Windows and Ubuntu: 221/224 passed, three staging
tests failed at `CHECKSUM_MISMATCH`. Lint/typecheck passed; later checks and
deployment were skipped. The Node 20 action warning was not the failing step.

Compared all 128 manifest-covered working files with actual HEAD blobs. Only
`assets/catalog_review.csv` differs: the local original matches its SHA256 and
contains CRLF; the committed blob contains LF and fails that checksum.
Replacing CRLF with LF makes the two byte strings identical. The repository's
`* text=auto eol=lf` rule normalized this checksum input during staging. This
explains local 224/224 success and both clean-checkout CI failures; it is not an
API, dependency, Windows-only or authentication failure.

Changed `.gitattributes` to preserve this CSV's exact bytes with a path-specific
`-text` rule. Its whitespace policy accepts the supplied CRLF while retaining
ordinary trailing-whitespace checks. Application source LF rules stay intact.
Added one regression in `tests/spikes/catalog-staging.test.mjs`: verify the CSV
SHA256, then exercise Git's actual clean filter with autocrlf false/true/input
and compare its object identity with the original bytes. No `-w`, staging,
configuration mutation or index/object writes occur in that test. It was red
before the attribute fix and passes after it. No checksum regeneration,
validator weakening, original package edits, app/runtime/dependency/workflow,
database, publication or deployment changes. No AI/evaluation delta.

Agent verification, Windows Node 24.22.1 and installed pinned dependencies:

- Full root `package.json` test command with CI workflow environment: **225/225**,
  zero failures/skips, 64,264 ms; `.cache/ci-full-tests-fixed.txt`. Baseline was
  224/224 in the original working tree, `.cache/ci-full-tests.txt`.
- Dedicated staging suite **15/15**, zero skips; `.cache/ci-checksum-green.txt`.
  Regression red output: `.cache/ci-checksum-red.txt`.
- Root TypeScript, targeted ESLint with zero warnings and Prettier check pass.
  Existing integrity, active-content, duplicate-cover and corruption tests pass.

**Commit prerequisite:** the existing Git blob is still normalized. Merely
committing `.gitattributes` cannot repair it. In the owner's normal terminal,
explicitly stage the verified original with
`git add --renormalize -- assets/catalog_review.csv`, together with the changed
attribute/test/notes, then commit and push. This session keeps `.git` read-only;
no commit/push or remote rerun was performed. CI must pass on the new commit
before claiming recovery; later pipeline stages were never tested by failed #9.
Rollback means reverting the attribute/test patch, which restores the known
clean-checkout failure; do not edit checksums to conceal a byte mismatch.

### 2026-11-15 — owner verifies Ticket 4b build, runtime and API packaging

Owner supplied the normal-terminal chained check output: web `Build complete`,
ordinary Wrangler API **6/6** (14,715 ms), built web **17/17** (33,592 ms), zero
failures/skips, and API `--dry-run: exiting now`. API package size is **239.52 KiB /
49.76 KiB gzip**. First/repeated SSR are 328/81 ms under unchanged deadlines.
Web runtime reports Wrangler; its configured account test explicitly uses
Miniflare/workerd with deterministic Neon and storage doubles, as designed.

This closes Ticket 4b's outstanding local build/runtime/packaging gates. The
agent's ancestor-directory ACL failure below remains an environment limitation,
not an unresolved owner-runtime failure. No repeat install, test run or migration
is needed for this accepted code slice. These are owner-reported results, not
agent-executed ordinary Wrangler results or live expanded SQL/hosted acceptance.
The dry run uploaded/deployed nothing. No configuration, database, application
code, Git metadata, push or deployment change was made while recording them.
Next smallest ticket: 5, individual cover QA. Preserve live expanded SQL,
publication/asset delivery and hosted/accessibility gates in docs/45.

### 2026-11-15 — Ticket 4b expanded account Library and interests

Owner requested continuation after the accepted Ticket 4a Wrangler run. Inspected
the actual tree, README/source of truth, handoff, architecture/backlog and design
instructions. Five existing documentation edits were retained. Implemented only
the private account compatibility slice; no migration, live SQL, catalog import,
publication, cover upload, dependency install/lockfile, provider/configuration,
Git metadata, push or deployment changes. No AI/retrieval/ranking change or eval delta.

Changed files by responsibility:

- Domain OpenAPI/generated types, new `account-v2.ts`, interests request overload
  and api-client: additive v2 private pages/acknowledgements and seven choices.
- API `library-v2.ts`, existing library/interests/index/worker and API tsconfig:
  bounded microsecond keysets, tenant context, null withdrawn metadata, independent
  removal, unchanged legacy wire shapes and connection lifecycle.
- Web `account-v2-api/server.ts`, three `/api/account/v2` handlers, browser Library/
  interests clients, expanded Library component, Profile/Discover wiring and CSS:
  explicit reviewed copy, pagination, recovery/account guards and seven subjects.
- Contract/runtime tests and deterministic account/built-Worker helpers; README,
  architecture, backlog, this ledger, docs/45 and checkpoint instructions.

Alternatives: extending strict v1 responses would break legacy decoders; changing
preview configuration would mix schema/runtime states. Additive opt-in routes
avoid both. Database impact: none; later live use requires verified 0003 and the
existing limited role. Never apply/rewrite SQL or grants as an install/start side
effect. Details, migration prerequisites and code/data rollback are in docs/45.

Agent checks on Windows with isolated Node 24.22.1, installed pinned dependencies:

| Check | Actual result / local artifact |
|---|---|
| Catalog, Library, interests, API/client, account, configuration and harness contracts | **96/96**, zero skips, 13,960 ms; `.cache/ticket4b-contracts.txt`. Includes ten new expanded contract/SQL-double tests. |
| All auth contracts plus installed Neon SDK checks | **28/28**, zero skips, 34,225 ms; `.cache/ticket4b-auth.txt`. Some coverage overlaps the contract suite. |
| Explicit Miniflare/workerd API + built web + managed-auth integration | **24/24**, zero skips, 25,788 ms; `.cache/ticket4b-runtime-final.txt`: API 6, web 17, managed API session integration 1. |
| Web production build | Pass after final touch-target change; `.cache/ticket4b-build.txt`. Additive private routes included. Existing framework sourcemap/chunk-analysis warnings remain. |
| TypeScript | Root, API, web, domain types and api-client pass. No mobile or Python-wide claim. |
| Configured lint/format/whitespace | ESLint with zero warnings, repository Prettier check and `git diff --check` pass; `.cache/ticket4b-quality.txt`. Existing Git LF/CRLF advisory only. |
| Generation/compatibility | `generate-api.mjs --check` passes; every pre-existing OpenAPI path/schema is structurally identical to HEAD. |

Configured account Worker coverage uses the real built web/installed Neon SDK
with synthetic session and storage doubles. The API managed-session integration
uses workerd with a deterministic provider response. PostgreSQL repository tests
inspect SQL/transaction behavior through doubles; none is live expanded SQL proof.
The initial configured fixture used a cookie name the installed SDK excludes;
using its actual secure cookie prefix fixed that fixture without changing app
guards. Foreign-origin, wrong-account, forged/expired identity, malformed input,
response budgets, withdrawn metadata/removal and partial copy are covered.

Firefox Developer Edition 160, local built Worker with synthetic Alice/Bob only:
page 1/2; accurate Book/Video labels; kept unavailable reference and explicit
removal; review without copy; explicit two-save copy and reload; unchanged three
browser originals; seven interest controls, three-choice cap, save/reload/skip/
clear and heading focus; changed-account request rejects and clears the affected
panel, reload renders only Bob's own save; logout removes both private panels
and keeps browser originals. Invalid fixture storage also showed recovery without
overwriting it. Light/dark and 320/360/1440px have no horizontal overflow. After
finding a 24px review control, final CSS was rebuilt and measured: every new
Library/interests button/choice is at least 44px high at 360px.

Screenshots: `.cache/ticket4b-profile-mobile-dark.png` and
`.cache/ticket4b-profile-desktop-light.png`. Synthetic covers intentionally have no
deployed bytes; this is fallback/layout evidence, not cover approval or delivery.
Only the task's local tab/fixture processes were closed; user dev servers retained.

Ordinary Wrangler API and API packaging were attempted and blocked before app
execution by esbuild's ancestor-directory `Access is denied`; see
`.cache/ticket4b-standard-api.txt` and `.cache/ticket4b-api-package.txt`. No silent
runtime fallback or altered deadlines/assertions. The owner has now passed the
exact build/API/web/dry-run sequence in docs/45, as recorded above. The prior
owner results accepted earlier code; this new run accepts the 4b local checks.
No reinstall or repeated accepted check is needed.

Security/privacy: verified subject and expected-account checks remain separate;
RLS context is transaction-local, hidden metadata excluded and account data
no-store. Performance: five/six-row pages, 64 KiB responses, two concurrent public
review reads and at most five sequential idempotent writes. Large-account SQL
plans, live expanded persistence, deployed Hyperdrive behavior, live multi-user
auth, full accessibility and hosted acceptance remain open. No readiness/release
claim. Next smallest ticket is 5, individual cover QA; Ticket 6 live writes,
publication and preview configuration require separate authorization.

### 2026-11-14 — owner verifies Ticket 4a standard Wrangler runtime

Owner supplied complete `bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2
test:web` output: runtime `wrangler`, 16 tests, 16 passes, zero failures/skips,
20,584 ms. Harness startup times: 3,335 / 2,447 / 3,901 ms. First request-specific
SSR was 323 ms and repeat SSR 74 ms under the existing deadlines.

This closes the remaining ordinary-runtime gate for the public web/device
Library slice. Coverage includes expanded seven-subject SSR/pages/canonical
details, independent saved-resource reads, legacy catalog, protected account
boundaries, bootstrap dependencies, routing, streams and outage recovery.
The expanded API remains a local synthetic fixture: this does not establish new
published data, live expanded Neon/Hyperdrive, account Library/interests expansion,
cover approval/delivery or hosted acceptance. No repeat install, migration or
accepted test rerun is needed. Next smallest ticket is 4b, account Library and
seven-subject interests. No application, database, provider, deployment or Git
publication changes were made while recording this owner-reported result.

### 2026-11-14 — Ticket 4a public web/device Library implementation

Owner requested continuation after accepting Ticket 3. Inspected the dirty tree,
handoff, README/source of truth, architecture/backlog and Living Atlas design
prompt. Implemented only public web and device Library; account Library and
seven-subject interests remain 4b. No database/provider/config/publication/assets,
dependency/lockfile, Git metadata, push or deployment change in this slice.

**Files:** web catalog/product/detail loaders and collection/save selection;
new catalog-browser/catalog-bff/resource-request helpers, GET catalog routes,
use-catalog-pages and resource-art; Discover/detail pages, detail layout and CSS.
Tests: catalog-web-v2, discover/catalog/runtime contracts, expanded-catalog and
local-workers helpers; test:web:unit script. README, AGENTS, docs/04/20/22/24/32/45
record scope, configuration, rollback and outstanding gates. Preserve unrelated
UI-06/UI-07 work, staged bundle, docs/prompt.md and applied SQL bytes.

**Agent checks: Windows, Node 24.22.1, current uncommitted master working tree:**

| Check | Captured result |
|---|---|
| Initial new web tests | Red: missing BFF module, then old finite-ID/Library expectations exposed the compatibility change. Assertions updated for preserving unloaded IDs and explicitly resolved Library data, not removed. |
| Focused catalog/discover/detail | 27/27 pass, zero skips. Later v2 suite 8/8 includes prototype-name and whole-batch deadline regressions (29 focused cases total). |
| Web/config/tokens/account Library/interests/stream contracts | Final run 57/57 pass including prototype-ID/deadline regressions, zero skips; 3,426 ms. Raw output: `.cache/ticket4-units.txt`. |
| Built web runtime, explicit `POLYMATIK_RUNTIME=miniflare` | Final rebuilt artifact: 16/16 pass, zero skips; 11,701 ms. Actual workerd, local synthetic API and unconfigured account paths; no live expanded SQL or Hyperdrive. Raw output: `.cache/ticket4-runtime.txt`. |
| Agent standard Wrangler web runtime | Exit 1 in setup: esbuild cannot read ancestor directory, Access denied/entry resolution. No assertion coverage accepted from this agent run. Owner's later standard run above passes 16/16; no deadlines raised or runtime fallback silently selected. |
| Root and web TypeScript | Exit 0 in both scopes. Mobile is parked; no recursive/mobile typecheck claim. |
| Full configured ESLint / full configured Prettier | Both exit 0. Existing ESLint configuration covers JavaScript/MJS, not TSX; a targeted TSX invocation reports ignored-file warning, not a TSX lint pass. TypeScript compilation checks the web sources. Prettier intentionally excludes existing documentation/provider inputs. |
| Web `vite build` | Exit 0, `Build complete`; source-map/dynamic-import diagnostics remain. Initial Wrangler log EPERM was avoided in later runs by a process-local `.cache` log path, without changing credentials/config. Raw build output: `.cache/ticket4-build.txt`. |

Runtime verification initially found a real bug: resource layout still rejected
all IDs outside the original four before reaching the API. Layout now uses the
authoritative v2 detail read outside the loading boundary. Built tests prove new
canonical/alias details 200, unknown identity 404 and outage recovery. The v1
finite guard still preserves unknown-ID 404 during outages. A later review found
plain-object key collision for the valid ID `constructor`; a null-prototype saved
identity map and dedicated test fix that edge case.
A ten-second whole-batch Library deadline preserves partial/unresolved results
without waiting for a new per-item timeout across every saved ID; a deterministic
deadline test verifies that unstarted reads remain unresolved without being sent.

**Rendered Chrome checks, synthetic data only:** used the browser-use connector
after the owner's Chrome debugging consent. Hidden-tab animation-frame throttling
initially retained streamed fallback markup; temporary focus emulation on the
owned tab allowed normal rendering. This was not evidence of an application
loading failure. Verified page 2 Book save, return to page 1 without losing its
ID, independently resolved Library and reload persistence; all seven subject
filters; Search finds fixture-10 beyond the first two pages; sun/moon toggles both
appearances. Missing local cover files show the explicit stable fallback.
Desktop image/text layout was reduced to a side thumbnail after visual review.
Screenshots: `.cache/catalog-library-light.png`, `.cache/catalog-search-dark.png`.
These are local fixture evidence, not actual staged-art approval or hosted UI.
The connector lost its attachment after another Chrome permission prompt; the
owner allowed it, and explicitly reselecting the existing owned tab recovered
the connection. Final-artifact checks then pass: collection and Video detail have
no horizontal overflow at 320/360/768/1440px; Book survives a full Library reload;
dismiss/Undo restores the expanded item; page navigation focuses the collection
heading. Keyboard Skip goes to main, followed by Back, Open original and Save,
each with visible solid outline. Additional screenshots:
`.cache/catalog-detail-360.png`, `.cache/catalog-library-360-light.png`.
Rendered regression first reproduced a failed eager cover that completed before
hydration without invoking onError. ResourceArt now checks image completion on
hydration as well; Chrome assertions confirm it becomes the textual fallback
with no broken img element. No delivered-art approval is inferred. Browser focus/
viewport emulation was cleared, the owned tab closed and local fixture server
stopped afterward; other browser tabs and user dev servers were preserved.
Full keyboard coverage, 200% zoom, screen-reader/automated scan, forced colors,
actual cover delivery and live expanded browser acceptance remain open.

Final local Worker entry SHA256:
`12a4ab845c8ce08e719446d7d80bf17494abc24a7e88c40c75213c9fe9e55a1b`.
This identifies the locally tested build, not a committed or deployed artifact.

**Limits and recovery:** existing preview stays v1; no server mode/connection was
repointed. A v2 deployment must wait for account/interests compatibility and the
remaining gates. Revert code or retain default v1; preserve saved-ID storage,
source bundle and migration ledger. No SQL rollback. No agent/retrieval/ranking
change or offline evaluation delta. Owner-copyable ordinary runtime commands and
the next specific ticket, 4b, are in docs/45. No master push is included.

### 2026-11-14 — owner verifies Ticket 3 live SQL, standard Worker and packaging

Owner supplied complete output for the chained commands in docs/45:

| Owner-run command | Reported result |
|---|---|
| `bash scripts/node24.sh node scripts/catalog-v2-verify.mjs --run` | Pass: two pages/four originals, canonical detail, subject/kind/literal search and missing identity through the actual repository/API/client and restricted read-only SQL. Exact child br-muddy-bar-zayn69jl, endpoint ep-muddy-brook-za10nkn1. No writes/config/assets/deployment. |
| `bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 test:api:runtime` | Standard Wrangler harness: 5/5 pass, zero failures/skips; 18,008 ms. Includes exact-origin rules, forged identity rejection and versioned validation/no-fallback checks. |
| `bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 build:api:check` | Wrangler 4.152.0 dry run exits normally: 227.35 KiB upload package / 47.72 KiB gzip, ALLOWED_ORIGINS binding only; `--dry-run: exiting now`. No upload/deployment. |

This closes Ticket 3's planned current-four SQL/API and standard-runtime/packaging
gates; the prior agent sandbox failures are retained below as historical evidence.
The runtime's expected 503 cases use unconfigured expanded storage, not the real
Neon branch. The SQL probe uses in-process API requests and a direct restricted
connection; neither proves deployed Hyperdrive behavior or hosted browser flows.
Book/Video/secondary/alias contracts have deterministic fixture evidence, not a
new published live catalog. Import, cover review, expanded-data engine acceptance,
UI/rendered and deployment gates stay separate. No new application code, database
mutation or test rerun was needed to record the owner's output.
Documentation-scoped `git diff --check` passes. A whole-tree check reports an
unrelated new blank line at EOF in the owner's existing docs/prompt.md edits;
that file was preserved rather than rewritten during this status update.

Next smallest ticket: Ticket 4 web integration. Inspection confirms Discover's
filters/save validation, detail metadata, device Library and account Library still
depend on four preview identities; only the isolated branch has 0003. Preserve
existing localStorage and v1/account wire compatibility, use an explicit server-
owned catalog API mode, and do not silently repoint the current preview or fall
back after an expanded-storage error. Implement and test bounded page navigation,
seven-subject filtering, independent saved-ID resolution and cancellation/error
states before new publication. Design-system and rendered acceptance apply to that
UI slice. Mobile remains parked; no master push or deployment in this checkpoint.

### 2026-11-14 — Ticket 2 live rehearsal accepted; Ticket 3 versioned catalog API

**Owner-run evidence:** supplied complete `catalog-rehearsal.mjs --run` output:
created dev-catalog-expansion / br-muddy-bar-zayn69jl, endpoint
ep-muddy-brook-za10nkn1; applied 0003 only there; rollback schema/cover/alias/
privilege checks pass. Actual restricted login, two-user/unsigned catalog,
Library and interests probes pass with fixtures rolled back. Final summary:
public_resources=4, source_unchanged=true, private_data_preserved=true,
catalog_imported=false, assets_uploaded=false. This closes the isolated Ticket 2
schema gate. It does not migrate preview/production or approve publication.

**Next slice implemented:** owner requests continuation. Inspected actual dirty
tree, handoff, README/source-of-truth, architecture, SQL/projections, strict
four-identity API/client and body budgets. Added compatible /v2 catalog list/
detail and generated CatalogEntry/CatalogPage while retaining all /v1/account
wire shapes and current clients. Five-item keyset pages support strict
subject/kind/literal q filters, bounded filter-bound cursors and public alias
resolution. New format/subject/secondary/cover validation excludes editorial
metadata. SQL reads only public-reviewed content and approved public projections;
no schema, data, grant, credential/config file, dependency or remote mutation.
Shared client now bounds decoded responses at 64 KiB before parsing; the API
bounds expanded responses too. No new content is published or displayed.

**Changed files in this slice:** new packages/domain-types/src/catalog-v2.ts,
apps/api/src/catalog-v2.ts, scripts/catalog-v2-verify.mjs,
tests/contracts/catalog-v2.test.mjs, tests/spikes/catalog-v2-verify.test.mjs;
updated domain exports/OpenAPI/generated types, API catalog query adapter/router/
Worker, shared API client, API runtime contracts, and exported the existing safe
CLI runner for the probe. README, docs/04/20/22/24/45 and AGENTS carry current
status. Preserve unrelated UI-06/UI-07 work, source bundle and applied SQL bytes.

**Agent-run checks, Windows / Node 24.22.1, captured tool output:**

| Check | Actual result |
|---|---|
| New v2 contract test before implementation | Exit 1: missing catalog-v2 module (red). |
| New v2 contract + live-probe helper tests | Exit 0: 12/12, no skips. Includes mocked SQL, not live Neon. |
| Catalog/API/client/Library/interests/catalog-spike/auth contract suites | Exit 0: 138/138, zero failures/skips; 38,620 ms. |
| Probe helper after unused fixture binding cleanup | Exit 0: 3/3; 493 ms. |
| Root, API, web, domain and API-client TypeScript scopes | Each exits 0; not a recursive mobile typecheck claim. |
| Full ESLint | Exit 0 after removing an unused test fixture binding; no warnings. |
| Full Prettier and `git diff --check` | Exit 0; Git emits existing CRLF normalization notices only. |
| OpenAPI generation check in API-client suite | Pass; schema/types generated together. |
| Standard Wrangler API runtime | Exit 1: startup build cannot read ancestor directory, Access denied; 5 cases blocked by before hook, not accepted. |
| Explicit Miniflare API runtime + managed-auth integration | Exit 0: 6/6, no skips; 11,012 ms. Exercises real workerd with mocked Auth, unconfigured v2 paths; no PostgreSQL/Hyperdrive coverage. |
| Web `vite build` | Exit 0: Build complete. Wrangler log-file EPERM and existing sourcemap/dynamic-import warnings remain; not packaging or deployment acceptance. |
| API `wrangler deploy --dry-run --env local` | Exit 1: ancestor-directory Access denied/entry resolution, plus log-file EPERM. No upload. |

Final web rebuild after the additional cursor/request-limit guards exits 0 with
`Build complete`; standalone OpenAPI generation check also exits 0. Historical
0001 and pnpm-lock comparison exits 0 (unchanged). No repeat install needed.

Corrected a Node direct-TS runtime import by retaining the SQL query adapter's
runtime factory in Worker wiring and using a type-only cross-module import.
Corrected Worker TextDecoder options and URLSearchParams iteration to match
installed types; added response/request limit and cursor/filter mismatch guards.
No assertions removed, deadlines raised or runtime fallback silently selected.
Workers skill used; PostgreSQL ordering and official pg/Hyperdrive references
are linked in docs/45. Existing pg request-scoped lifecycle/binding is retained.

**Remaining gates:** normal-terminal default API runtime/packaging and the new
read-only `catalog-v2-verify.mjs --run` on the accepted child. Agent Neon credential
access remains blocked; no live API-SQL pass is inferred from the earlier schema
pass. The probe tests current four entries only; expanded Book/Video/secondary/
alias engine data and UI behavior require later rollback/import/browser gates.
No import/assets, push, deployment, rendered UI change, cost/CPU claim, retrieval/
ranking/prompt change or AI evaluation delta. No new screenshots needed for this
API-only slice. Existing UI and Expo acceptance stays open.

**Recovery and next:** additive routes/client can be reverted independently;
keep migration 0003/history and all private/local saved IDs. Do not repoint the
shared preview target or publish new rows before Ticket 4 migrates Discover,
Search, details, both Libraries and interest contracts. Commands and compatibility
policy: docs/45. Production is outside this checkpoint.

### 2026-11-14 — authorized isolated catalog rehearsal tool; live run pending

Owner approved creating dev-catalog-expansion from dev-auth-working and applying
0003/probes there. Re-read repository status, README/source-of-truth, existing
migration and role/probe helpers, integration runbook and installed Neon guidance.
No existing application code, dependency/lockfile, preview configuration, Git
metadata, live database or remote assets changed in this follow-up.

Agent attempted the cached Neon CLI 8.23.1 `branches list --project-id
gentle-shadow-65971019 --output json` under Windows / Node 24.22.1. Exit 1:
`EPERM: operation not permitted, mkdir 'C:\Users\HP 240 G9\.config\neon'`.
No NEON_API_KEY was available (presence checked without printing values), and no
callable Neon connector was available. No login/credential copying, permission
bypass, branch creation, SQL or deployment followed that failure.

Added scripts/catalog-rehearsal.mjs and tests/spikes/catalog-rehearsal.test.mjs;
updated docs/45, architecture, ADR, backlog, this ledger and AGENTS checkpoint.
The explicit --run command captures pinned CLI output, validates the named clone,
parent and exact direct compute/role/database/TLS before child-only migration.
Read-only parent/child snapshots fingerprint the original catalog/private rows
without returning rows; row_security=off errors rather than accepting a filtered
snapshot. Existing checksummed executor, rollback SQL and actual restricted-login
catalog/Library/interests probes are reused. SQL core sha256 needs no extension.
It creates no environment/credential files and never invokes branch reset,
Auth provisioning, import, uploads, startup changes or deployment. Failed runs
retain created branches and committed migrations; retries verify history.

Agent-run checks (captured tool output, Node 24.22.1):

| Check | Actual result |
|---|---|
| New rehearsal test before implementation | Exit 1: module missing (red). |
| `node --test tests/spikes/catalog-rehearsal.test.mjs` | Exit 0: 12/12 pass, no skips; 577 ms. |
| `node --test tests/spikes/catalog-*.test.mjs tests/contracts/catalog*.test.mjs tests/contracts/interests*.test.mjs tests/contracts/library*.test.mjs` | Exit 0: 86/86 pass, no failures/skips; 25,266 ms. |
| Full repository ESLint, max warnings 0 | Exit 0, no diagnostics. |
| Root `tsc -p tsconfig.json` | Exit 0, root/transitive scope. |
| Full Prettier check | Exit 0: All matched files use Prettier code style! |
| `node scripts/generate-api.mjs --check` | Exit 0: OpenAPI generation is current. |
| `git diff --check`; historical 0001/lockfile comparison | Exit 0 for both; Git reports existing CRLF normalization notices. |

Tests cover safe target/URI/Windows argument binding, branch creation/reuse and
no reset/fallback, source/private drift, actual read-only snapshot query shape
and failure rollback, probe order, connection closure and secret-free errors.
CLI output shapes/options were inspected in installed 8.23.1 source; official
branch and PostgreSQL row-security/SHA256 sources are linked in docs/45.
Mocks do not prove hosted credentials, cloning, DDL or tenant isolation.

Next: owner runs the copyable command in docs/45 using the existing CLI login,
then reports the final safe output. Ticket 2's real database gates stay OPEN.
No catalog import/publication, source-rights/cover QA, browser acceptance, push,
preview deployment or production readiness is claimed. Earlier UI/Expo gates
remain open. Performance and AI evaluation delta N/A: no runtime, retrieval,
ranking or prompt change. Rollback means transaction rollback on migration
failure; after commit preserve ledger and child for review, never edit history.

### 2026-11-14 — catalog integration Ticket 2 prepared; live SQL gate OPEN

Owner reports running Ticket 1's command and requests the next implementation.
Prepared only the next schema/runner slice. No Neon connection/branch mutation,
SQL execution, import, asset publication, master push or deployment occurred.
Existing account Library/interests work and the source bundle are preserved.

Changes: new db/migrations/0003_catalog_expansion.sql, rollback-only
db/verification/0003_catalog_expansion.sql, scripts/product-migrations.mjs,
scripts/catalog-migration-plan.mjs and tests/spikes/catalog-migrations.test.mjs.
The catalog/interests setup helpers now share fixed-registry checksum loading;
their SQL, bootstrap semantics and limited grants are unchanged. Added only the
db:catalog:plan package command, plus docs/45, architecture, ADR, backlog, ledger
and checkpoint notes. Historical 0001/0002 SQL bytes and pnpm lock are unchanged.

Prepared design: seven subjects, six kinds, canonical secondary subjects, safe
hidden/draft defaults, explicit review/withdrawal, private editorial/source-run
tables, stable aliases and immutable versioned art metadata. Normal/composite
foreign keys require an approved selected cover for new public identities; the
four historical entries keep their cover-free fallback. Interest taxonomy widens
while its selection cap remains three. Only approved-public alias/art views gain
application SELECT; no catalog writes or private editorial grants are added.
Existing users/saves/preferences, keys, sort index and forced RLS remain intact.

Ordered registry validates a contiguous ledger and every historical checksum.
Its prepared expansion executor verifies SQL identity and restricted-role/RLS
prerequisites, locks, snapshots old content fields, applies only 0003 inside one
transaction with lock/statement deadlines, compares preservation and records the
new checksum last. Failure rolls back; retry checks all versions without DDL.
It is not exposed by any CLI/setup/startup/deployment action. A future approved
caller must verify a direct isolated endpoint; SQL database/role names alone do
not prove branch identity. The local --plan command reads source files only and
explicitly marks live states unverified.

Agent-run Windows / Node 24.22.1 results, captured tool output:

| Check | Actual result |
|---|---|
| New migration test before implementation | Exit 1: missing product-migrations module (red). |
| Dedicated migration suite after implementation | Exit 0: 11/11, no skips. Includes mock transaction failures and structural SQL checks, not engine execution. |
| `node --test tests/spikes/catalog-*.test.mjs tests/contracts/catalog*.test.mjs tests/contracts/interests*.test.mjs tests/contracts/library*.test.mjs` | Exit 0: 74 tests, 74 pass, zero fail/skips; 21,180 ms. |
| Root `tsc -p tsconfig.json` | Exit 0; root/transitive module scope, not recursive workspace types. |
| Full repository ESLint | Exit 0; no errors/warnings. |
| Full Prettier check | Exit 0: All matched files use Prettier code style! |
| `node scripts/generate-api.mjs --check` | Exit 0: OpenAPI generation is current. No API schema/type changes. |
| `node scripts/catalog-migration-plan.mjs --plan` | Exit 0: ordered 0001/0002/0003 checksums; database_inspected false. |
| `git diff --quiet -- db/migrations/0001_product_catalog.sql pnpm-lock.yaml` | Exit 0. Dedicated test also pins the unchanged 0002 hash. |

11 new tests cover unknown versions, missing/gapped/future ledger rows, checksum
drift, safe transaction ordering, retries, identity/RLS rejection, DDL failure,
historical-content drift, hidden defaults/private views and no automatic entry
point. The prepared real SQL file uses failure assertions that cannot swallow
unexpected success and a final ROLLBACK. It includes actual future checks for
taxonomy, NULL/duplicate/dimensional secondaries, cover review transitions,
aliases, interest cap and grants. **It was not executed.** No PostgreSQL engine
was available locally; no new dependency was installed as a substitute. A test
initially matched CREATE inside a read-only privilege string; restricted the
assertion to statement verbs. A missing explicit pending-cover-default rehearsal
assertion was added before the final 74/74 run. No safety assertion was disabled.

Read the installed Neon Postgres/parent guidance; preserved pg + Hyperdrive and
direct-connection migration separation. Consulted PostgreSQL 18 constraint,
view and trigger documentation (links in docs/45). No production/profile/Auth
provider change, privilege escalation or copied content. AI eval delta N/A:
no retrieval/ranking/prompt/agent behavior changed. UI/screenshots N/A. No build
or deployed acceptance claimed for schema preparation.

Rollback/recovery: executor failures roll back schema plus ledger. Preserve an
approved isolated branch after successful rehearsal; never edit applied SQL,
delete ledger history or drop data to reverse expansion. A later change uses a
forward migration. Next required decision is an explicitly approved isolated
development branch/endpoint, followed by real migration/rollback rehearsal and
restricted-login two-user Library/interests probes. Ticket 2 is not DB-accepted;
Ticket 3 API/pagination and client work remains pending. Older Expo repair and
UI-06/UI-07 rendered gates are not closed by these tests. Source details: docs/45.

### 2026-11-14 — catalog integration Ticket 1: portable editorial staging

Owner reviewed Ticket 0 and requested implementation. Completed only Ticket 1:
repository-owned validator and a deterministic read-only JSON proposal. No app
code, API contract, applied migration, database data/grants, public assets,
providers, Git metadata or deployment state changed. Preserved pre-existing
UI-06/UI-07 work and the supplied bundle byte-for-byte. The bundle's Windows
prefix bug is handled by independent portable validation, not editing its
validator/checksums. Source rights labels remain unverified editorial claims.

Changed files: scripts/catalog-staging.mjs, scripts/catalog-import.mjs,
tests/spikes/catalog-staging.test.mjs, package.json (dry-run command only),
.prettierignore (exact supplied formattable inputs), docs/45, architecture,
backlog, this ledger and AGENTS current-priority note. Existing root catalog test
glob includes the new tests without CI changes. No dependency or lockfile edit.

Actual dry-run inventory: 60 unique IDs/URLs, four preserved historical resources,
56 proposed hidden drafts, seven subjects, six formats, one alias, three cross-run
overlaps, 14 secondary-subject records, 128/128 checksums and 60 distinct WebP
containers at 1200x800. Proposed delivered cover bytes total 1,367,268. All 60
covers retain pending review and publish:false. Private editorial provenance,
source IDs, observed formats, difficulty, scores, rights and review notes are
separate from resource metadata. No live database diff is claimed.

Agent-run results on Windows / Node 24.22.1 (captured tool output):

| Command/check | Actual result |
|---|---|
| `node --test tests/spikes/catalog-staging.test.mjs` before implementation | Exit 1: missing catalog-staging module (red). |
| Dedicated staging suite after implementation | 14/14 pass, zero skips. |
| Focused catalog/client/discovery/details/Library/interests and catalog-spike suites | Exit 0: tests 85, pass 85, fail 0, skipped 0; 16,310 ms. |
| `node --test tests/spikes/catalog-staging.test.mjs tests/foundation/workspace.test.mjs` after lint corrections | Exit 0: tests 20, pass 20, fail 0, skipped 0; 16,984 ms. |
| `node node_modules/eslint/bin/eslint.js . --max-warnings 0` | Exit 0, no errors/warnings. |
| Root script's full Prettier check | Exit 0: All matched files use Prettier code style! |
| `node node_modules/typescript/bin/tsc -p tsconfig.json` | Exit 0; root TypeScript scope, not recursive workspace typechecks. |
| `node scripts/generate-api.mjs --check` | Exit 0: OpenAPI generation is current. |
| `git diff --quiet -- pnpm-lock.yaml` | Exit 0; unchanged. |

Focused command (the table's 85-test run):

```bash
bash scripts/node24.sh node --test tests/spikes/catalog-*.test.mjs tests/contracts/catalog*.test.mjs tests/contracts/discover.test.mjs tests/contracts/discovery-preview.test.mjs tests/contracts/library*.test.mjs tests/contracts/interests*.test.mjs tests/contracts/api-client.test.mjs tests/contracts/resource-detail.test.mjs
```

Tests cover preserving originals, draft state, conflicting IDs/URLs/aliases,
provenance, exact JSON/CSV reconciliation, rights/status/field budgets, Windows
paths with spaces, real directory-junction escapes, missing/checksum-corrupt
files, incomplete checksum inventory, duplicate/dimension-invalid covers,
active/external SVG markup, deterministic CLI output and rejection of write
flags. Reinspection verifies every input checksum remains unchanged. Test
fixtures write only disposable temporary copies; importer execution is read-only.
The supplied tool failed on Windows as reported in Ticket 0. Early new tests
caught the bundle's pipe-delimited source-run CSV and internal SVG gradient
references; fixed parser expectations/screening without modifying the bundle.
Initial ESLint control-regex/space diagnostics were corrected; checks stay enabled.

Security/rights: no new dependency/provider, no environment loading, DB/HTTP client
or write mode. Local paths use lexical plus realpath containment and bounded
files/aggregate bytes. Untrusted failures do not print payloads/credentials.
Checksums do not authenticate authorship. Full image decoding, all-cover rendered
and scientific review, source rights/redirect verification remain open. No
agent/prompt/ranking change: offline AI evaluation delta N/A. No UI change, so
screenshots/build/deployment acceptance are not claimed for this ticket.

Earlier dependency-repair continuity: the agent's scoped forced offline installer
was stopped when the owner switched to Ticket 0. It did not finish; no manual
dependency-link edit or further install ran in Ticket 1. These passing focused
checks do not close the outstanding Expo/full-workspace installation gate or the
normal-terminal API packaging gate. UI-06/UI-07 rendered acceptance stays open.

Rollback: remove Ticket 1's scripts/test/command and specific formatter/doc notes;
retain the supplied bundle, existing changes and all data. Next: prepare additive
catalog migration 0003 and migration-registry tests. No schema execution, asset
delivery, publication or master push is authorized by this ticket. See docs/45.

### 2026-11-14 — owner reproduces the outstanding terminal dependency failure

Owner normal-terminal mobile-toolchain test reports 0/1, resolving supports-color
10.2.2 without supportsColor. Agent read-only inspection confirms the correct
lockfile edge to 7.2.0 and its existing package files, but missing sibling path
under supports-hyperlinks (ENOENT). Cause of the missing link remains unknown;
no source version change is justified. Exact cached pnpm reports 10.34.2 and
installed metadata agrees. No installer or manual link edit ran during this
diagnosis. Requested confirmation that project servers/installers are stopped
before a supported frozen repair. Details and preservation rules: docs/37.
Owner has not yet supplied API packaging output. Milestone push remains pending.

### 2026-11-14 — owner applies subject interests and confirms live SQL probe

Owner explicitly approves the new-table setup and supplies successful output from
Node24 catalog-db.mjs setup-interests: migration 0001 already applied/checksum
matches; migration 0002 applied with limited interests-table grants; actual login
restricted without elevated membership or schema/database creation; catalog 4/4
and existing private isolation checks pass. Subject interests reports:

```text
Subject interests verification: save/edit/skip/reset; two-user reads isolated; cross-user writes denied; unsigned reads empty; fixtures rolled back.
```

This is owner-reported live development SQL evidence, not an agent-executed
check or proof of browser/deployed behavior. It closes UI-07's permission/setup
and real SQL probe gate. Do not rerun setup or ask for its approval again.
Owner requests GitHub push after this milestone. Remaining normal-terminal API
packaging and Expo link check precede checkpoint publication; explicitly deferred
browser and hosted review remain open. No new source logic, Git write or deployment
in this follow-up. Updated docs/44, architecture, ADR, backlog, README, checkpoint
and compact ignored summary; documentation diff whitespace check only.

### 2026-11-14 — UI-07 / M1-02a optional private subject onboarding prepared

Owner explicitly deferred UI-06's browser review and authorized the next stage;
the review remains open. Read the updated prompt, requirements, design prompt,
Living Atlas foundation, existing schema and backlog before editing. Implemented
only the first subject-choice slice: optional Profile multiselect with Save,
Skip and Clear, private GET/PUT/DELETE API/BFF, strict shared/generated contract,
pg repository and additive migration 0002. Dedicated scopes, independently verified
managed identity, account precondition, exact write origin, strict JSON/byte/time
limits, parameterized subject predicates, transaction-local identity and forced
RLS retain the trust boundaries. No ranking, mastery, new provider/dependency,
mobile changes or edits to the owner's docs/prompt.md.

Tests first failed on the missing interests module. Final new interests suites
pass 9/9; 60 focused API/client/auth/Library/catalog checks pass. Aggregate root
suite: 157 tests, 156 pass, one fail, zero skips. Sole failure is the unchanged
installed Expo supports-hyperlinks -> supports-color 10 link; no reinstall,
generated-link mutation, exception or test removal. Node24.22.1/Windows root,
API, web, domain and client TypeScript checks pass, repository ESLint and full
Prettier check pass, generated types are current. Five-stage web build passes and
emits /api/account/interests. Existing upstream bundler warnings and log EPERM
remain. Explicit Miniflare/workerd API + built web + managed-session integration
pass 20/20, zero skips, including new BFF rejection and revoked interest access.
The managed test mocks Neon and has no database fallback; it is not live SQL proof.

API Wrangler packaging dry run fails on sandbox ancestor-directory ACL access
(cannot read ../../../../../.. / resolve worker.ts), plus log-file EPERM. No
source workaround, packaging pass or standard Wrangler result claimed. Run the
normal-terminal build:api:check before publication. No callable computer-use
runtime exists; no screenshot, rendered acceptance or conformance claim.

Prepared explicit setup-interests command: fixed existing development connection,
owner/role guards, checksum/advisory lock, additive table and grants on only that
table. It never runs during startup, ordinary migrate, CI or preview deployment.
Real restricted-login probe is rollback-only and tests save/edit/skip/reset,
cross-user UPDATE/DELETE/INSERT denial and unsigned reads. No migration/grant or
live probe executed for this ticket; owner privilege decision remains required
under AGENTS.md. Setup, source scope, rollback and copyable commands: docs/44.
Source remains uncommitted over b0dc950; Git metadata is read-only. No new push or
deployment. Evaluation delta N/A: ranking/prompts/retrieval unchanged. No latency
or free-plan CPU benchmark. Compact ignored evidence: .cache/verification/ui07/summary.json.

Next: approve and execute only the development interests setup, live rollback-only
probe, deferred browser checks and normal-terminal packaging/current checks;
then checkpoint publication and hosted verification. Retain table/data on source
rollback; no destructive down migration or permission revocation is automatic.

### 2026-11-13 — owner verifies UI-06 development grant and live isolation

Owner ran the exact branch-scoped command from docs/43, targeting
br-noisy-poetry-zaka8dav / neondb as neondb_owner. Pasted output shows
BEGIN, SET, SET, DO, GRANT, COMMIT. The chained Node24 library-verify.mjs reports:

```text
Account Library verification: idempotent save; two-user reads isolated; own removal; cross-user delete denied; unsigned reads empty; fixtures rolled back.
```

This is owner-reported live SQL evidence for the approved DELETE extension, not
an agent-executed pass. It closes the pending grant/restricted-login probe below;
the prior agent ENOTCACHED/EACCES limitations remain historical evidence.
No migration, role membership or Auth schema change. Rendered Profile copy/reload/
remove, device-original preservation, second-account and keyboard/theme/reflow
checks remain next, followed by current source checks and checkpoint publication.
No new code, push or deployment in this follow-up.

### 2026-11-13 — UI-06 account Library backend and Profile panel prepared

Read owner's modified docs/prompt.md, canonical requirements/backlog, design
foundation and current architecture. Preserve the owner's uncommitted prompt
edits. GitHub connector independently confirms run #7 success for
b0dc9504eb34f5240962b928a2de172cb81c221b; that is the previous hosted baseline,
not verification of this new worktree. Owner further requests client improvement.

Implemented private Library GET/PUT/DELETE, generated OpenAPI v0.3.0 and typed
client, same-origin BFF and signed-in Profile panel. Exact origins, fresh managed
identity/scope checks, body/response limits, no-store, account-change precondition,
parameterized SQL and transaction-local forced RLS protect the boundaries.
Idempotent save preserves timestamp; GET creates no users; removal affects only
the current account. UI explicitly copies device saves, preserves originals,
shows acknowledged partial results and aborts on account unmount. Distinct loading,
empty, retry, session-change and pending states retain Living Atlas tokens and
44px controls. No mastery, ranking, telemetry, new provider/dependency or mobile
feature. Architecture/backlog/ADR/design/README and docs/43 updated.

Tests first: API/BFF and browser-client suites fail on missing new modules before
implementation. Final Library contracts 10/10 pass. Aggregate Node suite: 147/148,
zero skips; sole failure is the existing installed Expo terminal-color dependency
link (supports-hyperlinks resolves supports-color 10). No generated links altered,
reinstall or test exclusion. Previous clean CI is green but does not override
this local failure. Root/web/API TypeScript, repository ESLint, full exact
Prettier command, generation check and five-stage web build pass on Node24.22.1.
Build retains upstream sourcemap/dynamic-import warnings and a nonfatal Wrangler
log-file EPERM. Explicit Miniflare/workerd API + built web + configured managed
identity suites pass 20/20, zero skips; these mock identity and fixture DB absence,
not live Neon persistence. Existing pg externalization warnings are retained.
Compact private run summary: .cache/verification/ui06/summary.json.

Prepared db/operations/enable_account_library.sql grants exactly DELETE on
polymatik.saved_items to restricted polymatik_app, with owner/forced-RLS checks.
It is not executed, added to server startup/CI, or part of migration 0001.
The owner explicitly approved this exact development grant on 13 November.
Agent execution through the pinned CLI failed with npm ENOTCACHED before Neon
or SQL ran; no installed CLI was available. No permission change is claimed and
no repeat approval is needed. New rollback-only
scripts/library-verify.mjs probes actual restricted-role save/list/remove, two-user
isolation, cross-user DELETE denial and unsigned denial. Agent run returns EACCES
before live verification; no SQL pass or permission change claimed. No callable
computer-use runtime/node_repl is available; no screenshot/rendered acceptance.

Next: owner-terminal execution of the approved grant, actual restricted-login
probe and local two-account/keyboard/theme/reflow checks, normal-terminal source
checks, then checkpoint commit/push and hosted verification. Source is uncommitted
over b0dc950; Git metadata remains read-only. No new deployment. Roll back source
independently of data; permission revocation is a separate reviewed owner action.
No AI behavior changed, so evaluation delta is N/A; latency/CPU not benchmarked.

### 2026-11-12 — first Cloudflare preview deployed; improve smoke failure diagnostics

Agent reads [run #6](https://github.com/Oreolion/Polymatik-AI/actions/runs/43280482951)
through the GitHub connector: master a69e1e65a01eebb5bd2e1a8c5a4d3de717125512,
Windows/Linux checks both successful, including types/tests/builds and Python
checks/evaluation. API and web deployment steps succeeded. Deployment job
131402100681 fails only at its smoke step about 200 ms after starting; old
output has no route/status/cause. Logs bind API version
a103830c-8c12-46a7-8d61-d8ba230cea67 and web version
84aa6aaf-9679-4317-b5bb-ddb5e9405c79 to this run. No production target used.

Small follow-up: scripts/smoke-cloudflare-preview.mjs reports fixed check labels,
headers/body/validation phase, expected/actual status, elapsed time and allowlisted
reason codes. No raw errors/URLs, response bodies or credentials. Same six
checks, response bounds and 15-second deadline; no retries or assertion bypasses.
New tests in tests/foundation/preview-workflow.test.mjs initially fail 3/3, then
pass; final foundation/web-config suite 33/33, root tsc, full repository ESLint
and exact Prettier command pass on Node 24.22.1. git diff --check passes.

Owner's direct hosted smoke run now passes health 200 (2284 ms), catalog 200
(1080 ms), home 200 (833 ms), detail 200 (289 ms), API unsigned 401 (229 ms),
web unsigned 401 (249 ms). This confirms current hosted read behavior from the
owner's terminal; it does not prove the initial failure's cause or independently
attest which Worker version served each response. Agent outbound fetch fails
EACCES; Cloudflare connector requires reconnect. A separate text fetch reaches
web recovery HTML while API fetch fails, so it does not replace the owner's
later six-check result. No browser screenshot or Google/Profile/logout acceptance
captured. Startup-time logs are not invocation CPU measurements.

README, AGENTS and docs/42 reconciled. Owner's unrelated docs/prompt.md edit
is preserved and excluded from this fix. No dependency, app/auth/SQL/provider
change; no AI behavior/evaluation delta. Rollback this diagnostic helper/test
change without altering deployment secrets or data. Next: owner commit/push
the diagnostic-only source change, inspect the next run, verify hosted browser
journeys and CPU fit. Git metadata remains read-only; no agent push/deploy ran.

### 2026-11-12 — fix first preview CI formatting failure

Owner reports GitHub Actions run #5 fails at pnpm lint on commit accc03c.
Agent reproduces the Prettier warning for openapi/v1.json, formats that file
with pinned Prettier, then runs scripts/generate-api.mjs. Generated API types
change only their schema SHA-256 comment; parsed contract behavior is unchanged.
Node 24.22.1: the full repository ESLint and exact Prettier lint commands pass
("All matched files use Prettier code style!"); generate-api.mjs --check passes
("OpenAPI generation is current."); API/client contracts pass 17/17, no skips.
git diff --check passes. No dependency, workflow, runtime, database or provider
change. No new tests for this formatting-only repair. Owner must commit/push
the three-file fix from the normal terminal; Git metadata remains read-only
here. Full remote CI and hosted preview are still unverified.

### 2026-11-12 — owner confirms GitHub preview secrets

Owner reports both repository secrets configured. Agent reruns Node 24.22.1
`node --test tests/foundation/*.test.mjs tests/contracts/web-config.test.mjs`:
30 tests pass, zero failed/skipped; duration 14.6 seconds. `git diff --check`
passes. Git candidate listing contains no .env/.dev.vars/cache/dependency/agent
configuration files at the inspected ignored paths. No secret values read.
`gh secret list --repo Oreolion/Polymatik-AI --json name` fails with network
WinError 10013, so independent secret metadata confirmation remains unavailable.
Only checkpoint documentation updated; no functional changes or new tests needed.
Git metadata is read-only in this session. Owner's normal-terminal commit/push
is next; no workflow execution, hosted delivery or Google/browser acceptance is
claimed. This remains development preview scope, with production unchanged.

### 2026-11-12 — owner corrects Vercel assumption; authorizes preview push deployment

No Vercel project is connected to Polymatik. The preceding disconnect hold was
a mistaken interpretation and is withdrawn. Owner explicitly wants master push
to deploy Cloudflare's development preview. Production audit is for later
production deployment/promotion; it does not block this development target.
ADR/current README/backlog/AGENTS/docs42 corrected accordingly.

Added deploy-preview to the existing CI workflow: needs both checks matrix jobs,
push/master only, serialized, pinned actions/toolchain, stable cookie secret via
environment, isolated preview packaging, API-before-web deployment tagged with
GITHUB_SHA, then six bounded public/unsigned smoke reads. No DB migration or
production config. Extended private-secret helper with --from-env; no random
CI rotation. Added bounded smoke helper and workflow/negative-transport tests.
Initial workflow/secret tests fail before implementation; focused **12/12** and
full foundation plus web config **30/30** pass on Node24.22.1. Root TypeScript and
repository ESLint pass after correcting JS annotations; formatting/diff checks
pass. No additional dependency or live request in deterministic tests.

GitHub connector confirms Oreolion/Polymatik-AI is public, master is default and
owner push access is available. Normal gh secret-name listing is network-blocked;
no secret values read. Owner must configure CLOUDFLARE_API_TOKEN and the existing
NEON_AUTH_COOKIE_SECRET privately; docs42 provides exact commands and account/
first-Worker-creation permissions. Local Git metadata remains read-only; no
commit/push, remote secret upload, workflow run or deployment has occurred.
Workflow checks are structural/fixture evidence, not provider enforcement/delivery
proof. Later hosted Google/Profile/CPU acceptance remains open. Rollback the
preview job independently of SQL/Auth data; no AI/evaluation or UI change here.

### 2026-11-12 — trusted origin accepted; Vercel auto-deploy blocks master push

Owner confirms the requested development Auth origin/caching setup done, then
states Vercel has automatic deployment on push while choosing Cloudflare only.
Master push is held until that connection is disconnected or the Vercel release
passes its production gate. No Git write, provider change or publication ran.
Docs/42 gives the exact project Git-disconnect step; no Vercel connector/browser
control is available. No production audit or GO is claimed.

Added .codex/.agents/.aws exclusions; existing files/settings preserved. The
foundation exclusion regression first fails on those three paths, then all
foundation tests pass **6/6**. Removed the test's obsolete safe.directory
override; checks use normal repository ownership. Recognizable provider-key
pattern scan of maintained non-secret product/docs/tests paths returns no match;
this is not a complete security audit. Private preview secret/cache stay ignored.

Focused auth/catalog/discovery/config **78/78** pass. First runtime attempt lacks
the normal local web build (preview build is separate); rebuilt local web, then
built web/configured managed identity **15/15** pass, explicit Miniflare. API
runtime **4/4** passed in that mode. Repository ESLint, root/web/API TypeScript,
maintained-source formatting and diff whitespace checks pass. Existing build
warnings/log EPERM and mocked-runtime pg externalization warnings remain; no
new live SQL, Google, UI screenshot or CPU proof. Worktree remains uncommitted
over a93182390b67b32e3868dec1d7e6753206bbfdd9. Checkpoint docs updated. No product/AI
behavior or migration changed; rollback is the ignore/test/docs diff. Next:
owner disables this repository's Vercel push trigger.

### 2026-11-12 — owner packaging passes; hosted auth input prepared privately

Owner build:preview:check finishes with success after both dry runs. Shared web
output: 29 assets; 1391.18 KiB upload / 377.84 KiB gzip; ASSETS and exact hosted
API/public Auth/Neon base variable names present. No deployment. Hyperdrive GET
excerpt shows sslmode=require and creation/modification timestamps; no host,
user or cache fields were included, so their full readback is not inferred.

Added scripts/prepare-preview-secret.mjs plus two tests in existing web-config
suite. Exclusive-create writes only a random 256-bit cookie secret to the ignored
preview secrets JSON. Existing nonempty regular files are preserved without
reading/validating/rotating; empty files and symlinks are refused. Errors never
print arbitrary OS contents or credentials. Tests first fail for the absent
helper, then web config/secret tests pass **8/8**, Node24.22.1. Actual helper run
creates the local file privately; git check-ignore confirms exclusion. No secret
value was printed or reread; Windows inherited ACL remains in effect.
Root TypeScript, affected JS ESLint/Prettier and git diff --check also pass after
correcting the new helper's unknown-error type guard. No app rebuild is needed
for this standalone preparation helper; prior owner packaging evidence remains
separately recorded. Actual
Wrangler 4.152.0 deploy --help confirms --secrets-file attaches secrets to a
version, avoiding a separate secret-put deployment during setup.

Docs/42 now gives the exact development branch Console link and trusted web
origin. Agent offline CLI help retrieval fails ENOTCACHED; no dependency
installation or provider mutation follows. Console steps are verified against
official Neon domain/OAuth docs. No Neon allowlist/provider change, secret upload,
Worker publication, SQL operation or Git write ran. Existing managed identity
is preserved; no new OAuth provider. No UI or AI behavior changed, so screenshot,
agent evaluation delta and runtime latency are N/A. Remaining next action is the
owner's development trusted-origin entry, full Hyperdrive metadata review and
candidate/publication gate. Rollback removes the helper/tests; do not rotate or
delete an uploaded cookie secret as an app rollback.

### 2026-11-12 — real Hyperdrive ID and isolated hosted-preview packaging

**Owner evidence:** approved dashboard creation completed; supplied
3066575a186a42bcbb1ce0b6e6775408. Agent Cloudflare connector now returns MCP
authentication required. CLI readback cannot refresh its token over restricted
network; no credential/config workaround or provider mutation attempted. Live
origin/user/cache/TLS readback remains pending via docs/42's normal-terminal GET.

**Changed files:** apps/{api,web}/deploy/preview/wrangler.json,
apps/web/vite.config.ts, scripts/cloudflare-preview.mjs, package.json,
tests/contracts/web-config.test.mjs and checkpoint docs. Configs pin the owner
account, separate Worker names, exact HTTPS origins, managed development Auth
base and owner-reported Hyperdrive ID. No runtime upgrade, password, migration,
account sync or publication. Existing local configs remain in place; Vite names
the local source explicitly when the preview flag is absent. Preview Vite uses
an isolated env/config directory and outputs to ignored .cache. Build-only
helper validates source/emitted configuration and refuses nonempty output
.dev.vars before web dry-run. Every deploy invocation in it uses --dry-run.

**Validation, agent Node24.22.1:** new tests initially fail for the absent helper;
web config checks now **6/6** pass, including wrong account/binding/origin and
embedded credential rejection. Root/web TypeScript checks pass; affected JS
ESLint, maintained-source Prettier and git diff --check pass. An initial ESLint
invocation included Vite TS, which this repository's ESLint config does not
cover; that file is checked by web TypeScript/Prettier. Full hosted web Vite
build exits 0; emitted target/origins validate and generated .dev.vars is absent.
Upstream sourcemap/chunk warnings and global Wrangler log EPERM persist.
API preview binding/runtime types regenerated by Wrangler into ignored
.cache/cloudflare-preview/api-env.d.ts, exit 0. Both API and emitted-web dry runs
fail at esbuild's sandbox ancestor-directory ACL (access denied/cannot resolve
entry), not a demonstrated app defect. Overall packaging is therefore OPEN;
owner must run build:preview:check in the normal terminal. No skipped assertions,
new install, raised limit, permission relaxation or full packaging pass claimed.
git check-ignore confirms private connection and preview artifact exclusions.

**Remaining gates:** live Hyperdrive readback, owner packaging pass, hosted cookie
secret/trusted origin, UI-05 rendered controls, publication review/commit, real
hosted DB/auth/CPU smoke and production audit where applicable. No app deployment
or Git write ran. Rollback removes isolated configs/helper and reverts the Vite
selector/npm alias; preserve the existing database and managed Auth. No AI change;
evaluation delta N/A. No screenshot, hosted URL acceptance or performance claim.

### 2026-11-11 — Hyperdrive creation approved; private credential transfer prepared

Owner explicitly approves the dev-only polymatik-catalog-dev configuration.
Cloudflare MCP read-only inventory confirms no configs; workers/subdomain confirms
remyoreo11. Local CLI restrictions do not require another owner login. No remote
mutation, deployment, subscription, SQL or Git write ran.

Corrected docs/42: verify-full requires a previously uploaded CA; Cloudflare's
documented default require mode uses TLS and WebPKI certificate validation. This
does not claim the additional verify-full checks. Existing dev host/database,
restricted polymatik_app and disabled query caching remain the target.

Added scripts/hyperdrive-password.mjs and tests/spikes/catalog-clipboard.test.mjs.
Owner-invoked copy validates the exact dev target/application role, reads only
the ignored application connection, then transfers its password to clip.exe via
stdin without printing it. Clear overwrites the current clipboard without reading
credentials; it does not clear OS clipboard history. No actual credential file
was read or clipboard changed by the agent. Tests first failed for the missing
module, then the new three tests plus five role tests passed **8/8**, Node24.22.1.
Tests cover wrong role/host, invalid commands, clearing and error redaction.
Affected-file ESLint and Prettier, root TypeScript check and git diff --check
also exit 0. Actual Windows clipboard transfer remains owner-invoked/unverified;
tests inject a clipboard sink and use invented credentials only.
Dashboard creation and independent metadata verification remain pending. This
helper has no app/runtime/schema impact; rollback removes the helper and test.
No AI/ranking change; evaluations and latency deltas are not applicable.

### 2026-11-11 — owner confirms Workers Free and account subdomain

Owner provides account 70124db50dbd9c76cfc1d69d7972ac32 and
remyoreo11.workers.dev, after confirming Workers Free. Preview origins are now
fixed in docs/42 as polymatik-web-preview and polymatik-api-preview on that
subdomain. They are planned URLs, not deployed/verified services. Hyperdrive
inventory is empty; its exact dev-only creation plan is ready for the explicit
privileged-action decision required by AGENTS.md. No remote creation, secret
upload, trusted-origin mutation, app deployment, Git write or paid action ran.
Documentation-only target update; no new app tests are warranted.

### 2026-11-11 — Hyperdrive inventory is empty; creation plan prepared

Owner account-scoped Wrangler hyperdrive list exits successfully with the listing
heading and no entries. No existing configuration is available to reuse. Docs/42
now records the exact development endpoint/database/application role, planned
polymatik-catalog-dev name, TLS verification and disabled caching. Password entry
will be private in the dashboard rather than exposed in CLI arguments. No
provider mutation ran; Workers Free confirmation and workers.dev subdomain are
still pending. No production credential, role/grant or migration change.
Documentation-only preparation; no test suite rerun is required.

### 2026-11-11 — Cloudflare owner login verified; resource inventory next

Owner's fresh manual-browser Wrangler OAuth succeeds; whoami confirms account
70124db50dbd9c76cfc1d69d7972ac32. The earlier request_forbidden/CSRF-cookie failure
is resolved for this owner login. Account email and token values are not copied.
Installed Wrangler 4.152.0 is retained; its update notification is not an upgrade
requirement. Agent whoami --json in noninteractive mode fails on sandbox access/
fetch, so no independent account inventory is claimed. No login window was opened
by the agent. Docs/42 now gives the account-scoped, read-only hyperdrive list
command. CLI source confirms the table excludes origin passwords.

Next metadata: existing Hyperdrive IDs/names and targets, workers.dev subdomain,
Workers Free confirmation and existing publication/auto-deploy state. No binding,
subscription, secret or Worker has been created/updated/deployed. No app change
or new test suite; this is an evidence/setup documentation update.

### 2026-11-11 — UI-05 collection recovery and Cloudflare Free preview preparation

**Owner acceptance:** the owner reports all requested local Discover, details,
Save/Library reload and sun/moon checks work against the now-verified SQL API.
This accepts that functional checkpoint; screenshots, keyboard/screen-reader,
hosted auth and performance are not inferred. Owner selects Cloudflare Free for
the next hosting checkpoint after considering Vercel. Mobile stays parked.

**Implementation:** collection-context reset now clears only the active view.
Discover/Search/Library show Clear filters when relevant; Discover/Search show
a separate set-aside count/restore action. Filter reset preserves dismissal intent
and other views. Empty-state copy/actions distinguish hidden resources from
filters and an empty device Library. Actions use 44px targets, semantic theme
tokens, polite status feedback and return focus to the collection heading.
No account sync, schema/role change, new provider dependency or asset service.

**Files:** apps/web/src/collection-context.ts, discover-client.tsx, globals.css,
tests/contracts/discover.test.mjs; docs/42 preview guide and checkpoint docs.
The new contract first failed on the missing reset export, then focused
catalog/discovery/detail/theme/config tests passed **31/31** (1.91s).
Built Worker contracts **14/14** (9.11s), explicit Miniflare, no skips. Root/web
tsc and repository ESLint pass; production web build exits 0. Build still emits
upstream sourcemap/chunk warnings and EPERM for the global Wrangler log path.
Runtime helper pg externalization warnings remain; this is not new SQL transport
proof. The owner's earlier real Wrangler/SQL result remains separately recorded.

**Release preparation:** docs/42 records the exact next whoami command, real
binding/hosted-origin prerequisites, dev-branch preview target, current free-tier
limits, explicit publication order and manual/CI/auto-deploy entry-point gaps.
It is not a completed production audit. No remote provisioning, paid plan,
provider configuration, Git mutation/push or deployment ran. Metadata remains
read-only for this session. No actual candidate commit or hosted artifact is
bound to this dirty tree. The installed release-audit skill and references were
read for preparation; final preflight/self-critique and delivery verification
remain required before a production readiness/success claim.

**Next exact actions:** owner checks the new filter/dismissal controls and
provides Cloudflare account readiness/metadata. Prepare real preview config only
after account and binding identities are known. Free SSR CPU fit must be measured;
no always-free or production-ready promise. No rendered automation tool is
callable in this session, so new visual/keyboard proof remains open.

### 2026-11-11 — local PostgreSQL-backed catalog list HTTP confirmed

Owner restarted the updated dev:api launcher. Its output identifies simulated
HYPERDRIVE and CATALOG_BACKEND=postgres and reaches Ready on 127.0.0.1:8789.
GET /v1/resources returned **200 with all four reviewed resources**, request
`e982202e-7867-4779-8659-1e6b136f045d`, matching curl and Worker log. Handler
duration 2251 ms; Wrangler request 2342 ms. One request is not a p95/warm benchmark.
An earlier port conflict came from an already-running preview Worker; its 200
was not accepted as database proof. No process was killed by the agent.

This completes the local development database-to-Worker list boundary alongside
the owner's actual-login/RLS proof below. It does not verify deployed Hyperdrive
pooling/caching, database-backed detail HTTP, browser rendering or private Library
sync. No production release or migration is implied. Documentation-only update;
git diff whitespace check passes. Next: leave this API running and verify web
Discover/details plus existing save/theme interactions. No suite rerun for this
evidence-only change; agent network/runtime limitations remain.

### 2026-11-11 — owner confirms restricted-login role repair and PostgreSQL isolation

**Owner-run command:** `bash scripts/node24.sh node scripts/catalog-db.mjs setup-role`.
Output confirms migration 0001 already applied/checksum matches; polymatik_app
created with limited product-table grants; actual restricted-login verification
passed; catalog **4/4**, two-user reads isolated, cross-user write denied and
unsigned private reads empty. Private runtime connection saved in ignored .cache.
The owner executed the reviewed development-only action after the explicit
permission explanation. This closes that pending decision and SQL-role blocker.
No production or managed Auth role changes are implied.

**Agent limits:** read-only follow-up `catalog-db.mjs verify` reached the database
connection phase but failed EACCES. Local serve selected simulated Hyperdrive,
then installed Wrangler 4.152.0 failed before startup: parent-directory read ACL
and global log-directory EPERM. Captured output was URL-redacted; no server
remains running from that attempt. These sandbox failures do not overturn the
owner's SQL evidence or establish PostgreSQL-backed HTTP acceptance.

**Changed docs:** docs/41, docs/04, docs/22, docs/20, README and AGENTS checkpoint.
No app/schema change, role mutation, install or deployment ran in this follow-up;
no new deterministic suite is needed for this evidence-only update. Next exact
check: owner starts dev:api and GET /v1/resources through the local Worker, then
checks Discover against that running API. Rendered/name/logout/live two-user
session and deployed Hyperdrive/production gates remain open.

### 2026-11-10 — confirmed owner-role bypass; restricted-login repair prepared

**Owner evidence:** Migration 0001 already applied; checksum matches. Verification
reports ROLE_BYPASSES_RLS. The setup wrongly reused owner credentials for the
isolation probe. Applied SQL is unchanged; no failure of the RLS policy itself
has been established.

**Prepared fix:** scripts/catalog-role.mjs defines a SQL-created polymatik_app
with restricted product-only grants. catalog-db.mjs separates owner migration
lookup, explicit setup-role, actual-login verification and runtime connection
storage. A generated secret is saved privately before role commit for interruption
recovery; retries never alter existing roles/passwords. Server startup rejects
an owner connection file. No Console/CLI role provisioning or service-role grants.
Updated docs/04, docs/22 and docs/41 with the lesson and proposed repair.

**Agent checks:** catalog setup/role/repository tests **18/18**, including wrong
target/identity, unsafe role attributes/memberships, DDL rollback, credential
guards and no extra role changes on retry. Root TypeScript, changed-script ESLint,
maintained-code Prettier and git diff whitespace checks pass. These are mocks, not live role/SQL
proof. Privileged role creation/grants await owner approval required by AGENTS.md.
No provider mutation, production action or new dependency installation ran.

### 2026-11-10 — catalog migration applied; verification failure diagnostics

**Owner evidence:** migration 0001 reports applied, followed by SETUP_ERROR.
The migration is committed; live isolation and SQL-backed HTTP are not accepted.
The earlier generic reporter hid the failing assertion. Its cause remains unknown.

**Fix:** scripts/catalog-setup.mjs now gives each isolation/seed/role assertion
a fixed safe category; scripts/catalog-db.mjs reports the failing phase and
explains the committed migration state. Unexpected write-probe SQL failures keep
their SQLSTATE. No raw error messages, query values or credentials are printed.
Migration SQL/checksum and all database privileges are unchanged.

**Agent verification:** Node 24.22.1 catalog tests **13/13** pass, including
rollback on each assertion failure and rejection of secret-bearing diagnostics.
These use mocks; no live PostgreSQL outcome is inferred. Next: owner repeats
the guarded migrate command to verify checksum and obtain the exact category.

### 2026-11-10 — M0-06 catalog foundation and owner-requested UI refinement

**Prepared database slice:** versioned additive migration under polymatik adds
users, reviewed public link metadata and private saved-item foundations with
FORCE RLS. Managed Auth schema is untouched. Owner-run catalog-db.mjs uses the
existing CLI login, enforces the exact direct dev-auth-working/neondb target,
transactions, migration checksums, advisory locking and non-overwriting seeds.
Its real-PostgreSQL probe rolls back all private fixtures. API pg reads use only
the Hyperdrive binding, bounded queries and request-scoped cleanup. Explicit
postgres mode never falls back to the preview on errors. The four source IDs/URLs
remain reviewed/pinned, but bounded editorial metadata can come from the database.
The local API launcher selects simulated Hyperdrive only after successful setup
saves a private development connection. No migration runs automatically at startup.

**Actual proof limits:** agent Neon credential-directory access still returns
EPERM; no live migration, SQL isolation or PostgreSQL-backed HTTP acceptance is
claimed. Owner command requested in docs/41. No production changes, extension
installs, role grants or deployments. No native feature work. pgvector remains
the semantic-index choice; no vector workload exists in this catalog slice.

**UI implementation:** read design-system-prompt, docs/15 and docs/32. Improved
source/format hierarchy, search/filter controls, metadata/action readability,
Profile identity and 48px form actions, responsive wrapping and explicit live
result announcements. Existing interactions, themes and device-save scope remain.
This independent UI refinement follows locally verified catalog preparation; it
does not close the open live database gate. Rendered evidence is unavailable:
no callable computer-use runtime; offline Playwright CLI returns ENOTCACHED;
headless Chrome exits on unusable GPU, without a screenshot. No visual/axe claim.

**Agent checks, Node 24.22.1:** focused foundations/catalog/discovery/theme/account
checks **48/48**, 3.75s; catalog guards/repository checks **5/5**; API contract suite
with new adapter and existing catalog/client checks pass. Actual Miniflare runtime
API/auth integration **5/5**, 7.17s; built web **14/14**, 10.57s. pg-related Vite
externalization warnings in the helper mean those preview/auth runtime checks do
not prove PostgreSQL transport. Production web build exits 0 with upstream
sourcemap/chunk warnings. Root, API, web and affected shared-package TypeScript
checks pass; repository ESLint and full maintained-file Prettier check pass.
Prettier now excludes externally managed read-only .agents/skills, like vendored
dependencies; two existing root handoff snapshots received whitespace-only
formatting. App/test formatting coverage remains and foundation checks still
reject deliberately malformed source. No AI/ranking/evaluation change.

**Next:** owner runs the exact development migration/probe, restarts API and
checks /v1/resources plus Discover. UI rendered review and standard Wrangler
packaging remain open. Account Library sync is not implemented by this schema.

### 2026-11-10 — live signed-in and unsigned API reads confirmed

Owner now reports `/api/account/me` returning a user_id while signed in, followed
by HTTP 401/UNAUTHORIZED with SESSION_COOKIE_UNAVAILABLE in a browser that is not
signed in. The live signed-in API check is no longer blocked. No account ID is
copied into this ledger. The earlier transient failure's exact cause remains
unproven; adding a diagnostic does not establish its cause. These results verify
authenticated access and unsigned denial, not revocation of a previously captured
cookie, persisted name updates, two live users, or production delivery. Those
remain distinct from the passing deterministic revocation/isolation tests.
Documentation-only checkpoint update; no new app changes or test rerun.

### 2026-11-10 — signed-in API acceptance remains blocked

Owner confirms Profile still shows the verified account while web account read
returns UNAUTHORIZED. This is a real failed live check, not a passed logout check.
Added fixed, non-sensitive reasons to the web 401 response to distinguish an
unavailable/invalid local session cookie, unsupported bearer credentials and
upstream session rejection. No token, cookie value or identity is returned in
failure diagnostics. Account adapter contracts **2/2** pass, including exact
cookie-unavailable reason and revoked-session reason. Live reason is pending;
do not infer a cookie/browser/provider cause or mark UI-04 accepted yet.

### 2026-11-10 — UI-04 independent managed-session API boundary

**Owner evidence:** Google sign-in now works after trusted-origin configuration.
This confirms sign-in only; reload/name/logout/live two-user checks are not inferred.

**Change:** API Worker uses managed-session.ts rather than self-hosted openAuth;
GET /api/account/me forwards the opaque token to GET /v1/me, which revalidates with
the server-configured Neon branch. Shared cookie extraction rejects missing,
duplicate, malformed, oversized and legacy credentials. No cached claims or
caller user headers establish identity. Added contract tests and a configured
workerd test with mocked outbound Neon; existing test helper accepts explicit
test-only bindings/outbound fixtures. No provider selection comes from HTTP input.
API client me() also supports the server cookie adapter without a bearer token.
API local example and ignored local configuration target the existing development
branch; no secret copies, provider mutations, schema changes or deployments.

**Agent evidence, Node 24.22.1:** initial new test failed because the verifier
module did not exist; implementation then passed. Focused auth/API/client/SDK
command **45 tests, 45 pass, 0 fail**, 18.80s. Built web + configured managed
workerd integration command **15 tests, 15 pass, 0 fail**, 12.75s (14 web + one
configured API scenario); standard API suite in explicit Miniflare mode **4/4**.
Vite production web build exit 0; usual upstream sourcemap/chunk warnings remain.
ESLint across repository exit 0; affected app/package tsc checks exit 0.
Standard Wrangler runtime/packaging still needs the owner terminal because of
the previously reproduced sandbox ancestor-directory ACL. No runtime gate is
silently replaced: Miniflare evidence is labeled, with no skipped assertions.

**Privacy/performance:** only user_id is returned; private cookie/identity payloads
are absent from logs. Five-second abort deadline and 64 KiB limit fail closed.
Fresh network verification trades latency/availability for current session state;
no live latency benchmark or eval is claimed. No AI behavior changed.
**Remaining:** live /api/account/me before/after logout, persisted name/session,
two-user Neon acceptance, and standard owner runtime. Next dependent ticket after
UI-04 acceptance is M0-06 product schema/catalog fixtures on the development branch.

### 2026-11-10 — UI-04 managed callback rejection diagnosed

Owner reports POST /api/auth/sign-in/social HTTP 403 after the client-state fix.
Agent reproduced through the running development server with fixed Google/Profile
payload and no cookies: upstream error `INVALID_CALLBACKURL`, request ID
`d8e3de5c-4f42-4a36-b815-a2ce3144a56f`. No credentials, OAuth URL, state or cookies
were printed. This establishes an upstream callback validation rejection, not an
app-boundary origin denial. Trusted-domain inspection through cached Neon CLI
failed EPERM on the credential directory; no provider mutation occurred. Added
branch-scoped owner commands to docs/39. Remaining acceptance is exact-origin
allowlist confirmation and live Google sign-in. Browser extension onMessage
warning is not evidence of the HTTP rejection's cause.

### 2026-11-10 — UI-04 callable SDK client state fix

Owner reported an unhandled HTTP 404 from the managed browser SDK. Agent found
that Profile passed the callable SDK Proxy directly to React's state setter,
which invokes functions as updaters and therefore calls the bare auth endpoint.
Changed the setter to `setClient(() => authClient)`; no route allowlist expansion.
Read-only checks against the running dev server returned 200 for
`/api/auth/get-session`. Added a real SDK + React state regression probe checking
client identity is preserved and storing it makes zero HTTP requests. Agent
SDK + managed-boundary tests: **9/9** on Node 24.22.1. Browser reload/Google
interaction remains owner verification; no provider/configuration changes.

### 2026-11-09 local / 2026-11-10 UTC — UI-04 managed web boundary

Owner reported strict frozen install and SDK 4/4, auth 13/13, web-config 4/4.
Agent changed web auth-client, Profile loading, catch-all route, and added
managed-auth-request.ts plus four contract tests; test:auth includes them.
The web route no longer forwards to the self-hosted API. API migration remains
open; old framework tests are regression evidence only.

Agent Node 24.22.1 results: auth suite **17/17**; SDK/config/tracer/managed checks
**16/16**; root and web TypeScript checks exit 0; targeted JavaScript ESLint
exit 0. Existing ESLint config does not lint TypeScript (covered by tsc).
Missing JSDoc types in the earlier diagnostic tracer/tests were corrected.
Vite production build completed exit 0 with upstream sourcemap/chunk warnings.
Standard Wrangler runtime could not start because sandbox ancestor-directory
reads failed in esbuild; no assertions ran. Existing explicit Miniflare mode
then exposed four SSR failures. Temporary error instrumentation identified SDK
import-time random generation forbidden in Worker global scope. Browser-only
lazy initialization fixed this without weakening assertions: final built Worker
runtime **13/13**, exit 0, 9.02 seconds. Temporary instrumentation removed.

Local ignored web .dev.vars received the dev-auth-working URL, explicit local
origin and a random cookie secret; existing API value preserved. No Neon service
mutation, schema migration, Git commit/push or deployment. Live Google callback,
session persistence, rendered interaction, managed API identity and bounded SDK
upstream cancellation remain unverified/open. Next: owner standard runtime and
Google Profile check, then managed identity enforcement at the product API.

**Status on 23 Oct 2026:** M0-01 local acceptance passed on Node 24.0.0.
M0-02's local development gate passed: maintained app checks, seven built-Worker
contracts, packaging dry run and owner-confirmed counter interaction. The owner
authorizes M0-03 next. Staging, production, full browser navigation/accessibility
and remote CI remain unverified. M0-03 has shared tokens and an installed Expo scaffold; lint, full typechecks,
26 Node tests and seven native Router JavaScript tests pass on Node 24.22.1.
Owner-run iOS/Android Hermes exports passed, with files and source hashes verified
by the agent. The owner confirms requested iPhone checks; M0-03's local gate
passed. M0-04 generated types, lint, all workspace typechecks and 38 root tests
pass. Owner native tests (2/2) and source-matched packaging dry run pass,
completing M0-04's local gate. M0-05's local gate also passes: 27 Python tests,
10 structural offline cases, static/lock checks and real loopback smoke. The owner defers M0-06 at its Docker prerequisite and prioritizes UI-01 web
Discover, then mobile. Milestone M0 is incomplete.

### 2026-11-09 — UI-04 — owner correction and normal-branch recovery

**SDK follow-up:** owner confirms Google shared credentials; installed
@neon/auth 0.8.2 for web. Agent inspected the exact archive and added an isolated
Node spike using real vinext shims/SDK and mocked fetch. Three behavior checks
pass (session cookie forwarding, social sign-in response, sign-out clearing);
dependency check fails with the same five peer conflicts as installation.
Scoped SDK-only constraints and regenerated lockfile pass pnpm 10.34.2
`install --lockfile-only --offline --ignore-scripts --strict-peer-dependencies`
(13.9s; no peer warnings, four deprecation warnings). Installed graph still needs
the frozen install. Spike lint and formatting pass; docs diff check passes.
No app code, provider, env, global runtime or generated links were edited.
Next: frozen install, test:auth:sdk and existing auth/web-config regressions,
then implement the managed boundary and test built Workers/browser login.

**Subsequent owner result:** normal child dev-auth-working
br-noisy-poetry-zaka8dav, compute ep-muddy-lab-za9hvwfl, created 09:41:40Z.
Auth status confirms better_auth on neondb with distinct Auth/JWKS URLs.
Provisioning recovery is verified by owner output; docs/04 now records the
branching lesson without claiming the old HTTP 412 cause is established.
Agent SDK registry metadata lookup failed EACCES; docs/39 provides a read-only
owner command and Google configuration guidance. No app/env/remote/Git change
by the agent. Documentation diff check passes; no app tests rerun. Live login,
session persistence, protected API and managed SDK compatibility remain open.

Owner confirms setup/test data only, no users. CLI status and screenshots show
managed Better Auth configured on production br-sparkling-glitter-zazxlg5z,
database neondb, created 30 October; failed schema-only rehearsal is unconfigured.
This supersedes the historical live-use assumption below. docs/22 records the
decision; AGENTS and docs/39 now direct a normal full child dev-auth-working
from the configured source. Official Auth/schema-only branching documentation
and cached CLI 8.23.1 create options were checked. No resource, privilege, env,
application or Git metadata change ran. Child provisioning and managed login
remain pending. The old HTTP 412 cause is unknown; no verified fix is claimed.
Validation: documentation diff review; app tests not rerun for documentation only.

### 2026-11-05 — UI-04 — Neon tooling verification

**Scope:** resume the existing Neon setup request without modifying live data.
Read installed Neon, Auth and Postgres guidance; inspected Git status, project
configuration presence and CLI metadata. Existing owner changes were preserved.

**Actual checks (Node 24.22.1):** cached Neon CLI `--version` exits 0 with
8.23.1. Project Neon/Auth/Postgres skills exist. A sanitized configuration check
confirms the existing remote Neon MCP entry is scoped to the requested project;
no Neon MCP tools are callable in this session. Default profile inspection fails
with EPERM creating the absent user credential directory. Repeating the check
with a separate ignored workspace config directory exits 0 and reports an
unauthenticated DEFAULT profile; no inherited NEON_API_KEY is present.
`skills status` exits 1 because Neon cannot be reached. No credentials printed.

**Changes:** updated AGENTS.md checkpoint and docs/40 to distinguish installed
tooling from authenticated connectivity. Created only ignored local CLI config
state for the credential-free probe. No dependency installation, app changes,
Neon context/env pull, provisioning, migration, production side effect or Git
metadata write. No application tests rerun for this documentation-only change;
build and live-service acceptance are not claimed.

**Next:** owner completes browser CLI login and identifies the non-production
rehearsal branch. Inspect remote state and the exact managed Auth plan there
before integration testing; production remains subject to the release gate.

### 2026-11-05 — UI-04 — owner login confirmation

Owner output confirms Neon CLI Auth complete (profile DEFAULT), superseding
the earlier timeout. Owner reports rehearsal branch creation; no branch ID or
service output supplied yet. Agent branch inspection still exits 1 with EPERM
creating the inaccessible default credential directory; no bypass attempted.
Updated docs/39 to distinguish the existing self-hosted setup from the requested
managed Auth migration, and updated the checkpoint. No application/dependency,
provider, database or env changes. No app tests rerun for these documentation
edits; managed integration, build and live acceptance remain pending.

### 2026-11-08 — UI-04 — rehearsal schema collision

Owner CLI 8.23.1 output confirms schema-only development branch
`br-calm-firefly-zak4igb7`, compute `ep-rapid-field-zawohvny`, and unconfigured
Auth. The first creation attempt rejected a custom suspend interval; retry
without it succeeded. Auth provisioning then failed on an existing `neon_auth`
schema. No schema deletion or successful Auth provisioning is reported.
Owner project settings show AWS London, Free, PostgreSQL 18, no IP restrictions.

Agent checked installed CLI creation/enable flags and Neon's documented support
for selecting another Auth database in the same branch. Recovery: create empty
`polymatik_rehearsal` on the existing development branch and enable Auth there;
preserve the existing schema and production. This plan remains unexecuted.
Schema-only inheritance is a likely cause of the collision, not a verified root
cause. A fresh database rehearses integration, not production identity migration.

Agent shell now starts; credential-directory access still fails EPERM. Public
SDK metadata fetch with a writable local npm cache fails EACCES, so no dependency
was installed. Updated checkpoint and auth guide only. No application tests were
rerun for these documentation changes; no build or live service success claimed.

### 2026-11-08 — UI-04 — explicit database permission failure

Owner output confirms `polymatik_rehearsal` creation on the development branch,
owned by `neondb_owner`. Auth enable then fails: permission denied for database.
The chained status command did not run. Installed CLI inspection confirms the
explicit database flag is forwarded to the API. No exact failing role or grant
is established. Next is read-only ownership/privilege inventory, not another
resource or a destructive schema reset. Updated checkpoint and guide; no app
code, dependency, grant or database change by the agent and no new app test claim.

### 2026-11-08 — UI-04 — approved development CREATE test

Owner read-only SQL results show `neondb_owner` owns `polymatik_rehearsal` with
CONNECT/CREATE; `neon_auth` and `neon_service` can CONNECT but cannot CREATE.
The owner explicitly approved a controlled CREATE grant to `neon_auth` on this
development database only, one Auth enable retry, and revocation on failure.
The failing service role remains unverified; this is a candidate fix, not a
verified Neon provisioning requirement or production migration recommendation.

Prepared guarded SQL and exact branch/database CLI commands in docs/39. The SQL
requires the expected database and owner role before granting; the verification
SELECT is last so the SQL Editor shows its result. Updated checkpoint. Agent
directory access retest still exits 1 with Access denied; no grant, remote retry
or rollback executed by the agent. No app code/tests changed. Architecture
documentation is deferred until the fix and integration are verified, per owner.

### 2026-11-08 — UI-04 — CREATE hypothesis not validated

Owner verified connected database `polymatik_rehearsal`, role `neondb_owner`, and
`neon_auth` CREATE=true after the approved grant. One explicitly scoped Auth
enable retry still returned permission denied for that database. Status did not
run because the command chain stopped. This does not identify the failing role
or establish a Neon service defect. Approved rollback is pending owner execution
and verification of CREATE=false. No further privilege/resource experimentation
is planned without new evidence. Updated checkpoint and guide; no application
change, remote action by the agent, test/build pass or architecture fix claimed.

### 2026-11-09 — UI-04 — rollback confirmed; provisioning diagnosis held

Owner reports `has_database_privilege('neon_auth', 'polymatik_rehearsal',
'CREATE') = false` after revocation. Explicit rehearsal-branch CLI status says
Auth is not configured. This confirms the tested privilege is restored to its
baseline; it does not establish absence of partial provisioning objects.

Agent rechecked CLI 8.23.1 source: enable passes the selected database to Neon's
API. Current Neon API documentation supports a non-default Auth database. No
documented fix identifying the failing role was found. Agent read-only Auth
status still fails locally with EPERM on the credential directory; no remote
request succeeds. The CLI log command advertises regions excluding AWS London,
so it is not offered as a verified route to these provisioning logs.

Updated checkpoint and docs/39, replacing obsolete executable grant/retry steps
with the completed experiment and a prepared provider diagnostic report. Owner
asks to hold implementation until correctly resolved. No provider mutation,
application change or new build/service acceptance. Architecture resolution
remains pending; no speculative grant is promoted to an architecture requirement.

Validation: `git diff --check -- AGENTS.md docs/39_WEB_AUTH_AND_PROFILE.md
docs/24_IMPLEMENTATION_LOG.md` exits 0 (line-ending warnings only). No application
tests were rerun for this documentation-only update.

### 2026-11-09 — UI-04 — authorized repair plan, inventory prepared

Owner authorizes inspection, a controlled diagnostic attempt and an evidence-led
repair. Added scripts/diagnostics/neon-auth-rehearsal.sql and an exact CLI command
in docs/39. The script uses READ ONLY, timeouts and an expected database/role guard;
it collects role memberships, database/schema ACLs and Auth object metadata only.
No data rows, passwords or routine definitions are read. Branch identity is
selected by the CLI, not inferred from the SQL database guard.

Agent verified `neon psql --help` against cached CLI 8.23.1 and reviewed its
passthrough implementation. `git diff --check` passed for the SQL/guide changes.
SQL has not been executed against PostgreSQL; authenticated owner execution is
pending. No schema or privilege change, dependency install or application test
pass is claimed. Next: interpret the inventory before preparing a traced retry.

### 2026-11-09 — UI-04 — inventory passed; scoped trace prepared

Owner ran the catalog SQL through Neon 8.23.1 embedded psql on PostgreSQL 18.6.
Report timestamp 08:53:07.819162Z: expected database/owner, read_only=on, only
public schema, no Auth relations/routines. Owner has CONNECT/CREATE. neon_auth
and neon_service have CONNECT but no CREATE; memberships granted to owner have
ADMIN but neither INHERIT nor SET. No failing service identity is established.

Prepared opt-in fetch tracing for the existing CLI. It permits one correctly
scoped enable POST, prevents console mutations outside that target and repeats,
and logs only timing/status/request ID. No token/body/cookie logging. Four
mocked transport tests pass (295 ms total); scoped ESLint exits 0. CLI enable
help with the preload exits 0. Prettier formatted the two new JavaScript files.
No provider request or SQL grant ran. docs/39 provides owner commands for the
authorized controlled attempt and a separate post-attempt status check.

### 2026-11-09 — UI-04 — provider request captured; Auth remains unconfigured

Owner ran the scoped trace. At 09:03:44.805Z, one observed enable request returned
HTTP 412 after 3774 ms, request ID b3ce513d-bb0e-415f-b98a-f55b8325e37b, with
permission denied for polymatik_rehearsal. Separate status reports unconfigured.
No new SQL grants were applied. The pre-attempt catalog inventory is not proof
that the failed attempt left no objects; no post-attempt SQL inventory claimed.

Updated checkpoint and report with the exact request; marked enable instructions
completed to prevent repeated attempts. Reviewed Neon create-auth API and role
docs: no exact SQL actor is exposed by this response; internal neon_service is
provider-managed and not intended for customer modification. Next is provider
diagnosis of this request, not inferred role escalation. No app/source changes
or new service/build acceptance. Documentation diff check only; prior helper
tests remain the last code verification.

## Ticket ledger

| Ticket | Status | Commit/PR | Actual tests and results | ADR | Notes |
|---|---|---|---|---|---|
| UI-04 | Profile + Better Auth/Google boundary implemented; standard local Worker gate passed, live acceptance pending | a1fbe05 plus working tree; not committed/pushed | Owner: web config 4/4, auth 13/13, full web build, standard Wrangler API 4/4 + web 13/13 and API packaging dry run pass. Agent: managed runtime 17/17 plus scoped contracts/lint/types | Owner Better Auth/Google choice and reconfirmed Cloudflare/Neon path; docs/22 and docs/39 | Neon schema/resources, Google callback, persisted sessions and rendered Profile/browser/accessibility remain open; unconfigured-account checks do not prove configured PostgreSQL auth; mobile parked |
| UI-03 | Web catalog/details, return context and upstream body budgets implemented; rendered UI gate pending | a1fbe05 plus working tree | Direct managed runtime API 3/3 and web 11/11, no skips; 25 web units, three config contracts, lint/types and preceding source-matched build pass. Supplemental gzip budgets pass | Owner web/backend-first instruction; docs/38 | Browser acceptance, default Wrangler rerun, local compression limitation and prior mobile toolchain issue remain open; DB/auth gate incomplete; mobile parked |
| M0-01 | Local gate passed; CI configured | No commit/remote | Clean Node 24.0.0 install/checks; 10 TS / 2 Python tests | ADR-001 proposed | Exact patch and remote CI unverified |
| M0-02 | Local development gate passed | No commit/remote | Main checks, 16 tests, 7 dev-Worker and 7 built-Worker contracts; dry run; owner counter interaction | ADR-002 proposed for deployment | Broader browser/staging/production proof outstanding |
| M0-03 | Local gate passed | No commit/remote | Node 24.22.1: lint/full typechecks, 26 Node tests, 7 Router tests; owner iOS/Android Hermes exports, agent artifact inspection | ADR-001/012 proposed | Owner confirms requested iPhone checks; Android runtime/VoiceOver unverified |
| M0-04 | Local development gate passed | No commit/remote | Generation, lint, full typechecks, 38 root tests; owner 2 native tests and packaging dry-run; source/artifact correspondence verified | ADR-003 proposed for cross-boundary integration | No real OIDC or production deployment |
| M0-05 | Local development gate passed | No commit/remote | 27 Python tests, 10 structural eval cases, Ruff/format, lock and root lint, real loopback 200/401 | ADR-003/007 proposed for real integration | Live tracing/model, OIDC and DB not configured |
| M0-06 | Deferred by owner; engine check is return checkpoint | No commit/remote | CLI installed; agent context/config access unavailable | ADR-004/006 | UI-first reprioritization in docs/22; no data/container changes |
| UI-01 | Web preview implemented; owner save/reload confirmed; visual gate pending | No commit/remote | 8 discovery contracts, root/web types, 9 dev HTTP contracts; owner navigation/theme/save-reload confirmation | Owner UI-first decision in docs/22 | Responsive/keyboard and rendered screenshot/screen-reader evidence remain open; docs/36 |
| UI-02 | SDK 58 exports and basic iPhone interaction confirmed | No commit; .git read-only in agent session | Agent SDK 58 native tests 15/15; owner terminal regression 1/1, iOS/Android Hermes export and basic iPhone checks pass | Owner continuation in docs/22 | Visual/accessibility and Android runtime evidence remain open; docs/37 |
| M1–M6 | Planned, not started | — | — | — | See backlog |

## Append a work entry after each session

### 2026-10-30 — Neon managed-service setup blocked before production changes

Owner requests Neon Postgres plus Managed Better Auth on organization
`org-polished-tree-06389523`, project `gentle-shadow-65971019`, branch
`production`, and confirms that target serves a live app or holds existing user
data. No init/deploy, credential pull, remote schema/provider change or
end-to-end production mutation ran. The required production preflight remains
BLOCKED: independent branch/service metadata, exact plan/artifact, migration and
identity/session compatibility, isolated rehearsal, rollback and delivery proof
are missing. Current app auth remains self-hosted Better Auth via Hyperdrive.
Requested managed-auth direction and alternatives are recorded in docs/22.

The regular shell executor fails before launching commands (setup refresh
error), including the requested global CLI installation. Using the permitted
npx fallback with a workspace-local npm cache, `neon@latest --version` first
times out, then exits 1 with registry-fetch EACCES. No sign-in browser opened;
no Neon skills were found at the inspected user/project skill roots.

Initial `npm run build` fails because the root has no build script. Added
`build: pnpm build:web && pnpm build:api:check` to package.json, preserving the
pinned workspace toolchain and non-deploying API packaging. Six existing
foundation tests pass, no skips. The new build reaches all five web stages and
reports Build complete; API packaging then reports exit status 1 because esbuild
cannot read an ancestor directory / resolve worker.ts under the sandbox ACL.
Wrangler also reports an external log-path EPERM. No overall build pass is
claimed. The launcher deadline elapsed and termination attempts were denied;
the owned build subsequently closed after emitting the API failure. No owned
build process remains attached. No service wiring or live acceptance is claimed.

Raw outputs: ignored `.cache/verification/neon-setup/{cli-download,foundation,build}.txt`.
Next: establish CLI access in the owner terminal and identify an authorized
non-production rehearsal branch before applying a reviewed service plan to the
existing-data production branch. Existing owner files remain untouched; no Git
metadata, lockfile or credentials were changed.

### 2026-10-27 — Owner standard Worker runtime and API packaging pass

Owner-provided terminal output confirms the complete chained run on the isolated
Node 24.22.1 / pnpm 10.34.2 path: `test:api:runtime` **4/4**, `test:web` **13/13**,
zero failures/skips, and `build:api:check` exits normally after `--dry-run`.
Wrangler 4.152.0 harness startup takes 5,309 ms for the API suite and 3,195/3,947 ms
for the two web-suite Workers. The six API cases take 8–112 ms; first SSR takes
367 ms, repeated SSR 78 ms. Original request budgets and assertions remain.
The prior timeout does not reproduce; its exact cause remains unproven.

API packaging reports 2,084.50 KiB / gzip 368.84 KiB and only the local
`ALLOWED_ORIGINS` binding. Nothing was deployed. Evidence is the owner's pasted
command output in this conversation; these are not agent-executed results.
This supersedes the earlier pending standard-runtime gate. Existing agent-run
logs remain under ignored `.cache/verification/auth-profile/`.

Updated AGENTS checkpoint, backlog and auth guide only. No application or
dependency change, reinstall, migration, provider configuration or Git mutation.
Live Neon persistence/Google callback, revocation/two-user isolation and rendered
Profile/accessibility checks remain open. Next is UI-04's development database
schema and provider setup, preserving the web/backend-first priority.

### 2026-10-27 — Diagnose standard API timeout and modernize test startup

Owner standard Wrangler API run passes **3/4**; the six-case health/identity test
times out, and chained web/packaging checks never execute. Existing output cannot
identify the failing case or headers/body phase. Sanitized inspection of that
run's Worker logs finds a health-handler duration of 3 ms; this does not prove
the cause of the end-to-end timeout or identify its case.

Replaced deprecated `unstable_dev()` with the already-installed Wrangler 4.152.0
`createTestHarness()` for both default runtime suites. Its source explicitly
awaits proxy readiness and runtime reload before completing startup. Tests still
use actual loopback HTTP, source/generated Wrangler configurations, ephemeral
ports and owned teardown. Shared startup code closes on failure and stops once.
Added case-index/path/status and response-header/JSON-body timing diagnostics.
All existing request/startup budgets, assertions, modes and failure conditions
remain; no warm-up, retry or new skip. No application behavior/dependency change.

Node 24.22.1: **8/8** harness/config tests pass, including deferred startup,
startup failure cleanup, unsafe URL rejection, idempotent teardown, original
error propagation and no retry on header/body failure. **17/17** explicit
managed-runtime contracts pass, no skips; API cases measure 8–212 ms with the
unchanged 10-second deadline. Full lint and root contract TypeScript checks
pass. Raw output: `.cache/verification/auth-profile/worker-harness-{units,managed,lint,types}.txt`.
Native Wrangler inline smoke fails at esbuild's ancestor-directory permission
restriction; `native-harness-smoke.txt`. No native success is claimed. Owner
rerun is required to establish whether the new launcher resolves this timeout.
Instructions: docs/39; [official API](https://developers.cloudflare.com/workers/wrangler/api/#createtestharness).
Rollback the test helper, launcher imports, new unit registration and docs
together. No DB/provider/deployment/Git metadata action; live auth remains open.

### 2026-10-27 — UI-04 owner repair/build and source-matched Worker checks pass

**Owner reports:** web-scoped frozen offline force install completes in 1m43.5s,
471 packages added/reused and zero downloads. Web configuration regression passes
**4/4**, including matching web React DOM/RSC identity; auth suite passes **13/13**.
The expected invalid-name/origin test diagnostics do not indicate test failure.
All five web build stages complete, route output includes `/profile` and
`/api/auth/:all+`, and the normal shell prompt returns. Sourcemap, ineffective
dynamic import and plugin timing warnings remain visible; no clean-warning claim.
This resolves the real dependency-link/build blocker; no additional install.

**Agent verifies:** both renderers resolve and share web React 19.3.1. The
current Discover/Profile/auth-client/auth-proxy source contents match the built
server/SSR source maps, with no inspected-source mismatches. SHA-256 hashes of
those four sources, server/SSR entries, generated Wrangler config and client
manifest are captured in ignored
`.cache/verification/auth-profile/web-artifact-binding.json`. This is local
artifact binding, not a production release audit or complete sourcemap validation.

Added actual Worker contracts for unavailable account routes denying forged
cookies and the built web proxy rejecting a foreign-origin mutation. The API
configuration intentionally has no auth secrets or Hyperdrive binding. Using
explicit `POLYMATIK_RUNTIME=miniflare` on Node 24.22.1, the final serial run passes
**17/17** (4 API + 13 web), no skips. This includes Profile SSR, safe account
failure, catalog/details, initial HTML/client bootstrap, SSE cancellation and
backend recovery. Output: `.cache/verification/auth-profile/worker-runtime-final.txt`.
The preceding web 12/12 and API 3/3 runs are superseded by this expanded run.

**Limits/next:** default Wrangler runtime/packaging still need the owner's
normal-terminal checks because of the agent sandbox ancestor-access limit.
The direct API test helper emits browser-externalization warnings for the unused
pg/auth branch. Public and unconfigured-account checks do not validate that
branch, and must not be treated as configured PostgreSQL auth/runtime evidence.
Neon schema/resources, Google token exchange/callback, real persistence,
revocation/isolation on Neon and rendered Profile/browser/accessibility remain
open. No browser automation is available in this session; no screenshot is
claimed. No app behavior, provider state, DB migration, deployment or Git
metadata changed in this follow-up. Mobile remains parked. Continue UI-04's
default Worker and browser checks, then the reviewed Neon/Google setup in docs/39.

### 2026-10-27 — UI-04 diagnose missing React peers and validate scoped repair

Owner's pinned frozen install exits 0 / "Already up to date", but web-config
remains 3 pass / 1 fail. Earlier advice to repeat a normal install was inadequate.
Read-only inspection finds **no private `react` peer link** next to installed
`react-dom@19.3.1_react@19.3.1/node_modules/react-dom`; Node consequently resolves
the private hoist's mobile React 19.3.0. Web RSC resolves the same wrong fallback.
Web/mobile pins and both lock snapshots are individually correct; no version
alignment or Cloudflare architecture change is required.

Validated the repair mechanism in a disposable two-app workspace on Node
24.22.1 / pnpm 10.34.2 using five cached packages and a separate workspace-local
store. Fresh install gives matching web React/renderer 19.3.1 and mobile 19.3.0.
Deleting only the fixture's peer link reproduces the 19.3.0 fallback. An ordinary
offline frozen install leaves it broken. `--filter 'web...' install --force
--offline --frozen-lockfile --ignore-scripts` regenerates the peer link, restores
web 19.3.1, retains mobile 19.3.0 and leaves the fixture lock SHA-256 unchanged.
Raw output: `.cache/verification/auth-profile/react-peer-repair-spike.txt`.
The fixture's first external-store attempt was denied at project registration;
the successful test copied only five cached package indexes/content into a local
store and changed neither the user store nor real-project dependency links.

Expanded the installed-graph regression to check both React DOM and RSC versions
and shared React identity. Real-project result remains **3/4**, with the precise
failure retained in `web-peer-links-red.txt`. Updated docs/39 with a one-time
scoped repair and removed the ineffective normal-install recommendation. The
repair is intentionally offline to avoid pnpm 10 force downloading optional
foreign-platform binaries. A missing cache/permission error needs diagnosis,
not repeated force commands. No real-project repair/build success claimed.
The owner's normal terminal is required because the agent cannot write the
external pnpm store. No app feature, version, database, deployment or Git metadata mutation
was made by this follow-up. Next: owner scoped repair, web-config, auth tests
and web build; then resume Profile/runtime and Neon configuration acceptance.

### 2026-10-27 — UI-04 Profile/auth and Cloudflare/Neon alignment

**Scope:** owner requests Profile/auth, selects Better Auth then Google first,
and reconfirms the architecture guide. Implement the web Profile route, account
states, validated name changes, sign-out and existing appearance controls. Keep
device Library saves explicitly unsynced and visible after sign-out. The bounded
same-origin web proxy and API repeat method/origin/body checks, strip unrelated
credentials and leave framework CSRF/state/PKCE checks enabled. `/v1/me` accepts
only server-verified sessions; explicit invalid bearer input cannot fall back to
a cookie. Shared validation, transport bounds and route contracts avoid drift.

**Architecture/config:** API uses request-scoped pg through `HYPERDRIVE`, targeting
Neon PostgreSQL; no application `DATABASE_URL` fallback or Docker prerequisite.
Neon pgvector remains the planned semantic index; this auth ticket has no vector
operation. Prepare ignored local config plus safe examples and docs/39 commands.
Auth requires uncached Hyperdrive queries, database rate-limit storage and no
session cookie-data cache. Automatic auth invocation URL logging/traces are off.
No account, resource, remote migration or deployment was created. API source is
strictly checked; conflicting third-party Node/Worker/Bun declarations are
excluded with `skipLibCheck`, documented in docs/39. Root checking stays strict.
Pinned Better Auth 1.7.14 and pg 8.16.3 are MIT; no online advisory scan claimed.

**Agent checks:** Node 24.22.1, pinned pnpm 10.34.2. Captured raw output stays in
ignored `.cache/verification/auth-profile/`, not committed evidence documents.

| Check | Actual result |
|---|---|
| Auth policy/request/proxy/framework + API/catalog/Discover contracts | **39/39 pass**, no skips; `contracts.txt` |
| Four Better Auth framework tests | Real SDK with test-only memory adapter: two-user sessions, forged cookie denial, logout revocation, bounded profile update, origin rejection, Google authorization state/PKCE and unsolicited callback denial before network |
| `pnpm lint` | Pass; `lint.txt` |
| `pnpm typecheck` | Root and all six workspace source checks pass; `typecheck.txt` |
| Generated API runtime types | Regenerated with Wrangler for `nodejs_compat`; CLI exit 0, an external log-file permission diagnostic was emitted; no binding invented |
| `pnpm build:web` | **Fail:** matching 19.3.1 web manifest/lock pins resolve React 19.3.0 inside installed React DOM; `build-web.txt` |
| Web renderer-resolution regression | **Fail as expected on damaged links**, remaining three web-config checks pass; gate retained |
| Frozen offline install | Stops at pnpm's generated-module reinstall confirmation in a noninteractive shell; no force/purge/relink workaround run; `frozen-install.txt` |
| `pnpm build:api:check` | **Blocked:** Wrangler/esbuild cannot read an ancestor directory in the sandbox; no package/deployment success claimed; `build-api.txt` |
| Git ignore verification | `.dev.vars` and `wrangler.auth.local.jsonc` ignored; safe examples remain eligible for version control |

**Open gate:** restore frozen dependencies from the owner's normal terminal,
then rebuild and run the new Profile runtime assertion. Prepare and review the
development Neon auth schema, configure Google locally, and verify actual
callback/persistence/revocation/isolation. Browser screenshots, keyboard,
responsive themes and live Hyperdrive behavior are unverified. Mobile work and
the earlier dependency-link issue remain parked. No AI behavior changed, so AI
evaluation delta is N/A. Latency/cost and cross-Worker rate-limit IP attribution
are not benchmarked. Roll back auth routes/UI/config/manifests/lock together;
preserve real user data. Git metadata is read-only, so no commit or push occurred.

### 2026-10-26 — UI-03 complete runtime assertions in constrained local environments

Base `a1fbe05` plus preserved web/navigation/budget work; Node 24.22.1 / pnpm 10.34.2.
Added explicit `POLYMATIK_RUNTIME=miniflare` startup for the existing API/web
contracts using installed workerd, compatibility settings, built web modules/assets
and locally bundled API source. Default Wrangler startup is retained. Invalid
modes and remote/credentialed backend origins fail; existing-preview and managed
modes cannot be combined. Workers stop in teardown, including partial startup.
No assertions, deadlines or failure paths were removed; no automatic fallback.

Configuration tests first failed for the missing helper, then passed 3/3.
Direct mode runs the unmodified assertion bodies: API 3/3, web 11/11, no skips;
actual API shutdown now passes here. Lint and all workspace types exit 0. Reused
the same web startup helper in the supplemental probe; its distinct external-URL
mode retains its explicit managed-API skip and separately verifies API outage.
Output: ignored `.cache/verification/runtime-harness/`. App source/build unchanged
this slice; the preceding bounded-response build is used. No app performance,
browser/hydration, packaging or production readiness claim follows from the mode.

Changed runtime/config contracts, new `tests/helpers/local-workers.mjs`, existing
probe and runbooks. This uses the documented [Miniflare test API](https://developers.cloudflare.com/workers/testing/miniflare/get-started/).
No dependency, API contract, migration or AI/evaluation change. Revert startup
branches/helper/tests together to roll back. Browser acceptance, default Wrangler
rerun and prior mobile tooling issue remain open; no Git write/push or release.
Next: rendered UI-03 browser acceptance before advancing web/backend scope.

### 2026-10-26 — UI-03 bounded web upstream reads and loading diagnosis

Base `a1fbe05` plus preserved navigation changes; Node 24.22.1 / pnpm 10.34.2.
The server-only product API adapter now caps decoded JSON at 64 KiB, cancels
oversized/aborted bodies and preserves the existing five-second deadline and
recovery states. Shared native transport, API schema and dependencies unchanged.
Tests first accepted oversized valid JSON (red); 25 web unit/contracts now pass,
including exact-boundary, deceptive length header, cancellation and split UTF-8.
Lint, all workspace types and web build exit 0. Actual workerd accepts a gzip
API body decoded to 65,536 bytes and rejects 65,537; ten web contracts pass, one
managed-API test explicitly skipped, with separate API-stop recovery/404 passing.

Changed `apps/web/src/product-api.ts`, catalog contracts and maintained Worker
probe; added `tests/helpers/streaming-transport-probe.mjs`; updated runbooks.
The minimal probe isolates local gzip buffering without app code: identity
loading 72 ms (pass), gzip 1,539 ms with completion coalesced (fails, retained).
Raw HTTP also reproduced the delay. No app compression workaround or production
transport claim. Raw output: ignored `.cache/verification/streaming/`.
Bounded parsing follows [Workers streaming guidance](https://developers.cloudflare.com/workers/runtime-apis/streams/).
No migration, AI/ranking change or evaluation delta; latency beyond these local
fixtures unmeasured. Revert adapter/tests together for rollback. Browser/standard
owner gate and prior mobile toolchain issue remain open; Git remains read-only.
Next: finish UI-03 browser acceptance and standard Worker verification before
advancing the web/backend checkpoint. No push or production side effect occurred.

### 2026-10-26 — UI-03 preserve collection context through resource visits

Base `a1fbe05`; Node 24.22.1 / pnpm 10.34.2. Search and subject filters now
survive resource returns/reloads and remain separate across collection tabs.
Uses bounded, validated tab session storage rather than putting search terms
in resource URLs or persistent Library data. Blocked storage preserves browsing.
Changed the web shell, new collection-context helper, discovery contracts and
README/backlog/checkpoint. No dependencies, API, migrations or ranking changed.

Tests first failed for the missing helper, then `test:web:unit` equivalents
passed 21/21. `pnpm lint`, `pnpm typecheck` and `pnpm build:web` exit 0.
`node tests/helpers/web-worker-probe.mjs --web` exits 0: 10 web contracts pass,
one managed-API case explicitly skipped, with separate real API-stop recovery,
unknown-ID 404, catalog membership/empty and identity-loading checks passing.
Raw output is ignored `.cache/verification/collection-context/`; no new evidence
log collection. Browser round-trip acceptance requested, not yet confirmed.
Screenshots/hydration/accessibility, fresh owner standard gate and compressed
loading remain open. Existing root mobile-toolchain failure was not reinstalled
or hidden. AI eval delta N/A; no agent/retrieval/ranking change. Latency unmeasured.
Revert helper/shell/tests together to roll back; saves are unaffected. Git is
read-only here, so no commit/push occurred. Next: finish UI-03 rendered acceptance
and standard Worker gate before advancing the web/backend checkpoint.

### 2026-10-26 — Lean evidence and API-backed Discover

Owner authorized evidence consolidation and continued web/backend work. Archived
76 intermediate UI-03 files without deleting contents under ignored
`.cache/evidence-archive-2026-10-26/`, including a SHA-256 mapping. Replaced two
evidence indexes with short summaries; policy is `docs/evidence/README.md`.
Maintained reproduction moved to `tests/helpers/web-worker-probe.mjs`; routine
output now goes only to `.cache/verification/catalog/`. Other milestone/evaluation
and asset records are untouched. Earlier plain log references resolve in archive.

Discover now reads `/v1/resources` through the existing strict client. API order
and membership control displayed rows; loading, empty and unavailable differ.
Retry reloads the catalog; offline Library uses reviewed bundled metadata and
existing private browser saves. No silent static Discover fallback. Root page
is dynamic; shared bounded server-client configuration also serves details.
Changed web page/shell/loaders/selectors, scripts/tests/config and README/runbook.
No endpoint/schema, dependency/lockfile, provider, migration or mobile change.

Node 24.22.1 / pnpm 10.34.2: build, lint and full workspace typechecks exit 0;
14 focused catalog/detail/storage tests pass. Root suite: 63/64, exit 1 solely
on existing installed mobile supports-color mismatch; it remains enabled.
Supplemental actual workerd: 10 web contracts pass, one managed-API case explicitly
skipped; separate actual API-stop recovery/404 checks pass. Controlled API subset
and empty responses prove SSR membership/empty state. Earlier standard owner
11/11 is historical, not a result for this change. New standard rerun and rendered
browser/keyboard/visual checks remain next. Local compressed-loading limitation
is unchanged. No production or Web Vitals claim; AI eval delta N/A.

Rollback web catalog integration and its contracts together; no saved-data format
or migration changed. Git remains read-only in this session, so no commit/push.

### 2026-10-26 — UI-03 recovery screens retain the product shell

Inspected clean master at b823e72, README/source of truth, architecture, UX and
Living Atlas prompt/foundation. Continued the same smallest ticket: resource
loading/error/not-found/unavailable screens bypassed navigation and theme state.
Added ResourceStateView, reused DiscoverClient, kept safe Retry/return routes and
error reset, and removed false aria-current=page from collection destinations.
Added a parent resource layout/not-found boundary so early ID validation still
returns real 404 and gets the resource shell. No API/data contract changed.

Tests first: updated real HTTP assertions fail against the old artifact, then
reveal a separate 404 boundary escape; both pass on the final build. Evidence in
`evidence/ui-03-recovery/`: 14 scoped contracts, final build, root/web types and
lint; supplemental actual workerd 10 web contracts with one explicit managed-API
skip plus separately run outage/404 shell checks and 11 unchanged API cases.
The held-API identity-encoded loading diagnostic delivers guidance before release
and details afterward. Default local compressed delivery buffers until the API
deadline; this remains open. An explicit Suspense experiment did not resolve it
and was removed. A proposed Node SSR test cannot initialize due installed React
version mismatch; it was not adopted or counted as application evidence. No
dependency reinstall, package/link edit or timeout change was performed.

Changed web state/shell/styles/boundaries, HTTP contracts and continuity evidence.
No migration, provider, mobile, AI retrieval/ranking or production changes; AI eval
delta N/A. Rendered browser/accessibility and compressed-loading proof remain open;
no screenshots or latency/SLO claim. The previous owner standard 11/11 is historical
for the preceding commit, not this source. Next: fresh owner standard web run and
rendered recovery/Library/theme verification. Git mutations remain blocked by
read-only .git. Roll back this slice's source/styles/contracts together.

### 2026-10-26 — UI-03 milestone review for requested master push

Owner requests master push when the work is done. Agent read-only Git review
confirms master tracks origin/master at base 086de86, with the owner's Oreolion
remote. No ignored files are tracked; representative credentials, dependencies,
caches, local Worker variables and builds are ignored. A scoped credential-pattern
scan of the source/evidence paths finds no matching private keys, common provider
token forms or local proxy-secret fields. This is a limited scan, not a complete
security audit. No .gitignore change is required for the inspected files.

Fresh agent checks, pinned Node 24.22.1 / pnpm 10.34.2: root lint exit 0; all six
workspace typechecks exit 0; root tests exit 1 with 58/59 passing. The one failure
is the existing installed mobile supports-hyperlinks/supports-color API mismatch,
not a web HTTP failure. Logs: `evidence/ui-03/milestone-lint.txt`,
`milestone-types.txt`, `milestone-root-test.txt`. No repair/reinstall was started,
and the test remains enabled. Owner web 11/11 and API 3/3 results remain separate
owner-run evidence. Rendered UI acceptance and the unisolated disconnect log
remain open; the whole repository is not claimed green.

The session explicitly exposes .git read-only. No staging, commit, push, ownership
change or protection bypass was attempted. The milestone remains uncommitted in
this session; the owner must perform Git mutations from their normal terminal or
provide a session with Git write access. This is an environment permission limit,
not a new approval requirement or change in repository ownership.

### 2026-10-26 — UI-03 standard HTTP gate passes after host contention investigation

Owner identified the CPU/memory-heavy Node PID 19372 as an offline pnpm install
left running since 23 October. Agent verified PID, Node executable and start
date, stopped only that process (4.32 GB working set) and confirmed it exited.
No dependency reinstall, deletion, rebuild or further deadline change occurred.
The owner's unchanged standard `test:web` then passes 11/11, no skips, in
21,777.8221 ms; first SSR 9,248 ms, repeat 103 ms. Before stopping it, the owner
reported 7/11 passing with four early timeouts in 130,887.5882 ms. This strongly
supports resource contention without claiming a fully isolated performance root
cause. Earlier owner API runtime result remains 3/3.

Evidence: `evidence/ui-03/owner-four-timeouts.md` and
`evidence/ui-03/owner-web-runtime-pass.md`. The network-disconnect error remains
visible near the intentional disconnect test; no logger or assertion was
disabled and no clean-log claim is made. The standard HTTP rerun is complete.
Next: rendered web resource-detail acceptance, including save/reload/Library,
return links, source attribution, themes and keyboard/narrow/wide layout checks.
Mobile work stays parked. No production, Git, dependency or AI behavior change.

### 2026-10-26 — UI-03 first SSR deadline and diagnostics

Owner's standard rerun passes resource details and all other feature cases:
10/11 pass, with the first SSR case timing out. Recorded one reported run in
`evidence/ui-03/owner-ssr-timeout.md`. Its two SSR requests shared the normal
10-second request deadline; no per-request phase timing identified which stage
was slow. The total reported case duration is not an SSR latency measurement.

Test-only adjustment: first SSR has a bounded 30-second local startup allowance;
repeat SSR and other normal requests keep 10 seconds. Success logs both elapsed
times; failure identifies header/body stage and elapsed time. All request-marker,
client-boundary and cross-request isolation assertions remain. No retries,
standard-suite warm-up, application code, dependency, lockfile or build changes.
This is not a production latency/SLO improvement claim.

Controlled reproduction in actual workerd: hold only the first SSR response for
11 seconds. Original test times out at 10,027 ms; updated test passes at 11,603 ms,
with repeat SSR 80 ms under its existing 10-second limit. Logs:
`ssr-cold-delay-red.txt` and `ssr-cold-delay-green.txt`. This reproduces the
deadline boundary and does not prove the cause of the owner's original delay.
Retained procedure: `ssr-startup-probe.mjs --web --cold-delay`.

Also ran the direct built-Worker suite without diagnostic warm-up requests:
10 HTTP contracts pass, one managed-API case is skipped in external-target mode,
and separate real API-stop recovery/404 checks pass. Evidence:
`ssr-startup-full-runtime.txt`; reproduce with
`node docs/evidence/ui-03/ssr-startup-probe.mjs --web --no-warmup`.
Root typecheck and focused JavaScript/probe lint pass. No unrelated full suite or
mobile rebuild was repeated. The known earlier mobile-link failure remains open.

Owner's `Network connection lost` log is retained; the exact emitting operation
is unconfirmed and no logger was suppressed. Intentional disconnect/outage
contracts pass. Mouse-reporting terminal fragments were treated as console
input/output observations. A fresh owner standard web result and rendered UI
review remain pending. No Git write, production action or AI behavior change.

### 2026-10-26 — UI-03 runtime integration correction

Continuing the same web/backend ticket; mobile stays parked. The owner reports
3/3 standard API Worker tests and 10/11 built-web tests passing, with the detail
page's unavailable state failing its success assertion. Recorded as owner
evidence in `evidence/ui-03/owner-runtime-before-redirect-fix.md`.

Agent direct workerd probing found the API's compatibility date beyond the
installed runtime's maximum. Corrected 2026-10-23 to 2026-10-19, regenerated
Worker types through the pinned Wrangler, and passed API typechecking. The
unsupported date fails before the change; 11 API runtime HTTP cases pass after.
The decision, alternatives and rollback are recorded in docs/22. No dependency
install or version change was needed.

The built web then reproduced the detail failure: Workers does not implement
the shared client's `redirect: 'error'`. Switched to supported manual redirects
and explicit rejection of every 3xx/opaque redirect before parsing. Retained
credentials omission, bounded requests, cancellation and strict response checks.
New redirect regression fails before and passes after. 27 focused API/client/
detail/Library contracts pass, including generated OpenAPI drift checking.
The web rebuild and root typecheck pass; JavaScript lint and source formatting
pass. Follow-up typecheck evidence covers the normalized web HTTP assertions.

Agent direct Miniflare/workerd execution of that built web artifact passes 10
HTTP contracts, including all four resource pages, source/return links and the
entire browser bootstrap module graph. Its managed-API outage test is explicitly
skipped under external-target mode; equivalent API shutdown recovery and 404
checks were separately executed and pass. Corrected supplemental setup to use
generated asset-first routing; the initial chunk 404 came from its forced
worker-first setting, not an app asset regression. React publisher text includes
separator comments; HTTP tests now inspect SSR text without script/style data,
so the publisher assertion remains meaningful. No screenshot or actual browser
interaction is claimed by those HTTP checks.

Evidence: `evidence/ui-03/miniflare-probe*.txt/json`,
`web-direct-runtime.txt`, `redirect-red.txt`,
`feature-tests-after-runtime-fix.txt`, `api-worker-types.txt`,
`api-types-after-date-fix.txt`, `web-build-after-redirect-fix.txt` and final type/
lint logs. The retained supplemental probe documents its separate bundling and
asset setup. Agent standard Wrangler startup remains blocked by ancestor-directory
permissions; owner was asked to rerun only `test:web` against the rebuilt output.

No schema/DB/private Library write, model/provider, production action, dependency
install, Git commit or push occurred. AI evaluation delta N/A: no orchestration,
retrieval, prompt or ranking changes. The known mobile terminal-link failure in
the earlier root run remains open. Next: fresh standard web result and rendered
resource Save/Reload/Library/Original/theme checks, then resume database/user
isolation prerequisites before any mobile feature work.

### 2026-10-25 — UI-03 web resource details and public catalog API

Owner requested a meaningful web/backend checkpoint before more mobile work.
Inspected README, source-of-truth/design documents, existing API/client, preview
catalog, Library state, runtime tests and Git status. The initial checkout was
clean on master tracking origin/master; historical "No commit/remote" rows above
describe their original sessions. This session cannot write .git.

Added public GET catalog/detail endpoints, versioned OpenAPI and genuinely
regenerated shared types, strict client response/identity validation and bounded
server-side detail loading. The web detail page includes original source links,
publisher/subject/format/note, existing local Save/Retry behavior and internal
return navigation. Loading/error/not-found views avoid private error details.
A finite-catalog layout guard returns 404 before the loading boundary, including
when the API is offline. Cards now link to details and retain Open Original.
README now covers setup, pinned tools, scripts, architecture, configuration,
privacy, verification and contribution. The scripts guide uses the current pin.

Tests first failed on missing routes/client methods, then passed after the
implementation. Agent-run Node 24.22.1 / pnpm 10.34.2 evidence is in
`evidence/ui-03/`: 26 focused API/client/detail/Library contracts pass, including
real loopback HTTP and disconnected requests. Full workspace typecheck, root
lint and generated-contract verification passed. The root suite passed 56/57;
the one failure is the existing mobile terminal dependency link, not repaired
or disabled in this web ticket. Final web-only typecheck also passed. A targeted
ESLint attempt against TS directories reported they are outside its configured
JavaScript file set; TypeScript checking covers those sources. The subsequent
JavaScript-only lint result is recorded separately. Web build passed before the
final route guard; final build evidence is recorded separately.

Agent dev HTTP confirms unknown resource 404 and a valid resource's honest
unavailable state while the API is absent. The actual API Worker runtime attempt
failed before tests could execute because esbuild cannot read an ancestor
directory under this sandbox. This is not a runtime pass. The web runtime harness
now starts both local Workers with ephemeral ports and cleans both up; its
ready-state, outage and browser interaction gates remain pending. Owner was asked
to start the API in the normal terminal. Browser automation was unavailable due
to its profile-registration permissions; no screenshots or visual/a11y pass are
claimed. Do not infer this ticket's pass from earlier Discover browser checks.

Security/privacy: reviewed fixed public HTTPS metadata only; no client-selected
upstream or external return redirect; strict ID/query/method/CORS handling;
sanitized correlation logs; no account/private Library endpoint or data write.
Local `.dev.vars` is ignored; its safe example is tracked. Production should use
an explicitly reviewed Worker service binding rather than assuming the local
HTTP setup is deployment configuration. No dependency install, model/provider,
database migration, Git mutation or deployment ran. AI evaluation delta is N/A:
no prompt/retrieval/ranking change. Cost/latency were not benchmarked.

Alternative: retain static-only details, rejected for this checkpoint because the
owner requested backend integration. No generic catalog infrastructure or paid
provider was added. Rollback UI routes, endpoints, OpenAPI/generated client and
tests together; there is no migration or private data to reverse.

Next: verify built web/API Workers and rendered detail Save/Reload/Back/Original
in both appearances. Then return to the M0-06 database prerequisite and identity
decision before claiming the authenticated private-alpha loop. Mobile stays parked.

### 2026-10-25 — Pre-first-commit Git hygiene

Owner's local branch is master with staged files but no commits, so push has no
source ref to send. Origin now points to Oreolion/Polymatik-AI. Windows ownership
has been corrected by the owner; the agent session still restricts .git writes.

Audited all 492 staged files (4,588,309 bytes) using staged blobs, not only the
working tree. No file over 2 MiB and no staged path matching the updated ignore
rules were found. Three credential-pattern matches were reviewed: two generated
URLPatternResult password type declarations and an intentionally fake test URL.
No actual credential was found in those matches; this pattern scan is not an
absolute guarantee against every possible secret. Safe .env.example credential
fields are empty. Curated test evidence, lockfiles and generated contract types
remain intentional source-controlled inputs.

Expanded .gitignore for Cloudflare local secrets, mobile signing/release files,
local databases, Python/coverage artifacts, Playwright output and editor temp
files. Expanded the existing Git ignore contract: red before the rules, green
afterward, covering 39 excluded and 9 retained fixtures. Audit summary is
`evidence/m0-01/gitignore-audit-2026-10-25.json`. No existing staged file needs
removal under the updated rules. The owner must stage these latest edits before
creating the first commit, then push with upstream. No dependency install,
commit, push or production deployment was performed by the agent.

### 2026-10-25 — SDK 58 owner verification and web retry follow-up

Owner's normal offline frozen pnpm 10.34.2 install completed in 9m 15.9s.
The chained terminal regression passed and both SDK 58 Hermes exports completed.
Owner then confirmed the requested basic iPhone startup/navigation/Library/theme
checks. See docs/37 for exact exported bundle names and limits of this evidence.
Earlier agent checks (lint, workspace types, root tests, API generation and
15 native tests) are retained in evidence/ui-02/reinstalled-checks.json. No
further dependency install is authorized by necessity; preserve this working
installation. Backend M0-06 remains deferred.

Next client slice is UI-01 verification. Code review found that Retry recomputed
a toggle: another tab completing the same save/remove action could cause Retry
to reverse it. Preserve the original action, merge other IDs from current
storage, and acknowledge success only after writing. Add deterministic failure
and retry tests. Browser validation and current check results follow below.
No API/schema/dependency/provider change or deployment. Rollback this web-only
helper/component/test change together; existing saved-data format is unchanged.

Actual follow-up: all eight discovery/shared-preview contracts pass on Node
24.22.1 (`evidence/ui-01/save-intent-tests.txt`). Root lint/format passes via pnpm
10.34.2; root and web TypeScript checks exit zero. The initial new test failed
because the new intent helper was not exported yet; this is an implementation
baseline, not a rendered reproduction. Component wiring retains the requested
action on failure and Retry; cross-tab refresh no longer clears its error UI.
No installer, package manifest or lockfile was changed this turn.

Browser execution remains blocked: the in-app execution tool is absent; the
cached Playwright CLI cannot write browser registration state (EPERM). Moving
its temporary daemon directory into the workspace did not resolve browser state
access. No permissions were weakened, and no visual/UI automation pass is
claimed. Owner subsequently confirms that a web save remains in Library after
reload (25 October 2026). This establishes basic persistence in the owner's
browser, not failure-path or visual accessibility coverage.
The requested Git milestone commit/push remains blocked by this session's
read-only .git permission; repository status still lists maintained files as
untracked. No commit or remote push was made.

### 2026-10-25 — Web keyboard semantics and current HTTP verification

Applied the Web Interface Guidelines skill to the existing web client. Source:
https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md.
The skip-link destination lacked explicit focusability, and collection search
lacked form name/autocomplete metadata. Added a negative tab index to the main
region (without inserting it into the normal Tab order), plus `name="query"`
and autocomplete off on search. No data format, dependency or runtime changes.

The maintained HTTP contract failed on the missing focusable destination before
the fix, then passed afterward. Actual Node 24.22.1 development-server results:
all 9 HTTP contracts pass, including hydration dependencies, routing, request
validation, auth denial, incremental SSE/disconnect and assets/bindings. Root
and web TypeScript checks exit zero; targeted ESLint and Prettier checks pass.
Evidence: `evidence/ui-01/focus-contract-red.txt`,
`focus-contract-green.txt` and `web-dev-followup.txt` in the same directory.
These are development-server checks, not a new built-Worker packaging proof.

Browser automation remains unavailable: even with the daemon and browser cache
configured within the workspace and installed Chrome selected explicitly, the
CLI tries to write browser-registration state under AppData and fails EPERM.
The process exits; no permissions or browser security flags were weakened.
Owner was asked to check narrow widths/both themes, keyboard focus/actions and
200% zoom. Those results and screenshots/screen-reader proof remain open.
Rollback the component's semantic attributes with the matching contract.

### 2026-10-24 ? UI-02 toolchain review and recovery correction

Owner asks to critically fix the project conflicts. Reviewed the current root,
web/mobile manifests, package-manager configuration, launcher/backup helper,
foundation/mobile contracts and CI workflow. No Git baseline exists yet; this
is a scoped working-tree review, not a full application/security certification.
Full checklist, findings and limitations: evidence/ui-02/toolchain-review.md.

Moved pnpm-specific settings into pnpm-workspace.yaml and enabled strict peers
by default. Actual pnpm 10.34.2 config reads return true for automatic manager
selection, exact-version enforcement and strict peers. Updated the foundation
contract and replaced the terminal test's stale unconditional force-install
advice with the maintained runbook. Updated mobile README/backlog/current
README to distinguish SDK 58 state from historical SDK 57 passes.

Owner backup again fails at its first rename; zero moves. Child-directory write/
rename succeeds. Retired whole-folder backup as a prerequisite. A bounded agent
normal offline install accepts the frozen lockfile but times out after 180.22s;
lock SHA remains 03e34659a5cda232d41c1f15a60df18bd47d73ecb1557312c60f268fedbc9e83.
No unsupported claim is made about the Windows lock's exact cause.

Current checks: formatting of changed config/tests passes; five mobile config
contracts pass; full root tests have 49 passes and one missing-link failure.
Standard lint/typecheck commands fail because eslint/tsc command shims are
missing. No native rerun or release gate is green. Owner normal-terminal pinned
pnpm force/frozen install requested; no concurrent agent installer remains.
No app feature, dependency version, lock resolution, database, global runtime,
production provider, deployment, commit or push changed.


### 2026-10-24 — UI-02 exact pnpm invocation confirmed by owner

Owner's normal Git Bash command `bash scripts/node24.sh npx.cmd --yes
pnpm@10.34.2 --version` prints 10.34.2. npm also warns about the two pnpm-specific
project settings; the command reaches its expected output. Record this as an
owner-reported version check, not an agent-run install or automatic-bootstrap
repair. Evidence: evidence/ui-02/owner-pnpm-10342-version.json.
No new code changes or tests are needed for this evidence update. Next: close
Polymatik servers/editor and retry the tested backup helper from external Git
Bash; stop on rename failure before attempting the fresh frozen strict install.
Native tests/export, phone startup and milestone commit/push remain pending.

### 2026-10-23 — UI-02 bootstrap gate corrected; owner backup still blocked

Owner reports the old pnpm rejected engines.pnpm=10.34.2 and the backup helper
failed its first root rename with EPERM. Inspected the actual rollback manifest:
no dependency folders moved. ACL inspection grants the owner FullControl;
ownership alone does not establish why Windows denied rename. Running Node and
workerd processes were observed but cannot be assigned to this project, so none
were stopped. Source dependencies and the lockfile are unchanged.

Removed the duplicate engines.pnpm field, retained packageManager=pnpm@10.34.2
and enabled strict package-manager version checking alongside automatic manager
selection. Updated the existing foundation contract to guard that policy.
Changed package.json, .npmrc, tests/foundation/workspace.test.mjs and docs/22/37.
Captured targeted check output under evidence/ui-02/pnpm-bootstrap-*.txt.
Six foundation checks and targeted formatting pass on Node 24.22.1.
Agent bootstrap probe finds the managed 10.34.2 cache contains only {} in
package.json, no executable; version switching fails ENOENT. That attempted
CLI-flag fallback is not an enforcement pass. Next owner check invokes exact
pnpm@10.34.2 through npx to avoid that incomplete manager cache without
updating global pnpm. The npx invocation itself is not agent-verified.
Offline temporary fixtures separately confirm the strict-version policy rejects
installed pnpm 10.4.1 for pin 10.34.2 and accepts it for matching pin 10.4.1;
no install/download ran. Evidence: pnpm-bootstrap-policy-fixtures.json.
Actual patched-manager bootstrap, clean dependency install, native tests/export
and phone startup remain pending. No deployment, commit or push occurred.

### 2026-10-23 — UI-02 strict peers pass; preserve and rebuild damaged dependencies

Owner strict install completes in 55.1 seconds with no peer warnings (68 added,
56 downloaded). Installed SDK ranges and all eight critical peer edges pass.
Root run has 45 passes and one terminal failure. Owner separately confirms that
failure, establishing this is not isolated to the agent. Both native suites then
fail before tests on Chalk 4 importing hoisted supports-color 10 instead of 7.
Initial workspace types find one SDK 58 void-return mock mismatch; corrected it
and the follow-up mobile typecheck passes. No native test pass is claimed.

Prepared pnpm 10.34.2 project/engine/CI pins and automatic per-project selection.
The earlier 10.4.1 pin has a verified high advisory; docs/22 records sources,
scope, alternatives and rollback. This does not establish exploitation or the
exact cause of link damage. Configuration backup is under the recorded workspace
cache directory. Generated-folder move status is authoritative in
evidence/ui-02/generated-dependency-repair.json. Preserve maintained source,
lockfile, Python environment and global stores. Fresh frozen strict install and
all required new checks remain pending. Do not remove or suppress regressions.

Files: root package.json/.npmrc/CI pin and existing foundation pin assertions,
one mobile mock correction, a guarded generated-dependency backup helper and four
filesystem tests, README and docs/22/24/37. Current evidence:
sdk58-verification-results.json, sdk58-native-followup-results.json and their
logs; pnpm-pin-contracts.txt/format.txt record narrow checks when completed.
Agent move attempt fails with access denied, with zero moved folders. Actual
configuration backups remain under the recorded cache directory. The new helper
is intended for the owner's normal terminal; its preservation, wrong-root,
outside-cache-junction and partial-move rollback cases pass (4/4). Root contract
types and six foundation tests pass. Evidence: dependency-backup-*.txt and
pnpm-pin-contracts.txt. No claim that the actual folder backup/install succeeded.
No API/data/AI change or deployment; evaluations and data migrations are N/A.
Continue UI-02 toolchain/phone verification before milestone commit/push.

### 2026-10-23 — UI-02 correct the resolved SDK 58 peer graph

Owner's first SDK 58 install completes (202 added, 118 downloaded, 5m 40.9s)
with peer warnings. Agent metadata inspection confirms all eight incompatibilities:
old dom-webview/metro-runtime in SDK 58 contexts, newer router-server requirements,
React server component patch mismatch, and the Jest 30 watcher against Jest 29.
The initial migration missed these transitive constraints; do not call it verified.

Added an installed critical-peer contract, captured red output reproducing all
eight issues, and passed the root contract TypeScript check. Evidence:
sdk58-installed-peer-diagnosis.json, sdk58-peer-contract-red.txt,
sdk58-root-contract-types.txt and sdk58-peer-format.txt under evidence/ui-02.
Corrected exact mobile pins are described in docs/37. Existing packages report
MIT licenses in the captured metadata. No overrides, peer-warning suppression,
web version changes or published native artifact. Owner strict non-frozen
reinstall is requested; lock resolution and full new validation remain pending.

Changed mobile manifest, mobile-config contract and docs/37 plus this ledger.
No API/data migration, persistent private state or AI/evaluation behavior changed.
Rollback with the SDK migration as a unit, preserving the SDK 57 baseline.
Next: strict install, lint/full types/root/native tests, SDK check/export and phone
startup before the requested milestone commit/push to master.

### 2026-10-23 — UI-02 prepare SDK 58 compatibility repair

Owner reports iPhone Expo Go client 58.0.5 / SDK 58.0.0, establishing a native
SDK mismatch with the project 57.0.31. Prepared the coordinated mobile manifest
from Expo's SDK 58 sources and Router migration guide. Decision, alternatives,
sources, acceptance and rollback are recorded in docs/22/37. No production side
effect or new provider. The earlier type-only suggestion is superseded.

Before the manifest change, the updated SDK contract fails on the actual SDK 57
pin (three pass, one fail); sdk58-contract-red.txt records the red baseline.
Expanded installed native range checks, prepared stable tab imports/inferred ref
types, and awaited Router renders/actions/unmounts for the new testing APIs.
Kept all UI assertions. Installed dependencies and lockfile still reflect SDK 57;
owner non-frozen install is requested because agent registry access is restricted.
Current SDK 58 source/type/runtime verification is pending, not passed.

Changed apps/mobile/package.json, native tab layout and Discovery refs, both
native test files, tests/contracts/mobile-config.test.mjs and docs/20/22/24/37.
No app domain behavior, API, private storage, ranking, DB or web manifest change.
No AI evaluation delta; no data migration. Previous SDK 57 passing checks remain
historical evidence. After install: lint/full types, root/native contracts, Expo
compatibility, platform exports and phone startup; then milestone commit/push.

### 2026-10-23 — UI-02 owner export passes; native startup diagnosis

Owner normal-terminal iOS/Android export passes: 1127 / 1267 modules and
Exported ../../.cache/mobile-export. Agent inspected both specifically named
Hermes artifacts and metadata and recorded size/SHA-256 in
docs/evidence/ui-02/owner-export-native-startup.json. This supersedes the open
owner-export check; the agent's own Hermes execution failure remains historical.

Owner Expo Go startup subsequently bundles iOS but fails with an ExponentConstants
warning, missing ExpoAsset native module, then main registration failure. Treat
the initial native-module errors as the diagnostic lead, not proof of a missing
AppRegistry call. Installed project is Expo 57.0.31; expo resolves expo-asset
57.0.20, expo-modules-core 57.0.24 and expo-constants 57.0.22. The offline
compatibility check reports up to date but explicitly warns it is unreliable;
online validation fails EACCES in agent network access. Neither proves device
compatibility. Evidence: expo-sdk-check.txt, expo-sdk-check-online.txt and
native-module-resolution.json. Requested actual phone Expo Go/SDK versions.

No dependency, native configuration, app source or test changed. Do not upgrade
the SDK or patch entry registration without establishing the cause. Native
startup, visual/accessibility verification and milestone commit/push remain open.

### 2026-10-23 — UI-02 Expo terminal dependency repair

Reproduced the owner's Expo crash on Node 24.22.1: supports-hyperlinks had no
installed link to its locked supports-color 7.2.0 and resolved hoisted 10.2.2
without the required supportsColor API. Added a regression to the root test
command; its red evidence matches the reported failure. Owner forced frozen
install repaired that edge but hit EBUSY on resolve. Owner then completed a
regular frozen install in 11.3 seconds, using three cached packages.

The terminal regression passes for owner and agent; agent Expo CLI help also
passes. Current lint, all workspace typechecks, 45 root tests and 15 native
tests pass. Native tests took 176.075 seconds after the reinstall. The current
export reaches 1135 iOS / 1267 Android modules, then fails (exit 1) because agent
execution of hermesc.exe is denied. Owner export/device evidence is requested;
no compiler flag or security setting was weakened. Results are recorded in
docs/evidence/ui-02/repair-check-results.json. Earlier verification-manifest.json
records the prior source/test set; terminal-repair-manifest.json binds the
subsequent root test and package command. All baseline app/shared source hashes
and the lockfile still match; only root package.json differs from that baseline.
Runtime/device verification is still required; no production readiness claim.

Changed root package.json, tests/contracts/mobile-toolchain.test.mjs, docs/20/37
and this log, with supplemental evidence. No locked version, app behavior,
private data, API contract, AI ranking or production state changed. Evaluations
and migrations are N/A. Roll back the test/script addition independently.

Owner requests milestone commits and pushes to master. Git already exists on
main without commits or remotes. Owner supplied
https://github.com/Oreolion/Polymatik-AI.git. Agent remote inspection fails to
connect to GitHub; adding origin fails because .git/config is read-only here.
Owner remote-history inspection is requested; do not overwrite unknown history.
Prepare the first commit after the current milestone checks. No global Git or
Node configuration changes are needed. Continue UI-02 verification; backend
remains deferred.

### 2026-10-23 - UI-02 native Discover, Search and session Library

Owner asks to proceed with client work. Read the design prompt, quality/foundation
documents, existing native routes/tests and building-native-ui skill. Continue
the next local native slice while carrying UI-01's open visual/device checks;
no readiness claim or backend work. Accepted scope is recorded in docs/22/37.

Moved pure preview metadata/filtering into domain-types/discovery-preview,
retaining API exports and the web Storage adapter. Existing workspace links in
web/mobile manifests and lockfile are the only dependency changes. A root native
provider keeps session saves/dismissals/appearance across tabs. Implemented
source-attributed native rows, original-link error/Retry, topic/text intersection,
empty Library, dismiss/Undo (including all-dismissed recovery), accessible sun/
moon control, safe-area scroll content and uncapped text scaling. No persistent
private records, account, provider, API calls or AI behavior changed.

Agent offline resolution lacked metadata; the frozen install then began
recreating node_modules but timed out. Owner completed the frozen restore in a
normal Node 24.22.1 shell (997 packages, no downloads, 132.2s). No concurrent
install was started after requesting owner recovery. Failed attempts are retained.

The initial pre-implementation native test attempt timed out without assertion
evidence. Later complete output exposed eight duplicate-query failures because
native tabs mount eagerly. Tests now query the target route and preserve all
existing auth/navigation cases. **15 native tests pass** (44.121s), **44 root
contracts pass**, root lint and full workspace typechecks pass. Command outputs
are in evidence/ui-02; no test was disabled or query timeout increased.

Metro resolved 1135 iOS and 1267 Android modules, but agent execution of
hermesc.exe was denied. This is not an export pass. Owner was asked to run the
standard build:mobile:check, then Expo Go on iPhone. Platform/device evidence,
VoiceOver, large text, screenshots and frame-time measurements remain pending.
Web build passes after its shared import changed; framework source-map and dynamic-import warnings remain visible. Source
hashes and current results: evidence/ui-02/verification-manifest.json.

Rollback the native provider/screens/tests and shared relocation/manifests/lock
together; preserve web device saves. UI-02 remains open for runtime/visual
verification; M0-06 remains deferred. No production release or new provider.

### 2026-10-23 - UI-01 web Discover and client startup fix

Owner defers backend/database work and chooses web first, then mobile. Read
the design system prompt and foundation proposal; applied frontend-design,
React best-practices and browser/Playwright skills. No in-app browser execution
tool is exposed; cached CLI attempts fail before usable rendering.

Implemented the responsive editorial Discover shell, shared light/dark palette,
four source-checked resource links with original summaries, intersecting topic
and text filters, device Library saves, session dismiss/Undo, empty/error/Retry
states and keyboard focus recovery. Owner clarified **Polymatik AI** branding
and requested the implemented sun/moon button. Learn/Profile are explicitly
unavailable. Saving stores only known resource IDs in a versioned browser key;
no model, account, server catalog, analytics or synchronization claim.

New selection/persistence tests first failed with the absent module; all four
pass after implementation and are in the root test command. All 42 root tests,
root lint and full workspace types pass on Node 24.22.1 / pnpm 10.4.1. Build
initially failed because the installed vinext optional instrumentation fallback
references absent empty-module files. An explicit empty app instrumentation
entry uses the normal supported path; no dependency patch or telemetry. Build
now passes with existing framework source-map/dynamic-import warnings.

Owner reported URL-only navigation and no appearance change. The dev module
probe reproduced HTTP 500 for the instrumentation fallback retained by the
running server. Vite configuration reload picks up the explicit entry. Added
an AST-based browser import-graph contract, preserving the SSR/counter proof at
/dev/runtime. All nine HTTP contracts pass against the existing dev Worker at
127.0.0.1:5173. Owner then confirms navigation and appearance both work. This
owner result is distinct from the agent-run HTTP checks and does not establish
save/reload, keyboard, responsive layout or accessibility verification.

Native esbuild blocks the agent's built-Worker preview on directory access;
cached browser automation also cannot render reliably. No permission, browser
security or quality check is weakened. Owned failed preview/dev processes have
exited; the existing owner dev server is preserved. No screenshot/axe, manual
screen-reader, responsive/zoom/forced-color, Core Web Vitals, built-runtime or
current packaging success is claimed. No new dependency/provider, production,
database or migration effects. Evaluation delta: no AI behavior changed.

Exact sources, matching source-map contents, generated asset hashes/byte sizes,
commands and captured outputs: evidence/ui-01/verification-manifest.json and
docs/36. Rollback UI/fixture relocation/tests/docs together; preserve device
saves. UI-01's visual acceptance remains open. Next client ticket is **UI-02
Expo Discover** after remaining web checks; M0-06's Docker engine prerequisite
stays deferred for the return to backend work.


### 2026-10-23 - M0-06 Docker runtime prerequisite

Read docs/06 domain/isolation constraints, docs/05 local bootstrap, infra
placeholders and Docker Compose/project-foundation skills. Docker CLI exists,
but the agent cannot read saved Docker configuration and its fallback default
context cannot find the engine pipe. This does not establish that elevation is
needed or that the owner's normal Docker Desktop context is unavailable.
No Docker configuration contents, existing database state or other project
resources were read; no container/image/volume/database action or privilege
change was performed. Evidence: evidence/m0-06/engine-prerequisite.json.

Asked the owner to open Docker Desktop normally, wait for the engine, then run
`docker version` in the normal terminal. M0-06 is awaiting this runtime check;
its schema/migrations are not implemented or verified yet. M0-05's gate remains
passed. Do not claim milestone M0 completion or start later product features.


### 2026-10-23 - M0-05 local agent gate passed

Pinned FastAPI 0.161.1, LangGraph 1.2.16, LangSmith 0.14.12, Pydantic 2.14.1 and
Uvicorn 0.54.0; HTTPX 0.28.1 is test tooling. Agent PyPI access is denied; owner
reports uv sync complete. Agent verifies all installed pins and root lock.
No complete owner install transcript/timing was supplied. No model provider,
paid key, live trace or account action was used. owner-install.json records scope.

New app/graph/tracing/launcher and tests provide bounded fresh request state,
strict body/identity validation, scope enforcement, cancellation, fail-closed
unconfigured adapters, safe errors/logging and opt-in metadata-only SDK spans.
The fake model is test-only. Root package import still has no external effects.
The old empty-runtime-dependency foundation assertion is replaced by a pinned-
framework/no-model-provider ownership contract, reflecting this ticket's scope.

**Agent-run Python 3.12.6:** 27/27 tests pass in 5.71s, no skips; JUnit captured.
Ruff lint and format pass; offline lock check resolves 52 packages in 39ms.
Real Uvicorn loopback startup passes health 200 and forged identity 401; the
owned server process is stopped afterward. Root ESLint/Prettier passes after
formatting the existing API package-manifest local-target script. Worker source
and command semantics are unchanged. TypeScript code was not modified, so its
M0-04 typechecks/38 tests are retained historical evidence rather than rerun.

The first run has 24 passing tests and two harness failures: the deny-all socket
guard blocks Windows asyncio's startup socket pair, and explicit cancellation
happens before the model starts. Subsequent deadline coverage also shows the
whole graph can time out before model entry. Guards now wrap execution after
loop construction, cancellation waits for entry, and every entered model must
finish cancellation. The corrected suite passes; old logs remain. No assertion
or failure path is disabled. See python-initial.txt, python-final.txt and the
current python-verified.txt / python-tests.xml.

**Offline eval:** 10/10 authored control-flow cases pass with zero external model
or tool calls. It checks fixed-response wiring, state handling, budget and absent
citations, not semantic answer quality or real-model injection resistance. This
is an initial baseline (delta null). The report is regenerated after dataset
JSON formatting so source hashes match. Evaluation run IDs, dataset/graph hashes,
versions and outcomes are in offline-evaluation.json. No user latency claim.

CI/template adds offline evaluation with both tracing flags false. YAML/mirror,
entry-point and no-publication static checks pass; remote CI unrun. License
inventory covers 51 installed distribution manifests: third parties declare
licenses; first-party license is owner-unselected. Not an advisory or distribution
compliance audit. Live LangSmith delivery, OIDC, DB/checkpoints, gateway integration
and deployment remain unverified. Details/rollback/trace-thread limits: docs/35.
M0-05's local gate is passed; next specific ticket is M0-06 local PG/pgvector.


### 2026-10-23 - M0-04 owner native gate passed; M0-05 begins

Owner reports 2/2 actual workerd tests passing, zero skips/failures, 9.256s total.
Wrangler 4.152.0 local-environment packaging completes with --dry-run, 4.56 KiB
(1.62 KiB gzip), only ALLOWED_ORIGINS bound and no upload. The experimental
unstable_dev warning remains a tooling caveat, not a failed assertion.

The agent verifies all 27 source/config/lock hashes against the passing source
manifest, plus exact normalized source-map contents for index.ts and worker.ts.
The packaged worker.js is 4,671 bytes; artifact and map hashes are captured in
owner-native-verification.json. Agent native failures remain historical; the
owner's successful normal-terminal run is separate evidence. No suite is rerun
for this evidence-only step. M0-04's local gate is passed. No real OIDC, persisted
tenant isolation, remote CI or production deployment is claimed.

Proceed to M0-05 under the owner's sequential authorization: FastAPI health and
protected baseline surface, tiny bounded LangGraph graph, test-only model, offline
behavioral evaluation and explicit opt-in sanitized LangSmith instrumentation.
Read docs/08, docs/18 and existing Python scaffolding/tests. New dependencies
must be pinned/locked; local runs need no model key or trace account. No UI,
database, migration, new provider or deployment work is included.


### 2026-10-23 - M0-04 installation recovered and source gate passed

Owner `install --ignore-scripts --prefer-offline` succeeds in 27.5s, reusing
995 packages, downloading none and adding the final package of the 22-package
set. openapi-typescript 7.13.0 is linked; no peer warnings occur. Five previously
reported transitive deprecations remain. The earlier rename cause was not
established; no deletion, ACL changes or script enablement was needed. Saved
owner-install-success.json. Root lock now includes generator and workspace edges.

**Agent-run on Node 24.22.1 / pnpm 10.4.1:** real standard-generator output and
schema hash are checked in locally; 12/12 API/client cases pass, including both
UI consumer modules and drift detection. Full root plus six-workspace typechecks
pass. Full ESLint/Prettier passes. Root suite passes 38/38 with zero skips.
Offline frozen lock-only consistency passes in 1.73s; no fresh-install claim.
Logs: generate-api.txt, api-contracts.txt, typecheck.txt, full-lint.txt,
full-test.txt, frozen-lock.txt. Current source binding: verification-manifest.json.

The runtime test now resolves API's own pinned Wrangler rather than borrowing
web's installation. Both native runtime and packaging attempts still fail in
esbuild with directory-access/entrypoint-resolution errors in this agent
environment. Logs: worker-runtime-current.txt, api-packaging.txt. Packaging also
warns about an unspecified environment; its script now explicitly targets local
and retains --dry-run. CI YAML/mirror/API entries, read-only permissions and
no-publication static validation pass: ci-static.txt. Remote CI is unrun.

License inspection records 57 installed package manifests absent from the prior
inventory, including previously uninspected packages, not 57 new runtime deps.
All declare permissive/dual-permissive licenses and none has install lifecycle
scripts. Generator declares MIT. See dependency-licenses.json; advisory and full
distribution compliance are not claimed.

**Remaining gate:** owner runs test:api:runtime and build:api:check through the
Node launcher in a normal terminal, sharing output. These checks upload nothing.
M0-04 is not complete and M0-05 has not begun. No user-facing UI changes,
providers, credentials, production effects, database/migrations or AI behavior
changes in this verification step; evaluation delta N/A. Performance unmeasured.
Rollback remains API/contracts/client/consumer modules plus manifests/lock/CI.


### 2026-10-23 - M0-04 owner install blocked by Windows rename

The owner installation resolves 1,117 packages, reuses 980, downloads 15 and adds
21 of 22 before ERR_PNPM_EPERM renaming @redocly/ajv@8.11.2's temporary directory.
This is a local linking failure; its exact file-lock/permission cause is not
established. Agent inspection still finds no linked generator or updated root
lock entry, and neither reported directory is currently present. Active Node/
Worker processes exist, but command-line/ownership inspection is unavailable;
none was terminated. Evidence: owner-install-rename-failure.json.

Next: the owner stops only Polymatik Metro/Wrangler processes with Ctrl+C and
retries `bash scripts/node24.sh pnpm.cmd install --ignore-scripts --prefer-offline`.
The cache preference reuses available metadata/packages and fetches missing data.
Do not use a frozen install while the new dependency still needs a lock entry.
No cleanup, ACL change, privilege escalation or concurrent install was performed.
Generation and full M0-04 checks remain pending; no source changes or new test
pass is claimed for this troubleshooting step.


### 2026-10-23 - M0-03 local device gate passed; M0-04 in progress

The owner's reply "yes all verified" confirms the requested Discover startup,
five tabs, Profile/sign-in/return, light/dark and larger-text checks on iPhone
with Expo Go. Saved owner-device-verification.json under evidence/m0-03. Exact
phone/iOS/Expo Go versions and screenshots were not supplied; VoiceOver,
Android runtime and native release delivery are not claimed. The local M0-03
gate is passed; prior sequential authorization permits M0-04 only next.

**M0-04 goal:** versioned OpenAPI, minimal native API Worker and one generated-
type fetch client consumed by both UI boundaries. Added source/spec/generation
script, 12 deterministic API/client cases and two native-runtime cases; types
are not generated yet. Added pinned openapi-typescript 7.13.0, workspace edges
and existing Wrangler 4.152.0 to API; the owner was asked for a normal-terminal
install. Agent npm connectivity fails immediately; no concurrent install runs.
The lockfile awaits that install. See docs/34 and ADR-003's local-scope entry.

**Evidence:** red-api.txt reproduces missing createApi export. The initial log
printer hits Windows output encoding after saving the red evidence; the later
driver uses UTF-8. green-api.txt has six passing handler units. Wrangler-generated
binding/runtime declarations succeed. red-client.txt records missing workspace
link before install, not a behavioral red baseline. worker-runtime.txt fails in
esbuild with ancestor-directory access denied. direct-workerd.txt is a failed
Miniflare constructor experiment, not runtime proof. Neither is waived. Full
checks, code generation, native runtime, packaging and license/lock review remain
pending. Historical M0-03 checks do not certify these new changes.

Final local pre-install checks: full ESLint/Prettier passes (lint-final.txt).
Ten of twelve API/client cases pass; the two failures are missing workspace links
and the uninstalled generator (unit-current.txt). Root TypeScript now reports
only five missing-workspace-module errors after fixing tuple annotations and
an optional Worker handle assertion; see typecheck-preinstall-final.txt. These
are incomplete checks, not an accepted green gate. No generated API type file is
fabricated to mask installation. M0-04 remains in progress pending the owner
install, genuine generation, full workspace checks and native packaging/runtime.

No provider, database, migration, user-facing product flow or AI behavior changed;
evaluation delta N/A. Protected tokens fail closed by default; server-injected
fixtures test subject/scope, not real OIDC or database tenant isolation. Logging
contains no token/query/user data. Native fetch has an explicit local HTTP opt-in
and deadline; performance is unmeasured. Rollback the API/contract/client and
consumer modules together with manifests/lock/CI steps. M0-05 has not started.

### 2026-10-23 - M0-03 owner platform exports and artifact inspection

The owner ran `bash scripts/node24.sh pnpm.cmd build:mobile:check` in the normal
Git Bash terminal. Expo reports successful iOS bundling (1,128 modules, 39.103s)
and Android bundling (1,263 modules, 51.368s), then `Exported:
../../.cache/mobile-export` and returns to the prompt. An exact numeric exit
code was not captured in that transcript. This resolves the platform-export
check without changing permissions, enabling scripts or disabling bytecode.

The agent parsed metadata.json and verified that both Hermes bundles and every
referenced asset exist inside the export directory. Hashed 37 unique output
files including metadata, and matched all 27 source/configuration hashes against
the passing source-check manifest. Evidence: `evidence/m0-03/owner-native-export.json`.
The previous agent export exit 1 remains in its original logs/manifest; the
owner result is separate evidence. No source code or dependencies changed in
this step, so the passing source suites were not repeated.

**Next remains M0-03:** launch `bash scripts/node24.sh pnpm.cmd dev:mobile`, scan
the LAN QR code with iPhone Camera and verify startup, all five tabs, Profile's
sign-in placeholder/return, appearance, large text and VoiceOver. Device model,
iOS/Expo Go versions and screenshots remain outstanding. No Android runtime,
native binary, publication, performance or remote CI result is claimed. M0-04
remains gated on the mobile device evidence. Migration/security/AI changes N/A;
rollback is unchanged from the preceding entry.

### 2026-10-23 - M0-03 Hermes environment limit and CI entry points

All source checks recorded above remain green. The full two-platform export
processes 1,128 iOS modules, then fails to execute the Hermes compiler with
permission denied. The independent `hermesc --version` probe also exits 1 before
app code is loaded. The installed file has a Windows PE header, 2,510,336 bytes;
its package declares no lifecycle scripts. No permission changes, script
enablement, alternate executable or disabled-bytecode primary check is used.
Logs: native-export.txt and hermes-version-check.txt. Requested the owner run
`bash scripts/node24.sh pnpm.cmd build:mobile:check` in the normal terminal.
No full native export, device startup or performance result is claimed yet.

The active CI workflow and matching infra template now run native Router tests
and the original full Hermes bundle check, with Expo offline and telemetry off.
Existing action pins, Linux/Windows matrix, read-only permissions and web
packaging dry-run remain. CI formatting and static YAML/order/safety validation
pass; remote execution is unrun. The first static parser attempt could not find
ESLint's private transitive package from the root; resolving it through ESLint's
own module context succeeds. Logs: ci-static-initial.txt, ci-static.txt and
ci-format.txt. No production enforcement or publication workflow is introduced.

An offline frozen-lock **consistency** check passes in 979ms using lock-only
mode, without installing or relinking modules: frozen-lock-check.txt. This is
not reported as a fresh clean install. verification-manifest.json binds the
current local source/workflow/lock hashes and completed checks without inventing
a commit, native artifact or staging environment.

Next remains **M0-03**: owner Hermes export result and iPhone Expo Go startup,
auth-route navigation and theme/accessibility checks. Android device startup,
screenshots and remote CI remain unverified. All changes are local code/tests,
manifests, CI test entries and documentation; migrations and AI evaluation N/A.


### 2026-10-23 - M0-03 corrected dependency graph and passing source/Router checks

**Owner installation evidence:** the first retry completed in 1m33.7s with two
peer warnings: native CLI required Metro config 0.86.3 but resolved 0.88.0;
React DOM types 19.3.0 required React types ^19.3.0 while mobile owns 19.2.2.
A test first reproduces the actual native CLI mismatch in red-metro-peer.txt.
Pinned native Metro config 0.86.3 and mobile React DOM types 19.2.7; direct
Babel runtime 7.29.10 is also required for transformed application imports with
isolated pnpm linking. A first lock-only attempt lacked local metadata; merging
public metadata for 968 known locked dependency names into the workspace cache
allows offline lock resolution: exit 0, 28.8 seconds, no peer warnings. No module
links are removed by lock-only resolution. Logs: final-peer-lock-retry.txt.

The owner then completed the normal install in 58.7s, four downloads, resolution
skipped and no peer warnings. Their command omitted the requested frozen flag;
this is recorded as an ordinary install, not a fresh frozen-install acceptance
claim. Agent inspection confirms the three corrected direct versions. No
concurrent installation was run. A preview-stop attempt did not fully match its
ownership/path guard; it stopped no process. User-owned previews are preserved.

**Native test corrections:** an earlier run eventually finishes 5/7 after its
parent process timed out; those old logs are retained. Two failures query a
button role while Router supplies a link. Route controls now consistently expose
link semantics; tests scope Discover's link to its page because native tab mocks
render multiple tab trees. Recovery also checks the actual resulting pathname.
The subsequent run reveals the missing explicit Babel runtime import. After
installation, six tests pass and the first cold test exceeds Jest's five-second
deadline, taking 48s while lazy native SDK modules compile. The first full
startup/navigation case now has a bounded 90s allowance; query deadlines and
all route/credential assertions are unchanged. This is test-harness startup,
not an app render benchmark. The succeeding run passes all seven, 56.354s total;
its first case takes 9.376s with a warmer cache. Log: native-final.txt.

**Passing checks on Node 24.22.1 / pnpm 10.4.1:** full workspace typechecks exit 0
(root plus six workspaces); Node suite exit 0, 26 passed, zero skipped;
ESLint/Prettier exit 0. Evidence: full-typecheck.txt, full-test.txt, full-lint.txt.
The earlier overlapping run exhausted process memory; the new driver runs heavy
checks sequentially and retains owned PIDs with process-tree cleanup on timeout.
Native bundle export is running with two Metro workers; no export success or
actual iPhone/Android runtime pass is claimed yet. current-results.json tracks
completed checks only.

**Licenses and risks:** dependency-licenses.json records 896 installed package
manifests from 1,177 locked registry packages; all inspected packages declare a
license. Remaining entries lack an installed manifest and include optional
other-platform packages. The three added pins are MIT. This is a declaration
inventory, not an advisory scan or distribution compliance clearance. No
credentials, provider/account, database, migration, production artifact or
AI behavior changed. AI evaluation delta N/A; native screenshots, latency and
remote CI remain unverified. Revert mobile manifests/lock and related code/tests
together to roll back; no user data exists to delete.

**Next:** finish platform exports, then the iPhone Expo Go startup, sign-in/back,
theme and accessibility checks in docs/33. M0-04 remains gated; broader browser,
Android device and deployed evidence remain distinct outstanding work.


### 2026-10-23 - M0-03 first installation diagnostics and native peer correction

The owner downloaded the first mobile graph through normal pnpm: progress shows
1,116 resolved, 576 downloaded, 718 added and one removed. That excerpt ran on
global Node 25.9.0 and does not include the returned prompt/exit code. It is not
a clean supported-runtime acceptance run. Filesystem inspection confirmed the
Expo 57.0.31 package and mobile lock importer. Owner evidence is retained in
`evidence/m0-03/owner-initial-install.json`.

Using the explicit newly installed Node 24.22.1 executable, full typechecking
passes the root and five non-mobile workspaces; the native tests have three
missing `toHavePathname` matcher declaration errors. Tests now use the Router
result's typed `getPathname()` with the same expected paths. No assertion or
strict source check was disabled. The first installed native Jest run executes
zero tests because the iOS platform preset drops fallback Babel presets and
cannot parse the React Native Jest setup's Flow annotation. Added an explicit
Babel config with the existing installed babel-preset-expo 57.0.16 declared
locally. Preserve the original failures in installed-typecheck.txt and
installed-navigation.txt; green results are not yet claimed.

The SDK offline check says direct dependencies are up to date but warns that
validation is unreliable offline. More importantly, the actual resolved peer
graph contains mobile React DOM 19.3.1 with React 19.2.3 and Worklets 0.13.0,
where SDK 57 bundles Worklets 0.10.1. Explicit mobile pins now follow the SDK:
React DOM 19.2.3, Gesture Handler 2.32.0, Reanimated 4.5.1 and Worklets 0.10.1.
The new native dependency contract checks both declared and actually resolved
versions against the installed SDK's bundledNativeModules.json. This guards
against pnpm borrowing newer optional peers from the web or registry.

An offline refinement attempt timed out at 90 seconds; no successful install or
lock consistency is claimed. The first capture wrapper did not retain pnpm's
partial output on timeout. Subsequent red contract output reports a missing
Expo module link, so this is installation-state evidence, not a completed peer
regression run. Asked the owner for a repairing normal install through
`bash scripts/node24.sh pnpm.cmd install --ignore-scripts`, which selects the
exact Node pin even from their normal terminal. Do not run concurrent package
installations. No network/TLS, global Node or file-permission setting changed.

Current work remains **M0-03 only**. Finish the corrected dependency installation,
then full source/native/bundle checks and the iPhone Expo Go startup checklist.
Previously recorded 24 Node test passes precede the new installed-peer guard;
no all-green current suite is claimed until this installation is repaired.


### 2026-10-23 - M0-03 shared tokens and Expo scaffold preparation

**Gate and owner direction:** owner confirms the web counter works and says to
proceed. Only that browser interaction is reported as confirmed; topic navigation,
full accessibility and screenshots remain unverified. Continue vinext for local
M0 work with the deployment compatibility gap explicit. Owner selects iPhone
with Expo Go for the next native check; no Android SDK/emulator was found.

**Scope:** applied building-native-ui for Expo Go first, native tabs, safe areas,
text scaling and separate routes/components. Prepared the five canonical tabs,
separate credential-free auth placeholder and unknown-route recovery. The app
uses shared semantic light/dark tokens; it makes no product API/provider calls.
Shared frozen tokens expose theme preference, spacing, typography and reduced
motion values. Native components use system fonts; proposed font descriptors are
not loaded assets. No catalog, sessions, private data, mastery or AI output is
fabricated. Native rendering and motion behavior still require device evidence.

**Tests first:** six token contracts fail on the missing exports before
implementation, then pass. Two mobile configuration contracts fail on the absent
entry/routes, then pass. Router integration tests were written before route
implementation; their dependencies are unavailable, so no behavioral red/green
native test result is claimed. Evidence is in `evidence/m0-03/`.

| Check | Actual result |
|---|---|
| Node test suite | Exit 0, 24 passed; includes six token and two mobile configuration tests; test.txt |
| Full workspace typecheck | Exit 2: root and five non-mobile workspaces pass; mobile lacks Jest/React/RN types; typecheck.txt |
| Native Router/Jest tests | Exit 1: Jest and mobile node_modules not installed; native-navigation.txt |
| Offline lock resolution | Exit 1, uncached @react-native/jest-preset metadata; offline-lock.txt |
| Native TypeScript syntax/transpilation | 14 files, zero syntax errors; syntax-only.txt; no import/type/runtime proof |

These checks used the existing Node 24.0.0 executable. React Native 0.86.3's
published engine requires Node >=24.3 in the 24 major. Root engines now reflect
that supported floor. The existing exact 24.22.1 pin is verified available in
Node's official release checksums. The owner subsequently installed it through
NVM; the explicit executable reports v24.22.1 on win32/x64, captured in
preferred-node.json. Corrected the owner's launcher path after they ran it one
folder above the repository. Full application checks on this patch await the
mobile installation; no `nvm use` or global Node change was made.

**Dependency limitation:** a bounded HTTPS request to the public npm registry
fails to connect from this agent environment. Offline metadata is absent. The
mobile manifest therefore awaits real root lock resolution and installation;
current frozen CI cannot pass against this pending manifest. Do not manufacture
lock entries, disable frozen CI or claim a complete install. Use docs/33's normal
terminal procedure to finish the graph and inspect peer diagnostics/licenses.
SDK 57/React/RN versions follow official upstream templates; Router tests remain
on Testing Library 13 for documented SDK compatibility.

**Changed files:** shared token source/manifest/README and token contracts;
mobile manifest/config/routes/components/README/tests; root package scripts and
engine floor; mobile configuration contracts; current status docs/runbook and
this ledger. No migration, database, provider, global tool selection, EAS account
or deployed artifact changes. AI evaluation/delta N/A: no AI behavior changed.
No latency, native performance, screenshot, remote CI or deployment claim.
Rollback reverts this scaffold and manifests/lock together; no persisted data.

**Next:** finish **M0-03 only**: Node 24.22.1, real installation/lock, lint/full
typechecks/native tests, both platform bundle exports, iPhone startup/navigation
and light/dark/accessibility evidence. Add mobile CI checks after those commands
are proven. M0-04 remains gated on this work. See docs/33 for exact commands,
Android follow-up and future fingerprint-based OTA compatibility requirements.


### 2026-10-23 - M0-02 built-Worker and packaging confirmation

**Owner-reported checks:** `pnpm.cmd test:web` passes all seven tests, zero
failures/cancellations/skips, duration 29,959.612 ms. Wrangler's pinned
unstable_dev API emits its expected experimental warning. The first test's
reported duration includes fixture startup; it is not a render-latency benchmark.
The packaging command completes with `--dry-run: exiting now.` and returns to
the shell. It reads 23 asset files, attaches 89 additional modules (751.24 KiB),
and reports estimated Worker payload 974.14 KiB / gzip 292.00 KiB. Bindings are
only ASSETS and the nonsecret SPIKE_FIXTURE. Nothing was uploaded.

**Agent inspection:** the recorded build manifest has zero changed/missing
source or artifact files. All 90 packaged JavaScript files, including the entry,
match their corresponding current built files byte for byte. Owner terminal
results and separate inspection hashes are preserved in
`evidence/m0-02/owner-built-worker-verification-2026-10-23.json`. This is local
artifact evidence, not a commit, staging deployment or production verification.

**CI changes:** active `.github/workflows/ci.yml` and its infra template now run
the verified web build, local built-Worker contracts and packaging dry run after
the source checks, on the existing Linux/Windows matrix. Wrangler telemetry is
disabled for these checks. Action SHA pins and read-only GitHub permissions are
preserved; no upload/deployment step is added. Both files match, formatting
passes, and static YAML validation confirms ordering and dry-run safety.
Evidence: ci-format-check.txt and ci-static-validation.txt. No remote CI run is
claimed; the exact preferred Node patch remains unverified. An initial attempt
to load a nonexistent standalone yaml dependency failed; validation then used
the already installed js-yaml dependency of the ESLint configuration package.

**Browser diagnosis:** the owner reported no counter at port 8787. Agent HTTP
inspection confirms that port serves the old vinext seed welcome page, while
8788 serves Polymatik AI with the counter and topic link. Captured in
preview-port-diagnostic-2026-10-23.json. Corrected the requested browser URL to
http://127.0.0.1:8788/. This is a preview-port mix-up, not evidence of a missing
counter component. Hydration/navigation confirmation is still pending; no
screenshot or browser pass is claimed. No user-owned process was stopped.

**Changed files:** CI workflow and matching template, owner evidence, and current
status documentation. No application behavior, dependency, migration, provider,
account or global Node change. AI evaluation N/A. Validation is scoped to the CI
configuration and artifact evidence; the already passed application suite is
not rerun for these documentation/workflow changes.

**Next:** finish the counter/navigation check at 8788, then resolve the local
M0-02 gate and proceed to M0-03 under the owner's sequential authorization.
ADR-002 retains its separate staging/production compatibility gap. Existing
AGENTS checkpoint text is stale following the previously recorded approval
rejection; current owner instructions and this ledger describe the latest state.

### 2026-10-22 - M0-02 main verification and Living Atlas proposal

**Owner result:** frozen offline workspace install succeeds in the isolated
Node 24 shell, 21.9 seconds, no downloads. Preserved the pasted output in
`evidence/m0-02/owner-workspace-install.json`.

**Agent-run checks on Node 24.0.0 / pnpm 10.4.1:**

| Check | Actual result / evidence in evidence/m0-02 |
|---|---|
| pnpm lint | Exit 0; main-lint.txt |
| pnpm typecheck | Exit 0, root and six workspaces; main-typecheck.txt |
| pnpm test | Exit 0, 16 passed; main-test.txt |
| pnpm build:web | Exit 0; main-build-web.txt |
| Generated Worker type freshness | Exit 0; main-generated-types-check.txt |
| HTTP against Vite development Worker | Exit 0, 7 passed; dev-worker-contracts-green.txt |
| Built-Worker HTTP in sandbox | Startup blocked by esbuild ancestor permissions; main-worker-contracts.txt |
| Packaging dry run in sandbox | Same permission failure; main-worker-dry-run.txt; no upload |
| Browser | Cached CLI available; launch/registration fails; no screenshot or hydration claim |

**Corrections:** a real Vite startup failure showed that compatibility date
2026-10-22 exceeds the pinned runtime. A failing-then-passing test in
`tests/contracts/web-config.test.mjs` now guards the date against every locked
workerd version. Source date is 2026-10-12, supported by both locked dates
(2026-10-12 and 2026-10-19). Regenerated and checked types, then rebuilt the
maintained app. Dependencies and global Node selection are preserved. Generated
next-env.d.ts is excluded from Git/formatting. No ACL changes.

The initial development-Worker contracts passed 6/7 because the dynamic heading
contains React serialization comments: `<h1>Topic: <!-- -->workers</h1>`.
The assertion now normalizes those comments before checking visible text; all
seven pass. Captured excerpt: dynamic-ssr-excerpt.txt. SSR, route validation,
method rejection, forged-identity rejection, incremental SSE, disconnect health,
static assets and the local binding pass in the development Worker. Built output
and browser interaction still require separate evidence.

The successful build retains upstream sourcemap/dynamic-import warnings.
main-build-manifest.json records local source/output hashes: 193 emitted files,
5,631,761 bytes including maps. No commit, staging artifact, remote CI, latency
benchmark or Web Vitals claim. Vite runs with tool configuration scoped to the
workspace; platform Request.cf metadata falls back after blocked network access.
The preview remains at http://127.0.0.1:8788 for the pending manual check
(session 43226, Node PID 26548). Stop it afterward.

**Design scope:** owner authorizes sequential tickets after verification and
progressive implementation of the design prompt using relevant skills. No
provider/account, spending or deployment authority is added. Applied
frontend-design to docs/32: audit, semantic themes, typography, responsive/native
navigation and a discovery-card specification with realistic source metadata and
interaction/failure states. Thirty proposed color pairs pass unrounded contrast
checks; minimum normal-text ratio 5.213:1, control-border 3.696:1. Inputs/results
are in evidence/design-foundation. No rendered WCAG conformance, fonts, runtime
shared tokens or product components are claimed. Fixed the prompt's dangling
master-document reference to the new foundation proposal.

**Changed files:** web Wrangler date/generated types; root scripts/ignores;
runtime contract assertion and new date guard; design prompt/proposal; backlog,
ADR and current evidence docs. No migrations, providers, AI behavior or other
app implementation changed. AI eval delta N/A. Rollback reverts these local
source/test/config additions together; no deployed/persisted data to undo.

**Instruction-update limitation:** automatic approval review rejected a shell
instruction/checkpoint update because sandbox approvals are disabled. It did not
execute. Existing AGENTS checkpoint text remains stale; this ledger and current
owner instructions record the latest state. No operating-rule protection was
bypassed; subsequent edits target code and ordinary documentation.

**Next:** capture the owner's normal-terminal built-Worker HTTP result, local
packaging dry run and manual browser result. M0-02 and ADR-002 remain open;
runtime CI coverage awaits validated commands. Then proceed to M0-03 and its
shared tokens/native proof. No product feed/card or auth implementation is
claimed by the design proposal.

### 2026-10-22 ? M0-02 ? Prepare pinned web compatibility fixtures

**Goal and scope:** prove the smallest web framework surface before product
features. Inspected the existing workspaces, owner-installed seed, installed
package manifests/licenses, Wrangler help and generated configuration. Only web
receives runtime dependencies. No database, identity provider or agent behavior.

**Changed files:** `apps/web/package.json`, App Router layout/page/counter/topic/
not-found and four `app/api/spike/` handlers, `app/globals.css`, `public/spike.svg`,
`src/spike-stream.ts`, generated `src/worker-env.d.ts`, Vite/PostCSS/Wrangler/
TypeScript configuration and workspace README; two `tests/contracts/*.test.mjs`
files; root scripts, lockfile, test typecheck coverage and generated-file ignores;
current status/checkpoint documentation. Other application boundaries are preserved.

**Tests first:** stream unit tests initially fail to import the absent module
(`red-stream-unit.txt`); implementation passes all five. HTTP contracts were
written for SSR, dynamic routes, validation/method handling, forged-identity
rejection, SSE, disconnects, assets and binding. All seven fail against the original
running template (`red-worker-contracts.txt`), which lacks these fixtures. No green
main-app HTTP result is claimed.

| Actual check | Result and captured evidence |
|---|---|
| Original seed Vite build with scoped Tailwind scanning | Exit 0; `seed-scoped-css-build.txt` |
| Owner seed Wrangler local start | Owner reports Ready on 127.0.0.1:8787; agent HTTP requests reach it |
| `node --test tests/contracts/web-stream.test.mjs` | Exit 0, 5 passed; `stream-unit.txt` |
| Offline workspace lock resolution | Exit 0; `workspace-lock-resolution.txt` |
| Frozen offline workspace installation | Timed out at 240 seconds after up-to-date lock message; `workspace-install.txt` |
| Wrangler binding/runtime type generation | Exit 0; `worker-type-generation.txt` |
| Isolated source copy TypeScript check | Exit 0; `isolated-source-typecheck-green.txt` |
| Isolated HTTP/unit contract source typecheck | Exit 0; `isolated-contract-typecheck.txt` |
| Root formatting check with pinned Prettier 3.5.3 | Exit 0; `format-check.txt`; tool restored from hash-verified workspace cache |
| Isolated source rebuild | Exit 1, EPERM replacing existing seed dist; `isolated-source-build.txt` |
| Offline browser CLI availability | Timed out at 30 seconds; `browser-cli-help.txt`; no browser interaction claim |

**Runtime and dependency review:** Node 24.0.0, pnpm 10.4.1, web TypeScript 7.0.2.
The 16 direct versions and inspected licenses/engines are recorded in
`installed-direct-dependencies.json`; MIT except TypeScript Apache-2.0 and
Wrangler MIT OR Apache-2.0. Root tooling remains pinned separately. No online
advisory scan is claimed. Metadata was merged only into the workspace cache;
package integrity checks were retained. Both seed and root use the existing
pnpm v10 store. The completed lockfile is generated by pnpm, not manually merged.

**Failures and remediation:** initial unscoped Tailwind build stalled; scoping to
`app/` yields a successful original seed build. Earlier sandbox Worker API probes
failed resolving paths beneath a restricted ancestor; owner-started Wrangler
proves the original seed starts normally. The strict declaration check reveals
DOM/Worker declaration collisions and an unavailable upstream declaration import;
the web workspace restores the generator's `skipLibCheck: true` while first-party
source stays strict. Root/other-workspace settings are unchanged. The current
frozen install is stopped; the owner has been asked for one ordinary-terminal
offline install result. No ACL changes, TLS bypass or global runtime changes.

**Security/privacy:** query/count bounds, no-store responses, fail-closed auth
placeholder (401 even with forged identities), loopback-only HTTP tests, finite
stream timers and cancellation tests. No secrets, user data or remote resource
IDs; only local assets and a nonsecret variable binding. No deployment command
or provider request is implemented. Generated Worker runtime declarations retain
upstream license notices.

**Alternatives and decision:** vinext first per the current official new-project
workflow; OpenNext remains the fallback for a reproducible required-capability
failure. ADR-002 remains Proposed. The prototype uses the pinned experimental
Wrangler test API only to manage a local test Worker; it is not deployment code.

**Performance/evaluation:** AI eval delta N/A (deterministic framework fixtures).
No product latency benchmark, Core Web Vitals, screenshot, staging URL, remote CI
run or trace is claimed. SSE completion/abort units pass; Worker delivery and
hydration remain acceptance work.

**Migration/rollback:** no data migration. Revert the web scaffold, contracts,
root scripts/config additions and lockfile together; no deployed state to undo.

**Next exact work:** complete M0-02 workspace installation, lint/typecheck/tests,
build, packaging and actual Worker/browser contracts. Do not advance to M0-03
or accept ADR-002 based on template startup or isolated checks alone.


### 2026-10-22 — M0-02 — Generate the inspected Cloudflare seed

**Owner evidence:** resumed IPv4 curl downloaded the remaining 27,547 bytes.
Actual local archive size is 52,942 bytes; all 18 regular-file paths pass safe
extraction checks and gzip decompression succeeds. Measured MD5 matches the ETag
from the owner's prior HTTPS headers. SHA-512 is recorded in
`evidence/m0-02/generator-inspection.json`; it was not compared with published
npm SRI metadata. The archive declares create-vinext-app 1.0.0-beta.3, MIT,
Node >=22 and contains its runtime dependencies.

**Actual execution:** generator help and generation exit 0 on installed Node
24.0.0. Used the package's local CLI with Cloudflare target, caches/images off,
no pre-rendering, no dependency install and no Git initialization. Actual beta.3
already generates Wrangler; its help omits the legacy-init option taken earlier
from newer upstream main. Log wording says "Installing dependencies", but
`--skip-install` only writes dependency entries: node_modules and nested .git
are absent. No deployment command was run.

**Result:** ignored `.cache/polymatik-m0-02-seed` contains App Router templates,
Vite config and a local Wrangler config with only the static-assets binding and
no remote resource identifiers. Normalized its generated bare `pnpm` manager
field to root `pnpm@10.4.1`; preserved the original manifest as evidence. Temporary
dependency entries still use generator `latest` specs; they are not merged into
the maintained workspace and must be resolved, reviewed and pinned first.

**Checks:** required-file/config assertions pass. Standalone offline lockfile
resolution exits 1 with `ERR_PNPM_NO_OFFLINE_META` for @tailwindcss/postcss. Root
pnpm-lock.yaml and apps/web/package.json hashes are unchanged. Generator help,
generation and blocked resolution output are captured in `evidence/m0-02/`.
No application test/build/Worker result, screenshot, AI eval or ADR-002 acceptance
is claimed. Application code and the foundation test suite are unchanged.

**Next:** owner runs the standalone seed dependency install documented in docs/31.
The workspace-ignore flag prevents discovering the parent monorepo. Inspect the
resulting lockfile, versions/licenses and any blocked build scripts before merging
and writing/running compatibility tests. No staging/provider action authorized.

### 2026-10-22 — Owner retires AI Sync

**Scope:** remove the duplicate project protocol and default Codex activation;
retain significant context in `AGENTS.md`. Owner decision recorded in docs/22.
Migrated the foundation evidence, isolated runtime setup, current M0-02 download
blocker and next action into a concise checkpoint. Removed the three `.ai-sync`
files and obsolete formatter ignore. Updated `CLAUDE.md` to follow the current
ticket instead of restarting M0-01. Historical evidence references remain intact.

**Global inspection:** the installed skill is
`C:/Users/HP 240 G9/.codex/skills/ai-sync/SKILL.md`; the legacy
`C:/Users/HP 240 G9/.codex/instructions.md` also contains a default synchronization
section. No AI Sync plugin or skill configuration entry was found in config.toml.
Automatic approval review rejected preparing/executing the global cleanup through
the shell: sandbox approval is disabled and the global targets are outside this
workspace. No global removal is claimed. Prepared an ignored, reviewable helper
at `.cache/remove_ai_sync_defaults.py` for the owner's normal terminal. It backs
up the original text locally, preserves other global conventions and refuses
unexpected skill contents or linked directories. No recursive deletion.

**Validation:** executed assertions confirm all three protocol files are absent,
checkpoint context and evidence links retained, obsolete formatter ignore removed
and Claude's stale M0-01 instruction replaced. Helper syntax parses successfully.
`bash scripts/node24.sh --node-version 24.0.0 pnpm.cmd lint` exits 0:
ESLint passes and all matched files use Prettier code style.
The now-empty `.ai-sync` directory remains because its shell removal also required
unavailable sandbox approval; the normal-terminal helper removes it after checking
it is empty and unlinked. The global skill remains until that helper is run.
Application behavior, dependencies, migrations and provider state are unchanged;
application tests and AI evaluations are not needed for this instruction/documentation
change. M0-02 download remains unresolved.

### 2026-10-22 — M0-01 local gate passed; M0-02 download pending

**New owner evidence:** in the isolated Node 24.0.0 shell, lint passes, all ten TS
tests pass and both installed-environment Python tests pass. The owner previously
authorized proceeding to the next implementation ticket. These are source/tooling
checks, not runtime or release acceptance.

**Fresh-install verification:** created an isolated temporary copy of maintained
files, initialized its own Git metadata and installed from the frozen lockfile
using Node 24.0.0/pnpm 10.4.1 with offline cached artifacts and install scripts
disabled. Frozen install, lint, typecheck and all ten TS tests each exit 0.
Output is captured in `evidence/m0-01/local-acceptance/`. The temporary copy was
removed after validating its absolute path lies in the intended temp directory
and its generated name prefix. Working dependencies and other projects were
not reinstalled or modified.

**CI baseline:** copied the existing template to `.github/workflows/ci.yml`.
Actual static validation parses YAML, confirms read permissions, pull-request
entry point, 13 setup/check steps, no deploy/publish run step and exact template
parity. No remote CI run, push or Git remote is configured or claimed.

**Runtime decision clarification:** Node 24.0.0 satisfies `>=24 <25` and has now
passed the local foundation gate. `.node-version` remains 24.22.1 as the preferred
reproducibility target. Exact-patch verification is explicitly outstanding, but
is not claimed as an application-specific dependency or used to block all local
development. No runtime support/security guarantee or deployment-readiness claim
follows from these tests. Remote CI remains an overall milestone validation item.

**Next ticket:** M0-02 only. Reviewed current official generator source/options
and package manifest (upstream declares `create-vinext-app` 1.0.0-beta.3).
Requested the owner run the documented command in docs/31 to generate an ignored
temporary seed without dependency install, Git initialization or deployment.
The sandbox still cannot download uncached framework tools. No generated package
has been inspected or merged yet; no build/Worker compatibility is claimed.

**Changed files:** active CI workflow, its README, current README/backlog/ledger/
local-development/spike-plan status, handoff/progress and clean-check evidence.
No app behavior, dependency, lockfile, migration, provider or user data changes.
AI eval delta, UI screenshots and runtime benchmarks are N/A. Rollback removes
the active CI workflow and reverts status docs; no published artifact exists.

### 2026-10-22 — M0-01 — Isolated project Node launcher

**Owner request:** explain/run Polymatik on Node 24 without changing other
projects' shared Node selection. Read current status, project rules, scripts,
version pins and available runtimes before editing. Node 25.9.0 is active;
24.0.0 is installed, exact pin 24.22.1 is still absent.

**Test design first:** four launcher tests initially fail because the launcher
does not exist (`evidence/m0-01/red-node-launcher.txt`). They cover the pin,
parent PATH preservation, explicit Node 24 override, project working directory,
argument preservation, child exit status, missing/mismatched runtimes and invalid
version input. Mock runtime fixtures need no real NVM install or downloads.

**Changes:** `scripts/node24.sh` executes a command or opens an isolated child
Git Bash shell with a selected installed Node 24 directory prepended to PATH.
Defaults to `.node-version`; `--node-version 24.0.0` explicitly uses the existing
installation. It validates version/executable, fails rather than using global
Node on mismatch, and never runs `nvm use`, downloads software, edits profiles,
or changes shared links. `tests/foundation/node-launcher.test.mjs` supplies the
four regressions. Updated scripts/local-development docs and handoff/progress.

**Actual smoke:** parent runtime **25.9.0**, real launcher runtime **24.0.0**,
parent runtime afterward **25.9.0**. Captured in
`evidence/m0-01/node-launcher/isolation.json`. Shell syntax, lint, typecheck and
all **10 TypeScript tests pass**, each command exiting 0 through the real launcher;
full outputs/return codes are in that
directory. Unit tests use fixtures for the uninstalled pin, which does not prove
an actual 24.22.1 installation. Python code and dependencies are unchanged.

**Security/privacy/migrations/rollback:** only child-process environment changes;
no ACL/provider/user-data/migration/global runtime changes. Temporary test
fixtures are deleted after absolute-prefix validation. Revert the launcher and
its four tests to roll back. No new dependencies or lockfile changes. AI evals,
UI evidence and production performance are N/A. The version pin is a consistent
verification target, not a claimed special dependency of the current scaffold.
M0-02 remains authorized but its missing framework downloads still block verified
implementation in the restricted sandbox. No deployment authorization inferred.

### 2026-10-22 — M0-01 — Node 24 setup and next-stage preparation

**Owner scope:** install/switch to the pinned Node 24 version and then proceed to
the next implementation stage. No live deployment or provider setup authorized.

**Inspection:** read project rules/status/handoff, runtime pins, current scripts,
M0 ticket/prompt/deployment docs and installed version managers. NVM has 24.0.0,
25.9.0 and other historical versions, but not pinned 24.22.1. `fnm list` fails
because its installation directory is absent. Git has no configured remote.

**Actual work and results:** prepended the existing 24.0.0 NVM directory only to
the verification process PATH, leaving the global Node installation unchanged.
`pnpm lint`, `pnpm typecheck`, `pnpm test` (**6 passed**) and installed uv pytest
(**2 passed**) all exit 0. Captured output is under
`evidence/m0-01/node24-preliminary/`, explicitly marked as preliminary rather than
exact-pin acceptance. No source behavior changed, so no new tests/evals were added.

**Blocker:** attempted the official Node 24.22.1 executable download into ignored
workspace storage; Python's HTTPS request fails with WinError 10013. No executable
was downloaded or installed. Shared NVM paths are outside sandbox writable roots;
no privileged command, global symlink/config change or protection bypass attempted.
Owner was given `nvm install 24.22.1`, `nvm use 24.22.1`, `node --version` for the
normal terminal and an async question to report the result. Still pending at
this entry. The pin remains 24.22.1 and M0-01 is not marked accepted.

**M0-02 preparation:** reviewed installed nextjs-on-cloudflare/Wrangler skills and
official Cloudflare/vinext/OpenNext setup docs. The existing placeholder is not
an existing Next.js app, so upstream migration instructions are not applied.
Current cache lacks vinext, Cloudflare Vite plugin, Wrangler and workerd; public
dependency downloads will also be needed. Added only a scoped compatibility plan
at `31_M0_02_COMPATIBILITY_SPIKE.md`; no app, build, Worker, ADR choice or runtime
success is fabricated. This is preparation, not M0-02 implementation completion.

**Changed files:** docs/31, this ledger and `.ai-sync` plan/progress/handoff;
preliminary evidence files. No app code, dependency, lockfile or provider change.
Rollback is removal of those documentation/evidence additions. No migration,
privacy/data impact, UI screenshot, runtime benchmark or AI-eval delta applies.
**Next:** observe exact Node 24.22.1 installation and run the remaining local gate;
then activate CI and continue M0-02 within the owner's authorized scope.

### 2026-10-21 — M0-01 follow-up — Prettier cache traversal

**Trigger:** owner's rerun reports five TS tests and two Python tests passing,
but `pnpm lint` exits 2 when Prettier expands `.` into the inaccessible
`.pytest_cache`. The previous local check passed because the sandbox could read
that directory. This supersedes the earlier complete-cache-fix claim for the
owner's account; it does not invalidate the captured sandbox results.

**Inspection / plan:** read current project rules, README/source-of-truth,
handoff, package scripts and ignore files. Inspected installed Prettier 3.5.3's
`expandPatternsInternal` and `formatFiles`: CLI glob expansion precedes file-level
ignore filtering. Use the CLI's supported negative-glob pruning for generated
directories rather than changing permissions or adding a custom formatter.

**Test first:** a real-CLI integration regression intercepts directory reads in
its child process to simulate EPERM for root/nested pytest, Ruff and bytecode
caches. Before the change it fails with `EPERM simulated unreadable cache`;
see `evidence/m0-01/red-prettier-cache-regression.txt`. The same regression proves
unformatted maintained source still fails the formatting gate.

**Changed files:** `package.json` adds generated-directory negative globs to
both `lint` and `format`; `.prettierignore` explains the two stages;
`tests/foundation/workspace.test.mjs` adds the integration regression. Updated
local-development/evidence docs, this ledger and handoff/progress. No dependency
or lockfile changes. No application behavior changed; AI evaluations are N/A.

**Verification:** the new regression passes after the script change. Full
`pnpm lint`, `pnpm typecheck`, `pnpm test` all exit 0; **6 TS tests pass**.
Command output and return codes are
captured in `evidence/m0-01/prettier-cache-fix/`. Python code/config are unchanged;
the owner's two passing Python tests remain the latest owner-account evidence.
Node 25 remains in use, so Node 24 and actual CI remain acceptance gates.

**Security/privacy, migration, rollback:** no ACL changes, existing-cache deletion,
providers, user data or migrations. The regression removes only its own unique
temporary fixture after checking the generated absolute prefix. Rollback is to
revert the two scripts and regression; it would restore the formatter failure.
No runtime performance, screenshots or deployment claims. Next ticket remains
M0-01 acceptance, then M0-02.

### 2026-10-21 — M0-01 follow-up — Windows cache ownership

**Trigger and evidence:** the owner's Git Bash transcript reports successful
frozen pnpm installation and locked uv installation of all eight packages,
including the built agent. It then reports ESLint EPERM while scanning
`.pytest_cache` and pytest WinError 5 while listing the shared
`%TEMP%/pytest-of-HP 240 G9` root. Persistent pytest cache writes also failed.
Typechecks, four existing TypeScript tests and Ruff passed in that transcript.
Node remained 25.9.0. These owner-reported results supersede the initial download
blocker; the original session/evidence below remain historical.

**Inspection / plan:** inspected current Git status, eslint config, pytest config,
test source, the installed pytest temp/cache implementations, project rules and
handoff state. Fix the development-tool ownership collision within M0-01 without
changing ACLs, deleting caches or adding application behavior.

**Test first:** added a behavioral ESLint regression covering root/nested pytest,
Ruff and Python bytecode caches, with negative assertions that maintained source
files are still linted. It failed on `.pytest_cache/state.js` before the fix;
see `evidence/m0-01/red-cache-regression.txt`.

**Changes:** `eslint.config.mjs` globally ignores those generated cache directories;
`tests/foundation/workspace.test.mjs` adds the regression. The Python import test
uses a unique `tempfile.TemporaryDirectory` instead of the shared `tmp_path`
fixture root. `pyproject.toml` disables only pytest's optional result-cache plugin
for this tiny suite; both tests, every assertion and strict configuration/marker
validation remain active. READMEs, backlog status, this ledger and handoff updated.

**Verification:** all seven follow-up commands exit 0: pnpm lint, typecheck and
tests (**5 passed**), installed-environment Ruff lint/format, pytest (**2 passed**,
no cache warnings) and uv lock consistency. Full output and exit codes are
captured separately in `evidence/m0-01/windows-cache-fix/`; uv commands use
`--cache-dir .cache/uv --offline` within this network-restricted sandbox.
This run does not claim a fresh dependency installation or Node 24 compatibility.

**Security / privacy / migration:** no production or user data changes, ACL edits,
provider calls, dependency changes or migrations. The unique test temp directory
is cleaned by its context manager. Existing shared caches are left intact.
Rollback: revert the three tooling/test changes and the regression; the original
Windows cache issue would return. AI evaluation delta, UI, performance benchmarks
and release evidence are N/A. Remaining gate: Node 24 verification, then CI
activation and an actual CI run. M0-02 remains unstarted.

### 2026-10-21 — M0-01 — Polymatik AI repository foundation

**Existing files inspected:** root instructions, README, START_CODING_AGENT_HERE,
docs/00, 01, 02, 04, 05, 18, 20, 21, 22, 24, 25, 28 and the Cloudflare/Neon
addendum (29); existing tree and MANIFEST. No `.git`, implementation, tooling
configuration or `.ai-sync` state existed. Initial `git status` failed with 128.

**Plan and test design:** limit work to one ticket; test private workspace
boundaries, strict configuration, dependency pins and actual Git secret/build
exclusions before creating them. Test Python import under a subprocess audit hook
denying network connections/binds, subprocesses and file writes, including when
the tracing environment flag is set. Implement only the repository foundation.

**Scope implemented / changed files:**

- Root `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, TypeScript configs,
  ESLint/Prettier configs, `.npmrc`, runtime version files, `.editorconfig`,
  `.gitattributes`, `.gitignore`, and empty-valued `.env.example`.
- Six private workspaces: each of `apps/web`, `apps/mobile`, `apps/api`,
  `packages/api-client`, `packages/domain-types`, `packages/ui-tokens` contains
  `package.json`, `tsconfig.json`, `src/index.ts` and README. The source modules
  are empty boundaries; no framework or product behavior is claimed.
- Root `pyproject.toml` / `uv.lock`, `services/agent/pyproject.toml`, package
  `src/polymatik_agent/__init__.py`, README and `tests/test_bootstrap.py`.
- `tests/foundation/workspace.test.mjs`; ownership READMEs under infra/db,
  infra/cloudflare, infra/docker, tests/contracts, e2e, load, evaluation,
  assets/scenes and scripts.
- Reviewable **inactive** CI template and README in `infra/github/workflows/`;
  `.github/workflows/` is intentionally absent under docs/28 session 1 step 5.
- README status, backlog status, ADR notes, this ledger, local development guide
  (30), evidence files, and `.ai-sync` handoff/plan/progress. MANIFEST is the
  original handoff snapshot, not the current implementation inventory.
- Local Git `main` initialized; no remote, commit or staging. `.cache`,
  `.pnpm-store`, dependencies and `.venv` are local ignored generated artifacts.

**Test-first evidence:** `red-workspace.txt`: 4 failures because the root/workspace
files and Git metadata did not exist. `red-python.txt`: 1 expected missing-package
failure and 1 passing dependency-boundary check before adding the Python module.

**Commands and actual results:**

| Check | Result / evidence |
|---|---|
| `pnpm.cmd --store-dir .pnpm-store --cache-dir .cache/pnpm install --offline --ignore-scripts` | Exit 0; 91 cached packages, 0 downloads; install-typescript.txt |
| `pnpm.cmd lint` | Exit 0; ESLint + Prettier pass; lint-typescript.txt |
| `pnpm.cmd typecheck` | Exit 0; strict root checks and all 6 workspace compiler commands; typecheck-typescript.txt |
| `pnpm.cmd test` | Exit 0; **4 passed**, workspace configuration / Git exclusion tests; test-typescript.txt |
| Cached pytest 9.0.3, `python -m pytest services/agent/tests -q` | Exit 0; **2 passed**; test-python-cache.txt |
| Cached Ruff 0.15.14, `ruff check .` / `ruff format --check .` | Exit 0 for both; lint-python-cache.txt / format-python-cache.txt |
| `uv --cache-dir .cache/uv lock --check --offline` | Exit 0; lock consistent, 8 packages resolved |
| `uv --cache-dir .cache/uv sync --offline --all-packages` | Exit 1; original wheel data unavailable for hash verification; install-python.txt |
| `uv --cache-dir .cache/uv run --locked pytest` | Exit 1; dependency download denied by network sandbox (WinError 10013); acceptance-python-blocked.txt |

All TypeScript results use **Node 25.9.0**, outside the pinned Node 24 target;
engine warnings are retained. Final machine-readable return codes are in
`typescript-results.json` and `python-results.json`. Python fallback checks use
cached distributions on `PYTHONPATH` and the cached Ruff executable. They do not
claim `uv run pytest` success, an installed agent package, or a clean machine test.
Exact fallback procedure and tool versions are in the evidence README.

**Failures and remediation:** used `.cmd` launchers for blocked PowerShell scripts
without changing policy. Scoped Git `safe.directory` per command to this project
because sandbox and folder owners differ; tests also use a deterministic local
excludes file. Copied public cache artifacts into writable local caches; restored
archive links there; no global settings or cache contents were modified. Read
actual cached wheel metadata for universal uv locking. Hash verification still
requires unavailable original downloads; it was not disabled. A result-capture
wrapper hit cp1252 encoding on pnpm's Unicode output; output was preserved as UTF-8
and the remaining checks rerun with ASCII summaries.

**Security/privacy:** no application auth/data paths, providers, models, user
data, secrets or network requests are implemented. Negative tests cover secret
file exclusions and Python startup effects. Empty example credentials and tracing
disabled by default. Tooling license metadata recorded for 101 packages in
`dependency-licenses.json` (including pathspec MPL-2.0 as development tooling).
No online advisory scan or product security review is claimed.

**Alternatives / decisions:** retain the v6 package boundaries without a build
orchestrator or premature SDKs. ADR-001 remains Proposed; docs/29 naming/provider
direction recorded with unresolved adapter/auth/migration/container decisions.

**Migration impact / rollback:** none; no database, deployed artifact or product
data exists. Remove the new scaffold files and revert the four edited planning
documents to roll back; no destructive cleanup command was run.

**Performance and evaluations:** no agent/prompt/retrieval/ranking behavior changed;
offline AI evaluation and delta are N/A. Runtime latency/cost not measured.
UI screenshots, staging URL, trace IDs and remote CI results: N/A, not produced.

**Remaining acceptance blockers:** obtain the pinned Node 24 runtime and allow
ordinary public dependency downloads; then perform a fresh frozen pnpm install,
locked uv sync and the documented checks. Activate the CI template only after
that local gate, then record an actual CI run. This environment provides no
deployment or provider authorization, and none is required for M0-01 checks.

**Next exact work:** finish **M0-01** acceptance. **M0-02 must not start yet**.

```markdown
### YYYY-MM-DD — Ticket ID — subject
**Existing files inspected:** ...
**Scope completed:** ...
**Changed files:** ...
**Commands run with exit codes and results:** ...
**Tests first (red) and then green:** ...
**Eval dataset and before/after comparison:** ... (or N/A with reason)
**Security/privacy review:** ...
**Latency/cost measurement:** ... (or not measured)
**Screenshots/staging URL/trace IDs:** ... (only if actually available)
**Assumptions/ADRs:** ...
**Failure and remediation:** ...
**Remaining blockers:** ...
**Next exact ticket:** ...
```

## Traceability record
When a requirement is implemented, add a row `FR/NFR/INV-ID | test path | run command | last passing commit | evidence`. Automated checks must have executable paths; no invented pass status.

## Baseline measurements (fill only after actual tests)
- Feed p95: not measured.
- Agent p95 first progress: not measured.
- Retrieval Recall@5: not measured.
- Citation support: not measured.
- Mobile dropped frames: not measured.
- Web Core Web Vitals: not measured.
- Account isolation red-team: not run.
- Deployment cost per 1k sessions: unknown.


## 1 December 2026 — M1-03d candidate catalog / video local checkpoint

Owner supplies catalog/catalog_candidates.json and requests feed integration with thoughtful video UI. Inspected the evolved tree, preserved prior evidence work, and read README/source of truth, architecture/backlog, product and design-system prompts. Applied frontend-design skill within the Living Atlas system.

File plan: 105 inputs; 95 new canonical records; ten exact-source aliases; three held overlaps stay held; proposed public count149 with15 subjects,30 new videos and two poems. Original input bytes stay unchanged and are exempted from line-ending/format rewrites. Package SHA256: 939f42585a54f45ebd5154e7b3634d7711abad5c56f62f1163dfcefdc43f4b5e. No source transcript or artwork imported.

Changed groups: scripts/catalog-candidates*.mjs and fixed-target connection export; prepared db/migrations/0009_catalog_candidates.sql/registry; v2 OpenAPI/generated/domain contracts; bounded API candidate query; video resolver, ResourceVideo, resource art/detail/Discover and CSS; contract/SSR/rehearsal tests and local preview harness; docs58/README/architecture/decision/backlog/checkpoint. Full file lists are available from git status; unrelated evidence changes remain. 0009 SHA256: 61fdfdafff5f815fa803182fb9ad0d324716f6b2af07ca7947c76f32706b5923. Accepted0001-0008 SQL bytes unchanged.

Migration impact: explicit cover-free approval defaults false, primary Engineering and Poem; existing approval FK/private RLS/interests unchanged. New rollback-only child rehearsal tests temporary0009 and95 drafts/ten aliases, then rollback/preservation. No persistent apply mode. Pending0007/0008 are not silently executed or skipped. Owner approval for this new privileged rehearsal is requested separately; no live catalog SQL ran.

Agent-run Windows/Node24.22.1 results (captured in ignored .cache/candidates-*):

- Initial new tests red for missing planner; then43 focused pass (.cache/candidates-focused.txt).
- Final root deterministic suite344/344,27.3s (.cache/candidates-root-tests.txt). New pool projection/ordering failures included; no skipped tests or raised test deadlines.
- Metadata-only offline selection: primary subjects9/15→15/15 within100 unique candidates; current ranker deterministic/attributable. This is not a relevance or learning-outcome claim.
- API Miniflare/workerd7/7 (.cache/candidates-api-runtime.txt).
- Final built-web Miniflare/workerd19/19,14.6s (.cache/candidates-web-runtime.txt), including supported/external-video and poem SSR, safe Library returns and absence of pre-intent iframe/thumbnail markup. React comment-separated text is normalized in assertions.
- Web build exit0; captured artifact .cache/candidates-web-build.txt. One supervised build attempt timed out; a later complete build exited0. Parallel full-suite supervision also timed out under build load; final sequential suite passes without changing test deadlines.
- Local actual-video component preview bundle passes (.cache/candidates-video-bundle.txt). Root/web/API types, generation, ESLint and Prettier pass; final captures use candidates-final-* filenames.
- API standard Wrangler dry run fails with sandbox EPERM on its log and ancestor-directory read; not an application packaging success. Capture .cache/candidates-api-package.txt. Owner normal-terminal command below remains required.

Browser/native Computer Use helper returns “Computer Use helper already has an active request”. No screenshot, interactive playback, keyboard/viewport/theme visual acceptance or hosted delivery claimed. See docs58 for a copyable local preview command. No new dependency, provider/API key, remote thumbnail, autoplay, transcript ingestion, inferred mastery, permission change, Git write/push or deployment. The npm/pnpm network wrapper failed EACCES; existing installed pinned tools performed checks, without reinstall.

Security/privacy: exact-host/ID player resolution, explicit user intent, origin-level Referer, retained source fallback, private saves unchanged, old held identities preserved. Performance: one bounded database query,100-item pool cap preserved, no YouTube SDK or pre-intent provider request. SQL/window query behavior and real restricted-login/publication remain unverified live. Rollback: revert app behavior; preserve current schema/data; later publication reversal would hide only new IDs, never delete historical/private records. Alternatives and sequencing: docs22 and docs58.

Owner packaging command (from project root; dry run only):

```bash
bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 build:api:check
```

Next specific gate: explicit owner approval and real rollback-only child catalog rehearsal; then separately review ordered persistent schema and atomic/idempotent development publication with actual restricted-login Library/interests/catalog proofs. No new entries are yet live in Discover.

## 2 December 2026 — Standalone video preview startup repair

Owner reports a blank page from the local video preview. Inspection of the actual generated bundle found unresolved `process.env.NODE_ENV` references: Vite library mode retained a Node global, causing browser startup to fail before React mounted. The `use client` build warnings were not the cause. The earlier bundle-only check missed this failure.

Changed tests/helpers/catalog-video-browser.mjs to replace that environment expression at build time and preflight the actual output. New tests/helpers/browser-bundle-preflight.mjs evaluates module startup without Node globals, stopping at the expected DOM entry. New tests/contracts/catalog-video-preview.test.mjs checks failure detection and builds/preflights the real helper bundle. This is module-startup verification, not DOM mounting or interactive browser acceptance.

Tests first reproduced `ReferenceError: process is not defined`; after the fix, both targeted tests pass (2/2, 28.8s). Root TypeScript, repository ESLint with zero warnings and affected-file Prettier checks pass. Captured agent-run Windows/Node24 output: .cache/video-preview-repair-tests.txt, .cache/video-preview-repair-types.txt, .cache/video-preview-repair-lint.txt and .cache/video-preview-repair-format.txt. No new full-suite run is claimed for this helper-only repair.

Owner-reported standard API packaging now passes: 281.92 KiB / 59.60 KiB gzip, with `--dry-run: exiting now`. This supersedes the prior sandbox packaging blocker; it proves packaging, not deployment or database acceptance.

Browser access host is unavailable, so rendered appearance, keyboard interaction and actual playback remain open. Restart the existing helper with Ctrl+C and `bash scripts/node24.sh node tests/helpers/catalog-video-browser.mjs`, then reload http://127.0.0.1:5192/. The old running helper continues serving its old generated bundle until restarted.

No product code, dependency, schema, provider, credential, Git metadata or deployment changes in this repair. Security/privacy and ranking behavior are unchanged; offline evaluation delta is N/A. Rollback is confined to the helper/preflight/tests and would restore the startup regression. Next specific check is rendered acceptance of the corrected preview; new privileged catalog SQL remains separately gated as recorded in docs58.

## 2 December 2026 — Approved catalog rehearsal attempt and ten-item pagination

Owner explicitly approves the fixed-child rollback-only catalog rehearsal, then
requests ten content items per page. Git status and current catalog, API, browser
adapters, account SQL, shared contracts and tests were inspected; prior evidence
work and owner candidate bytes were preserved. Neon/Postgres skills were read;
existing driver, credentials configuration and fixed targets remain unchanged.

Agent command `bash scripts/node24.sh node scripts/catalog-candidates-rehearsal.mjs
--rehearse` exits one with its bounded failure message. A separate read-only
`runNeon` branch-get probe reports NEON_CLI_NOT_CACHED; this session cannot reach
the existing CLI inventory prerequisite. No live SQL receipt or SQL/rollback
acceptance is claimed. A shell quoting failure in an initial inline diagnostic
was corrected by passing arguments directly through execFile; it executed no CLI
or SQL. The unchanged owner-terminal rehearsal remains authorized, without repeat
approval; docs58 has the copyable command. No permanent import or publication.

Pagination changes: packages/domain-types/src/catalog-v2.ts, feed.ts and
account-v2.ts; OpenAPI/generated types; packages/api-client/src/index.ts;
apps/api/src/library-v2.ts. Explore all, For you and account Library now default
to ten. Catalog/Library allow explicit sizes 1–10; eleven is rejected, final
pages can be shorter, and SQL still fetches one bounded lookahead row. No new UI
controls or storage are needed. Existing cursor navigation, private RLS/session
checks, ranking order, pool cap, legacy v1 and the five-subject limit remain.

Relevant catalog/feed/Library contract tests, API/built-web runtime assertions and
the synthetic account fixture were updated. Three new tests first fail 5 !== 10,
then pass. Focused affected suite passes 51/51. Full deterministic suite passes
349/349, 40.6s; capture .cache/pagination-root-tests.txt. This includes the new
preview startup tests. Existing explicit-five page tests retain compatibility;
fixture size twelve permits continuation even with one hidden resource. Built web
SSR verifies item9 is initially present and item10 remains on the next page;
same-origin catalog fetches ten then one, and authenticated feed fetches ten.

Agent-run Windows/Node24.22.1 verification:

- Root, web, API, API-client and domain TypeScript pass; captures
  .cache/pagination-types.txt, pagination-web-types.txt, pagination-api-types.txt,
  pagination-client-types.txt and pagination-domain-types.txt.
- Repository ESLint passes with zero warnings (.cache/pagination-lint.txt).
  Initial test-only implicit-any and unused-variable findings were corrected.
  Changed sources/tests/OpenAPI were formatted with installed Prettier.
- `node scripts/generate-api.mjs` exits zero. Full root suite includes the
  generation-drift check. Later changes only group imports/annotate test pages and
  correct the SSR assertion; contracts are not changed after generation.
- Installed web Vite build completes, but first command exits one after default
  Wrangler log-directory EPERM (.cache/pagination-web-build.txt). Retry with
  process-local WRANGLER_LOG_PATH inside ignored .cache exits zero and prints
  Build complete (.cache/pagination-web-build-local-log.txt). No ACL changes.
- `POLYMATIK_RUNTIME=miniflare node --test tests/contracts/api-runtime.test.mjs
  tests/contracts/web-runtime.test.mjs` finally passes 26/26, 15.0s, real local
  workerd with deterministic catalog/account/Neon/storage doubles
  (.cache/pagination-runtime-final.txt). Initial 25/26 run identified the old
  five-item SSR assertion; it was corrected without raising deadlines.
- Supplementary final root-types/generation/three-test reruns were not executed:
  automatic approval review hit the account usage limit. This is a review failure,
  not an unsafe-action determination. No alternative-tool retry bypassed it. The
  already-running runtime check completed successfully afterward. No full-suite
  rerun is claimed after test import/annotation cleanup.

Privacy/security: same validation, credential stripping, current visibility and
account isolation. Payload/deadline caps stay; pages can transfer twice as many
items within the existing cap. No measured latency/cost improvement claimed.
Ranked concatenation remains identical in deterministic tests; no ranking/agent
policy changed, so new relevance evaluation is N/A. Browser host remains
unavailable; rendered pagination/playback and hosted acceptance are open.

Migration impact: none for pagination; 0001–0009 bytes preserved in this follow-up.
No install, provider change, Git write/push or deployment. Rollback pagination by
reverting its coordinated contract/client/repository limit changes; no data
deletion or migration is necessary. Next exact gate: owner-terminal receipt from
the approved child rehearsal, then separately review ordered persistent
0007/0008/0009 rollout and development publication. Do not silently skip or commit
the pending evidence migrations.

## 2 December 2026 — Owner catalog rehearsal accepted; persistent scope reviewed

Owner supplies the successful normal-terminal receipt for
`bash scripts/node24.sh node scripts/catalog-candidates-rehearsal.mjs --rehearse`:

```json
{"new_entries":95,"aliases":10,"public_resources":149,"held_unchanged":3,"migration_committed":false,"catalog_imported":false,"restricted_login_verified":false,"branch_id":"br-muddy-bar-zayn69jl","rollback_verified":true,"source_unchanged":true}
```

This is owner-run acceptance on the fixed isolated child. Temporary catalog SQL,
alias/publication probes and rollback/source preservation pass. No permanent
schema, import, restricted-login or rendered acceptance follows. Do not repeat
the unchanged accepted probe or ask for its approval again. The earlier agent
CLI-cache limitation is superseded for this gate by the owner's receipt.

Inspected current Git status, README/source of truth, actual 0007/0008/0009 SQL,
migration registry, fixed activation targets and current rehearsal/planner. New
docs59 records the proposed persistent effects, branch/endpoint and local input
hash bindings, sequence, verification, risks and recovery. README, architecture,
ADR, backlog, checkpoint and docs58 now distinguish the accepted child result
from pending permanent import. No app or operator code changes in this follow-up.

The ordered ledger cannot skip 0007/0008. They create empty evidence tables,
forced-RLS policies/indexes and a NOLOGIN reader role with SELECT grants, which
were not authorized for permanent provisioning by the rollback-only decision.
Recommendation is an explicitly accepted ordered development rollout; defer its
operator until that scope decision. New real-login and combined-order SQL tests
remain requirements, not reported successes. No new live command is supplied
for a nonexistent operator and no previous activation command is substituted.

Agent local read-only SHA-256 verification matches candidate package
939f42585a54f45ebd5154e7b3634d7711abad5c56f62f1163dfcefdc43f4b5e,
0007 961ac901a66bfe298cf2c449011ceb853b8e5dc9b59c9005e64f5c8bc11c1a42,
0008 e33f0436a400c162e242f6725a407be8696234e6eb970e8a3406a63864f9d98d,
and 0009 61fdfdafff5f815fa803182fb9ad0d324716f6b2af07ca7947c76f32706b5923.
These are current local file hashes, not fields included in the owner receipt.

Verification is docs/receipt reconciliation and diff review only. Prior root
349/349, API/built web 26/26, type/lint/build results are unchanged; no new suite
run or evaluation delta claimed. No agent SQL, grants, install, credential/config,
Git metadata, remote push or deployment. Rollback this documentation-only change
by reverting its text; no data recovery is needed. Next exact decision is the
persistent development dependency scope in docs59; then implement the guarded
operator and tests before any new database operation.

## 2 December 2026 — CI #18 formatting repair

Owner reports Ubuntu and Windows workspace lint failures for
tests/contracts/catalog-v2.test.mjs on commit 2ab8465. Inspected the clean current
tree and repository instructions. Reproduced the same Prettier failure locally;
the ten-item page test's items property had two excess indentation spaces.

Ran the installed pinned Prettier with --write on that file only. The resulting
diff changes one line's indentation; git diff --ignore-all-space for that file
is empty. No assertion, product behavior, package, schema or workflow changed.

Agent Windows/Node24.22.1 checks: repository ESLint with --max-warnings 0 exits
zero; full Prettier check using package.json's generated-directory exclusion
also exits zero and reports all matched files use Prettier style. These are both
commands comprising pnpm lint, invoked through their installed binaries without
installation. Captures: .cache/ci18-eslint.txt and .cache/ci18-prettier.txt. No
functional suite rerun is necessary for the whitespace-only edit; prior test
results are not claimed as a new run. git diff --check passes.

Changed files: the test and this ledger entry. Security/privacy/performance/eval
impact: none. Rollback: revert the indentation correction, which restores the
CI formatting failure; no data recovery needed. Git metadata is read-only in
this session, so no commit/push or remote green-CI result is claimed. Next: owner
commits/pushes the two-file correction to master and observes the new workspace
run. Pending persistent database-scope approval remains separate and unchanged.
