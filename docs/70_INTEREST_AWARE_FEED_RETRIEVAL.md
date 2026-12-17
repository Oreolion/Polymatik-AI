# 70 — Interest-Aware Candidate Retrieval & Publisher Diversity (`CD-08a`)

**Date:** 17 December 2026 (updated for `CD-08b` live Neon `0011` rollout, `EXPLAIN ANALYZE`, & preview activation)
**Status:** `CD-08a` + `CD-08b` implemented, `0011_feed_policy_v2.sql` applied and verified on both Neon child (`br-muddy-bar-zayn69jl`) and shared development (`br-noisy-poetry-zaka8dav`), and `FEED_RANKING_POLICY=interest-pool-v2` activated on `polymatik-api-preview` (`d4680621-2cd7-4d59-a3f9-fef605d02a4d`). Live `EXPLAIN ANALYZE` on `postgresInterestAwareFeedCandidates` passed (`1.97ms` child / `1.35ms` development execution time, `100` pool items). `subjects-v1` remains the fail-closed default whenever `FEED_RANKING_POLICY` is unset or unrecognized.

---

## 1. Design (`interest-pool-v2`)

Directly addresses both quantitative bottlenecks measured in `CD-07` (`docs/69`) with zero model calls, zero API keys, and zero wire-contract/OpenAPI changes:

1. **60 / 20 / 20 interest-aware candidate pool (`selectInterestAwarePool` & `postgresInterestAwareFeedCandidates`):**
   - **Primary interest quota (`60` slots):** round-robin across selected persisted interests (`1–5` choices from `persistedSubjects`; `Engineering` rejected as a persisted interest).
   - **Secondary cross-disciplinary quota (`20` slots):** round-robin across primary topics for items carrying a selected interest in `secondary_subjects` — preserving interdisciplinary bridges and preventing the 3rd-consecutive-topic diversity rule from starving position 3+ at 10k scale.
   - **Exploration quota (`>= 20` slots):** round-robin across all other eligible subjects (unused primary/secondary slots roll over to exploration, and unused exploration slots roll over to overflow interest items).
   - **Cold start fallback:** when no interests are selected, falls back identically to `subjects-v1` balanced 15-subject round-robin.
2. **Gentle publisher diversity (`rankFeedV2` & `rankFeedWithPolicy`):**
   - Preserves `subjects-v1` relevance weights (`+8` primary, `+4` secondary, `0` explore), subject diversity (`-3` per recent repeat; hard avoid 3rd consecutive primary subject), format diversity (`-1` per recent kind repeat), and exact v1 `reason` contract (`interest` or `explore`).
   - Adds `-1` per repeated publisher in the last 5 items plus `-1.5` soft back-to-back avoidance when another publisher is available (calibrated by ablation so publisher diversity never demotes relevant items below unmatched exploration).

---

## 2. Offline A/B & Ablation Evaluation Deltas (`subjects-v1` vs `interest-pool-v2`)

Frozen `CD-07` 14-profile dataset (`feed-growing-pool-fixtures-v1`); deterministic digest `0cb313904cf21e364c23fca2e683cc90d758d16ec034e588189c1446179f0f37`; `feed_model_calls = 0`.

| Catalog size | Policy | Precision@5 | Precision@10 | NDCG@10 | Pool recall | Starvation | Adj. publisher repeat@10 | Local Node p50 / p95 (ms) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **149** | `subjects-v1` | 0.9571 | 0.7397 | 0.8060 | 74.19% | 25.81% | 10.32% | 1.15 / 3.44 |
| **149** | **`interest-pool-v2`** | **0.9571** (`0`) | **0.7968** (`+0.0571`) | **0.8189** (`+0.0129`) | **100.00%** (`+25.81pp`) | **0.00%** | **0.00%** (`-10.32pp`) | 1.05 / 2.23 |
| **1,000** | `subjects-v1` | 1.0000 | 0.8643 | 0.7997 | 25.23% | 74.77% | 12.70% | 0.76 / 0.97 |
| **1,000** | **`interest-pool-v2`** | **1.0000** (`0`) | **1.0000** (`+0.1357`) | **0.8302** (`+0.0305`) | **77.83%** (**3.08×**) | **22.17%** | **0.00%** (`-12.70pp`) | 1.14 / 2.71 |
| **10,000** | `subjects-v1` | 1.0000 | 0.8643 | 0.7997 | 2.90% | 97.10% | 12.70% | 1.47 / 2.82 |
| **10,000** | **`interest-pool-v2`** | **1.0000** (`0`) | **1.0000** (`+0.1357`) | **0.8302** (`+0.0305`) | **12.35%** (**4.26×**) | **87.65%** | **0.00%** (`-12.70pp`) | 2.47 / 3.93 |

### Ablation Evidence & Calibration Catch
- **Initial uncalibrated draft (caught by ablation):** An initial 80/20 primary-first pool without reserved secondary slots filled all 80 slots with primary-only rows at 10k (causing `precision@5` to drop `-0.2571` when the 3rd-consecutive-topic guard forced unmatched exploration), and an aggressive `-2 / -4` publisher penalty demoted relevant items (`precision@5 -0.0286`).
- **Calibrated 60/20/20 + `-1 / -1.5` result:** `interest_pool_only` drives the entire `+0.0571 / +0.1357` Precision@10, `+0.0129 / +0.0305` NDCG@10, and `3.08× / 4.26×` recall lift; `publisher_diversity_only` drives adjacent publisher repetition to `0.00%`; combined `interest-pool-v2` delivers both with zero regressions and `0` duplicate/dismissed/withdrawn/consecutive-subject violations.

---

## 3. Rollback & Activation Gate

- **Rollback:** Unset `FEED_RANKING_POLICY` (or set `FEED_RANKING_POLICY=subjects-v1`) to immediately revert to `subjects-v1` with isolated batch fingerprints (zero cross-policy reuse, zero DB rollback required because `0011` preserves `'subjects-v1'`).
- **Activation status (`17 December 2026`):** `db/migrations/0011_feed_policy_v2.sql` is applied and constraint-verified on `br-muddy-bar-zayn69jl` and `br-noisy-poetry-zaka8dav` via `scripts/dev-study-feed-rollout.mjs` (`EXPLAIN ANALYZE` `1.97ms` / `1.35ms`), and `FEED_RANKING_POLICY=interest-pool-v2` is live on `polymatik-api-preview` (`d4680621-2cd7-4d59-a3f9-fef605d02a4d`).
