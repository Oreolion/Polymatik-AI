# Discovery and video study checkpoint — 4 December 2026

**Push follow-up:** the owner committed this checkpoint as `f426b96`. CI run20
failed homepage content validation despite HTTP200; the owner's subsequent
normal-terminal smoke passes all nine hosted checks without an app deployment
change. Cause remains unknown. The small diagnostics follow-up now identifies
which homepage requirement fails, with all checks/deadlines retained and no
automatic retry. Agent focused/config/artifact20/20, root types and repository
lint/format pass; details are in docs24. GitHub's failed status still needs a new
passing run. The local staging manifest now contains only this follow-up's files,
since the original47-file checkpoint is committed. Owner prompt remains excluded.

The owner requests a substantial checkpoint worth pushing. This groups the
existing catalog rollout operator, complete format-filter flow and video study
workspace. The first learning path is included for local editorial review and
stays disabled in the hosted preview. This is a development review checkpoint,
not production readiness or accepted rendered learning efficacy.

The alternative was another private-progress feature with a new schema and live
SQL gate. Completing the current end-to-end delivery validation gives a coherent
review point first. No additional provider or dependency is needed.

## Resulting behavior

- Discover combines subject, format and search, retains ten-item pages and safe
  resource-return context. For you explains its bounded scope; Explore all
  searches the complete catalog. Supported formats follow the existing schema;
  Textbook is not a separate classification yet.
- Video resources keep intent-loaded playback and source fallback. An ordered
  Watch later queue and opt-in browser notebook offer manual timestamps,
  independent Watched/Practiced check-ins, retry, download and deletion. These
  are shared-browser records, including after sign-out, rather than account sync
  or automatic playback tracking.
- Resource-detail illustrations are capped at 560px wide and 280px high. Feed
  thumbnails and video-player geometry are unchanged.
- `/learn` contains a five-step, versioned functions-to-motion editorial draft,
  original numerical practice and reversible optional browser progress. It
  requires exact server `LEARNING_PATH_PREVIEW=draft-v1`, with noindex and a
  visible draft label. Only ignored local configuration enables it. Human
  curriculum review is still required before publication.
- The explicit catalog operator is included in the code checkpoint. The owner
  already verified its committed child/shared-development rollout: 149 public
  resources, ten aliases, restricted application login and private preservation.
  Those SQL gates must not be repeated. No corpus was activated.

## Delivery validation added at this checkpoint

`scripts/cloudflare-preview.mjs` now runs a local artifact test after its existing
API/web dry runs. The test loads the actual isolated preview web build in
Miniflare/workerd, preserves its fixed public origins and service binding, and
supplies only a bounded synthetic catalog. Public-network fallback throws. It
also verifies generated local variables are absent/empty and the draft flag is
excluded. No Neon, Google, YouTube or Cloudflare deployment is contacted.

The same bounded, credential-free smoke script runs nine v2 reads locally and
after the existing development-preview deployment: health, catalog, homepage,
resource detail, two unsigned-account denials, closed Learn, ten Video results
and a video detail with notebook/queue shell and no pre-intent iframe. It checks
escaped source titles without printing response contents. Browser interaction,
Google login and real playback remain separate checks.

Negative tests exposed a shared validation gap: a terminal catalog page with no
cursor could contain the wrong format. `isCatalogPageForQuery` now validates every
item against the requested kind before accepting either terminal or continued
pages. Its regression tests retain existing identity/cursor validation. No wire
schema, ranking policy or generated contract changed.

The existing CI entry point already invokes `build:preview:check` before deploying
the development API/web and runs the smoke script afterward. No workflow or
provider configuration was edited. A checked master push triggers that configured
development preview, not the Neon production branch.

## Agent-run evidence

Windows, isolated Node 24.22.1, existing dependencies; no installation:

