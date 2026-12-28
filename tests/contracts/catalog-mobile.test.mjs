import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../../apps/api/src/index.ts';
import { encodeCatalogCursor } from '../../packages/domain-types/src/catalog-v2.ts';
import {
  loadMobileCatalogPage,
  loadMobileResourceDetail,
  resolveMobileApiConfig,
} from '../../apps/mobile/src/api.ts';
import {
  mobileKindFilters,
  mobileSubjectFilters,
  selectMobileResources,
} from '../../apps/mobile/src/catalog.ts';

/** @typedef {import('../../packages/domain-types/src/catalog-v2.ts').CatalogEntry} CatalogEntry */
/** @type {readonly CatalogEntry[]} */
const sampleEntries = [
  {
    id: 'p-feynman-atoms',
    title: 'Atoms in Motion',
    source: 'The Feynman Lectures on Physics',
    publisher: 'Caltech',
    kind: 'Chapter',
    topic: 'Physics',
    secondary_subjects: ['Chemistry'],
    url: 'https://www.feynmanlectures.caltech.edu/I_01.html',
    description:
      'An introduction to atomic motion, matter, and scientific observation.',
    note: 'Volume I · Chapter 1',
    cover: null,
  },
  {
    id: 'm-3b1b-calculus',
    title: 'The Essence of Calculus',
    source: '3Blue1Brown',
    publisher: '3Blue1Brown',
    kind: 'Video',
    topic: 'Mathematics',
    secondary_subjects: ['Physics'],
    url: 'https://www.youtube.com/watch?v=WUvTyaaNkzM',
    description:
      'Visual intuition for derivatives, integrals, and the fundamental theorem.',
    note: 'Visual lecture series',
    cover: null,
  },
  {
    id: 'e-structures',
    title: 'Structures: Or Why Things Do Not Fall Down',
    source: 'MIT OpenCourseWare',
    publisher: 'MIT',
    kind: 'Course',
    topic: 'Engineering',
    secondary_subjects: ['Physics'],
    url: 'https://ocw.mit.edu/courses/structures/',
    description: 'Tension, compression, and load paths in engineered systems.',
    note: 'Engineering fundamentals',
    cover: null,
  },
  {
    id: 'l-ozymandias',
    title: 'Ozymandias',
    source: 'Poetry Foundation',
    publisher: 'Poetry Foundation',
    kind: 'Poem',
    topic: 'Literature',
    secondary_subjects: ['History'],
    url: 'https://www.poetryfoundation.org/poems/46565/ozymandias',
    description: 'A sonnet reflecting on impermanence, power, and memory.',
    note: 'Public domain poem',
    cover: null,
  },
];

function createTestApi() {
  return createApi({
    log: () => {},
    catalogV2: {
      async page(query) {
        const filtered = sampleEntries.filter((entry) => {
          if (
            query.subject &&
            entry.topic !== query.subject &&
            !entry.secondary_subjects.includes(query.subject)
          )
            return false;
          if (query.kind && entry.kind !== query.kind) return false;
          if (
            query.q &&
            !`${entry.title} ${entry.source} ${entry.publisher} ${entry.description} ${entry.topic} ${entry.kind}`
              .toLowerCase()
              .includes(query.q.toLowerCase())
          )
            return false;
          return true;
        });
        const start = query.after ? query.after.sort_order + 1 : 0;
        const slice = filtered.slice(start, start + query.limit);
        const lastIndex = start + slice.length - 1;
        const last = slice[slice.length - 1];
        const nextCursor =
          start + slice.length < filtered.length && last
            ? encodeCatalogCursor({ sort_order: lastIndex, id: last.id }, query)
            : null;
        return { items: slice, next_cursor: nextCursor };
      },
      async get(id) {
        if (id === 'legacy-calculus-alias') return sampleEntries[1];
        return sampleEntries.find((entry) => entry.id === id);
      },
    },
  });
}

test('resolveMobileApiConfig validates HTTPS origins, LAN HTTP opt-in, and rejects unsafe values', () => {
  assert.equal(resolveMobileApiConfig({}), null);
  assert.equal(resolveMobileApiConfig({ EXPO_PUBLIC_API_ORIGIN: '   ' }), null);
  assert.deepEqual(
    resolveMobileApiConfig({
      EXPO_PUBLIC_API_ORIGIN:
        'https://polymatik-api-preview.remyoreo11.workers.dev/',
    }),
    {
      baseUrl: 'https://polymatik-api-preview.remyoreo11.workers.dev',
      allowInsecureHttp: false,
    },
  );
  // HTTP without explicit opt-in fails closed.
  assert.equal(
    resolveMobileApiConfig({
      EXPO_PUBLIC_API_ORIGIN: 'http://192.168.1.25:8787',
    }),
    null,
  );
  assert.deepEqual(
    resolveMobileApiConfig({
      EXPO_PUBLIC_API_ORIGIN: 'http://192.168.1.25:8787',
      EXPO_PUBLIC_ALLOW_INSECURE_HTTP: 'true',
    }),
    {
      baseUrl: 'http://192.168.1.25:8787',
      allowInsecureHttp: true,
    },
  );
  // Reject credentials, paths, query strings, and non-HTTP schemes.
  for (const unsafe of [
    'https://user:pass@api.example.com',
    'https://api.example.com/v2',
    'https://api.example.com?debug=1',
    'javascript:alert(1)',
    'not-a-url',
  ]) {
    assert.equal(
      resolveMobileApiConfig({ EXPO_PUBLIC_API_ORIGIN: unsafe }),
      null,
      unsafe,
    );
  }
});

