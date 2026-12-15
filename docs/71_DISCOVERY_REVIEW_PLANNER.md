# 71 — Offline Candidate Review Queue & Publication Planner (`CD-04a`)

**Date:** 15 December 2026
**Status:** File-only offline implementation (`services/agent/src/polymatik_agent/discovery/review.py`, `review_cli.py`). **No `--apply` mode, no database migration execution, and no mutations to `catalog/`, `assets/`, or `scripts/catalog-candidates-rollout.mjs`.**

---

## 1. Contract & Safety Invariants

- **Digest-bound human approval (`compute_candidate_digest`):** Every `approve` decision binds to the exact 64-hex SHA-256 of the candidate's immutable metadata, source identity, verification, rights, and evaluation payload. Any single-byte candidate edit triggers `DIGEST_MISMATCH` and demands fresh review.
- **Explicit cover vs. coverless choice (`CoverApprovalRef` / `coverless_approved`):** Mirrors `0003` + `0009` catalog constraints — an `approve` decision must provide either a versioned 3:2 WebP cover reference (`resource-covers/<id>/cover-vN.webp`, `width*2 == height*3`, SHA-256, alt text, reviewer, timestamp) or explicit `coverless_approved=True`, never neither and never both.
- **Zero synthetic publication (`SYNTHETIC_APPROVAL_FORBIDDEN`):** Candidates marked `synthetic=True` can never enter a valid publication plan.
- **Held-cover non-reactivation & identity conflict protection:** Checks every approved candidate against the read-only 155-identity `CatalogIdentityIndex` (including all 6 held covers: `p-quantum`, `p-doppler`, `m-euler`, `c-raft`, `b-transcriptome`, `y-designs`). Held overlaps (`HELD_OVERLAP_CONFLICT`), existing URL/YouTube/alias duplicates (`EXISTING_DUPLICATE_CONFLICT`), title-only collisions (`TITLE_COLLISION_CONFLICT`), and within-batch URL duplicates (`BATCH_URL_DUPLICATE`) abort `ready_for_apply = False`.
- **Idempotency & conflict refusal:** Re-planning an already-published `(candidate_id, candidate_sha256)` records a clean no-op in `skipped_existing`; a different digest for an already-published ID aborts with `PUBLISHED_REVISION_CONFLICT`.
- **Withdrawal preservation:** `action="withdraw"` records a withdrawal entry intended to hide the public resource without deleting user Library saves.
- **File-only CLI:** `uv run --locked python -m polymatik_agent.discovery.review_cli --plan --manifest <file> --decisions <file> [--output <file>]` requires `--plan`, makes zero network/SQL calls, and produces a deterministic `plan_sha256`.

---

## 2. Rollback & Next SQL Gate (`CD-04b`)

- **Rollback:** Remove `review.py`, `review_cli.py`, `test_discovery_review.py`, its `__init__.py` exports, and `docs/71`; zero database, catalog, or runtime state changes.
- **Next SQL gate (`CD-04b`):** Designing and rehearsing additive discovery staging tables (`0011+`) and least-privilege writer roles waits until the separate `0010` child verification receipt closes (`docs/68`) and owner approves the schema/grant scope.
