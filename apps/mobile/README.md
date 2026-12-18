# mobile

Expo Router and React Native presentation for Polymatik AI. M0-03 prepares the
canonical Discover / Search / Library / Learn / Profile native tabs, a separate
sign-in placeholder, unknown-route recovery and shared light/dark tokens.

**M3-02d:** Signed-in **Learn** (`Notes & Review` tab) now includes an explicit
**Account sync** panel backed by `GET/PUT /v2/learn/paths/{id}` via
`@polymatik/api-client`, `@polymatik/domain-types/learn-account`, and
`apps/mobile/src/learn-account.ts`. Signed-in users can explicitly **Save to
account**, **Load from account**, or **Clear account record** (tombstone) with
optimistic-revision `409 learn_conflict` draft preservation and on-demand
**Reload account copy** recovery. Zero silent background sync; progress never
scores mastery; signed-out sessions remain strictly local.

**M3-02m:** The **Learn** tab (`/(tabs)/learn`) now provides a focused mobile
Learn & Study workspace modeled on Udemy and DeepLearning.AI mobile patterns:
top course progress bar (`X of 5 lessons completed`), smart **Continue /
Review** resume CTA with transparent reasoning, collapsible prerequisites &
outcomes, and a 3-tab segmented switcher (**`Lesson`** | **`Curriculum`** |
**`Notes & Review`**). Supports the five-step draft Mathematics-to-Physics path
(`apps/mobile/src/learn.ts`), Lesson 3's interactive secant-window micro-lab
(`h = 1, 0.5, 0.1, 0.01`), validated HTTPS primary readings with error/Retry,
inline numerical Concept Checks with worked explanations, reversible status
(`Planned`/`In progress`/`Completed`/`Skipped`), self-reported confidence and
revisit flags, 2,000-char per-lesson reflection notes (preserved across tab
navigation in `DiscoverySession`), scoped progress/notebook resets, and a live
signed-in **Watch later** video study queue manager (`Up`/`Down`/`Remove`/Open)
right inside **Curriculum**. Progress and reflections stay in-session and never
claim assessed mastery or alter discovery ranking.

**M1-05m-c:** Signed-in **Video Resource Detail** (`/resources/[id]` when
`kind === 'Video'`) now includes a private **Video study** workspace backed by
`GET/PUT /v2/study/notes/{id}` and `GET/PUT /v2/study/queue`. Supports a bounded
20-item Watch later queue, plain-text notes (up to 8,000 characters), manual
`mm:ss` / `hh:mm:ss` timestamps, independent **Watched** / **Practiced**
reminders (never auto-tracking playback or claiming mastery), tombstone
deletion, and optimistic-revision `409 study_conflict` recovery that retains the
local draft until explicit reload. Non-video resources do not mount the panel.

**M2-04m:** Signed-in **Resource Detail** (`/resources/[id]`) now includes a
native **Resource research** deep-dive panel backed by `POST /v2/evidence/search`
via `@polymatik/api-client` and `@polymatik/domain-types/evidence`. Questions
(1–32 words, max 500 characters) are sent privately as POST bodies only (never
placed in URLs or saved locally), with live **Cancel** (`AbortController`),
**Retry** after cancel or transient unavailability, clickable validated HTTPS
citation/license links with error/Retry handling, honest `no_evidence` /
`quotation_unavailable` states, and always-displayed `limitations`. Signed-out
users see an honest sign-in prompt with zero network calls.

**M1-05m-b:** Authenticated mobile account parity is now implemented using the
verified SecureStore Bearer token: signed-in Discover gains an **`Explore all` /
`For you`** segmented view with transparent recommendation reasons (`Matches
your interest in <subject>` / `Broadens your exploration`), `FEED_CHANGED`
recovery, and persisted account dismissals with Undo; signed-in **Library** and
**Resource Detail** save/remove directly against the user's private Account
Library (`GET/PUT/DELETE /v2/library`); and signed-in **Profile** lets users
select up to 5 of the 14 persisted subjects (`PUT/DELETE /v2/interests`).
Anonymous session saves stay strictly separated when signed out.

