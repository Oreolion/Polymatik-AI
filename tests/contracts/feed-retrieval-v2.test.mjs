import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FEED_POLICY_V1,
  FEED_POLICY_V2,
  INTEREST_POOL_QUOTA,
  EXPLORATION_MIN_QUOTA,
  selectInterestAwarePool,
  postgresInterestAwareFeedCandidates,
  rankFeedV2,
  rankFeedWithPolicy,
} from '../../apps/api/src/feed-retrieval.ts';
import { rankFeed } from '../../apps/api/src/feed.ts';
import { catalogSubjects } from '../../packages/domain-types/src/catalog-v2.ts';
import { buildSyntheticCatalog } from '../evaluation/feed-growing-pool.mjs';
import { evaluateFeedAbComparison } from '../evaluation/feed-ab-comparison.mjs';

test('selectInterestAwarePool lifts relevant pool recall while keeping exploration and zero duplicates', () => {
  const catalog = buildSyntheticCatalog(1000);
  const selected = selectInterestAwarePool(catalog, {
    interests: ['Physics'],
  });
  assert.equal(selected.items.length, 100);
  assert.equal(selected.limited, true);
  assert.equal(
    new Set(selected.items.map((item) => item.id)).size,
    selected.items.length,
  );
  const physicsMatches = selected.items.filter(
    (item) =>
      item.topic === 'Physics' || item.secondary_subjects.includes('Physics'),
  );
  const explorationItems = selected.items.filter(
    (item) =>
      item.topic !== 'Physics' && !item.secondary_subjects.includes('Physics'),
  );
  assert.equal(physicsMatches.length, INTEREST_POOL_QUOTA);
  assert.equal(explorationItems.length, EXPLORATION_MIN_QUOTA);
  assert.ok(new Set(explorationItems.map((x) => x.topic)).size >= 10);

  // Cold start falls back to balanced all-subject round-robin
  const cold = selectInterestAwarePool(catalog, { interests: [] });
  assert.equal(cold.items.length, 100);
  assert.equal(
    new Set(cold.items.map((x) => x.topic)).size,
    catalogSubjects.length,
  );

  // Engineering cannot be supplied as a persisted interest
  assert.throws(() =>
    selectInterestAwarePool(catalog, {
      interests: [
        /** @type {import('../../packages/domain-types/src/catalog-v2.ts').CatalogSubject} */ (
          'Engineering'
        ),
      ],
    }),
  );
});

test('rankFeedV2 reduces adjacent publisher repetition while preserving v1 contracts and fallback', () => {
  const catalog = buildSyntheticCatalog(149).slice(0, 100);
  const preferences = {
    status: 'selected',
    subjects: ['Physics', 'Mathematics'],
  };

  const v1 = rankFeed(catalog, preferences);
  const v2 = rankFeedV2(catalog, preferences);
  assert.equal(v2.length, v1.length);
  assert.equal(new Set(v2.map((x) => x.resource.id)).size, v2.length);

  // Default policy fallback matches exact subjects-v1 output
  assert.deepEqual(
    rankFeedWithPolicy(catalog, preferences, {}, FEED_POLICY_V1),
    v1,
  );
  assert.deepEqual(
    rankFeedWithPolicy(catalog, preferences, {}, FEED_POLICY_V2),
    v2,
  );

  // Adjacent publisher repetition in top 10 drops to 0 on skewed synthetic catalog
  let repeatsV2 = 0;
  for (let i = 1; i < 10; i += 1) {
    if (v2[i]?.resource.publisher === v2[i - 1]?.resource.publisher) {
      repeatsV2 += 1;
    }
  }
  assert.equal(repeatsV2, 0);

  // Engineering remains rejected as a selected interest
  assert.throws(() =>
    rankFeedV2(catalog, { status: 'selected', subjects: ['Engineering'] }),
  );
});

