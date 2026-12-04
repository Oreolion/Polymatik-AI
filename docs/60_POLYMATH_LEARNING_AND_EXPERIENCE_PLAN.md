# Polymatik AI: learning, video and experience plan

3 December 2026. Owner-requested product and implementation plan. These are
proposed capabilities, not a claim that Learn, adaptive progress, a personal
idea graph or diagram generation already works. Web/backend remain first;
mobile follows a meaningful, verified web checkpoint.

## Product direction

Make Polymatik a place to discover something worth learning, understand where
to begin, work through it, and connect it to something else. A learner should be
able to answer four questions: **What should I learn next? Why this? What did I
actually do? How does it connect?**

The distinctive capability is a durable, inspectable learning journey joining
reviewed sources, prerequisite paths, personal work and interdisciplinary links.
Chat and attractive resource cards support that journey. The platform must not
claim expertise from a bookmark, viewing time or an ungraded reflection.

Video is a central learning medium. Success means it is easy to find, watch,
resume and apply an excellent lesson, and worthwhile to return for the next
one. Watch-time maximization and compulsory daily streaks are not success
criteria. Reading, interactive exercises, books and poems remain first-class.

## Actual starting point

| Surface | Inspected implementation | Remaining work |
| --- | --- | --- |
| Discover | Local format/subject/search controls in Explore all, For you and browser saves; ten-item pages; validated returns and optional public page restoration | Rendered/hosted acceptance and trustworthy whole-query counts |
| Format domain | Seven kinds: Chapter, Interactive, Article, Course, Video, Book, Poem; catalog and feed contracts accept kind | Textbook has no distinct classification; no false Textbook filter |
| Preferences | Optional welcome and Profile editor; up to five of fourteen persisted subjects | Learning intent, experience and preferred representations; separate reviewed schema |
| Catalog | Owner verifies 149 public resources and restricted-login/private-preservation checks on child and shared development | Rendered and hosted acceptance |
| Video | Intent-loaded embeds/source fallback; local ordered Watch later, opt-in browser notes, manual locators and separate activity markers (docs61) | Private account sync, consented observed resume, richer provider-error UX and rendered playback proof |
| Library | Separate account and browser scopes; private account APIs | Unified account saving hierarchy in feed, explicit migration/copy of browser saves |
| Learn | Disabled navigation item labelled Coming later | Reviewed paths, real progress, practice, return journey |
| Research | Authenticated source-reading boundary and synthetic HTTP tests | Rights-cleared corpus, restricted reader, retrieval evaluation and hosted service |
| Idea graph / diagrams | Product vision only | Reviewed concept relationships, private learner overlay, accessible renderer and correction controls |

The initially inspected filter path is `collection-context.ts` → `discover-client.tsx` →
`use-catalog-pages.ts` → `catalog-browser.ts` → same-origin catalog BFF → typed
product API → PostgreSQL. `CollectionFilters` currently contains only topic and
query. At that inspection, `ForYouFeed` accepted no format prop, although its shared feed request
supports kind. Filtering only the ten visible cards would miss eligible results.
This inspection identified the gap; the 3 December implementation below now
wires format through those boundaries. No full-query counts are fabricated.

## Inspiration, with a distinct purpose

