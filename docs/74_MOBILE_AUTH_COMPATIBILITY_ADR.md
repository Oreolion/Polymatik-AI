# 74 — ADR: Mobile Authentication Compatibility (`M1-01m` — Expo + Neon Auth + Workers API)

- **Date:** 17 December 2026
- **Status:** Accepted & Implemented Locally (`M1-01m-b` Verified Offline; Live Device/Preview Sign-In Check Pending)
- **Tickets:** `M1-01m-a` (ADR & Spike), `M1-01m-b` (Live Mobile PKCE Sign-In + SecureStore + Mounted Bearer API)
- **Related Docs:** [docs/39](39_WEB_AUTH_AND_PROFILE.md), [docs/72](72_MOBILE_CATALOG_V2_AND_DETAILS.md), [docs/22](22_ADR_AND_DECISION_LOG.md)

## 1. Context

Web accounts already run on **Neon-managed Better Auth** (`NEON_AUTH_BASE_URL`)
through the same-origin web BFF (`AUTH_PUBLIC_ORIGIN`), and `apps/api`
independently revalidates the single opaque `neon-auth.session_token` cookie via
`GET ${NEON_AUTH_BASE_URL}/get-session?disableCookieCache=true`
([managed-session.ts](../apps/api/src/managed-session.ts)).

Before enabling signed-in mobile **Library**, **Interests**, **For you**, and
**Study** on `apps/mobile` (Expo SDK 58 / Expo Go), we inspected the actual
runtime boundaries across `apps/api`, `apps/web`, `packages/api-client`, and
Expo SDK 58's bundled native modules (`apps/mobile/node_modules/expo/bundledNativeModules.json`)
and identified three concrete compatibility constraints:

1. **API Bearer Verification Not Yet Mounted (`apps/api/src/worker.ts`):**
   - `packages/api-client/src/index.ts` sends `Authorization: Bearer <token>`
     with `credentials: 'omit'` on all private endpoints.
   - `apps/api/src/index.ts` already dispatches `verifyBearer(token)` when
     provided, **but** `apps/api/src/worker.ts` currently mounts only
     `verifySession: createManagedSessionVerifier(env)` (cookie-only).
2. **Non-GET Private Mutation Origin Gate (`apps/api/src/index.ts:246`):**
   - `if (privateRoute && request.method !== 'GET' && !originAllowed)` returns
     `403 origin_forbidden` to prevent browser cookie CSRF.
   - Native iOS/Android `fetch` does not send a browser `Origin` header. Any
     non-GET private mutation from mobile (`PUT /v2/library/{id}`,
     `PUT /v2/interests`, `POST /v2/feed`, `PUT /v2/feed/dismissals/{id}`,
     `PUT /v2/study/...`) requires an explicit CSRF-safe Bearer rule: allow
     omitted `Origin` **only** when `Authorization: Bearer` is present **and**
     `Cookie` is strictly absent (preserving 100% browser cookie-CSRF blocking).
3. **Neon Auth Trusted Domains vs. Native Deep Links & Expo Go:**
   - Neon Auth redirects OAuth callbacks only to origins registered in its
     branch trusted-domain allowlist (`https://...`), and returns a
     `neon_auth_session_verifier` query parameter handled by `@neon/auth`.
   - Expo Go uses ephemeral LAN URLs (`exp://<LAN-IP>:8081`) during local
     development and custom URL schemes (`polymatik://auth/callback`) in builds.
   - All required native auth modules are **already bundled in Expo Go SDK 58**
     (zero custom native build required):
     - `expo-secure-store` (`~58.0.2`) — iOS Keychain / Android Keystore
     - `expo-web-browser` (`~58.0.6`) — `ASWebAuthenticationSession` / Chrome Custom Tabs
     - `expo-crypto` (`~58.0.7`) — CSPRNG state and PKCE S256 verifier

## 2. Options Considered

### Option A (Recommended): Opaque Session-Token Bearer Exchange via Trusted Web Origin + Live Neon Revalidation

1. **System Browser OAuth Handoff (No Embedded WebView):**
   - Mobile generates a fresh CSPRNG `state` and PKCE `code_verifier`
     (`expo-crypto`), then opens `WebBrowser.openAuthSessionAsync` to a
     dedicated, bounded handoff endpoint on the already-trusted
     `AUTH_PUBLIC_ORIGIN` (e.g., `/api/auth/mobile/start` -> Neon Auth Google
     OAuth -> `/api/auth/mobile/complete`).
   - Because Neon Auth only sees our already-trusted HTTPS `AUTH_PUBLIC_ORIGIN`,
     no wildcard schemes or ephemeral LAN Expo Go IPs are added to Neon's
     trusted domains.
   - On completion, the web handoff redirects to
     `polymatik://auth/callback?code=<single-use-exchange-code>&state=<state>`
     (**never** placing raw session tokens in deep-link URLs).
   - Mobile validates the callback URL via `parseMobileAuthCallbackUrl(url, state)`
     and exchanges `(code, code_verifier)` over HTTPS `POST` for the opaque
     `neon-auth.session_token`, storing it exclusively in hardware-backed
     `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`).