test('postgresInterestAwareFeedCandidates issues bounded parameterized SQL and validates rows', async () => {
  const catalog = buildSyntheticCatalog(149);
  /** @type {{ sql: string; params: unknown[] }[]} */
  const calls = [];
  const select = postgresInterestAwareFeedCandidates(
    async (sql, params = []) => {
      calls.push({ sql, params });
      const rows = catalog.slice(0, 101).map((item, idx) => ({
        ...item,
        sort_order: idx,
        pool_tier: idx < 80 ? 1 : 2,
        slot_rank: idx < 80 ? idx + 1 : idx - 79,
      }));
      return { rows };
    },
  );

  const result = await select({
    interests: ['Physics', 'Mathematics'],
    q: '50%_test',
  });
  assert.equal(result.items.length, 100);
  assert.equal(result.limited, true);
  assert.equal(calls.length, 1);
  assert.match(
    calls[0]?.sql ?? '',
    /visibility='public' AND i\.quality_status='reviewed'/,
  );
  assert.match(calls[0]?.sql ?? '', /LIMIT \$5/);
  assert.equal(calls[0]?.params?.[3], 'Physics,Mathematics');
  assert.equal(calls[0]?.params?.[2], '%50\\%\\_test%');

  // Rejects Engineering in persisted interest list
  await assert.rejects(() =>
    select({
      interests: [
        /** @type {import('../../packages/domain-types/src/catalog-v2.ts').CatalogSubject} */ (
          'Engineering'
        ),
      ],
    }),
  );
});

test('offline A/B comparison proves interest-pool-v2 beats subjects-v1 on starvation and publisher repetition without regression', async () => {
  const report = await evaluateFeedAbComparison({ writeCache: true });

  assert.equal(report.evaluation_version, 'feed-ab-comparison-v1');
  assert.equal(report.baseline_policy, FEED_POLICY_V1);
  assert.equal(report.candidate_policy, FEED_POLICY_V2);
  assert.equal(report.cost.feed_model_calls, 0);
  assert.deepEqual(
    report.scales.map((s) => s.catalog_size),
    [149, 1000, 10000],
  );

  for (const scale of report.scales) {
    assert.equal(scale.candidate.invariants.duplicate_exposure, 0);
    assert.equal(scale.candidate.invariants.dismissed_exposure, 0);
    assert.equal(scale.candidate.invariants.withdrawn_exposure, 0);
    assert.equal(scale.candidate.invariants.consecutive_subject_violations, 0);
    assert.equal(scale.candidate.invariants.explanation_correctness, 1);
    assert.equal(
      scale.candidate.invariants.engineering_interest_rejected,
      true,
    );
    assert.ok(scale.deltas.pool_recall_of_relevant > 0);
    assert.ok(scale.deltas.starvation_rate < 0);
    assert.ok(scale.deltas.adjacent_publisher_repetition_at_10 < 0);
    assert.ok(scale.deltas.precision_at_5 >= -0.0001);
    assert.ok(scale.deltas.precision_at_10 >= -0.0001);
    assert.ok(scale.deltas.ndcg_at_10 >= -0.0001);
    assert.ok(
      scale.ablations.interest_pool_only.pool_recall_of_relevant >
        scale.baseline.aggregate.pool_recall_of_relevant,
    );
    assert.ok(
      scale.ablations.publisher_diversity_only
        .adjacent_publisher_repetition_at_10 <
        scale.baseline.aggregate.adjacent_publisher_repetition_at_10,
    );
  }

  // At 1k and 10k, pool recall improves by more than 2x over subjects-v1
  const s1k = report.scales.find((s) => s.catalog_size === 1000);
  const s10k = report.scales.find((s) => s.catalog_size === 10000);
  assert.ok(s1k && s10k);
  assert.ok(
    s1k.candidate.aggregate.pool_recall_of_relevant >=
      s1k.baseline.aggregate.pool_recall_of_relevant * 2,
  );
  assert.ok(
    s10k.candidate.aggregate.pool_recall_of_relevant >=
      s10k.baseline.aggregate.pool_recall_of_relevant * 2,
  );
});
