import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateGrowingPool,
  buildSyntheticCatalog,
} from '../evaluation/feed-growing-pool.mjs';
import {
  persistedFeedPage,
  FeedChangedError,
} from '../../apps/api/src/feed.ts';
import { feedInput } from '../../packages/domain-types/src/feed.ts';
import { catalogSubjects } from '../../packages/domain-types/src/catalog-v2.ts';

test('growing-pool evaluation benchmarks 149, 1k and 10k synthetic catalogs deterministically', async () => {
  const first = await evaluateGrowingPool({ writeCache: true });
  const second = await evaluateGrowingPool({ writeCache: false });

  assert.equal(first.evaluation_version, 'feed-growing-pool-eval-v1');
  assert.equal(first.policy, 'subjects-v1');
  assert.equal(first.synthetic, true);
  assert.equal(first.cost.feed_model_calls, 0);
  assert.equal(first.cost.external_model_calls, 0);
  assert.deepEqual(
    first.scales.map((s) => s.catalog_size),
    [149, 1000, 10000],
  );
  assert.equal(first.deterministic_digest, second.deterministic_digest);

  for (const scale of first.scales) {
    assert.equal(scale.subject_pool_coverage, catalogSubjects.length);
    assert.equal(scale.invariants.duplicate_exposure, 0);
    assert.equal(scale.invariants.dismissed_exposure, 0);
    assert.equal(scale.invariants.withdrawn_exposure, 0);
    assert.equal(scale.invariants.explanation_correctness, 1);
    assert.equal(scale.invariants.consecutive_subject_violations, 0);
    assert.equal(scale.invariants.engineering_interest_rejected, true);
    assert.equal(scale.cold_start.basis, 'cold_start');
    assert.ok(scale.cold_start.subjects_at_10 >= 5);
    assert.equal(scale.no_matches.basis, 'no_matches');
    assert.equal(scale.no_matches.only_exploration, true);
    assert.ok(scale.aggregate.precision_at_5 > 0.5);
    assert.ok(scale.aggregate.ndcg_at_10 > 0.5);
    assert.ok(scale.aggregate.subjects_at_10 >= 2);
    assert.ok(scale.aggregate.kinds_at_10 >= 2);
  }

  // Quantitative starvation signal: under fixed 100-item round-robin pool,
  // relevant-item recall decreases monotonically as catalog grows 149 -> 1k -> 10k.
  const [s149, s1k, s10k] = first.scales;
  assert.ok(s149 && s1k && s10k);
  assert.ok(
    s149.aggregate.pool_recall_of_relevant >
      s1k.aggregate.pool_recall_of_relevant,
  );
  assert.ok(
    s1k.aggregate.pool_recall_of_relevant >
      s10k.aggregate.pool_recall_of_relevant,
  );
  assert.ok(s10k.aggregate.starvation_rate > 0.9);
});

test('persistedFeedPage preserves cursor stability and fails closed on publication, withdrawal, preference edit and cross-account access', async () => {
  const catalog = buildSyntheticCatalog(149);
  const pool = catalog.slice(0, 100);
  const preferences = {
    status: 'selected',
    subjects: ['Physics', 'Mathematics', 'Computing'],
  };

  /** @type {Map<string, import('../../apps/api/src/feed-storage.ts').StoredBatch>} */
  const store = new Map();
  let batchSeq = 0;
  /** @type {import('../../apps/api/src/feed.ts').FeedBatchStorage} */
  const storage = {
    async load(subject) {
      return store.get(subject);
    },
    async batch(subject, seed) {
      batchSeq += 1;
      const saved = {
        id: `00000000-0000-4000-8000-${String(batchSeq).padStart(12, '0')}`,
        fingerprint: seed.fingerprint,
        basis: seed.basis,
        limited: seed.limited,
        expires_at: new Date(Date.now() + 60_000).toISOString(),
        items: seed.items.map((item, position) => ({ ...item, position })),
      };
      store.set(subject, saved);
      return saved;
    },
  };

  // Traverse complete 100-item pool in 10-item pages with zero duplicates
  /** @type {string[]} */
  const seen = [];
  /** @type {string | null} */
  let cursor = null;
  let pages = 0;
  do {
    const page = await persistedFeedPage(
      pool,
      preferences,
      'alice',
      feedInput(cursor ? { cursor } : {}),
      storage,
      true,
    );
    for (const item of page.items) seen.push(item.resource.id);
    cursor = page.next_cursor;
    pages += 1;
  } while (cursor !== null);

  assert.equal(pages, 10);
  assert.equal(seen.length, 100);
  assert.equal(new Set(seen).size, 100);

  // Stale cursor fails closed after new publication enters pool
  const firstPage = await persistedFeedPage(
    pool,
    preferences,
    'alice',
    feedInput({}),
    storage,
    true,
  );
  assert.ok(firstPage.next_cursor);
  const withNewPublication = [...pool.slice(0, 99), catalog[100]];
  assert.ok(catalog[100]);
  await assert.rejects(
    () =>
      persistedFeedPage(
        /** @type {import('../../packages/domain-types/src/catalog-v2.ts').CatalogEntry[]} */ (
          withNewPublication
        ),
        preferences,
        'alice',
        feedInput({ cursor: firstPage.next_cursor }),
        storage,
        true,
      ),
    (err) => err instanceof FeedChangedError && err.code === 'FEED_CHANGED',
  );

  // Stale cursor fails closed after resource withdrawal
  const afterWithdrawal = pool.slice(1);
  await assert.rejects(
    () =>
      persistedFeedPage(
        afterWithdrawal,
        preferences,
        'alice',
        feedInput({ cursor: firstPage.next_cursor }),
        storage,
        true,
      ),
    (err) => err instanceof FeedChangedError && err.code === 'FEED_CHANGED',
  );

  // Stale cursor fails closed after preference edit
  await assert.rejects(
    () =>
      persistedFeedPage(
        pool,
        { status: 'selected', subjects: ['Biology', 'History'] },
        'alice',
        feedInput({ cursor: firstPage.next_cursor }),
        storage,
        true,
      ),
    (err) => err instanceof FeedChangedError && err.code === 'FEED_CHANGED',
  );

  // Cross-account cursor cannot read alice's batch
  await assert.rejects(
    () =>
      persistedFeedPage(
        pool,
        preferences,
        'bob',
        feedInput({ cursor: firstPage.next_cursor }),
        storage,
        true,
      ),
    (err) => err instanceof FeedChangedError && err.code === 'FEED_CHANGED',
  );
});