test('loadMobileCatalogPage fetches validated Catalog v2 pages, filters, and cursor pagination from the real API', async () => {
  const api = createTestApi();
  /** @type {typeof fetch} */
  const transport = async (input, init) => api.fetch(new Request(input, init));

  const page1 = await loadMobileCatalogPage(
    { baseUrl: 'https://api.test', fetch: transport },
    { limit: 2 },
  );
  assert.equal(page1.status, 'ready');
  assert.deepEqual(
    page1.items.map((item) => item.id),
    ['p-feynman-atoms', 'm-3b1b-calculus'],
  );
  assert.equal(typeof page1.nextCursor, 'string');
  const cursor = page1.nextCursor ?? '';

  const page2 = await loadMobileCatalogPage(
    { baseUrl: 'https://api.test', fetch: transport },
    { limit: 2, cursor },
  );
  assert.equal(page2.status, 'ready');
  assert.deepEqual(
    page2.items.map((item) => item.id),
    ['e-structures', 'l-ozymandias'],
  );
  assert.equal(page2.nextCursor, null);

  // Combined subject + format + search filter including Engineering & Video.
  const video = await loadMobileCatalogPage(
    { baseUrl: 'https://api.test', fetch: transport },
    { subject: 'Mathematics', kind: 'Video', q: 'calculus' },
  );
  assert.equal(video.status, 'ready');
  assert.deepEqual(
    video.items.map((item) => item.id),
    ['m-3b1b-calculus'],
  );

  // Network/contract failures become honest unavailable state without throwing.
  const failed = await loadMobileCatalogPage({
    baseUrl: 'https://api.test',
    fetch: async () => {
      throw new Error('offline');
    },
  });
  assert.deepEqual(failed, { status: 'unavailable' });

  // Caller cancellation returns aborted status cleanly.
  const controller = new AbortController();
  controller.abort();
  const aborted = await loadMobileCatalogPage(
    { baseUrl: 'https://api.test', fetch: transport },
    {},
    controller.signal,
  );
  assert.deepEqual(aborted, { status: 'aborted' });
});

test('loadMobileResourceDetail validates IDs before network, resolves aliases, and separates not-found from unavailable', async () => {
  const api = createTestApi();
  let calls = 0;
  /** @type {typeof fetch} */
  const transport = async (input, init) => {
    calls += 1;
    return api.fetch(new Request(input, init));
  };

  // Invalid IDs fail locally without touching the network.
  assert.deepEqual(
    await loadMobileResourceDetail('../secret', {
      baseUrl: 'https://api.test',
      fetch: transport,
    }),
    { status: 'not-found' },
  );
  assert.equal(calls, 0);

  // Canonical lookup and alias resolution both return validated CatalogEntry.
  const direct = await loadMobileResourceDetail('e-structures', {
    baseUrl: 'https://api.test',
    fetch: transport,
  });
  assert.equal(direct.status, 'ready');
  assert.equal(direct.resource.id, 'e-structures');
  assert.equal(direct.resource.topic, 'Engineering');

  const aliased = await loadMobileResourceDetail('legacy-calculus-alias', {
    baseUrl: 'https://api.test',
    fetch: transport,
  });
  assert.equal(aliased.status, 'ready');
  assert.equal(aliased.resource.id, 'm-3b1b-calculus');

  // Missing entry returns not-found, network failure returns unavailable.
  assert.deepEqual(
    await loadMobileResourceDetail('does-not-exist', {
      baseUrl: 'https://api.test',
      fetch: transport,
    }),
    { status: 'not-found' },
  );
  assert.deepEqual(
    await loadMobileResourceDetail('e-structures', {
      baseUrl: 'https://api.test',
      fetch: async () => {
        throw new Error('network down');
      },
    }),
    { status: 'unavailable' },
  );
});

test('mobile filter catalogs expose owner browse order in connected mode and match secondary subjects and kinds offline', () => {
  const connectedSubjects = mobileSubjectFilters(true);
  assert.equal(connectedSubjects[0], 'All subjects');
  assert.equal(connectedSubjects.length, 17);
  assert.equal(connectedSubjects.includes('Science Fiction'), true);
  assert.deepEqual(connectedSubjects.slice(1, 7), [
    'Mathematics',
    'Physics',
    'Computing',
    'Engineering',
    'Chemistry',
    'Biology',
  ]);

  const connectedKinds = mobileKindFilters(true);
  assert.deepEqual(connectedKinds, [
    'All types',
    'Chapter',
    'Interactive',
    'Article',
    'Course',
    'Video',
    'Book',
    'Poem',
  ]);

  // Offline filtering matches secondary_subjects, kind, query, savedOnly, and dismissed.
  const secondaryPhysics = selectMobileResources(sampleEntries, {
    topic: 'Physics',
    kind: 'Video',
  });
  assert.deepEqual(
    secondaryPhysics.map((item) => item.id),
    ['m-3b1b-calculus'],
  );

  const savedOnly = selectMobileResources(sampleEntries, {
    savedOnly: true,
    saved: ['l-ozymandias'],
    dismissed: ['l-ozymandias'],
  });
  assert.deepEqual(
    savedOnly.map((item) => item.id),
    ['l-ozymandias'],
  );
});
