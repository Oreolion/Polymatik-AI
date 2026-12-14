# 66 — Continuous Discovery Research Standards (`discovery-policy-v1`)

**Status:** Versioned production research standard for offline discovery contracts (`CD-01`).
**Provenance:** Adapted from the read-only Mercor Academy capstone (`01_OWNER_RESEARCH_CHARTER.md`, `02_EDITORIAL_RUBRIC.md`, `03_VERIFICATION_PROTOCOL.md`, `04_OUTPUT_CONTRACT.md`, `RUN2_PROMPT.md`, `RUN3_CONTRACT.md` + `Amendment 01`, and `evaluations/run_01_evaluation.md` / `run_02_evaluation.md`), reconciled to Polymatik AI's current v2 catalog taxonomy and security boundaries.

The original capstone workspace remains an immutable historical prototype. Its completed catalog outputs are already integrated (`assets/catalog_staging.json` for Run 1/2 and `catalog/catalog_candidates.json` for Run 3; 149 public entries committed in shared development with 6 held covers preserved). Do not reimport those packages or apply new automated thresholds retroactively to accepted entries without recorded scores.

---

## 1. Taxonomy and Scope Reconciliation

- **Catalog subjects (15, canonical array order):** `Physics`, `Mathematics`, `Computing`, `Biology`, `Psychology`, `Philosophy`, `Sociology`, `Chemistry`, `Art`, `Metaphysics`, `Politics`, `History`, `Literature`, `Economics`, `Engineering`.
- **Persisted account interest subjects (14):** The first 14 subjects above (`Engineering` is primary-catalog and browse-only until a separately reviewed taxonomy migration).
- **Primary and secondary classification:** Every candidate has exactly one primary `topic` and `0–2` distinct `secondary_subjects` different from `topic`, stored in exact canonical `CATALOG_SUBJECTS` order and supported by substantial inspected content. Never force interdisciplinary tags or count one resource twice.
- **Supported formats (`7` kinds):** `Chapter`, `Interactive`, `Article`, `Course`, `Video`, `Book`, `Poem`.
  - Research papers may be classified as `Article` when accurate; `Textbook` is not a separate enum.
  - If an eligible resource does not truthfully fit one of these seven kinds, leave `kind` empty (`null`) and mark `representation_status = "schema_review_required"`. Never mislabel a resource to force export.
- **Difficulty guidance:** `foundational` (~30%), `intermediate` (~45%), `advanced` (~25%), or `unknown` (ineligible for qualification). Guidelines only — quality always overrides quotas; report shortfalls honestly.

---

## 2. Editorial Rubric (`discovery-rubric-v1`)

| Criterion | Weight | Evaluation question |
| --- | ---: | --- |
| Source credibility and provenance (`credibility`) | 20 | Is the creator, author, or publisher identifiable, relevant, and supported by the original host? |
| Disciplinary accuracy and rigor (`rigor`) | 20 | Are claims accurate within the discipline, with assumptions and uncertainty handled properly? |
| Explanatory depth (`depth`) | 20 | Does the resource go beyond superficial summary at its intended learning level? |
| Learning usefulness (`learning`) | 15 | Does it build concepts, mental models, examples, exercises, or applied competence? |
| Interdisciplinary contribution (`interdisciplinary`) | 15 | Does it make a defensible bridge where relevant, without forcing analogies? |
| Currency or historical relevance (`currency`) | 10 | Is it still useful in context? Are dated dependencies or historical framing explicitly noted? |
| **Total** | **100** | **Qualifying threshold for new automated candidates: `>= 80` AND all eligibility gates.** |