[Deepstash's public product page](https://deepstash.com/) presents short source
ideas, a personal library and a personalized growth plan. Borrow the approachable
entry point and ease of keeping an idea. Give each concise editorial insight an
obvious route into the full source, a purposeful exercise and a connected path.
Do not copy its branding, text or licensed summaries. These observations concern
its public page; its authenticated learning flow was not tested.

[Karpathy's original HackerTube account](https://karpathy.bearblog.dev/hacker-tube/)
describes discovery from Hacker News recommendations, representative thumbnails,
local personalization, keyboard shortcuts and an exportable dataset. The original
[site](https://hackertube.org/) also exposes Watch later, History, Categories and
Playlists navigation. Independent similarly named sites are not evidence of
features in Karpathy's project.

For Polymatik, the useful lessons are a deliberately selected video pool,
transparent reasons, quick navigation and keeping discoveries. Add source and
editorial provenance, beginner suitability and links into learning paths.
Community popularity would be a discovery signal, never proof of scientific
accuracy. Do not automatically ingest HackerTube data, scrape thumbnails or
extract video frames/transcripts; licensing, provider policy, metadata accuracy
and an explicit import decision precede such a change.

## Information architecture and visual direction

Keep four primary destinations: **Discover, Learn, Library, Profile**. Search
belongs within the collection it searches. Introduce no duplicate Search tab.
Visitors can explore and inspect sources; sign-in is visible in the header and
required when saving account progress. Preserve the selected item/path through
sign-in with validated local return URLs.

Refine the existing Living Atlas: warm paper or deep ink canvas, Source Serif 4
headings, Source Sans 3 reading text, restrained teal accents and fine editorial
rules. Keep typography, spacing and interaction tokens shared across screens.
Use source artwork when approved and intentional typographic covers otherwise.
Never number a resource by a changing catalog total. Use numbered steps only
inside an explicitly ordered path.

Desktop Discover has a clear reading column and a useful context shelf. Compact
screens have one column and a filter sheet, with the current selections visible
outside it. Reduce decorative shelf copy when a useful Continue learning or
Related idea action is available. Each card has one dominant content action and
one understandable save action, with other options in an accessible menu.
Account and browser saves must remain distinguishable during this refinement.

Render theme before content and preserve it across tab/route changes, reload,
auth and system changes. Reserve artwork/player space to avoid layout jumps.
Use modest transitions, honor reduced motion, retain visible keyboard focus and
provide a non-motion equivalent for every state change.

## Format filtering: the first implementation bundle

Place **All formats, Videos, Articles, Books, Courses, Interactive, Chapters,
Poems** below the search/subject controls. Use a labelled select or compact sheet
on narrow screens instead of an overflowing wall of chips. A reviewed Textbooks
category joins once the classification below is ready. One format at a time is
the first contract-compatible choice; multiple selected subjects/formats need a
separate query/cursor design.

Subject, format and text combine with AND. Selecting Video under Physics returns
Physics videos across the queried collection. For you filters its bounded ranked
selection and says so; Explore all searches the complete published collection.
An empty For you filter offers Explore all with the same selections. Do not
quietly mix in unselected formats or rerank the current batch on every click.

Carry format through public and private requests, cancellation, SSR where the
URL selects filters, validated URL state, tab restoration, detail-return links
and cursor binding. Reset to page one when a filter changes. Back/forward and
return-from-resource restore the collection, filters and eligible page context.
Ignore invalid values safely and preserve old links/context records.

Keep ten items per page and a short final page. Announce loading/results and move
focus predictably after pagination without stealing it during typing. Clear
filters never clears saves or restores dismissals. Retry preserves intent.
Initially omit counts rather than counting only one page. A later bounded facet
query can count published results under the remaining filters, independently of
page position and without exposing held/private items.

**Textbook classification:** retain the existing kind contract initially. Plan
an additive, reviewed `book_type` classification for Book resources
(`textbook`, `general`, `unknown`), leaving Chapter/Course/Video orthogonal.
Textbooks selects Book + textbook; Books selects all Book resources. A named
textbook selection must bind to the same cursor/filter signature. Review the
actual catalog row by row, preserve canonical IDs/saves and never classify a
resource as a textbook from its title alone. Contracts, OpenAPI/client, SQL,
import validators and UI ship together after an approved development migration.
No Textbook chip appears as functional before that gate.

## Video as a complete learning experience

**3 December local slice:** docs61 implements the browser queue, opt-in local
notebook, manual locator and independent check-ins against existing video pages.
It does not claim account storage or observed player events. The remaining
player/account behavior below is planned; rendered playback remains open.

The video detail page becomes a calm watch workspace:

1. Title, creator/publisher, subject, editorial description and why this lesson
   matters appear before playback. Show duration, level, captions and chapters
   only when verified; otherwise omit them or state that they are unknown.
2. One Watch action intentionally loads the provider. Preserve official player
   controls and captions. A sticky desktop lesson outline sits beside, never on
   top of, the player. On phones the player precedes collapsible lesson notes.
3. Watch later and an ordered, editable session queue use canonical resource IDs.
   Moving between queue items pauses/unmounts the prior player. There is never
   competing audio or automatic playback of a different lesson.
4. Optional Remember my position stores resume state privately. Ask before
   enabling account history, show its scope, throttle writes and flush on pause
   or departure where reliable. A user can clear an item or all history. A plain
   embed with no playback API cannot promise observed resume tracking.
5. When the provider supports playback events, Add note can attach a validated
   timestamp and deep link. Manual timestamps are labelled manual. Notes auto-save
   with a visible retry state, never disappear silently, and stay private.
6. End with a small decision: try the lesson's exercise, explain one idea, continue
   the reviewed path, or finish for now. Watched and Practiced are separate states.

Use the existing YouTube integration first. Its official
[IFrame API](https://developers.google.com/youtube/iframe_api_reference) provides
player events and controls; adding it is a reviewed integration change, not a
promise that the current iframe already records position. Follow its
[embedded-player requirements](https://developers.google.com/youtube/terms/required-minimum-functionality),
including player identification/referrer behavior and visible controls. Do not
obstruct branding, remove ads, download content or substitute audio streams.
Keep third-party loads behind intent. Publisher-only links retain Open source
and manual study progress, without pretending to synchronize an external player.
Unavailable/private/region-blocked videos retain title, notes, queue and a source
fallback. No guessed replacement or transcript is served.

Video UX acceptance includes real desktop and phone playback, keyboard/caption
access, blocked third-party loads, invalid/unavailable IDs, account switches,
offline note retry and pause/resume. Mocked events are necessary for CI but do
not close the live playback gate.

## Learning each discipline from the beginning

Build **reviewed learning paths**, not an undifferentiated larger feed. Each path
states audience, outcomes, prerequisites, a genuine starting point, approximate
effort where known, sources and the reviewer/version. Each short step joins an
objective, an eligible resource or precise section, one activity and one next
action. Offer a text/visual alternative when an equivalent reviewed resource
exists; do not fabricate parity across modalities.

The goal is coverage across all supported disciplines. First audit all fifteen
for beginner coverage and show gaps honestly. Pilot one complete Mathematics
foundation path with a Physics bridge; then add Physics and Computing paths
before extending Chemistry, Biology, mind, society and humanities. Every public
path needs a reviewed sequence and resources at each step before advertising
that subject as learnable from scratch. No empty course shells marketed as
complete curricula. Readiness checks are optional and skipping is reversible.

Example to curate, not yet an approved curriculum: ratios/functions → rates of
change → motion → numerical simulation. An independent humanities entry might
start with how to read an argument, compare interpretations and examine source
context. The browse order is an orientation, not a claim that art, politics or
biology reduce to physics or that every discipline has identical prerequisites.

Cross-subject bridges answer a concrete question: What mathematical idea helps
explain motion? How does feedback connect engineering and physiology? Each
bridge labels whether it is a prerequisite, application, analogy or contested
interpretation, links to sources and explains the analogy's limits. Human review
is essential for scientific or interpretive claims. Keep sequential paths
legible; a graph is optional exploration, never the only navigation.

## Adaptive ranking and meaningful progression

Keep the current deterministic, capped, diversity-aware baseline. Evolve it using
explicit subjects, chosen paths, preferred formats, optional goals, dismissed
items and consented learning events. Explain reasons such as Selected Physics,
Next in your path or A connection to Computing. Keep an exploration allocation,
publisher/subject diversity, reset controls and an unpersonalized Explore all.

Represent four separate facts: **Saved**, **Started**, **Self-reported completed**,
**Practiced with an outcome**. A progress bar can say 3 of 8 path steps completed;
an assessment can show its own evidence and date. Neither means 38% mastery of
Mathematics. Preserve manual corrections, skipped steps, optional reflections,
resume and restart. Version path progress so editorial revisions do not erase a
learner's prior work or silently mark new content completed.

Adapt the next step to explicit feedback: too difficult offers a prerequisite;
too familiar offers an optional check or skip; prefer diagrams changes the
presentation; interested in a connection offers a reviewed bridge. Keep these
reversible. Viewing behavior alone must not assign intellectual ability, a
fixed learning style, a diagnosis or sensitive beliefs. Profile can inspect,
correct, disable and delete the information used for adaptation.

Any ranking change needs offline comparison with the current baseline: cold
start, sparse subjects, video-only, skipped interests, conflicting preferences,
repeat visits, withdrawn content and user isolation. Record relevance labels,
diversity, duplicates, explanation correctness and costs; synthetic coverage
alone is not evidence that recommendations improve learning.

## Personal idea atlas and adaptive diagrams

Use one reviewed concept model for paths, explanations and the graph. Public
nodes represent concepts/resources and typed, sourced relationships. A private
overlay records only the learner's selected paths, notes, practiced concepts
and explicitly saved connections. Do not expose another user's graph, note,
history or inferred interests through public APIs, counts or shared caches.

The first graph is a small 2D SVG neighborhood, with a keyboard-accessible list
and relationship table. Select a concept to see its explanation, source, relation
type and next resource. Filters distinguish Explored, Practiced and Planned;
no decorative node size implies mastery. Expand one neighborhood on demand,
cap nodes/edges and offer Reset view. Begin with tens of visible nodes, not a
force-directed universe of everything. No graph database or 3D dependency is
needed for the first version.

**Explain visually** on a lesson lets the learner choose a concept map, flowchart,
comparison table or labelled mechanism diagram. Start from reviewed templates
and structured concept data. Adapt detail, vocabulary and examples using the
current path, explicit prior knowledge and user-selected representation. Offer
Show simpler, Show mechanism and Connect to something I know. Preferred diagram
format is a preference to edit, not a permanent learner category.

The first version renders deterministic data-derived diagrams without an LLM.
Each node/edge has a source or is clearly labelled Learner note. Later optional
AI-assisted drafts require an explicit provider/runtime decision, structured
allowlisted output, evidence verification and a visible generated/unreviewed
status until approved. Never execute arbitrary SVG/HTML/JavaScript or Mermaid
directives supplied by content or a model. Diagrams need accessible text, source
inspection, correction/reporting, versioning and an honest unavailable state.
Save/export must exclude private notes unless the learner deliberately includes
them and sees the exact result. SVG export must be sanitized and self-contained.

Diagram evaluation covers correct relationships, missing assumptions, scientific
accuracy, source support, accessibility and whether people can complete a target
task. Assess adaptation against the same underlying facts so simplification does
not change a causal claim. A pretty graph or a valid citation is insufficient.

## Architecture and privacy

Preserve web BFF → independently authenticated Workers API → Hyperdrive → Neon
PostgreSQL. Managed Neon Auth remains identity. Product operations own path,
progress, queue, notes and preferences; Python/LangGraph owns separately bounded
research orchestration. Do not require the research model service to browse,
watch or finish a deterministic lesson.

Proposed additive domain groups, to design and review per ticket:

| Public, reviewed/versioned | Private, owner-scoped |
| --- | --- |
| learning_paths, path_versions, path_steps, step_resources | user_paths, step_progress, practice_attempts |
| concepts, concept_relationships, resource_concepts | user_concept_notes, saved_connections |
| verified video metadata and reviewed chapter references | watch_queue, playback_positions, timestamp_notes |
| resource book classification | learning_preferences and consent settings |

These are design candidates, not migration instructions. Reuse existing tables
where their semantics fit; avoid a generic event platform before it is needed.
Review migrations separately, rehearse on the fixed child and prove RLS/two-user
denials through the real restricted login. API contracts must validate bounds,
versions, idempotency, stale writes and canonical resource eligibility.

Cache eligible public metadata independently from private progress. Private
responses remain no-store; auth/database cache behavior stays controlled.
Use bounded reads, batched progress writes and stable cursor pagination. Lazy
load player/graph code only on the relevant interaction. No model call on scroll,
no per-frame database writes and no new paid provider or video-hosting pipeline.
Document consent, retention, export and deletion before collecting history.

## Ordered implementation checkpoints

Each row is a coherent deliverable, split into acceptance-testable tickets under
the existing M1/M2/M3 backlog. No task here authorizes unreviewed live migration,
provider integration, production publication or paid service.

| Order | Deliverable | Dependencies and tests before acceptance |
| --- | --- | --- |
| 0 | Permanent candidate catalog | docs59: ordered child then shared development; actual restricted login, 149 public, held/legacy/private preservation; rendered ten-item navigation |
| 1 | Discovery and format UX | Real subject+format+text filtering in Explore all/For you/browser saves, clear/reset, URL/return context, cancellation, pagination; contract and built Worker tests; keyboard/mobile/theme screenshots. Accurate README. No ranker changes |
| 2 | Complete video learning workspace | Queue + source context + player error recovery; then reviewed private resume/notes schema, real RLS and supported provider events. CI doubles plus actual playback/resume on desktop/phone. Consent and deletion verified |
| 3 | Beginner learning vertical slice | Reviewed path schema/API/Learn screens with one complete Mathematics path and a Physics bridge; save/start/skip/resume, versioned private progress, deterministic activity. Real two-user SQL, accessibility and end-to-end return journey |
| 4 | Explicit adaptive next steps | Inspectable goals/preferences, prerequisite alternatives and baseline-tested ranking updates; offline labels plus user correction/reset and no private leaks. Keep ordinary browsing and manual paths usable |
| 5 | Personal idea atlas + diagrams | Reviewed concept model, bounded SVG graph + list, private overlay, first two deterministic diagram templates linked to the pilot path; correctness/accessibility/source tests and rendered task walkthrough |
| 6 | Broader curriculum and grounded help | Expand only reviewed subject paths; separately complete rights-cleared evidence/reader/corpus/model hosting gates. Human labels and retrieval/claim-support evaluation before adaptive generated explanations |

Textbook classification is a small dependent ticket within the discovery
checkpoint once metadata review is ready. Do not delay existing-format controls
for it, and do not present it as supported until its full data path passes.

Before each GitHub checkpoint: lint, relevant TypeScript, deterministic contracts,
built API/web integration and changed UI browser checks with captured output.
New schema work also needs approved real SQL preservation/isolation proof.
Playback, graphs and theme behavior cannot be accepted from SSR strings alone.
Preview deployment gets exact-build smoke and signed-in browser checks;
production remains a separate owner decision and release gate.

## Release review and measures

Review at 360, 768 and 1440px, 200% zoom, light/dark/system themes, keyboard-only,
reduced motion and a screen reader. Check an unsigned first visit, skipped
onboarding, returning learner, revoked session, account switch, slow network,
empty filter, unavailable source and stale path version. Preserve browser saves
when account operations fail. No spinner should erase recoverable learner work.

Measure find-a-suitable-resource success, filter/back-navigation errors, player
start failures, resume accuracy, path start/return, exercise outcomes and useful
cross-subject exploration. Collect only reviewed minimal telemetry. Establish
baseline task times and production-like payload/latency measurements before
setting numeric improvement targets. Use limited, labelled user testing before
claiming the experience is excellent or learning has improved.

Payments remain deferred by the source of truth. Do not add billing gates now.
Potential later premium tools include expensive assisted research or large
personal diagram collections, subject to actual cost/demand and owner decision;
ordinary exploration, source access and basic learning continuity form the core.

## Next specific implementation

Checkpoint 0's ordered child/shared SQL gates are owner-verified. Checkpoint 1 is
now implemented locally: native labelled selectors, intersecting format/subject/
search, typed public/private requests, ten-item pagination, old-session support,
validated URL/resource-return context and optional public page restoration.
Root/contracts, types/lint/format and build checks are recorded in docs24; actual
built API/web Worker checks pass 26/26. Rendered/mobile/keyboard/theme acceptance
is still open because the browser access host is unavailable. No new deployment.

Checkpoint 2's browser-local video workspace is now implemented (docs61), with
queue, explicit notebook storage and independent check-ins. Checkpoint 3 has a
local-only editorial draft (docs62), rather than a published curriculum. The
combined push checkpoint and remaining rendered/playback/editorial gates are in
[docs63](63_DISCOVERY_LEARNING_CHECKPOINT.md). The preview artifact keeps Learn
disabled. No broader video, account-progress or adaptive-learning completion is
claimed from these local slices.

Next: inspect the rendered filter/video journey and review the five-step draft;
then implement separately scoped private study storage, with revision conflicts,
explicit browser-to-account copying and reviewed two-user SQL proof. Do not add
automatic player tracking or promote the curriculum as a substitute for these gates.
