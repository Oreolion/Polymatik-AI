import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApi } from '../../apps/api/src/index.ts';
import {
  FEED_POLICY_V1,
  FEED_POLICY_V2,
  resolveFeedRankingPolicy,
  selectInterestAwarePool,
} from '../../apps/api/src/feed-retrieval.ts';
import { postgresFeedStorage } from '../../apps/api/src/feed-storage.ts';
import { persistedFeedPage } from '../../apps/api/src/feed.ts';

/** @typedef {import('../../packages/domain-types/src/catalog-v2.ts').CatalogEntry} CatalogEntry */

/** @type {readonly CatalogEntry[]} */
const publisherClusterCatalog = [
  {
    id: 'phys-a',
    title: 'Classical Mechanics I',
    source: 'MIT OCW',
    publisher: 'MIT OpenCourseWare',
    kind: 'Course',
    topic: 'Physics',
    secondary_subjects: [],
    url: 'https://ocw.mit.edu/courses/phys-a',
    description: 'Newtonian mechanics.',
    note: 'Lecture series',
    cover: null,
  },
  {
    id: 'phys-b',
    title: 'Electricity & Magnetism',
    source: 'MIT OCW',
    publisher: 'MIT OpenCourseWare',
    kind: 'Video',
    topic: 'Physics',
    secondary_subjects: [],
    url: 'https://ocw.mit.edu/courses/phys-b',
    description: 'Maxwell equations.',
    note: 'Lecture series',
    cover: null,
  },
  {
    id: 'phys-c',
    title: 'Atoms in Motion',
    source: 'Feynman Lectures',
    publisher: 'Caltech',
    kind: 'Chapter',
    topic: 'Physics',
    secondary_subjects: [],
    url: 'https://www.feynmanlectures.caltech.edu/I_01.html',
    description: 'Atomic view of matter.',
    note: 'Volume I',
    cover: null,
  },
  {
    id: 'math-a',
    title: 'Linear Algebra',
    source: '3Blue1Brown',
    publisher: '3Blue1Brown',
    kind: 'Video',
    topic: 'Mathematics',
    secondary_subjects: ['Physics'],
    url: 'https://www.3blue1brown.com/topics/linear-algebra',
    description: 'Visual vectors and matrices.',
    note: 'Visual series',
    cover: null,
  },
];

test('resolveFeedRankingPolicy defaults fail-closed to subjects-v1 and enables interest-pool-v2 only on exact flag', () => {
  assert.equal(resolveFeedRankingPolicy({}), FEED_POLICY_V1);
  assert.equal(
    resolveFeedRankingPolicy({ FEED_RANKING_POLICY: '' }),
    FEED_POLICY_V1,
  );
  assert.equal(
    resolveFeedRankingPolicy({ FEED_RANKING_POLICY: 'v2' }),
    FEED_POLICY_V1,
  );
  assert.equal(
    resolveFeedRankingPolicy({ FEED_RANKING_POLICY: 'interest-pool-v2' }),
    FEED_POLICY_V2,
  );
});

test('0011_feed_policy_v2.sql is additive, preserves existing policy values, and adds no elevated grants', () => {
  const sql = readFileSync(
    new URL('../../db/migrations/0011_feed_policy_v2.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, /ALTER TABLE polymatik\.feed_batches/i);
  assert.match(sql, /DROP CONSTRAINT IF EXISTS feed_batches_policy_check/i);
  assert.match(
    sql,
    /CHECK\s*\(\s*policy\s+IN\s*\(\s*'subjects-v1'\s*,\s*'interest-pool-v2'\s*\)\s*\)/i,
  );
  assert.doesNotMatch(sql, /\bGRANT\b|\bDROP TABLE\b|\bTRUNCATE\b/i);
});

test('postgresFeedStorage persists the validated policy parameter and rejects unsupported policies before connecting', async () => {
  /** @type {{ sql: string; values: unknown[] }[]} */
  const calls = [];
  const uuid = '00000000-0000-4000-8000-000000000001';
  const seed = {
    fingerprint: 'a'.repeat(64),
    basis: 'interests',
    limited: false,
    items: [{ id: 'phys-a', subject: 'Physics' }],
  };
  const repo = postgresFeedStorage(async () => ({
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql.includes('FROM polymatik.users WHERE')) {
        return { rows: [{ id: uuid }] };
      }
      if (sql.includes('SELECT id,topic,secondary_subjects')) {
        return {
          rows: [{ id: 'phys-a', topic: 'Physics', secondary_subjects: [] }],
        };
      }
      if (sql.startsWith('INSERT INTO polymatik.feed_batches')) {
        return {
          rows: [
            {
              id: uuid,
              fingerprint: seed.fingerprint,
              basis: 'interests',
              limited: false,
              expires_at: '2026-12-30T00:00:00.000Z',
            },
          ],
        };
      }
      if (sql.includes('FROM polymatik.feed_batch_items b')) {
        return { rows: [{ position: 0, id: 'phys-a', subject: 'Physics' }] };
      }
      return { rows: [] };
    },
    async end() {},
  }));

  await assert.rejects(
    repo.batch('alice', seed, false, /** @type {never} */ ('unknown-policy')),
    TypeError,
  );
  assert.equal(calls.length, 0);

  await repo.batch('alice', seed, false, FEED_POLICY_V2);
  const insert = calls.find((entry) =>
    entry.sql.startsWith('INSERT INTO polymatik.feed_batches'),
  );
  assert.ok(insert);
  assert.ok(insert.values.includes(FEED_POLICY_V2));
});