**M1-01m-b:** Native Google sign-in via system browser (`expo-web-browser`
`ASWebAuthenticationSession` / Chrome Custom Tabs), PKCE S256 (`expo-crypto`),
and hardware-backed `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`) is
now implemented. Set both `EXPO_PUBLIC_API_ORIGIN` and
`EXPO_PUBLIC_AUTH_ORIGIN` (e.g., `https://polymatik-api-preview.remyoreo11.workers.dev`
and `https://polymatik-web-preview.remyoreo11.workers.dev`) to enable Google
sign-in on `/sign-in` and Profile; leave `EXPO_PUBLIC_AUTH_ORIGIN` unset to keep
the honest offline preview placeholder. Sign-out revokes the opaque session
token on Neon Auth immediately and deletes it from SecureStore. See
[docs/74](../../docs/74_MOBILE_AUTH_COMPATIBILITY_ADR.md).

**UI-08 / M1-05m:** Discover, Search and Library now support the shared
Catalog v2 API (`GET /v2/resources`, `GET /v2/resources/{id}`) via
`@polymatik/api-client`, virtualized `FlatList` rendering, horizontal subject
(`subjectBrowseOrder`, 15 subjects) and content-type (`Chapter`, `Interactive`,
`Article`, `Course`, `Video`, `Book`, `Poem`) filter rails, cursor pagination
(`Load more resources`), and a native Resource Detail screen (`/resources/[id]`)
with full attribution, publisher/secondary subjects, session Save, and validated
HTTPS **Open original source** retry handling. Set
`EXPO_PUBLIC_API_ORIGIN=https://polymatik-api-preview.remyoreo11.workers.dev`
(or a LAN origin with `EXPO_PUBLIC_ALLOW_INSECURE_HTTP=true`) to browse the
live 149-item development catalog; leave it unset for the honest 4-item offline
preview. Session saves reset on app restart and do not sync with web. Learn,
Profile and `/sign-in` remain honest placeholders until a separate native auth
ADR is completed. See [docs/72](../../docs/72_MOBILE_CATALOG_V2_AND_DETAILS.md).

**UI-02 (historical baseline):** Discover, Search and Library first introduced
the Living Atlas 4-item preview. Filter four source-attributed resources,
save/remove for this app session, dismiss/Undo, open original links with
failure/Retry, and use the sun/moon appearance button. Session saves reset on
app restart and do not sync with web. Learn/Profile and sign-in remain honest
placeholders. No identity provider, server catalog, API connection, learning
assessment or publishing configuration.

The current project uses SDK 58 to match the owner's Expo Go client. Agent
Router/component tests passed 15/15. The owner completed the terminal regression
and iOS/Android export, then confirmed basic iPhone interactions on 25 October.
Current results are recorded in [docs/37](../../docs/37_MOBILE_DISCOVER_UI.md);
the earlier M0-03 phone/export checks cover the historical scaffold only.
Android runtime, VoiceOver and responsive screenshot proof remain outstanding.

Use Node 24.22.1 through the isolated project launcher and pnpm 10.34.2.
The earlier Node 24.0.0 override is insufficient for the current engine range.
Dependencies follow SDK 58: Expo 58.0.16, React Native 0.88.0 and React 19.3.0.
The mobile React version follows Expo's compatibility table; web keeps its
separately pinned version. Exact pins are in package.json and the root lockfile.
No generator, custom native build or native permission request is needed here.

From the repository root, finish installation and checks using
[the current repair runbook](../../docs/37_MOBILE_DISCOVER_UI.md), then run
`bash scripts/node24.sh npx.cmd --yes pnpm@10.34.2 dev:mobile` and scan its QR code with the iPhone Camera. Both devices must
reach each other on the local network. Leave Metro running while testing.

`pnpm test:mobile` uses Jest Expo's iOS preset and the actual route directory;
it covers discovery interactions, save sharing/reset, source-link failure/Retry,
sun/moon state, sign-in/return, all tab destinations, fabricated identity query
parameters and unknown-route recovery. Inactive native tabs mount eagerly;
interaction assertions are scoped to their route instead of querying controls
from the whole rendered tree. These are JavaScript integration tests,
not evidence of native rendering. Test files stay outside `src/app`.

Metro uses Expo's monorepo defaults with pnpm's isolated installation. No custom
watch folders, resolver rewrites or hoisting changes are introduced. The native
SDK's TypeScript declaration checking follows Expo's `skipLibCheck` default;
strict checking of application source and tests remains enabled.

The cold SDK startup/navigation integration case has a 90-second Jest deadline;
element-query deadlines remain unchanged. The latest 15-test pass uses SDK 58.
Local CI configuration runs this suite and the full Hermes bundle export; no
remote CI run or native app build is claimed from these tests. The separate
owner iPhone check must verify startup, navigation, appearance and larger text
again after the SDK 58 repair.