### Scoring discipline (Run 2 calibration rules)
1. **Criterion-specific evidence:** Every scored resource must supply concrete, inspection-backed rationales for all six criteria (concepts, derivations, worked examples, exercises, technical claims, or limitations observed). Generic stubs such as `"credible source"` or `"high-quality explanation"` are rejected.
2. **No fabricated scores:** If inspection is blocked or evidence is insufficient to score confidently, leave `scores = null` with an explicit `unassessed_reason` and route to `needs_review` or `rejected`. Never substitute zeros for unassessed criteria.
3. **Single-discipline honesty:** Strong single-discipline work may receive high or full credit under `interdisciplinary` when it honestly classifies `interdisciplinary_connection_type = "none"` and avoids forced cross-subject claims. Neither auto-award 15/15 nor penalize single-discipline resources solely for lacking secondary subjects.
4. **No artificial spreading or prestige inflation:** High scores are acceptable when earned by inspected substance; institutional prestige alone never overrides an accuracy or depth defect.

### Connection classification vocabulary
- `evidence_backed`: documented scientific or scholarly relationship supported by cited evidence.
- `conceptual`: shared mathematical, structural, or explanatory framework without asserting empirical equivalence.
- `interpretive_analogy`: philosophical or metaphorical analogy, explicitly labeled as interpretive rather than empirical proof.
- `none`: no defensible cross-disciplinary bridge (valid and expected for focused single-discipline works).

---

## 3. Six Hard Eligibility Gates

A score of `>= 80/100` is **never sufficient alone**. A new candidate is ineligible for `agent_decision = "candidate"` if **any** gate fails:

1. **Identity & canonical URL:** Verified working, SSRF-safe public HTTPS URL from the original publisher/author or authoritative host establishing exact title and identity.
2. **Substantive original inspection:** `verification_status == "verified_original"` backed by direct inspection of substantive chapters, sections, derivations, transcripts, or official companion notes — never from a search snippet, abstract, thumbnail, or promotional landing page alone.
3. **Accuracy & corroboration:** `accuracy_issue_flagged == false` and `corroboration_status in {"not_needed", "verified_independent"}` with case-specific `corroboration_evidence`. Contested, surprising, historical, or high-impact claims require independent corroboration; `not_needed` must be justified case by case rather than applied blindly.
4. **Canonical duplicate & held-ID protection:** `duplicate_status == "unique"` after comparing normalized URLs (preserving meaningful query/fragment locators; stripping only reviewed tracking parameters), DOIs, ISBNs, strict YouTube video IDs, and canonical/alias IDs against the existing catalog and current run. Same title alone never triggers automatic merge (`unresolved` review required). Overlaps with the 6 held catalog IDs (`p-quantum`, `p-doppler`, `m-euler`, `c-raft`, `b-transcriptome`, `y-designs`) return `held_overlap` and **never** auto-qualify or reactivate.
5. **Independent access and four-part rights assessment:** `access_status == "public"` and `rights.summary_status != "not_checked"` with explicit `limitations`. Public accessibility never implies permission to host covers, store/quote source bodies, or embed source text. Four permissions are tracked independently: `link_metadata`, `cover_display`, `source_ingestion`, and `model_embedding`. Unknown reuse rights may remain for link-only proposals (`source_ingestion` and `model_embedding` must not be `permitted`).
6. **Traceable evidence trail & truthful representation:** At least one persisted `source_action` ID referencing the exact candidate, `difficulty != "unknown"`, `representation_status in {"catalog_v2_representable", "schema_review_required"}`, matching `kind` rules, and `owner_review_status == "pending"`. Only an explicit human reviewer can approve publication.

---

## 4. Original Editorial Descriptions

- Target **180–320 meaningful characters** when inspected evidence supports it (hard contract limit: `1,000` characters).
- State the core concepts or skills taught, what the learner can understand or practice, and a verified example, method, prerequisite, or limitation where relevant.
- Never pad text to hit length, copy publisher blurbs verbatim, or invent examples/coverage beyond inspected sections.

---

## 5. Contemporaneous Evidence-Capture Procedure (Run 2 Counterpart)