2. **Live Revocable Bearer Verification on `apps/api`:**
   - `apps/api/src/worker.ts` mounts `verifyBearer: createManagedBearerVerifier(env)`.
   - `createManagedBearerVerifier` validates strict token syntax
     (`/^[A-Za-z0-9._~%+/=-]{1,4096}$/`, blocking whitespace/semicolons/cookie
     injection before touching Neon) and revalidates against
     `${NEON_AUTH_BASE_URL}/get-session?disableCookieCache=true`.
   - **Sign-out revokes the session immediately** on both web and mobile with
     zero unrevocable JWT window and zero new identity providers.
3. **CSRF-Safe Origin Rule for Native Mutations:**
   - In `apps/api/src/index.ts`, allow omitted `Origin` on non-GET private
     routes **only** when `Authorization: Bearer ...` is present **and**
     `request.headers.get('cookie') === null`. Any request carrying a `Cookie`
     header or a disallowed `Origin` header remains rejected with `403`.

### Option B (Rejected): Neon Auth EdDSA JWT (`NEON_AUTH_JWKS_URL`)

- **Why rejected:** Neon Auth JWTs have a 15-minute expiry and cannot be
  revoked on sign-out before expiration. That weakens the live-revocation
  invariant established in [docs/39](39_WEB_AUTH_AND_PROFILE.md) while still
  requiring an OAuth handoff and refresh flow.

### Option C (Rejected): Introduce a Second Mobile IdP (Clerk / Supabase / Self-Hosted Auth)

- **Why rejected:** Violates single-issuer architecture (`neon_auth` already
  owns user identities across PostgreSQL tables), creates account-splitting
  risks, and requires unapproved external provider/cost commitments.

## 3. Narrow Spike Implemented in `M1-01m-a` (Additive & Unmounted)

- [apps/api/src/managed-session.ts](../apps/api/src/managed-session.ts): Added
  additive, **unmounted** `createManagedBearerVerifier(env, options?)` sharing
  the exact same Neon Auth revalidation, 5s timeout, 64 KiB body cap, user/session
  ID agreement, and expiry enforcement as `createManagedSessionVerifier`.
  `apps/api/src/worker.ts` and `apps/api/src/index.ts` remain **unchanged**.
- [apps/mobile/src/auth.ts](../apps/mobile/src/auth.ts): Pure TypeScript mobile
  auth boundary (`resolveMobileAuthConfig`, `parseMobileAuthCallbackUrl`,
  `isValidOpaqueBearerToken`, `MobileTokenStore`, `createMemoryTokenStore`,
  `loadMobileAccountSummary`) with zero new dependencies.
- [tests/contracts/auth-mobile-boundary.test.mjs](../tests/contracts/auth-mobile-boundary.test.mjs):
  4 TDD tests exercising real `createApi({ verifyBearer })` for two-user
  isolation, immediate revocation, cookie-injection blocking, expiry/outage
  fail-closed behavior, and strict deep-link callback validation.

## 4. Verification (Agent-Run, 17 December 2026)

- **TDD Red:** `node --test tests/contracts/auth-mobile-boundary.test.mjs` failed
  with `ERR_MODULE_NOT_FOUND` for absent `apps/mobile/src/auth.ts`.
- **Auth Contracts:** `node --test tests/contracts/auth*.test.mjs` → **29/29 passed**.
- **API Worker Runtime:** `POLYMATIK_RUNTIME=miniflare node --test tests/contracts/api-runtime.test.mjs`
  → **7/7 passed**.
- **Mobile Jest Expo:** `tests/catalog-detail.test.tsx`, `tests/discovery.test.tsx`,
  `tests/navigation.test.tsx` → **19/19 passed** (`3/3` suites).
- **TypeScript, Lint & Format:** `tsc --noEmit` (`apps/api`, `apps/mobile`, root),
  `eslint . --max-warnings 0`, and Prettier all passed.

## 5. Mandatory Owner Approval Gate Before `M1-01m-b`

Implementing live mobile sign-in (`M1-01m-b`) requires explicit owner sign-off on:

1. **Installing SDK 58 bundled packages** (`expo-secure-store@58.0.2`,
   `expo-web-browser@58.0.6`, `expo-crypto@58.0.7`) in `apps/mobile/package.json`
   and updating `pnpm-lock.yaml` (all three work in Expo Go SDK 58).
2. **Mounting `createManagedBearerVerifier`** in `apps/api/src/worker.ts` and
   enabling the Bearer-present + Cookie-absent rule for non-GET private routes
   in `apps/api/src/index.ts`.
3. **Adding the short-lived PKCE mobile OAuth handoff route** on `apps/web`
   (using existing `AUTH_PUBLIC_ORIGIN` and `NEON_AUTH_BASE_URL` — no new
   provider credentials, no database migration required unless persisting
   exchange codes in Postgres/KV rather than HMAC-signed short-TTL tokens).

## 6. Rollback Plan

Revert `createManagedBearerVerifier` in `apps/api/src/managed-session.ts`,
remove `apps/mobile/src/auth.ts`, `tests/contracts/auth-mobile-boundary.test.mjs`,
and this ADR. Zero runtime routes, cookies, SQL schemas, or packages are affected
by `M1-01m-a`.

## 7. Primary References

- Expo SDK 58 bundled native module manifest (`apps/mobile/node_modules/expo/bundledNativeModules.json`)
- [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/)
- [Expo WebBrowser (`openAuthSessionAsync`)](https://docs.expo.dev/versions/latest/sdk/webbrowser/)
- [Neon Managed Auth](https://neon.com/docs/auth/overview) & [Trusted Domains](https://neon.com/docs/auth/guides/configure-domains)
