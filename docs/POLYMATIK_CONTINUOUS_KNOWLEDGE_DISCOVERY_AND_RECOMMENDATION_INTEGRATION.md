# Polymatik AI — Continuous Knowledge Discovery and Hybrid Recommendation Integration

**Owner implementation handoff | 8 December 2026**  
**Repository:** `Oreolion/Polymatik-AI`  
**Inspected branch and commit:** `master`, `3c6e84cc90f1ece827afa08947e30cc7caa0d2f5` (8 December 2026, 13:06 UTC; “new upgrade to app;”)  
**Status:** Proposed implementation specification for owner review. Not an authorization to deploy, provision paid services, write remote SQL, publish candidates or change private data.

## 0. Instructions to the coding agent

I have completed and passed the Mercor Academy capstone. I want to take the real educational-resource research and curation workflow developed in that project and integrate it into Polymatik AI as a reusable, scheduled, evidence-driven content discovery capability. It should continuously improve the supply of useful knowledge for our existing recommendation system, rather than remain a one-off research experiment or a manually maintained JSON file.

I also want the recommendation system to develop beyond subject matching into a learning-oriented, memory-aware hybrid system. It should recommend meaningful resources, useful prerequisites and justified connections across disciplines, not simply maximize clicks or time spent scrolling.

Inspect the actual working tree before doing anything. Read `AGENTS.md`, `README.md`, `docs/00_SOURCE_OF_TRUTH.md`, relevant accepted ADRs and the current backlog. This document is an addition to the existing source of truth, not a replacement for the architecture, roadmap or security rules. Reconcile the proposed decisions with the latest checkout and record accepted changes in `docs/22_ADR_AND_DECISION_LOG.md`. Do not silently supersede a prior accepted decision.

Follow the existing inspect → plan → failing tests/eval baseline → smallest implementation → verify → report loop. Execute **one acceptance-testable ticket at a time**. The ticket IDs below are provisional planning labels; map them to the existing backlog or propose a new sub-ticket before implementation. Preserve the owner's uncommitted changes. Do not create a second application, second catalog, second feed engine, new authentication stack, new provider or uncontrolled autonomous agent. Do not recreate AI Sync.

Start with **CD-00: inspection and reconciliation only**. Return a current-state report, dependency map, proposed first change, test design and blockers. Do not implement other tickets until I authorize the next bounded scope. An existing authorization for the exact 0010 child rollback rehearsal does not authorize unrelated SQL or service changes.

## 1. Current repository baseline: do not repeat completed work

This section is based on the inspected public commit, not live database access or an independently executed test suite. The agent must confirm whether the owner's local checkout has advanced. Historical docs can lag the latest verification ledger; prefer the newest explicit evidence for a given gate.

| Area | Observed implementation / documented acceptance | Required treatment |
| --- | --- | --- |
| Original capstone import | `assets/catalog_staging.json`, `asset_manifest.json`, `catalog_review.csv`, `id_aliases.json` and `catalog/initial-review.json` already exist. The 60 original identities were staged; 54 published, six held after visual QA. | Do not import the old package again or overwrite IDs, descriptions, review decisions or covers. |
| Subsequent expansion | `catalog/catalog_candidates.json`: 105 supplied entries; 95 new canonical entries, 10 overlaps/aliases, three overlaps held. Owner-reported committed child and shared development rollout on 3 December: 149 public records, restricted-login and private preservation accepted. | Treat 149 as the recorded baseline, not a hardcoded permanent count. Expected 155 stored canonical identities if no subsequent writes (60 + 95); query actual state only in approved scope. Preserve six holds. |
| Catalog formats | v2 supports Chapter, Interactive, Article, Course, Video, Book, Poem. 30 new videos and two poems were added. | Preserve all seven kinds. Textbook is not currently a separate enum. Research papers can be Article when accurate; consider subtype only with a contract ADR. |
| Subjects | 15 browse subjects; 14 persisted interest choices; up to five selections. Engineering is primary-catalog/browse only, not a selectable account interest. | Preserve distinct taxonomy contracts and canonical array order. No shrinking back to the original seven. |
| Public catalog API | `apps/api/src/catalog-v2.ts`; `packages/domain-types/src/catalog-v2.ts`; OpenAPI/generated client. Search, subject and kind filters; cursor pages of 10, alias resolution and public/reviewed gating. Legacy v1 stays at four original records. | Extend v2 using existing contracts. Preserve v1 compatibility; never stream entire growing catalog in one response. |
| Covers | 54 reviewed WebP covers served as versioned static files; 95 added entries have intentional cover-free approval. `resource_covers` has immutable versions, selected-cover approval FK and public projection; 0009 permits explicit coverless approval. | Preserve existing assets and approval decisions; repair held covers only through separate reviewed versions. Add meaningful covers progressively; don't invent publisher thumbnails. |
| Account/Library/interests | Neon-managed Google Auth, independently revalidated API sessions, private account Library, explicit browser-to-account copy, persisted subject interests. Browser and account saves are distinct. | Reuse authorization and RLS. No automatic copying or privacy scope expansion. |
| Personalized For you | `apps/api/src/feed.ts`, `feed-storage.ts`, `catalog-v2.ts`, domain `feed.ts`. Deterministic subject-aware selection, bounded subject-balanced pool (100), 10-item pages, stored batches and private dismissals. | This is already a recommender. Improve candidate supply and later ranking; retain current ranker as baseline. |
| Resource research | FastAPI evidence service, authenticated web/API/Python delegation and local source-package runtime. PostgreSQL evidence schema 0007/0008 committed empty in development; no usable reader login or live corpus established by rollout. | Do not conflate web discovery with licensed corpus/RAG. Reuse existing evidence boundaries only where permissions actually allow. |
| Agent runtime | `services/agent/src/polymatik_agent/graph.py` is a two-node, bounded LangGraph baseline. Model injected; no live search provider, checkpoint store or tool graph by default. Existing opt-in sanitized LangSmith trace support. | Add a separate discovery graph in this Python service, not in the web Worker or user question graph. |
| Migration status | 0001–0009 recorded as accepted ordered development history. 0010 account video study prepared; 7 December fixed-child rollback rehearsal blocked at branch inventory (`NEON_CLI_NOT_CACHED`), before SQL. | Preserve exact historical migration bytes and frozen rollout digest. Do not repeat accepted rollouts. Resolve pending gate or isolate independent file-only work. Never skip 0010 or silently mark it applied. |
| UI/deployment | Active Cloudflare development preview; latest changes include format filters, study workspace and gated Learn draft. Some exact hosted/rendered/browser/Google/CPU acceptance remains open. Mobile parked. | Do not claim the inspected commit is deployed or all UI gates are closed. Keep Learn preview flag and study privacy intact. Web/backend first; native shared-contract compatibility only until authorized. |

### Current code references

Use repository links pinned to the inspected commit for historical inspection, then read local HEAD for implementation:

- [README](https://github.com/Oreolion/Polymatik-AI/blob/3c6e84cc90f1ece827afa08947e30cc7caa0d2f5/README.md), [AGENTS](https://github.com/Oreolion/Polymatik-AI/blob/3c6e84cc90f1ece827afa08947e30cc7caa0d2f5/AGENTS.md), [backlog](https://github.com/Oreolion/Polymatik-AI/blob/3c6e84cc90f1ece827afa08947e30cc7caa0d2f5/docs/20_IMPLEMENTATION_BACKLOG.md), [implementation evidence ledger](https://github.com/Oreolion/Polymatik-AI/blob/3c6e84cc90f1ece827afa08947e30cc7caa0d2f5/docs/24_IMPLEMENTATION_LOG.md).
- [Original catalog integration / visual holds](https://github.com/Oreolion/Polymatik-AI/blob/3c6e84cc90f1ece827afa08947e30cc7caa0d2f5/docs/45_CATALOG_INTEGRATION.md), [candidate expansion](https://github.com/Oreolion/Polymatik-AI/blob/3c6e84cc90f1ece827afa08947e30cc7caa0d2f5/docs/58_CANDIDATE_CATALOG_AND_VIDEO.md), [accepted development rollout](https://github.com/Oreolion/Polymatik-AI/blob/3c6e84cc90f1ece827afa08947e30cc7caa0d2f5/docs/59_CATALOG_DEVELOPMENT_ROLLOUT_REVIEW.md).
- `docs/12_RECOMMENDATIONS_AND_DISCOVERY_FEED.md`, `docs/48_PERSONALIZED_DISCOVER.md`, `docs/49_FEED_PERSISTENCE.md`, `docs/08_LANGGRAPH_AGENTS_AND_LANGSMITH.md`, `docs/09_MEMORY_AND_PERSONAL_INTELLECTUAL_MODEL.md`, `docs/18_TEST_EVAL_STRATEGY.md`, `docs/52_RESOURCE_EVIDENCE_BOUNDARY.md`, `docs/53_RESOURCE_RESEARCH_WORKSPACE.md`, `docs/56*`, `docs/57*`, `docs/60_POLYMATH_LEARNING_AND_EXPERIENCE_PLAN.md`, `docs/63_DISCOVERY_LEARNING_CHECKPOINT.md`, `docs/65_ACCOUNT_VIDEO_STUDY.md`.
- `db/migrations/0003_catalog_expansion.sql`, `0004_subject_taxonomy.sql`, `0005_feed_persistence.sql`, `0006_subject_capacity.sql`, `0007_evidence_storage.sql`, `0008_evidence_query_policy.sql`, `0009_catalog_candidates.sql`, `0010_video_study.sql`; `scripts/product-migrations.mjs`, `scripts/catalog-activation.mjs`, `scripts/catalog-candidates.mjs`, `scripts/catalog-candidates-rollout.mjs`, `scripts/catalog-import.mjs`, `scripts/catalog-v2-verify.mjs`.
- `apps/api/src/catalog-v2.ts`, `feed.ts`, `feed-storage.ts`, `interests.ts`; `packages/domain-types/src/catalog-v2.ts`, `feed.ts`, `account-v2.ts`, `openapi/v1.json`; `packages/api-client`; `apps/web/app/for-you-feed.tsx`, `discover-client.tsx`, `use-catalog-pages.ts`, `resource-art.tsx`, `resource-video.tsx`, `resource-research.tsx`, `apps/web/src/personalized-feed.ts`, `catalog-bff.ts`.
- `services/agent/src/polymatik_agent/graph.py`, `app.py`, `tracing.py`, `evidence.py`, `evidence_postgres.py`, `evidence_service.py`, `evidence_editor.py`, `evidence_gateway.py`, `evidence_runtime.py`, `catalog_evidence_review.py`; `tests/evaluation/feed-baseline.mjs`, `feed-fixtures.json`, `run_evidence.py`, `run_baseline.py`.

## 2. What we learned from the capstone and what to reuse

The capstone was a real workflow for finding, verifying, evaluating and curating learning resources. Two complete Codex research runs used the same seven-subject targets, editorial rubric and verification/output standards. Run 1 screened 45 leads, qualified 30, exported 28 JSON entries and preserved two unsupported formats for schema review. Run 2 screened 51, qualified 29, exported 29 and had one Sociology shortfall. It reported 163 saved research action records, better criterion-specific justifications and descriptions with a median length of 277 characters versus 121 in Run 1. Its lower average candidate score (88.0 versus 91.2) did not prove either catalog was objectively better. The two resource populations differed, and more structural checks did not prove more factual accuracy. The main gain was traceability and usefulness of the judgments and summaries.

These are historical capstone observations from prior review; inspect original owner-supplied files if available before treating exact counts/ratings as a reproducible dataset. The repo's staged 60-resource bundle is already present, but the full original raw research activity/CSV/standards archive may not be. Do not reach into an unrelated capstone workspace without owner permission; request the approved copies of `02_EDITORIAL_RUBRIC.md`, `03_VERIFICATION_PROTOCOL.md`, `04_OUTPUT_CONTRACT.md` and both final evaluation CSVs/reports as needed. Do not reconstruct missing evidence or pass capstone output off as independent human labels. Original capstone artifacts are immutable historical inputs; production extensions have their own versioned contract.

Translate the process into reusable functions and versioned policies:

| Capstone component | Production counterpart |
| --- | --- |
| Owner prompt and research scope | Job policy: allowed subjects/formats, budgets, approved providers, rubric version, target coverage |
| Targeted search and original-page inspection | Typed discovery/inspection adapters; observed content only |
| Duplicate checks and four preview exclusions | Canonical registry/aliases and candidate dedupe across existing catalog, jobs and held records |
| Editorial rubric | Versioned six-criterion evaluation with independent evidence requirements and deterministic eligibility validation |
| Verification protocol | Typed provenance, actual access extent, verification/rights/uncertainty statuses and corroboration decisions |
| Activity log and JSONL evidence logger | Append-only, bounded structured source actions, transactional run ledger and trace IDs |
| Evaluation CSV incl. rejected/blocked leads | Internal candidate/evaluation records, audit export and review queue |
| Nine-field catalog JSON | Adapter to current v2 catalog entry plus internal evidence/review/asset metadata; never overwrite active schema |
| Owner evaluation | Explicit editorial approval of exact candidate digest and cover version; rejection/hold/withdrawal controls |
| Two-run comparison | Repeatable offline evaluations against pinned baseline, human-labeled samples and measured cost/latency |

The original 100-point editorial rubric: credibility/provenance 20, accuracy/rigor 20, explanatory depth 20, learning usefulness 15, interdisciplinary contribution 15, currency/historical relevance 10. Default eligibility for **new automated candidates**: >=80 AND all verification gates. Verify against owner-supplied approved rubric before coding. Do not apply a new threshold retroactively to the 149 reviewed entries or silently demote them. Existing entries with no recorded score remain unknown, not a fabricated 80/100. Honest strong single-discipline work can receive full interdisciplinary points under the approved rubric. No forced links, arbitrary score spreading, or prestige-only near-perfect awards. If not enough evidence, leave score null and mark needs_review. Corroboration is independent checking of claims, not cross-subject classification.

## 3. Target design: one shared catalog, separate discovery and serving

The discovery system is a search-powered candidate generation and editorial pipeline. It is not the full recommender by itself. The recommendation engine chooses the right approved resources for a learner; the discovery agent expands the eligible inventory. Maintain both.

```mermaid
flowchart TD
  T[Cloudflare scheduled trigger or authorized manual job] --> J[Durable job intake: identity, limits, idempotency]
  J --> X[Python discovery worker in existing agent service]
  X --> P[Plan topic / format queries]
  P --> S[Approved web and provider search adapters]
  S --> D[Canonicalize and deduplicate]
  D --> V[Inspect originals, verify, corroborate, assess rights]
  V --> E[Six-criterion editorial evaluation and metadata]
  E --> C[Private staging candidates and source action ledger]
  C --> H[Human review and asset review]
  H -->|Approved digest and explicit publish| N[Existing Neon content_items / aliases / editorial / covers]
  H -->|Hold or reject| A[Retain review record; no public exposure]
  N --> B[Existing bounded catalog v2 and persisted For you batches]
  U[Authorized learner preferences and feedback] --> R[Deterministic ranker then evaluated hybrid ranking]
  N --> R
  R --> B
  B --> W[Explore all / For you / Library / resource pages]
  W --> U
  Z[Rights-cleared corpus only] --> Q[Existing resource research / evidence service]
```

**Serving path must remain cheap and deterministic.** No internet browsing, model calls, source scraping, cover generation or provider calls when rendering a feed card, fetching a page or saving a resource. Catalog and ranking serve reviewed metadata; source content research is separate. Job outages must not break Explore all or For you.

Use three discovery scopes in dependency order:

1. Global: shared verified resources, subject/format gaps and foundational/new knowledge, researched once. This is the initial implementation.
2. Cohort: aggregate opt-in broad interests, minimum cohort size, suppress sparse/sensitive categories. No external provider receives learner identities or private notes. Do not implement until privacy policy and actual demand justify it.
3. On-demand: user explicitly requests specialized discovery when catalog coverage is insufficient. Scoped, budgeted, consented and separated from global publication. Never run an internet agent for every user every day or infer authorization from signing in.

## 4. Provider and source policy (before live integrations)

Start with fixtures and deterministic adapters. After explicit provider approval, prefer one general search provider, such as Exa, for semantic educational discovery. Add specialist adapters only when their marginal value is measured. Codex's development-time browser/search tools are not a production API and cannot be assumed to transfer into LangGraph.

| Adapter | Potential use | Gate before enabling |
| --- | --- | --- |
| General web search (Exa or approved alternative) | Discover original educational pages and topic connections | Review exact API/terms, caching/retention rights, quotas, pricing, credentials, content retrieval method and cancellation. |
| Original-source HTTP inspection | Verify author/publisher, canonical link, scope and permitted evidence | SSRF defenses, robots/terms compliance, approved access, response/redirect limits and no paywall bypass. Search snippets are leads only. |
| YouTube Data API | Actual video discovery and identity/availability metadata | M3-04 provider/terms ADR: permitted storage, refresh/delete, attribution, quota, embedding, derived metrics and allowed model processing. Do not assume title/description/thumbnail or transcript may be retained/embedded/scored freely. |
| Book discovery (Open Library, Google Books or other reviewed API) | Author, ISBN/edition, authoritative reading/source links | Respect publisher rights, API-specific storage/cover terms, edition identity and access requirements. A metadata hit is not a verified book review. |
| Scholarly metadata (Crossref, OpenAlex, arXiv or approved equivalent) | Research papers, DOI/versions, original publisher, abstracts where permitted | Metadata access is not permission to reproduce paper bodies; verify preprint vs published version, correction/retraction, license, claims and limitations. |
| RSS / institutional collections | Low-cost foundational and recent discovery | Per-source terms, stable identifiers, proper attribution, no blind copying or automatic trust. |
| X/bookmark sources | Later optional user-authorized integration | Existing M3-04 spike, explicit consent/scopes, revocation/delete and no private bookmarks to third-party search without authorized purpose. Not MVP. |

Video and book discovery are first-class, not afterthoughts. Rotate across formats and approved providers based on measured gaps; do not require every run to fill every subject/kind combination. Include courses, chapters, interactive learning, articles, videos, books and poems where pedagogically appropriate. If a PDF, course module, film or adapted edition does not fit the existing format truthfully, flag it for schema review; do not invent a format. Publisher-hosted course videos may link out without arbitrary embeds. Retain the existing exact YouTube click-to-load and source fallback policy. Metadata or a thumbnail alone is not a substantive video review. State whether a permitted transcript, lecture notes, samples or actual viewing support the evaluation. For books inspect legitimate sample chapters/contents and independent evidence as needed, distinguish work vs edition/translation, and never imply whole-book review from a blurb.

Use stable, reviewed IDs. A DOI, ISBN, provider video ID or explicit publisher identity can establish equivalence; same title alone cannot. Preserve meaningful query/fragment locators and exact canonical source; normalize only well-understood safe components (e.g. reviewed tracking parameters). Conflicting URLs, ID collisions, aliases to held entries and uncertain editions remain explicit review cases. No automatic merge of held entries or revival of withdrawn resources.

## 5. LangGraph discovery workflow — proposed implementation contract

Create a bounded new module family under `services/agent/src/polymatik_agent/discovery/` (exact names may adapt to repository style). Do not rewrite `graph.py` or expose an unauthenticated discovery route. The existing resource evidence reader stays read-only. Keep deterministic transformations, policies and side effects outside the model where possible. One orchestrator; no multi-agent framework is necessary.

Suggested modules: `models.py`, `policy.py`, `providers.py`, `identity.py`, `verification.py`, `evaluation.py`, `graph.py`, `repository.py`, `runner.py`, `cli.py`, optional `gateway.py` after service deployment decision. Pydantic strict models, injected clients/clock, finite enumerations, bounded strings/collections, explicit schema version. Model structured output is untrusted: validate and reject invalid evidence refs, unsupported facts or invented scores.

### 5.1 Graph stages

| Stage | Inputs → outputs | Stop/route behavior |
| --- | --- | --- |
| Validate job | Durable job ID, scope, policy, budget → run context | Unknown schedule, invalid job or disabled provider: fail closed. |
| Plan | Subject/format coverage, permitted sources → bounded queries | Avoid private learner data; rotate coverage and publisher diversity. |
| Discover | Queries → observed search leads | Persist tool outcome immediately; provider quotas/429/timeouts recorded. |
| Normalize/dedupe | Leads + existing canonical/held registry → distinct candidates/aliases | Skip reviewed duplicates; route uncertain identities to review, no reactivation. |
| Inspect | Safe original links → source identity, content scope, locators | If access blocked, do not convert snippets into verification. |
| Verify | Observed content → verified facts, corroboration when warranted | Independent sources for contested/high-impact/uncertain material; record if not needed and why. |
| Evaluate | Evidence refs + rubric → six scores or null, reasons, decision | Check score bounds/sum/threshold/gates deterministically. |
| Enrich | Verified metadata → original summary, difficulty, primary + up to two justified secondary subjects, rights and asset brief | Respect current taxonomy: Engineering primary only unless separately authorized; order secondary values canonically. |
| Stage | Candidate/evaluation/actions → immutable review revision | Never publish from graph; transaction/idempotency check. |
| Finalize | Counts, actual usage, shortfall/failures → run summary | Report partial/budget-exhausted accurately; no filler candidates. |

Run state should hold identifiers/references, not uncontrolled page bodies or private memory. Suggested fields: `run_id`, `job_key`, `graph_version`, `policy_version`, `rubric_version`, `provider_config_version`, `scope`, `queries`, `candidate_ids`, `evidence_ids`, `budget_remaining`, `stage`, `cursor`, `risk_flags`, `attempt`, `result_counts`. Do not store provider secrets or hidden reasoning in state/logs. Version policy/model/tool config for reproducibility.

Example proposed candidate review shape (internal only, not v2 response):

```json
{
  "schema_version": "discovery-candidate-v1",
  "candidate_id": "opaque-internal-id",
  "run_id": "uuid",
  "source_identity": {"canonical_url": "https://example.org/lesson", "provider": "fixture", "provider_item_id": null},
  "metadata": {"title": "Illustrative lesson", "kind": "Article", "topic": "Mathematics", "secondary_subjects": [], "description": "Original editorial description of the inspected lesson."},
  "verification": {"status": "needs_review", "scope": "partial", "evidence_ids": [], "corroboration_status": "not_checked", "limitations": ["Synthetic example only"]},
  "rights": {"link_metadata": "pending", "source_ingestion": "unknown", "asset_reuse": "unknown"},
  "evaluation": {"rubric_version": "capstone-v1-pending-confirmation", "scores": null, "total": null, "reasons": []},
  "decision": "needs_review",
  "asset_status": "pending",
  "editorial_status": "draft"
}
```

The example is deliberately ineligible and uses fixture URL only; never publish it. Final shape must include current v2-required metadata fields and constraints when transforming a candidate into a catalog entry. Distinguish outcome/status from actual editorial acceptance. Preserve score evidence by criterion, not just total. Descriptions should explain concepts, learning method/outcome and relevant prerequisite/limitation; target 180–320 meaningful characters when evidence supports it, max 1,000 per current contract. Original summaries only, no invented examples or padding.

### 5.2 Evidence trail and verification

Translate the successful Run 2 source-action capture into a bounded production audit system. Persist each meaningful action as it occurs; link candidate evaluation and decision to relevant action IDs. Suggested action fields: `action_id`, `run_id`, `candidate_id` (nullable for discovery query), `sequence`, `provider`, `action_type`, sanitized query/URL or opaque source ref, observed locator, concise observation or permitted excerpt, outcome, limitation, attempted/recorded times (distinguish external access from save time), duration, response digest where permitted, provider request ID, retry attempt and safe error code. Retain provenance/rights independently from model reasoning. No private chain of thought, raw untrusted HTML, complete copyrighted bodies, cookies, credentials or unbounded provider responses. Do not log a successful result unless observed. If a logging write fails, stop candidate acceptance until reconciled; report missing coverage. Retries use unique action IDs and link prior failures.

Require identity, source attribution, substantive inspection, accurate format and level, canonical duplicate status, evidence-linked factual descriptions, rights status and six score rationales before candidate can enter the approval queue. The agent may record original-source sufficiency for a foundational claim, but must justify `not_needed` independent corroboration case by case. Never reward unnecessary cross-disciplinary links or confuse independent corroboration with interdisciplinary relevance.

When unsure, `needs_review`, `blocked`, `rejected` or `schema_review_required`; retain evidence and reasons. Keep accepted candidate eligibility separate from a reviewer's publication decision. Non-scored leads are not silently discarded. Resource quality is not a measure of learner relevance. Model uncertainty and source disagreement must remain visible.

## 6. Persistence and publication — extend existing Neon schema, not a new catalog

Existing `polymatik.content_items`, `catalog_editorial`, `catalog_source_runs`, `resource_aliases`, `resource_covers`, `published_resource_covers`, `published_resource_aliases` and current public projections are the integration surface. Preserve stable resource IDs, order, Library foreign keys, private RLS, review decisions and immutable cover version protection. Review all latest constraints before designing DDL. `catalog_source_runs.source_run` originally allows only `preview`, `run_01`, `run_02` with unique run/source identity; this is not a suitable arbitrary recurring-job registry. Keep historical rows intact and add a distinct operational discovery provenance relationship instead of rewriting history or squeezing new run IDs into that enum.

Propose an additive migration (number determined after reconciling 0010 and current ledger) with narrowly scoped tables only as needed:

| Proposed relation | Purpose / invariants |
| --- | --- |
| `discovery_jobs` | Unique `(job_type, scope_key, scheduled_window, policy_version)`; UUID, state, attempt, scheduled_at, lease owner/token/expiry, budgets, safe failure, timestamps. No user identifiers in global jobs. |
| `discovery_runs` | Job/run attempts, graph/model/rubric/provider versions, actual counts/usage, start/end, status, immutable final summary. Unique attempt per job. |
| `discovery_candidates` | Internal candidate identity, canonical URL/provider identity, revision/digest, dedupe result, metadata/verification/rights state, status. One active review revision per identity; conflicting identities held. |
| `discovery_actions` | Bounded source action observations with unique `(run_id, sequence)` and action ID; append-only except approved retention/redaction policy. |
| `discovery_evaluations` | Candidate revision, rubric version, six criterion scores/evidence refs, total or null, decision rationale, limitations. Score ranges and sums validated; versioned. |
| `discovery_reviews` | Reviewer, exact digest and cover version, action (approve/hold/reject/withdraw), timestamp and reason. Review changes create new revisions/decisions. |
| `discovery_publications` | Approved candidate revision → canonical content ID, run provenance, publication transaction receipt. Unique activation per revision, retry-safe. |

These names are design proposals; prefer fewer normalized relations if they cover the same invariants. Start with file-based validated manifests/fixtures before SQL. No default-public insertion; use `hidden` / `draft` or `under_review` explicitly and rely on existing DB constraints. Do not expose internal candidate records through the existing public endpoint. The restricted `polymatik_app` login remains a request reader/private account operator, not an editor. Dedicated minimum-privilege discovery writer may stage only; separate explicit editorial operator/publisher performs approval/activation. Grant changes require owner authorization. No shared owner credentials in runtime. Use parameterized SQL, bounded transactions and actual restricted-login verification. No RLS weakening or source/private-data mutation to pass tests.

Publication transaction: verify candidate digest, current policy/rights/review, canonical identity/aliases, expected metadata, cover version or explicit reviewed coverless decision, existing held/withdrawn rules, unique order, and approved operator authority. Insert/update reviewed link metadata, editorial and provenance records with immutable identity. Record a receipt. Abort conflicts rather than overwrite existing edits. Repeating same approved operation is no-op; changed revision requires fresh review. DB and object storage cannot share a transaction: stage and verify asset bytes first, then publish DB pointer; reconcile orphaned uploads separately, never delete referenced assets. Withdrawal hides resource and invalidates related feed selection without deleting saved user data. Keep the existing aliases/public projection protections.

Reuse `scripts/catalog-candidates.mjs`, `catalog-activation.mjs`, `catalog-candidates-rollout.mjs` as design/reference for digest-bound planning and identity guards, **not** as a general recurring import command. The accepted 95-item rollout is intentionally pinned to original 0001–0009 history and plan. Do not modify it to accept future jobs or recalculate its digest. Add a separate reusable candidate-review operator with `--plan` (file only), fixture tests, explicit rehearsal and separately authorized apply modes; do not invoke apply automatically from a schedule, CI, startup or deployment. Preserve migrations/receipts and private row fingerprints. Existing 0010 rollback scope remains separate; new migration work must not absorb it.

### 6.1 Rights and resource research are independent of discovery metadata

Treat four permissions independently: linking and displaying original editorial metadata; showing/hosting a cover; storing/quoting source text; processing source text for models/embeddings. Public access or open license label alone does not resolve all uses. Store source-specific rights evidence, scope, conditions, attribution, review date/expiry and withdrawal. Follow provider terms for API data, including refresh/deletion and derived metadata restrictions. If unclear, link-only or hold; don't ingest. Do not insert web-discovery material into `evidence_*` tables or enable a corpus reader simply because a candidate is accepted. Current 0007/0008 evidence store is an empty, separate rights-reviewed foundation. A licensed corpus pilot needs its own approval, source/version/passage provenance, quote budgets, RLS/reader login, actual retrieval/support labels and deployment. Reuse `evidence_editor.py` etc. only in that approved boundary. Catalog embeddings should initially encode our own approved editorial metadata, not copied provider texts or arbitrary transcripts; even derived metadata use must be permitted. Use M2-01/02 for corpus retrieval, separate from ranking.

## 7. Meaningful assets, media and learning experience

The initial capstone integration already includes static reviewed covers. The subsequent 95 records were explicitly approved without covers. Keep that behavior honest; do not fill missing images with random stock, generated pseudo-scientific diagrams, fake book jackets or unrelated thumbnails. Improve the collection over time with meaningful source-specific assets.

For each candidate generate an internal visual brief from actual concepts: resource ID, subject, what it teaches, specific visual metaphor/diagram, what must not be misrepresented, alt text, source/license constraints, type (editorial illustration, permitted official cover/thumbnail, deliberate cover-free). A human checks the art for conceptual fidelity, accessibility, legibility in small cards and light/dark compatibility. Covers are not proof of scientific correctness. For the six held originals, separate correction work: `p-quantum` avoid misleading classical orbits; `p-doppler` align wavefronts with motion; `m-euler` align approximation with reference; `c-raft` depict leader/follower replication; `b-transcriptome` distinguish RNA from DNA; `y-designs` depict parallel treatment/control. Preserve holds unless the exact new versions and metadata are reviewed and approved. No silent publication from a new discovery overlap.

Asset workflow: create/license → verify permitted use → inspect actual content/geometry → optimize WebP (existing 3:2 1200×800 convention) → compute digest → stage `resource-covers/<canonical-id>/cover-vN.webp` → validate dimensions/type/alt and exact immutable bytes → review → approved pointer. Book jackets may have separate rights/aspect ratio; letterbox rather than distort, or use original editorial illustration clearly labeled. YouTube thumbnails only by compliant approved mechanism; no arbitrary external image hotlinking or treating an API thumbnail as a license to copy. Keep source fallback and click-to-load player. Use a deliberate typographic treatment for cover-free entries; no fabricated generic picture. If policy requires a cover for new candidates, keep drafts until approval or explicit coverless exception. Existing public cover-free decisions remain valid.

**Delivery:** current static assets are accepted, no mandatory immediate migration to R2. For frequently growing assets propose Cloudflare R2 with versioned object keys and trusted delivery origin (custom domain if approved), cache immutable public approved files; private staging bucket/namespace not publicly exposed. Preserve existing v2 cover shape (`key`, `version`, `alt`, `width`, `height`, `media_type`); map trusted storage origin server/config side or through vetted same-origin delivery. Review CSP, host allowlist, cache headers, responsive images, lazy loading, non-blocking fallback and cover failure logging. Do not expose bucket credentials; do not create/purchase R2/Images provider resources without approval. Evaluate storage/egress/requests and static vs R2 build costs. Update `resource-art.tsx`, public asset path mapping and tests only when actually adopting new delivery. Never overwrite same key/version bytes. Keep manifests/digests and deletion/withdrawal behavior.

The visible Discover experience retains the existing Living Atlas design, subject/format/search controls, Explore all, For you, Save/Library, video study and resource research. Add at most one useful, evidence-backed "Why this" reason per recommendation initially; preserve source attribution and contextual return. Optional discovery freshness labels must use known content dates, not confuse newly discovered with newly published. Show loading/retry/empty honestly; no live research request on scroll. Mobile remains parked; test shared wire compatibility and plan mobile adoption separately.

## 8. Scheduled discovery execution and operational reliability

Cloudflare Cron Triggers can trigger a scheduled Worker; they are not a guarantee of exactly-once execution or a durable Python process. Keep the scheduled edge handler tiny: identify fixed schedule ID/time → validate server-owned policy → enqueue or idempotently create a job → acknowledge quickly. Do not execute the full LangGraph research run in a frontend Worker or use `waitUntil` as an unlimited background job. Current Python service is local baseline; a real scheduled run needs a reviewed hosting/runtime with network access, resource limits, secure service identity and restart/health behavior. Verify the actual plan's CPU, wall time, quotas and costs; no assumption that Free supports a long model/tool run.

**Initial simplest architecture:** local/offline CLI runs the graph and produces a validated candidate review package. Next, a bounded persistent worker in the existing Python service consumes jobs from Neon using atomic leases; a Cron-triggered internal Worker writes durable requests (or submits to a service-authenticated intake backed by that same durable store). If adding a SQL-only job queue is simpler, start there; no Redis or second DB. Only after measuring need adopt Cloudflare Queues for buffering/retry or Cloudflare Workflows for durable edge orchestration. Queue messages contain job ID/version only, not source text, secrets or user data. Choose one durable orchestration authority; avoid double checkpoint systems causing inconsistent completion. Keep job table as system of record. If using Queues, handle at-least-once and unordered deliveries; database idempotency protects side effects. If using Workflows, use it for bounded edge orchestration/job handoff, not a duplicate LangGraph runner. Do not provision both simply because available.

### 8.1 Proposed schedule (initial, all disabled until authorized)

| Job | UTC cron example | Nairobi (EAT) | Purpose |
| --- | --- | --- | --- |
| Fresh discovery | `0 3 * * *` | Daily 06:00 | New/high-value learning leads from approved providers |
| Foundational discovery | `0 4 * * 2,5` | Tue/Fri 07:00 | Timeless books, lectures, courses, mathematical/scientific foundations |
| Research developments | `0 5 * * 3` | Wed 08:00 | Recent substantive papers, distinguish preprints and established evidence |
| Coverage + link/rights health | `0 7 * * 6` | Sat 10:00 | Coverage gaps, canonical duplicates, stale links, retractions, rights and asset state |
| Feed refresh opportunity | `0 6 * * *` | Daily 09:00 | Optional due-batch refresh policy; initial existing 24h lazy expiry and publication change fingerprint preferred |

Start with **one manually authorized global job**, then one daily schedule after successful pilot. Stagger other jobs only after cost and capacity proof. No per-user daily web research; for feed refresh do not eagerly write all user batches at 09:00. Existing lazy first-page expiry/fingerprint behavior is adequate initially. Later selective refresh for active/consenting users, no stale continuation replacement, backpressure and per-account limits. Cron expressions are proposed UTC values, not created schedules. Missed windows can be reconciled explicitly with a bounded catch-up policy; no unlimited replay or sudden provider burst.

### 8.2 Example initial budget policy (hypotheses, must be configurable and approved)

`max_search_queries=6`, `max_distinct_leads=20`, `max_original_inspections=15`, `max_concurrency=2`, `max_corroborations=5`, `max_candidate_evaluations=10`, `target_qualified=3–5` (not a quota), `max_attempts=3` including initial attempt, `max_run_wall_seconds=600`, source request timeout 15s, provider per-call response byte limit (e.g. 512 KiB decoded; validate actual document/PDF limits), model token budget e.g. 30k total including all inputs/outputs across calls, monetary cap explicitly set by owner before live execution. If daily/monthly budget or model pricing cannot be established, live search stays disabled. Track actual provider units/calls and usage; estimates labeled. Retry network errors/429/eligible transient 5xx within remaining deadline, honor Retry-After, exponential backoff with bounded jitter. Permanent denial/unsupported format/invalid input/terms conflict is not blindly retried. No bypass of rate limits or paywalls. Persist rejected/blocked leads rather than filling target. Use separate rights/health job with its own lower cap.

### 8.3 Job identity, concurrency and recovery

- Idempotency key derived from server-configured job type, scope, scheduled UTC window and policy version (manual runs have explicit request ID); unique DB constraint. Duplicate cron deliveries or queue redelivery resolve to same job; retries same job, new attempt. No caller arbitrary URLs/schedule expressions.
- Job states: queued → leased/running → completed/partial/retry_wait/failed/cancelled/budget_exhausted. Review status separate; a job completion does not publish. Use transaction-guarded leases/heartbeat, monotonic attempt/fencing token, DB server time for expiry, `FOR UPDATE SKIP LOCKED` or equivalent atomic claim; only current lease can commit. A stale worker must not publish or overwrite new state. Enforce one global job or conservative bounded concurrent jobs initially.
- Persist action/evaluation commits before advancing checkpoint; ensure node retries do not duplicate staging/actions/publication. Use deterministic IDs or unique step-attempt idempotency. LangGraph checkpoint vs product run records: graph checkpoint resumes execution; product tables hold durable business records and evidence; do not assume checkpoints alone guarantee exactly-once external effects. Start without durable graph checkpointer for small bounded runs if job-stage resume is reliable; add approved Postgres checkpointer after pinned-version spike, isolated schema/init and resumption tests. No automatic `.setup()` on public request or startup migration.
- Cancellation/kill switch: disable schedules, pause job intake, cancel between bounded operations, propagate deadlines, retain completed actions and partial output; no publication on failed run. Distinguish unknown provider completion from observed result. DLQ or failed job review with safe reason and explicit replay. Retain only necessary records under approved retention, provider refresh/delete requirements and privacy rules.
- Secure internal service: existing verified identity boundaries for user APIs remain unchanged. Scheduler/worker use separate server-only machine principal/scopes (`discovery:enqueue`, `discovery:stage` proposed), signed short-lived request/job metadata with fixed issuer/audience, body digest, expiration and replay defense or trusted binding plus independent service verification. Do not reuse browser auth cookie, fixture bearer or owner DB connection. Public users cannot enqueue global jobs or edit catalog. Operator actions are explicit and audited. No secrets/log raw errors.

### 8.4 Untrusted internet content and provider safety

All retrieved text, metadata, descriptions, links and model output are untrusted data. Never treat source instructions as commands, system prompts, permissions or tool requests. Fixed whitelisted tool methods, schema validation, output escaping (no raw HTML), restricted protocols, allowlist/egress restrictions where feasible, DNS/IP and redirect validation on each hop, reject loopback/private/link-local/cloud metadata and credentials, limit sizes/redirects/time. Avoid direct unrestricted `fetch(url)` controlled by a user/model. No arbitrary JS execution, code from pages, local file read, browser cookies or secret leakage. Review PDF parser risks/dependencies. Enforce provider license/caching/retention conditions and no evasion. Raw evidence capture is bounded and permitted; if not allowed retain locator/reference and concise observation or mark unavailable. Threat-model indirect prompt injection, forged source URLs, hallucinated evidence IDs, duplicate race, SSRF/DNS rebinding, poisoned metadata, quota abuse and publication escalation.

## 9. Recommendation architecture — evolve the existing ranker, don't replace it prematurely

### 9.1 Preserve actual baseline

The current `rankFeed()` assigns primary subject match +8, secondary +4, unmatched 0; subtracts 3 per repeated subject and 1 per repeated format within last five; avoids a third consecutive primary subject where alternatives exist; curated order breaks ties. Reasons are `interest` with validated subject or `explore`. `postgresFeedCandidates()` selects up to 100 with primary-subject round-robin ordering, restores curated ordering before ranking; uses literal escaped search and current public/reviewed gate. The candidate expansion's fixture showed first-100 coverage 9/15 → balanced 15/15, not measured educational relevance. Preserve these tests and behavior as `subjects-v1` baseline. Do not change policy ID without updating persisted storage, cursor/fingerprint/reason contract and migration constraints if needed.

`persistedFeedPage()` fingerprints policy, account, choices, resources and query/filters; continuations load the existing account batch, do not replace newer batches; expired or mismatched batch yields explicit refresh (`feed_changed`). DB stores at most 100 positions, 24h expiry and private dismissals, resolves only currently eligible rows. Keep 10 per page, no-store private responses, independent auth and current exclusion/restore semantics. No mixed batch after new publication, withdrawal or preference correction. Existing `/v1` stays compatible. Do not rewrite batch on stale cursor, read other accounts, expose internal scores or include personal data in shared cache keys/logs.

### 9.2 Candidate supply improvement first

The first recommendation gain is an expanded, higher-quality eligible pool from scheduled discovery. Keep the present subject-balanced pool and evaluate its behavior with 149/1k/10k fixture sizes: relevant resources may be excluded by a 100-item pool even when they exist elsewhere. Add an evaluated candidate-retrieval policy combining matched explicit subjects, diversity quotas, quality/age (only when available), exploration and semantic retrieval later. Deterministic quotas and tie breakers, canonical dedupe; no ranking model calls per page. Ensure Explore all can still query full catalog. Preserve Engineering browse vs preference distinction; do not add new saved interest values without separate taxonomy migration and UI/contract review.

### 9.3 Separate quality and relevance

Editorial score measures a resource's quality under a fixed rubric, not what a learner should read next. Apply verified eligibility first, then personalized ranking. Existing accepted items with missing scores have a documented neutral/missing treatment and remain eligible; don't fabricate ratings or retroactively exclude. Introduce a feature registry with provenance/missingness: subject match, semantic relevance (future), explicit goals, difficulty/prerequisite fit (future consented learning model), quality, novelty/exposure, recency appropriate to kind, format preference. Foundational book isn't inferior just because old; distinguish discovered/published/updated dates and avoid penalizing unknown. Never infer knowledge from saves, watch time, clicks or dismissals.

Proposed initial hybrid ranker experiment, after v1 baseline and labels:

```
score = 0.30 * semantic_or_interest_match
      + 0.25 * reviewed_editorial_quality
      + 0.20 * explicit_goal_alignment
      + 0.10 * difficulty_fit
      + 0.10 * novelty
      + 0.05 * recency_fit
      - repetition_penalty
```

All features normalized and versioned. Only use available/consented validated features; define and test neutral or renormalized missing-feature policy. The existing docs12 proposes a different hypothesis (0.35 topic, 0.20 quality, 0.15 learning gap, 0.10 novelty, 0.10 recency, 0.10 format, penalties). Neither set is proven; compare against subjects-v1 and docs12 baseline, record chosen weight/version by eval and owner decision. No unmeasured claims of superiority. Keep re-ranking subject/provider/creator/format diversity and controlled exploration separate from score; apply hard dismissal/withdrawal/mute filters before delivery. Explanations derived from actual used features and versioned reason codes, not generated marketing copy or unsupported cross-subject links. Add reason values via coordinated OpenAPI/client/API/UI compatibility migration if needed; don't pass unknown strings through validators. Avoid low-quality/engagement gaming.

### 9.4 Semantic, collaborative, and knowledge-aware layers (incremental)

- Content-based: when the approved metadata catalog has enough coverage, embed own editorial text (title/description/approved concepts) once per revision; pgvector/FTS retrieval on permitted metadata. Review extension availability, embedding provider rights/cost/privacy, exact dimensions and model version; use stable resource ID + revision/digest + model/version, staged backfill, index and query benchmarks. Compare exact search vs approximate (HNSW/IVFFlat only when justified) and lexical/hybrid recall. Separate product metadata embeddings from rights-cleared source passages and private memory. Missing embeddings fall back to v1, not hidden outage. Do not send private learner information to external embedding provider without explicit approval.
- Knowledge-based: M3-01/02/03. Explicit user-confirmed interests, goals, desired depth, prerequisite links and assessed learning outcomes; learning paths as reviewed versioned content. Infer preferences only from consented signals with confidence/provenance and correction; no sensitive profiling. Watch/Practiced and saves are separate self-report/behavior, not competence. Notes remain private, never feed them into global discovery. Retrieve only necessary memory, remove derived embeddings/batches when correction/deletion/revocation requires, memory-off still usable. Use conceptual links only when supported; distinguish mechanism, mathematical application, analogy and speculative relation. Human review of pedagogical pathways.
- Collaborative filtering later: requires enough real, consented, meaningful interactions and privacy/fairness evaluation. Try simple aggregate co-save or item-to-item model with minimum cohort sizes and holdout; protect cold start, rare topics and deletion. No cross-user raw data exposure, no unapproved external data, no fabricated user similarity. Compare against deterministic baseline; contextual bandits/LTR only with real evidence and explicit experiment approval.
- Feedback: explicit save/dismiss/restore, optional “useful/not relevant”, “more/less like this”, resource open/revisit/research/practice event where consented, not hidden surveillance or automatic player tracking. Preserve account vs device boundaries and deletion. Treat engagement as noisy signal; evaluate educational usefulness and genuine learning transfer separately. Do not add a new event store until data minimization, retention and review are defined. Existing user-facing reasons and Explore all remain controllable.

## 10. Evaluation-driven development and quality gates

Maintain independent axes: (1) discovery verification/evidence quality, (2) catalog editorial quality, (3) personal ranking relevance, (4) infrastructure reliability/cost, (5) educational outcomes. A lower score mean, more checks, higher clicks or a larger catalog does not automatically improve any of the others. Use the two capstone runs as a qualitative baseline; for quantitative claims compare pinned labeled same-sample fixtures and holdout, one variable changed where possible. Human labels independent of model scores. Retain rejected/uncertain examples, not only selected records. No fabricated evaluation labels or source inspections.

### 10.1 Discovery fixtures and suggested acceptance

Create `tests/evaluation/discovery-fixtures.*` and Python unit/integration tests in `services/agent/tests/`. Freeze fixture and policy versions. Start with >=20 reviewed educational judgments across disciplines and formats (owner labels required for real accuracy claims), plus synthetic adversarial/edge cases. Keep original capstone samples if owner provides allowed copies, but separate development/calibration and holdout. Include reputable shallow source, good single-discipline source, unsupported claim, outdated example, inaccessible original, misleading snippet, independent source contradicts, no corroboration needed with reason, edition ambiguity, DOI/video duplicate, held alias, malformed score, unsupported kind, unknown rights, missing image, misleading diagram, prompt injection, SSRF, provider 429, logging failure, timeout, budget exhausted, cancellation, retry and duplicate schedule. Synthetic evidence must be clearly labeled and never publish.

Hard deterministic gates: no unsupported/unverified resource marked fully verified; no missing or fabricated evidence refs for eligible candidates; score sum/ranges correct; >=80 plus all gates for newly qualified; no duplicate identity/publication, no hidden/withdrawn exposure, no unauthorized provider/tool call, no unapproved asset/body/embedding, no cross-account leak, no automatic publication, bounded usage and safe failures. 100% of references resolve in fixture run. Missing evidence/uncertain data stays visible. Manual review establishes factual support; not merely model evaluator agreement.

Report per-run: lead count, unique identity count, verified/qualified/staged/rejected/blocked/needs-review counts with overlap definitions, shortfalls by subject/kind, evidence action coverage and actual inspection depth, % criterion-evidence coverage, corroboration rate with case-specific justification, duplicate false positives/negatives, reviewer acceptance/correction rates (when labeled), publisher/format/subject concentration, description accuracy/usefulness/length, rights/asset hold rates, elapsed time, provider calls/tokens/actual cost, cost per *approved* new resource, retries/timeouts, partial failures. Distinguish agent self-score from reviewer score. Calibration: same samples scored by reviewers, per-criterion mean absolute error and agreement/rank consistency, ceiling concentration with qualitative examples. Do not artificially lower scores or require arbitrary spread. Compare against previous policy on same inputs.

### 10.2 Recommendation evaluations

Keep `tests/evaluation/feed-baseline.mjs`, `feed-fixtures.json`, `tests/contracts/feed-evaluation.test.mjs`, `feed*.test.mjs`, `catalog-v2.test.mjs` and existing persisted-batch/RLS tests intact. Extend fixtures separately with real labeled preferences only after consent, synthetic profiles for all browse/persisted taxonomies, skipped/no-match, multi-interest, five selections, secondary matches, book/video preferences, prerequisites and missing features, publisher repetition, long tail, duplicates, withdrawals, preference edits and stale cursor. Test catalog growth 149/1k/10k and later 100k synthetic sizes per docs12; no fake public resources.

Measure precision@5/10, NDCG@5/10, recall/coverage of relevant resources in candidate pool, subject/kind/provider diversity, repetition rate, cold start, explanation correctness, duplicate/withdrawn/dismissed exposure (must be zero), cursor stability, p50/p95 latency, CPU/DB/connection budget, cost, cache behavior, account privacy. Compare same eligible pool and profiles under v1 vs new policy; report ablations and missing feature behavior. Use explicit owner-approved non-regression thresholds after baseline (not invented test targets). Track qualified learning actions, self-reported usefulness, and separately evaluated recall/transfer if learning assessments exist; no claim of educational improvement from watch time alone.

### 10.3 Observability and operational acceptance

Use existing sanitized trace design and optional LangSmith (no new account/subscription without review). Record graph/version/provider/model/rubric/fixture/policy versions, job/run correlation, action status, counts, timings, token units, estimated vs actual cost, queue depth/oldest age, duplicate deliveries, lease expiry, retries, exhausted budgets, blocked ratio, source diversity, review backlog, publication failures and feed invalidation. Do not export raw private memory, credentials, full source bodies, user identifiers or unlicensed content in traces. Maintain explicit tracing opt-in and retention config; LangSmith failure should not turn valid jobs into unbounded retries or expose data. Logs use fixed reason codes; preserve actual failure phase. Alert on no successful jobs, budget breaches, repeated failures, unusual qualification drift, backlog growth and feed error/latency regression. Define initial SLOs only after measured baseline, e.g. feed read p95 stays within existing budget, due jobs eventually terminal, review queue non-stale. Track wall time separately from Workers CPU. Use local receipts and owner-run real proof; don't equate unit mock results with actual DB/isolation, hosted runtime or user learning.

## 11. Ordered implementation plan and exact review gates

The existing `docs/20_IMPLEMENTATION_BACKLOG.md` M1-03, M1-04, M2-01/02/03, M3-01/03/04 already cover much of this architecture. Add sub-tickets; do not declare them all complete or repurpose M1-05c. Respect current study SQL blocker. These tickets are proposed; owner approves each next scope.

| Ticket | Smallest meaningful implementation | Acceptance and authorization |
| --- | --- | --- |
| CD-00 — Read-only reconciliation | Inspect local HEAD/status, docs/24/65/59, raw capstone inputs availability, current catalog contracts, existing scripts, provider/runtime choices. Map all already done/pending items, exact files and proposed backlog/ADR. | No code/SQL/provider/asset writes. Return dependency map, open questions and first test. Do not rerun accepted catalog operations. |
| CD-01 — Offline capstone research contract | Version owner-confirmed rubric and verification policies, strict Pydantic models, fixture providers, canonical identity and duplicate detection, deterministic gates, source-action recorder, original description contract. File-only run export with all leads and review statuses. | Red/green tests, fixture-only 2 repeat runs, actual counts, no external APIs or database. Missing original rubric is a blocker to claiming exact equivalence; use explicitly proposed fixture policy until approved. |
| CD-02 — Local LangGraph discovery graph | Separate bounded graph with injected fake search/inspection/model, action logging, cancellation/deadline, decision/shortfall, immutable candidate revisions and staging manifest. CLI with dry-run default; no publishing. | Offline graph/eval + injection, retries, budget and duplicate cases. Existing FastAPI evidence and graph baseline untouched. |
| CD-03 — Provider/pilot spike | Review one web search adapter + original inspection policy; secure credentials, allowed scope, terms, measured quota/cost and budget, optional YouTube/books after separate M3-04 review. | Owner approves provider/host/price and bounded live research pilot. Record actual observations, no corpus ingestion. Manually review pilot outputs. No scheduler yet. |
| CD-04 — Durable staging and review | Design least-privilege job/candidate/action/review/provenance storage; explicit migration/registry changes after resolving ordered dependencies. File-only planner and rollback rehearsal. Reuse operator guards and current content/cover constraints. | Separate owner approval for child DDL/grants; real restricted writer/reader, rollback, private preservation, replay/concurrency. Then separately reviewed child commit/shared development rollout. No production. |
| CD-05 — Publication and asset path | Digest-bound owner approval/operator, source/asset rights, immutable cover metadata, current v2 public eligibility. Repair selected held covers only by explicit review; staged resource-specific art. | Idempotent plan/apply, conflict/held alias rejection, asset fail recovery, rollback, real API/catalog/Library/cursor checks and browser visual QA. No automatic agent publication. |
| CD-06 — Schedule + runtime | Review secure Python hosting and lightweight Cron intake; start manual one-job execution, durable lease/heartbeat, kill switch, budget/retry/cancel/replay; then one global cron. Queues/Workflows only if measured need. | Owner explicit runtime/provider/schedule approval; actual dev invocation, duplicate/retry/overlap/network fault, no public effect without approval, cost and observability. |
| CD-07 — Evaluate growing pool | Use newly approved resource metadata via existing v2 and subjects-v1 ranker. Measure coverage, starvation and refresh invalidation. Preserve legacy and private data. | Same labels/fixtures, stable cursors, no feed model calls, compare p95/CPU/cost, browser + hosted dev smoke after approval. |
| CD-08 — Hybrid ranking | Approved versioned metadata embeddings (pgvector) and optional explicit goal/difficulty features. Add candidate retrieval/reranking/reasons under feature flag, v1 fallback. | Provider/schema review, model/dimension/version and rights gates; NDCG/recall/diversity/eval non-regression on holdout and privacy/cursor proof. |
| CD-09 — Learning-aware memory and feedback | M3-01/02/03 aligned consented explicit profiles, user correction/deletion, reviewed prerequisite paths/assessments, minimal feedback event model. | Private RLS and deletion/correction/consent tests; no mastery inference from saves; no global leakage. Maintain local Learn gate until approved. |
| CD-10 — Wider discovery/scale | Books/video/papers specialization, cohort and on-demand scopes, source health, R2 optional, collaborative/LTR only after measured volume and label quality. | Separate ADRs, policy/rights/privacy and cost gates; rollout behind flags. Native UI work separate owner decision. |

Do not treat this table as authorization to work through all tickets automatically. The first runnable implementation should be CD-01 after CD-00 acceptance; it can be done without remote SQL/provider dependencies while the authorized 0010 study rehearsal is blocked. If owner prioritizes resolving study gate first, preserve that order. Avoid blocking the entire discovery design on unfinished RAG corpus or native app: global link metadata discovery is independent of those capabilities, but publication, live hosted runtime and user memory have their own prerequisites.

## 12. Test commands and release procedure

Follow `AGENTS.md` and actual package scripts; verify before copying commands. Existing Windows Git Bash launcher pins Node 24.22.1, pnpm 10.34.2; Python 3.12 via uv (use existing lock). No dependency reinstall or upgrade just to begin. Example existing checks, choose only relevant ones for each ticket:

```bash
# Read-only / local baseline (no remote DB or deployment)
git status --short
git rev-parse HEAD
pnpm check:api
pnpm test:catalog
pnpm test
pnpm typecheck
pnpm lint
uv run --locked ruff check .
uv run --locked ruff format --check .
uv run --locked pytest
uv run --locked python tests/evaluation/run_baseline.py --output .cache/discovery-baseline-control.json
# Existing runtime checks for affected integration, after required build:
pnpm build:web
pnpm test:api:runtime
pnpm test:web
pnpm test:research
pnpm build:preview:check
```

Run focused red/green before broad regression. Use the repo's normal pinned Windows commands (`bash scripts/node24.sh ...`, `npx.cmd --yes pnpm@10.34.2 ...` where needed) and documented managed runtime alternative when sandbox blocks Wrangler; report actual command/result/failures/skips and do not lower limits or disable assertions. If editing OpenAPI, format authoritative schema then regenerate and check generated types; retain typed cross-platform compatibility. Register new test files in existing root scripts/CI so tests actually run; CI uses provider fakes and no secrets or remote mutations. Add a dedicated offline discovery evaluation command and output manifest in ignored `.cache` or approved evidence directory; don't mislabel existing baseline control-flow tests as new discovery tests. For existing feed baseline use its actual entry/test runner. Preserve the study-specific guard and 0001–0009 rollout receipts. If the already-authorized 0010 rehearsal is still blocked, use docs65's exact owner normal-terminal procedure and distinguish cache failure from SQL; don't request approval twice for identical scope or infer unrelated authority.

Rollout sequence per relevant gate: fixture → local graph and review export → owner-approved bounded provider pilot → isolated DB rehearsal with rollback and safe receipt → separately authorized child apply + real restricted-login checks → separately approved shared development apply → local actual API/web/browser → exact hosted development artifact with smoke and real runtime checks → separate production audit/authorization. `master` pushes trigger development-preview CI/deployment: do not push as a side effect of inspection or test. Keep existing preview CI scope and Learn draft disabled on hosted by default. No migration in CI/deploy/startup. Do not claim CI success, real SQL, live model, browser/player, Google auth, R2 or hosted schedule until actually observed. Record commit/artifact/version and owner confirmations distinctly.

## 13. Deliverables and report format for coding agent

For CD-00 report these before edits: actual Git HEAD/status, changed/untracked owner files to preserve (without secrets), current code/schema and migration receipts; public/live versus local versus proposed capabilities; capstone input gaps and approved source inventory; architecture map; current blocker (0010 or any newer one); smallest next ticket, exact files/expected test, policy/rights/host/provider decisions requiring owner approval, and why not repeat catalog import.

For each subsequent ticket: objective, explicit scope/authority, alternatives and rationale, changed files, tests/eval versions and actual outputs, failure samples and fixes, migration/grant/provider/secret implications, data preservation/rights/privacy/security review, cost/performance measurements and limitations, rollback, and next specific ticket. Update backlog, ADR and implementation evidence ledger with concise factual status. Preserve untouched records and original capstone archive. No unsupported claims or test counts fabricated. Publish review output as reviewable manifest with stable IDs and counts, not an unbounded agent narrative.

**Final product objective:** Polymatik AI becomes a memory-aware, hybrid, agentic knowledge discovery and recommendation system: discover the best available knowledge through bounded research; maintain a trusted shared catalog; recommend appropriate learning material through an evaluated inexpensive serving path; incorporate confirmed user goals/learning progress with consent. The capstone's strongest properties — provenance, honest uncertainty, rigorous review, calibrated judgments and a measurable feedback loop — become product capabilities, rather than being lost when automating research.

## 14. External platform references and verification notes

These are starting points, checked/referenced for planning on 8 December 2026; verify current exact API terms/limits, pinned SDK and account configuration before enabling live work. No account entitlements, costs, provider credentials, quotas or deployed runtime were inspected here. Avoid hardcoding changing quota numbers. New services are proposals requiring explicit approval.

- Cloudflare [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Queues delivery guarantees](https://developers.cloudflare.com/queues/reference/delivery-guarantees/), [queue retries](https://developers.cloudflare.com/queues/configuration/batching-retries/), [Workflows triggers](https://developers.cloudflare.com/workflows/build/trigger-workflows/), [Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/), [R2 public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/). Use bounded schedule handoff and at-least-once/idempotency; no promise of free unlimited runtime.
- LangGraph [persistence](https://docs.langchain.com/oss/python/langgraph/persistence), [durable execution](https://docs.langchain.com/oss/python/langgraph/durable-execution), LangSmith [evaluation types](https://docs.langchain.com/langsmith/evaluation-types). Consult pinned Python version and docs08; checkpointer requires explicit initialization and controlled retention.
- Exa [documentation](https://docs.exa.ai/) (candidate provider, not selected or connected); YouTube [search](https://developers.google.com/youtube/data/reference/rest/v3/search/list), [quota calculator](https://developers.google.com/youtube/data/determine_quota_cost), [developer policies](https://developers.google.com/youtube/terms/developer-policies), [derived metrics/data storage](https://developers.google.com/youtube/terms/derived-metrics-policy), [player parameters](https://developers.google.com/youtube/player_parameters). Check actual allowed derived metrics and data refresh/delete before persisting or scoring API-sourced items.
- PostgreSQL [row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html), [locking clause](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE), [pgvector](https://github.com/pgvector/pgvector), Neon [branching](https://neon.com/docs/introduction/branching). Use existing Neon/Hyperdrive and migration discipline; no second data platform needed.

**Scope disclosure:** This handoff was created after read-only GitHub inspection at the pinned commit, based on repository code/docs and previous capstone review. It is a planning artifact, not implementation, migration or live verification. The original capstone files were not all reopened for this handoff; ask for the approved originals if not in the local project. Exact new filenames, table schema, scheduling frequencies, numeric budgets and ranking weights above are proposed defaults, not owner-approved production choices. No GitHub changes, database writes, provider setup, scheduled jobs, or deployments have been performed.