1. **Preflight before discovery:** Verify the local JSONL action ledger supports write, read-back, and cleanup before inspecting any lead.
2. **Append + read-back per meaningful action:** Record each search, original-page inspection, corroboration check, rights check, and failed/blocked access attempt as it happens with unique `action_id`, monotonic `sequence`, `run_id`, `candidate_id`, `provider`, `action_type`, `sanitized_target`, `inspected_section`, bounded `observation`, `outcome` (`ok | partial | blocked | error`), `limitations`, `attempted_at_utc`, and `recorded_at_utc` (distinguishing external access time from save time).
3. **Safety bounds:** Never store raw HTML pages, complete copyrighted bodies, cookies, authorization headers, credentials, or private chain-of-thought reasoning in the ledger.
4. **Fail-closed on logging failure:** If any action write or read-back fails, mark the run's action trail compromised and refuse candidate acceptance until reconciled. Never reconstruct missing actions retroactively as though captured contemporaneously.

---

## 6. File-Only Review Package & Count Invariants

Offline discovery runs emit an internal review package (never a production v2 API payload and never auto-published):

- `candidate_review_manifest.json`: verified `catalog_v2_representable` candidates only, with schema/policy/rubric versions, scores, rationales, 4-part rights, and action IDs.
- `resource_evaluations.csv`: every screened lead (including `candidate`, `needs_review`, `rejected`, and `blocked`).
- `rejected_candidates.csv`: exact union of `agent_decision == "rejected"` and `verification_status == "blocked"` / `access_status == "blocked"`.
- `run_summary.json`: reconciled counts, subject/kind coverage, shortfalls, score/description statistics, ledger integrity checks, and artifact SHA-256 digests.

Mandatory count equations enforced deterministically:
- `screened == verified_candidates + needs_review + rejected`
- `verified_candidates == representable_candidates + schema_review_candidates`
- `rejection_csv_rows == rejected + blocked - blocked_and_rejected`
- `scored + unscored == screened`
- Every `candidate_review_manifest.json` entry equals the exact `catalog_v2_representable` verified subset.

---

## 7. Evaluation Honesty Disclosure

Historical Mercor capstone Run 1, Run 2, and Run 3 records preserved as offline evaluation fixtures in `tests/evaluation/discovery-fixtures.json` are explicitly tagged `historical_agent_provisional` or `synthetic_edge_case`. Because capstone `evaluations/run_02_evaluation.md` and `run_comparison.md` remain drafts without independent human accuracy scores, fixture pass rates verify deterministic policy/contract compliance and regression stability — **not** independent human factual accuracy or live web quality.

---

## 8. Bounded LangGraph Discovery Workflow (`discovery-graph-v1`, `CD-02`)

The offline discovery workflow runs as a separate bounded 10-stage LangGraph `StateGraph` under `services/agent/src/polymatik_agent/discovery/` (`providers.py`, `graph.py`, `runner.py`, `cli.py`), completely independent of `polymatik_agent.graph` (`m0-05-v1`) and `evidence*.py`:

1. **Stages:** `validate_job` → `plan` → `discover` → `normalize_dedupe` → `inspect` → `verify` → `evaluate` → `enrich` → `stage` → `finalize`.
2. **Fail-closed boundaries:** Rejects unsupported scopes (`cohort`, `on_demand`) and non-fixture providers (`PROVIDER_NOT_ALLOWED`); runs `SourceActionRecorder.preflight()` before any search; wraps execution in `tracing_context(enabled=False)` and `asyncio.timeout(max_run_wall_seconds)`.
3. **Untrusted content & model output:** Sanitizes HTML tags, script payloads, and credential patterns from untrusted text before action logging, and deterministically enforces all `CD-01` gates post-evaluation (downgrading any invalid candidate claim to `needs_review` with `MODEL_OUTPUT_GATE_OVERRIDE`).
4. **Retries, budgets, and cancellation:** Retries `ProviderTransientError` (`429`/transient faults) up to `max_attempts` with linked `prior_action_id`; never blindly retries permanent blocks (`403`); enforces query/lead/inspection/corroboration/evaluation/token caps (`budget_exhausted` + honest subject shortfalls); checks cancellation between bounded operations without exporting partial manifests; blocks export on action logging failure (`ACTION_LOGGING_COMPROMISED`).
5. **CLI default:** `uv run --locked python -m polymatik_agent.discovery.cli` defaults to `--dry-run` (no files written, no network, no catalog/DB writes) and supports `--no-dry-run --output-dir <dir>` for file-only review export.

