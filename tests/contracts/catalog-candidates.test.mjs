import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { candidatePlan } from '../../scripts/catalog-candidates.mjs';
import {
  isCatalogEntry,
  catalogQuery,
} from '../../packages/domain-types/src/catalog-v2.ts';
import { videoEmbed } from '../../apps/web/src/video.ts';
import { postgresFeedCandidates } from '../../apps/api/src/catalog-v2.ts';
import { rankFeed } from '../../apps/api/src/feed.ts';
import { createApi } from '../../apps/api/src/index.ts';
import { createApiClient } from '../../packages/api-client/src/index.ts';

const candidates = JSON.parse(
  await readFile(
    new URL('../../catalog/catalog_candidates.json', import.meta.url),
    'utf8',
  ),
);
/** @type {import('../../packages/domain-types/src/catalog-v2.ts').CatalogEntry[]} */
const baseline = JSON.parse(
  await readFile(
    new URL('../../assets/catalog_staging.json', import.meta.url),
    'utf8',
  ),
).items;
/** @type {{id:string,decision:string}[]} */
const reviews = JSON.parse(
  await readFile(
    new URL('../../catalog/initial-review.json', import.meta.url),
    'utf8',
  ),
).entries;

test('candidate plan deduplicates exact sources, preserves historical IDs and holds, and validates all new entries', () => {
  const plan = candidatePlan(candidates, baseline, reviews);
  assert.equal(plan.input_count, 105);
  assert.equal(plan.new_entries.length, 95);
  assert.equal(plan.aliases.length, 10);
  assert.equal(plan.subjects.length, 15);
  assert.equal(plan.new_entries.filter((r) => r.kind === 'Video').length, 30);
  assert.equal(plan.new_entries.filter((r) => r.kind === 'Poem').length, 2);
  assert.deepEqual(plan.held_overlap_ids.sort(), [
    'c-raft',
    'p-quantum',
    'y-designs',
  ]);
  assert.equal(plan.expected_public_count, 149);
  assert.ok(plan.new_entries.every(isCatalogEntry));
  assert.ok(
    plan.new_entries.every((r) => r.cover === null && !r.note.includes('CSV')),
  );
  assert.equal(
    plan.aliases.find((a) => a.alias_id === 'physics-equivalence')?.content_id,
    'p-equivalence',
  );
  assert.deepEqual(catalogQuery(new URLSearchParams('kind=Poem')).kind, 'Poem');
});

test('candidate plan rejects unsafe URLs, duplicate identities, unsupported data and ambiguous historical sources', () => {
  for (const change of [
    { url: 'javascript:alert(1)' },
    { url: 'https://user:secret@example.org/' },
    { id: '../private' },
    { kind: 'Podcast' },
    { topic: 'Unknown' },
    { extra: 'private' },
    { description: '' },
  ])
    assert.throws(() =>
      candidatePlan([{ ...candidates[0], ...change }], baseline, reviews),
    );
  assert.throws(() =>
    candidatePlan([candidates[0], candidates[0]], baseline, reviews),
  );
  assert.throws(() =>
    candidatePlan([{ ...candidates[0], id: 'atoms' }], baseline, reviews),
  );
  assert.throws(() =>
    candidatePlan(candidates, [...baseline, baseline[0]], reviews),
  );
  assert.throws(() => candidatePlan(candidates, baseline, []));
});

test('video resolver allows only exact YouTube watch links and never caller-selected iframe hosts or parameters', () => {
  const resource = {
    kind: 'Video',
    url: 'https://www.youtube.com/watch?v=WUvTyaaNkzM',
  };
  assert.equal(
    videoEmbed(resource),
    'https://www.youtube-nocookie.com/embed/WUvTyaaNkzM?playsinline=1&rel=0',
  );
  for (const url of [
    'https://youtube.com.evil.test/watch?v=WUvTyaaNkzM',
    'http://www.youtube.com/watch?v=WUvTyaaNkzM',
    'https://user:password@www.youtube.com/watch?v=WUvTyaaNkzM',
    'https://www.youtube.com/watch?v=WUvTyaaNkzM&autoplay=1',
    'https://www.youtube.com/watch?v=WUvTyaaNkzM&v=AAAAAAAAAAA',
    'https://www.youtube.com/embed/WUvTyaaNkzM',
    'https://oyc.yale.edu/physics/phys-200/lecture-3',
  ])
    assert.equal(videoEmbed({ kind: 'Video', url }), null);
  assert.equal(videoEmbed({ ...resource, kind: 'Article' }), null);
});