test('API feature flag switches retrieval/ranking to interest-pool-v2, isolates fingerprints across policy changes, and preserves subjects-v1 default', async () => {
  /** @type {Map<string, { batch: import('../../apps/api/src/feed-storage.ts').StoredBatch; policy: string }>} */
  const stored = new Map();
  /** @type {readonly string[] | undefined} */
  let observedInterests;

  const buildApi = (/** @type {'subjects-v1' | 'interest-pool-v2'} */ policy) =>
    createApi({
      log: () => {},
      allowedOrigins: ['https://app.test'],
      feedPolicy: policy,
      verifySession: async () => ({
        userId: 'alice',
        scopes: ['interests:read', 'interests:write'],
      }),
      interestsV2: {
        async read() {
          return { status: 'selected', subjects: ['Physics'] };
        },
        async write() {
          return { status: 'selected', subjects: ['Physics'] };
        },
        async reset() {
          return { status: 'not_started', subjects: [] };
        },
      },
      feedCandidates: async (input, interests) => {
        observedInterests = interests;
        return policy === FEED_POLICY_V2
          ? selectInterestAwarePool(publisherClusterCatalog, {
              ...input,
              ...(interests ? { interests } : {}),
            })
          : { items: [...publisherClusterCatalog], limited: false };
      },
      feedStorage: {
        async load(userId) {
          return stored.get(userId)?.batch;
        },
        async batch(userId, seed, _refresh, batchPolicy = FEED_POLICY_V1) {
          const batch = {
            id: '11111111-1111-4111-8111-111111111111',
            fingerprint: seed.fingerprint,
            basis: seed.basis,
            limited: seed.limited,
            expires_at: new Date(Date.now() + 86_400_000).toISOString(),
            items: seed.items.map((item, position) => ({ ...item, position })),
          };
          stored.set(userId, { batch, policy: batchPolicy });
          return batch;
        },
      },
    });

  /**
   * @param {ReturnType<typeof createApi>} api
   * @param {Record<string, unknown>} [body]
   */
  const postFeed = (api, body = {}) =>
    api.fetch(
      new Request('https://api.test/v2/feed', {
        method: 'POST',
        headers: {
          origin: 'https://app.test',
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      }),
    );

  // Under subjects-v1: MIT OCW repeats back-to-back in positions 0 and 1.
  const v1Res = await postFeed(buildApi(FEED_POLICY_V1));
  assert.equal(v1Res.status, 200);
  const v1Body = await v1Res.json();
  assert.equal(v1Body.items[0].resource.publisher, 'MIT OpenCourseWare');
  assert.equal(v1Body.items[1].resource.publisher, 'MIT OpenCourseWare');
  assert.equal(stored.get('alice')?.policy, FEED_POLICY_V1);
  const v1Fingerprint = stored.get('alice')?.batch.fingerprint;

  // Under interest-pool-v2: receives preferences.subjects, breaks back-to-back publisher repeat, and uses distinct fingerprint.
  const v2Res = await postFeed(buildApi(FEED_POLICY_V2));
  assert.equal(v2Res.status, 200);
  const v2Body = await v2Res.json();
  assert.deepEqual(observedInterests, ['Physics']);
  assert.equal(v2Body.items[0].resource.publisher, 'MIT OpenCourseWare');
  assert.equal(v2Body.items[1].resource.publisher, 'Caltech');
  assert.equal(stored.get('alice')?.policy, FEED_POLICY_V2);
  assert.notEqual(stored.get('alice')?.batch.fingerprint, v1Fingerprint);

  // Verify persistedFeedPage accepts explicit policy directly without cross-policy reuse.
  const pageV1 = await persistedFeedPage(
    publisherClusterCatalog,
    { status: 'selected', subjects: ['Physics'] },
    'alice',
    {},
    {
      async load(userId) {
        return stored.get(userId)?.batch;
      },
      async batch(userId, seed, _refresh, batchPolicy = FEED_POLICY_V1) {
        const batch = {
          id: '22222222-2222-4222-8222-222222222222',
          fingerprint: seed.fingerprint,
          basis: seed.basis,
          limited: seed.limited,
          expires_at: new Date(Date.now() + 86_400_000).toISOString(),
          items: seed.items.map((item, position) => ({ ...item, position })),
        };
        stored.set(userId, { batch, policy: batchPolicy });
        return batch;
      },
    },
    false,
    FEED_POLICY_V1,
  );
  assert.equal(pageV1.items[1]?.resource.publisher, 'MIT OpenCourseWare');
});
