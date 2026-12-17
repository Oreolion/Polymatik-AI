# 72 — Mobile Catalog v2 Discovery, Combined Filters, and Native Resource Detail (`UI-08` / `M1-05m`)

## Scope and Objective

Resumes mobile implementation from the parked `UI-02` 4-item static preview
([docs/37](37_MOBILE_DISCOVER_UI.md)) by connecting `apps/mobile` to the
shared, contract-tested Catalog v2 domain and API client
(`@polymatik/domain-types/catalog-v2` + `@polymatik/api-client`) without adding
new dependencies, changing `apps/mobile/package.json` or `pnpm-lock.yaml`, or
modifying backend APIs/SQL.

## What Changed

1. **Pure Mobile Catalog v2 API Client (`apps/mobile/src/api.ts`)**
   - `resolveMobileApiConfig(env?)`: parses `EXPO_PUBLIC_API_ORIGIN` with
     strict origin validation (HTTPS required by default; LAN HTTP allowed only
     with explicit `EXPO_PUBLIC_ALLOW_INSECURE_HTTP=true`; rejects credentials,
     paths, query strings, and non-HTTP(S) schemes; fails closed to `null` /
     offline preview mode).
   - `loadMobileCatalogPage(options, input?, signal?)`: consumes
     `createApiClient(options).catalogPage(input, signal)` with `AbortSignal`
     cancellation and typed `ready | unavailable | aborted` results.
   - `loadMobileResourceDetail(id, options, signal?)`: validates
     `/^[a-z][a-z0-9-]{0,47}$/` locally before touching the network, resolves
     public catalog aliases to canonical entries, and separates `not-found`
     (404) from `unavailable`.
   - Keeps zero React Native runtime imports so Node contract tests verify the
     exact module against `apps/api/src/index.ts`.

2. **Shared Mobile Filter Logic (`apps/mobile/src/catalog.ts`)**
   - `mobileSubjectFilters(connected)`: exposes all **15 subjects** in owner
     browse order (`Mathematics → Physics → Computing → Engineering → Chemistry
     → Biology → ...`) when connected to Catalog v2, and the available preview
     subjects offline.
   - `mobileKindFilters(connected)`: exposes all **7 formats** (`Chapter`,
     `Interactive`, `Article`, `Course`, `Video`, `Book`, `Poem`) when
     connected, and available preview formats offline.
   - `selectMobileResources(items, filters)`: intersects primary `topic` and
     `secondary_subjects`, `kind`, text search, `savedOnly`, and `dismissed`
     exclusion.
   - `isSafeHttpsUrl(value)`: enforces `https:` with no embedded credentials
     before calling `Linking.openURL`.

3. **Session State & Virtualized Feed (`apps/mobile/src/components/`)**
   - `discovery-session.tsx`: remembers resolved `CatalogEntry | PreviewResource`
     metadata in session memory (capped at 256 entries, preserving saved items)
     so saved live-catalog resources stay visible in **Library** and detail
     screens render immediately when navigated from Discover/Search. Remains
     explicitly session-only (resets on restart, no fake account sync).
   - `discovery-screen.tsx`: migrates Discover, Search, and Library to
     virtualized `FlatList`, adds horizontal scrollable Subject and Content-Type
     filter rails (`>= 44px` touch targets, `borderCurve: 'continuous'`),
     supports live Catalog v2 filtering with `AbortController` cancellation,
     cursor pagination (`Load more resources`), and honest loading /
     `unavailable` + `Retry catalog` states. Preserves honest 4-item offline
     preview mode when `EXPO_PUBLIC_API_ORIGIN` is unset.

4. **Native Resource Detail Route (`apps/mobile/src/app/resources/[id].tsx`)**
   - Registered in `apps/mobile/src/app/_layout.tsx` (`<Stack.Screen name="resources/[id]" />`).
   - Displays breadcrumb metadata, editorial title, source/publisher/note
     attribution, `secondary_subjects`, full description, honest external-browser
     notice for `Video` entries (no auto-play or tracking), session Save toggle,
     and explicit **Open original source** action with error/Retry handling.
   - Provides clean `Resource not found.` and `unavailable` + `Retry` recovery
     for invalid, missing, or unreachable IDs.

## Running Against the Live Development Preview API (Expo Go)

From a normal terminal (with pinned Node 24.22.1 / pnpm 10.34.2):

```bash
EXPO_PUBLIC_API_ORIGIN=https://polymatik-api-preview.remyoreo11.workers.dev \
  bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 dev:mobile
```

Or omit `EXPO_PUBLIC_API_ORIGIN` to run in zero-network offline preview mode.
For a local LAN API server (`http://<LAN-IP>:8787`), explicitly add
`EXPO_PUBLIC_ALLOW_INSECURE_HTTP=true`.

## Verification (Agent-Run, 17 December 2026)

- **TDD Red:** `node --test tests/contracts/catalog-mobile.test.mjs` failed with
  `ERR_MODULE_NOT_FOUND` for `apps/mobile/src/catalog.ts`.
- **Node Contracts:** `catalog-mobile.test.mjs`, `api-client.test.mjs`,
  `mobile-config.test.mjs`, `mobile-toolchain.test.mjs` → **18/18 passed**;
  all `tests/contracts/catalog*.test.mjs` → **68/68 passed**.
- **Mobile Jest Expo (iOS preset):** `tests/catalog-detail.test.tsx` (4/4),
  `tests/discovery.test.tsx` (8/8), `tests/navigation.test.tsx` (7/7) →
  **19/19 passed** (`3/3` suites).
- **TypeScript, Lint, Format & OpenAPI:** `tsc --noEmit` passed across root and
  all 6 workspaces (`mobile`, `api`, `web`, `api-client`, `domain-types`,
  `ui-tokens`), `eslint . --max-warnings 0`, Prettier `--check`, and
  `node scripts/generate-api.mjs --check` all passed.
- **Isolated-linking fix:** Added `jest.moduleNameMapper` for
  `^@babel/runtime/(.*)$` in `apps/mobile/package.json` (zero dependency or
  lockfile changes) so Jest resolves Babel helpers emitted when transforming
  sibling workspace packages (`packages/domain-types/src/catalog-v2.ts`).

## Out of Scope / Deferred

- Native mobile sign-in / Neon Auth OAuth (`M1-01` Expo compatibility ADR +
  `expo-secure-store` remains a separate gated ticket).
- Persistent device storage across app restarts (`AsyncStorage` / SQLite).
- On-device Expo Go iOS/Android rendered, VoiceOver, and Dynamic Type visual
  verification (must be confirmed on physical device / emulator).