| Check | Result | Capture |
| --- | --- | --- |
| Root package test arguments | 377/377, zero failures/skips; 87518ms | `.cache/checkpoint-tests.txt` |
| Smoke/config focused checks | 18/18 | `.cache/checkpoint-focused.txt` |
| Root TypeScript | exit 0 | `.cache/checkpoint-types.txt` |
| All six workspace typechecks, their installed compiler | exit 0 each | `.cache/checkpoint-workspace-types.txt` |
| OpenAPI generation | current | `.cache/checkpoint-generation.txt` |
| Normal web build | Build complete | `.cache/checkpoint-web-build.txt` |
| Isolated preview web build | Build complete | `.cache/checkpoint-preview-web-build.txt` |
| Rebuilt API/web Miniflare/workerd | 27/27, zero failures/skips; 30226ms | `.cache/checkpoint-runtime.txt` |
| Isolated artifact smoke | 1/1 test; all nine reads pass; public outbound count 0 | `.cache/checkpoint-artifact.txt` |
| Repository ESLint / Prettier | exit 0 / all matched files pass | `.cache/checkpoint-lint.txt`, `checkpoint-format.txt` |
| Curated file/ignore and credential-pattern review | 47 files; no findings; owner prompt excluded | `.cache/checkpoint-file-review.txt` |

Raw captures and the current entry of docs24 distinguish all checks. Runtime fixtures are deterministic;
these results are not a live database, rendered accessibility or hosted receipt.

The artifact test initially rewrote the web request to localhost while retaining
the packaged public auth origin, correctly returning 403. The harness now
dispatches the original public URL directly into local workerd, retaining the
origin guard rather than changing expected status or weakening app policy.

The combined packaging command stops in the API dry run because the sandbox
cannot read an ancestor directory. Capture: `.cache/checkpoint-package.txt`.
Its web build and local artifact test were run independently. Neither Wrangler
packaging step is accepted from that partial run. The first convenience compiler
resolver also hit TypeScript 7's export map; the corrected runner uses the package's
declared compiler entry. No dependency repair was needed.

## Owner commands before pushing

From the project root, run the complete packaging check in your normal terminal:

```bash
bash scripts/node24.sh node scripts/cloudflare-preview.mjs
```

It must finish with `Preview configuration, packaging and local artifact
checkpoint smoke passed.` It performs dry runs and local fixture tests only.
If it fails, retain the final output and stop before the push.

Git metadata is read-only in this agent environment. The local
`.cache/push-checkpoint-paths.txt` manifest lists this checkpoint's files using
literal Git pathspecs. It excludes `docs/prompt.md`, which is the owner's separate
edit, and excludes ignored configuration, credentials, dependencies and output.
Inspect/stage with:

```bash
git add --pathspec-from-file=.cache/push-checkpoint-paths.txt
git diff --cached --stat
git diff --cached --check
```

Then commit and push the reviewed checkpoint:

```bash
git commit -m "Add discovery filters and video study workspace"
git push origin master
```

Do not run `git init`, force-push, rerun SQL, or broadly add generated directories.
The manifest is local to this checkout; regenerate/review it if files change
before staging. CI and exact-new-commit hosted smoke must succeed before claiming
delivery. Existing healthy preview pages do not establish delivery of this diff.

## Remaining acceptance and next implementation

The browser access host remains unavailable; no new screenshot or rendered
acceptance is claimed. Review filters/back navigation, mobile/keyboard/themes,
video playback and consent/fallback, notebook/queue recovery, signed-in account
switching and the local Learn draft. Docs61/62 provide the task walkthroughs.
Do not enable hosted Learn until human curriculum and rendered review pass.

Next coherent capability: private account study continuity. Reuse catalog IDs and
verified identity; review an additive schema, revision conflicts, explicit
browser-copy/delete controls and two-user isolation before any development SQL.
Automatic player tracking, adaptation/mastery claims and more curriculum are
separate dependencies, not implied by browser check-ins.

Rollback code via a normal revert and rebuild; keep Learn disabled. Preserve
browser exports/keys, existing migrations, catalog identities and all private
records. A code revert does not undo the owner-accepted catalog rollout. No new
schema, assets, dependencies, provider, model, ranker or production change is
introduced by this delivery-validation slice.