test('cover-free videos and poems cross the real API/client boundary without private editorial fields', async () => {
  const plan = candidatePlan(candidates, baseline, reviews);
  const api = createApi({
    log: () => {},
    catalogV2: {
      page: async () => ({
        items: plan.new_entries.slice(0, 5),
        next_cursor: null,
      }),
      get: async (id) => plan.new_entries.find((r) => r.id === id),
    },
  });
  const client = createApiClient({
    baseUrl: 'https://api.test',
    fetch: async (url, init) => api.fetch(new Request(url, init)),
  });
  for (const kind of ['Video', 'Poem']) {
    const r = plan.new_entries.find((v) => v.kind === kind);
    assert.ok(r);
    const result = await client.catalogResource(r.id);
    assert.deepEqual(result.data, r);
    assert.equal(result.error, undefined);
  }
});

test('larger-catalog offline selection retains every discipline inside the fixed pool and ranking stays deterministic', async (context) => {
  const plan = candidatePlan(candidates, baseline, reviews);
  const oldPublic = baseline
    .filter((r) =>
      reviews.some((d) => d.id === r.id && d.decision === 'approved'),
    )
    .map((r) => {
      const {
        id,
        title,
        source,
        publisher,
        kind,
        topic,
        url,
        description,
        note,
      } = r;
      return {
        id,
        title,
        source,
        publisher,
        kind,
        topic,
        url,
        description,
        note,
        secondary_subjects: [],
        cover: null,
      };
    });
  const all = [...oldPublic, ...plan.new_entries].map(
    (resource, sort_order) => ({ ...resource, sort_order }),
  );
  const seen = new Map();
  const balanced = all
    .map((r) => {
      const n = (seen.get(r.topic) ?? 0) + 1;
      seen.set(r.topic, n);
      return { ...r, subject_position: n };
    })
    .sort(
      (a, b) =>
        a.subject_position - b.subject_position || a.sort_order - b.sort_order,
    );
  const selected = await postgresFeedCandidates(async (sql, values) => {
    assert.match(sql, /PARTITION BY i.topic ORDER BY i.sort_order,i.id/);
    assert.equal(values?.at(-1), 101);
    return { rows: balanced.slice(0, 101) };
  })({});
  const priorCoverage = new Set(all.slice(0, 100).map((r) => r.topic)).size;
  const coverage = new Set(selected.items.map((r) => r.topic)).size;
  assert.equal(coverage, 15);
  assert.ok(coverage > priorCoverage);
  assert.equal(selected.items.length, 100);
  assert.equal(new Set(selected.items.map((r) => r.id)).size, 100);
  assert.equal(selected.limited, true);
  const choices = {
    status: 'selected',
    subjects: ['Art', 'Politics', 'Economics'],
  };
  const ranked = rankFeed(selected.items, choices, {});
  assert.deepEqual(rankFeed(selected.items, choices, {}), ranked);
  assert.ok(ranked.every((r) => selected.items.includes(r.resource)));
  context.diagnostic(
    `Offline metadata fixture: primary-subject coverage ${priorCoverage}/15 → ${coverage}/15; 100/100 unique; unchanged deterministic ranker. This is not a relevance or learning-outcome evaluation.`,
  );
});

test('balanced pool rejects malformed database projections and unstable order', async () => {
  const resource = candidatePlan(candidates, baseline, reviews).new_entries[0];
  assert.ok(resource);
  const row = { ...resource, sort_order: 1, subject_position: '1' };
  for (const rows of [
    [{ ...row, subject_position: '9'.repeat(500) }],
    [{ ...row, subject_position: 0 }],
    [{ ...row, private_note: 'not public metadata' }],
    [row, row],
    [
      { ...row, subject_position: '2' },
      { ...row, id: 'other', subject_position: '1' },
    ],
  ])
    await assert.rejects(postgresFeedCandidates(async () => ({ rows }))({}));
});
