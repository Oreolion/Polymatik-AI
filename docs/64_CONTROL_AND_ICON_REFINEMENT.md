# Web controls and icons — 4 December 2026

The owner reports cramped, inconsistent buttons and requests a broader UI finish,
including Google branding. This ticket refines the existing web flows: Discover,
resource details, private/browser Library, Profile, welcome, sign-in, video study,
research and the locally gated Learn draft. Native mobile stays parked.

## Findings and changes

The shared `.detail-primary` and `.detail-save` classes supplied colors, while
their layout/padding/border styles required a `.detail-actions` parent. Standalone
sign-in, notebook, retry and learning controls could therefore render as flat,
un-padded controls. Both classes now carry their own complete geometry. Existing
form-specific and compact variants retain their deliberate sizing.

| Control | Treatment |
| --- | --- |
| Primary / secondary action | At least 48px high; 12px × 20px padding, 8px radius, centered label and icon; wrapping rather than clipping |
| Feed, recovery, removal, quiet settings | At least 44px high; 10px × 14px padding, visible boundary and consistent label rhythm |
| Queue icon actions | At least 44px target, 18px decorative SVG, explicit accessible action name |
| Google sign-in | Shared 48px button, supplied gradient mark at 20px, white background and visible text; responsive width |
| Disabled / pending | Native disabled behavior; unavailable and busy cursor treatments; hover styling applies to enabled actions |
| Narrow screens | Pagination and action rows wrap; notebook/settings actions can occupy a row; long labels retain readable spacing |

`globals.css` keeps the Living Atlas palette, editorial typography and existing
focus outlines/reduced-motion behavior. Primary labels use the theme's tested
`onAccent` token. Textarea typography now inherits the same body face. No font
service, icon library, animation package or new design framework is introduced.

`action-icon.tsx` provides small local stroke glyphs for source, save, check,
download, retry, queue ordering/removal, play and sign-out. Visible action text
and existing accessible names remain. Decorative SVGs are hidden from assistive
technology; queue-only actions preserve their resource-specific `aria-label`.
Icon meaning does not invent watch completion or mastery.

The same `GoogleSignInButton` is used on `/sign-in` and Profile. It receives the
existing caller's handler and busy/disabled state; OAuth/session behavior is
unchanged. Its label stays meaningful during loading and the image is decorative.
The owner downloaded the official image after agent networking blocked it.
The 200 × 204px, 33,661-byte gradient mark was inspected and is served locally
with `object-fit: contain`, preserving its proportions/colors. Provenance/hash:
`apps/web/public/brand/README.md`. Google retains its brand rights. Guidance:
https://developers.google.com/identity/branding-guidelines.

## Verification and remaining review

Tests guard standalone action geometry, actual SSR of the shared Google control
in idle/busy states, and the local PNG signature/size. The built Worker must also
serve the logo successfully as a PNG. These are regression guards, not computed
browser-layout or accessibility certification. Exact final commands/results and
limits are recorded in docs24.

Both Computer Use entry points fail to start their helper with Windows error3
(path not found). No screenshot or rendered acceptance is claimed. A local
fixture uses the actual controls and video workspace without real account calls:

```bash
bash scripts/node24.sh node tests/helpers/catalog-video-browser.mjs --port=5194
```

Open `http://127.0.0.1:5194/`. The Google preview action reports a local confirmation
and never signs in. Check 320/768/1440px, light/dark, 200% zoom, keyboard focus,
long labels, disabled states, note/queue controls and clear-filter/undo recovery.
Use the real local app afterward to check managed sign-in and signed-in Profile.
No isolated fixture establishes Google callback or deployed asset acceptance.

## Scope and recovery

No API, schema, migration, private record, ranking, dependency or provider setting
changes. Existing browser notes/saves remain in their original stores. The draft
Learn publication gate remains unchanged. No deployment or Git write ran.
Rollback is a normal code/asset revert and rebuild; retain learner data. Future
components should reuse self-contained action classes rather than depend on a
particular parent for padding. A semantic button-component migration can be
reviewed separately if the app grows; this change does not rewrite handlers.
