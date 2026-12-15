# 69 — Growing-Pool Feed Evaluation Baseline (`CD-07`)

**Date:** 15 December 2026
**Policy evaluated:** Unchanged `subjects-v1` (`apps/api/src/feed.ts`) + `postgresFeedCandidates()` (`apps/api/src/catalog-v2.ts`, `FEED_POOL_LIMIT = 100`).
**Scope:** Strictly offline deterministic benchmark over synthetic catalogs of **149**, **1,000**, and **10,000** items (`tests/evaluation/feed-growing-pool.mjs`, `tests/evaluation/feed-growing-pool-fixtures.json`, `tests/contracts/feed-growing-pool.test.mjs`). Zero changes to ranking logic, catalog data, APIs, SQL, or `feed-baseline.mjs`.

---

## 1. Measured Baseline Across Catalog Sizes (14 Synthetic Profiles)

Deterministic digest: `79e03f69d740b1dcbd2a60a04a7c73e07347b3047214582c6f6318ca53682ff4` (2-run identical; `feed_model_calls = 0`, `external_model_calls = 0`).

| Catalog size | Subjects in 100-item pool | Precision@5 | Precision@10 | NDCG@5 | NDCG@10 | Pool recall of relevant | **Starvation rate** | Subjects@10 | Kinds@10 | Publishers@10 | Adj. publisher repeat@10 | Local Node p50 / p95 (ms) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **149** | 15 / 15 | 0.9571 | 0.7397 | 0.8673 | 0.8060 | **74.19%** | **25.81%** | 5.57 | 6.07 | 5.36 | 10.32% | 1.28 / 4.02 |
| **1,000** | 15 / 15 | 1.0000 | 0.8643 | 0.8610 | 0.7997 | **25.23%** | **74.77%** | 4.64 | 6.07 | 5.07 | 12.70% | 1.45 / 4.91 |
| **10,000** | 15 / 15 | 1.0000 | 0.8643 | 0.8610 | 0.7997 | **2.90%** | **97.10%** | 4.64 | 6.07 | 5.07 | 12.70% | 1.25 / 2.62 |

### Verified Hard Invariants (at 149, 1,000, and 10,000)
- `duplicate_exposure = 0`, `dismissed_exposure = 0`, `withdrawn_exposure = 0`
- `consecutive_subject_violations = 0`, `explanation_correctness = 1.0000`
- `engineering_interest_rejected = true` (browse-only `Engineering` filter still surfaces secondary-matched `Mathematics`/`Physics` items accurately)
- `cold_start` (`skipped`) returns `basis = "cold_start"` with `>= 5` distinct subjects in the top 10; `no_matches` returns `basis = "no_matches"` with explore-only reasons
- `persistedFeedPage()` traverses all 10 pages (100 items) with zero duplicates and fails closed with `FEED_CHANGED` on new publication, withdrawal, preference edit, or cross-account cursor replay.

---

## 2. Key Findings for Next Recommendation Milestones (`CD-08`)

1. **Severe candidate-pool starvation at scale:** While primary-subject round-robin keeps all `15/15` subjects represented inside the `100`-item cap, it caps each subject at `6–7` earliest `sort_order` rows regardless of what interests the learner actually selected. At `1,000` resources, **74.77%** of relevant resources never reach `rankFeed()`; at `10,000` resources, **97.10%** are starved out, and newly discovered higher-`sort_order` resources in populated subjects cannot enter the top 100 unfiltered pool at all.
2. **Publisher concentration signal:** Under realistic publisher skew, `adjacent_publisher_repetition_at_10` rises from `10.32%` (`149`) to `12.70%` (`1k`/`10k`) because `subjects-v1` penalizes repeated subjects and formats but not repeated publishers.
3. **Serving speed:** In-memory pool simulation + `rankFeed()` remains ~`1.3 ms` median with zero model calls; this is local Node wall time only and does not replace real Neon `EXPLAIN ANALYZE` or deployed Cloudflare Workers CPU measurement.

---

## 3. Limitations & Next Steps

- **Limitations:** Synthetic relevance grades reflect explicit profile subject matches, not human educational judgments, live PostgreSQL I/O, or Workers CPU budgets. Existing `tests/evaluation/feed-baseline.mjs` remains unchanged as the original control benchmark.
- **Next candidate-retrieval / ranking work (`CD-08`):** Any future interest-aware candidate retrieval or hybrid ranking policy must be compared on this exact frozen fixture set (plus future consented human labels) and prove non-regression on `precision@5/10`, `NDCG@5/10`, `pool_recall_of_relevant`, diversity, zero-leakage invariants, and cursor stability before flag rollout.
