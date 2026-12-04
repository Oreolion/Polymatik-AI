import assert from 'node:assert/strict';
import test from 'node:test';
import {
  emptyCollectionContext,
  readCollectionContext,
  writeCollectionContext,
  resetCollectionFilters,
  collectionFilterInput,
  readFilterLocation,
  filterLocationHref,
  readCatalogPosition,
  writeCatalogPosition,
} from '../../apps/web/src/collection-context.ts';
import { selectCatalogResources } from '../../apps/web/src/discover.ts';
import { resources } from '../../packages/domain-types/src/discovery-preview.ts';
import { expandedAccountFixture } from '../helpers/expanded-accounts.mjs';
import {
  catalogQuery,
  encodeCatalogCursor,
} from '../../packages/domain-types/src/catalog-v2.ts';
import { accountV2Request } from '../../apps/web/src/account-v2-api.ts';
import { readFeed, FeedError } from '../../apps/web/src/personalized-feed.ts';
import {
  readCatalogBff,
  readBrowserCatalog,
} from '../../apps/web/src/catalog-bff.ts';

test('format intersects subjects, text and browser saves without changing the input collection', () => {
  const before = structuredClone(resources);
  const catalog = { status: /** @type {const} */ ('ready'), items: resources };
  assert.deepEqual(
    selectCatalogResources(catalog, {
      kind: 'Article',
      topic: 'Computing',
      query: 'browser',
    }).map((r) => r.id),
    ['browser'],
  );
  assert.deepEqual(selectCatalogResources(catalog, { kind: 'Video' }), []);
  assert.deepEqual(
    selectCatalogResources(catalog, {
      kind: 'Article',
      savedOnly: true,
      saved: ['atoms'],
    }),
    [],
  );
  assert.deepEqual(
    selectCatalogResources(catalog, {
      kind: 'Article',
      savedOnly: true,
      saved: ['browser'],
      dismissed: ['browser'],
    }).map((r) => r.id),
    ['browser'],
  );
  assert.deepEqual(resources, before);
});

test('public page positions restore only for the same filters and valid cursor signatures', () => {
  const filters = {
    topic: /** @type {const} */ ('Physics'),
    query: '',
    kind: /** @type {const} */ ('Video'),
  };
  const cursor = encodeCatalogCursor(
    { sort_order: 9, id: 'video-nine' },
    catalogQuery(new URLSearchParams('subject=Physics&kind=Video')),
  );
  const position = { page: 1, cursors: [null, cursor] };
  let raw = '';
  const store = {
    getItem: () => raw,
    setItem: (/** @type {string} */ _key, /** @type {string} */ value) => {
      raw = value;
    },
  };
  assert.equal(writeCatalogPosition(store, filters, position), true);
  assert.deepEqual(readCatalogPosition(store, filters), position);
  assert.equal(readCatalogPosition(store, { ...filters, kind: 'Book' }), null);
  for (const bad of [
    { page: -1, cursors: [null] },
    { page: 1, cursors: [null, 'invalid'] },
    { page: 2, cursors: [null, cursor] },
  ]) {
    raw = JSON.stringify({
      version: 1,
      filters: collectionFilterInput(filters),
      ...bad,
    });
    assert.equal(readCatalogPosition(store, filters), null);
  }
  const blocked = {
    getItem: () => {
      throw Error('SecurityError');
    },
    setItem: () => {
      throw Error('QuotaExceeded');
    },
  };
  assert.equal(readCatalogPosition(blocked, filters), null);
  assert.equal(writeCatalogPosition(blocked, filters, position), false);
});

test('filtered For you requests cross the authenticated BFF and retain format-bound cursors', async () => {
  const fixture = expandedAccountFixture();
  fixture.resources.forEach((resource) => {
    resource.kind = 'Article';
  });
  /** @type {typeof fetch} */
  const transport = (input, init) =>
    accountV2Request(
      new Request(`https://app.test${input}`, {
        ...init,
        headers: {
          ...init?.headers,
          origin: 'https://app.test',
          cookie: 'neon-auth.session_token=alice',
        },
      }),
      {
        apiOrigin: 'https://api.test',
        publicOrigin: 'https://app.test',
        catalogVersion: 'v2',
        fetch: (url, options) => fixture.api.fetch(new Request(url, options)),
      },
    );
  const first = await readFeed({ kind: 'Article' }, 'alice', {
    fetch: transport,
  });
  assert.equal(first.items.length, 10);
  assert.ok(first.items.every((item) => item.resource.kind === 'Article'));
  assert.ok(first.next_cursor);
  const second = await readFeed(
    { kind: 'Article', cursor: first.next_cursor },
    'alice',
    { fetch: transport },
  );
  assert.equal(second.items.length, 1);
  assert.equal(
    new Set([...first.items, ...second.items].map((item) => item.resource.id))
      .size,
    11,
  );
  await assert.rejects(
    readFeed({ kind: 'Video', cursor: first.next_cursor }, 'alice', {
      fetch: transport,
    }),
    (error) => error instanceof FeedError && error.kind === 'changed',
  );
  const videos = await readFeed({ kind: 'Video' }, 'alice', {
    fetch: transport,
  });
  assert.equal(videos.items.length, 0);
  assert.equal(videos.next_cursor, null);
});

test('optional format round trips alongside old session records and clears only in the active collection', () => {
  const context = emptyCollectionContext();
  context.discover = { topic: 'Physics', query: 'motion', kind: 'Video' };
  context.library = { topic: 'Computing', query: '', kind: 'Book' };
  let raw = '';
  assert.equal(
    writeCollectionContext(
      {
        setItem: (_k, value) => {
          raw = value;
        },
      },
      context,
    ),
    true,
  );
  assert.deepEqual(readCollectionContext({ getItem: () => raw }), context);
  const cleared = resetCollectionFilters(context, 'discover');
  assert.deepEqual(cleared.discover, { topic: 'All subjects', query: '' });
  assert.deepEqual(cleared.library, context.library);
  assert.equal(context.discover.kind, 'Video');
  const old = emptyCollectionContext();
  assert.deepEqual(
    readCollectionContext({
      getItem: () => JSON.stringify({ version: 1, views: old }),
    }),
    old,
  );
  const invalid = {
    ...context,
    discover: { ...context.discover, kind: 'Textbook' },
  };
  assert.deepEqual(
    readCollectionContext({
      getItem: () => JSON.stringify({ version: 1, views: invalid }),
    }),
    old,
  );
});

test('shareable filter locations are bounded, canonical and never accept identities, cursors or destinations as filters', () => {
  const filters = {
    topic: /** @type {const} */ ('Physics'),
    query: ' waves & motion ',
    kind: /** @type {const} */ ('Video'),
  };
  const url = new URL(
    filterLocationHref('discover', filters, 'for-you'),
    'https://web.test',
  );
  assert.equal(url.pathname, '/');
  assert.equal(url.hash, '#discover');
  assert.equal(url.searchParams.get('feed'), 'for-you');
  assert.deepEqual(readFilterLocation(url.searchParams), {
    ...filters,
    query: 'waves & motion',
  });
  assert.deepEqual(collectionFilterInput(filters), {
    subject: 'Physics',
    kind: 'Video',
    q: 'waves & motion',
  });
  assert.equal(readFilterLocation(new URLSearchParams('feed=for-you')), null);
  assert.equal(
    filterLocationHref('discover', emptyCollectionContext().discover),
    '/#discover',
  );
  assert.equal(
    filterLocationHref('search', emptyCollectionContext().search),
    '/#search',
  );
  assert.equal(
    filterLocationHref('library', emptyCollectionContext().library),
    '/#library',
  );
  for (const raw of [
    'kind=evil',
    'kind=Video&kind=Book',
    'subject=Unknown',
    `q=${'x'.repeat(201)}`,
  ])
    assert.deepEqual(
      readFilterLocation(new URLSearchParams(raw)),
      emptyCollectionContext().discover,
    );
  assert.deepEqual(
    readFilterLocation(
      new URLSearchParams(
        'kind=Video&user_id=bob&cursor=untrusted&next=https://evil.test',
      ),
    ),
    { topic: 'All subjects', query: '', kind: 'Video' },
  );
  assert.equal(
    filterLocationHref('library', filters).endsWith('#library'),
    true,
  );
});

test('format filtering crosses browser/BFF/API boundaries before ten-item pagination, with query-bound continuations', async () => {
  const fixture = expandedAccountFixture();
  fixture.resources.forEach((r) => {
    r.kind = 'Article';
  });
  /** @type {import('../../apps/web/src/product-api.ts').ProductApiOptions} */
  const options = {
    apiOrigin: 'https://api.test',
    catalogVersion: 'v2',
    fetch: async (input, init) => fixture.api.fetch(new Request(input, init)),
  };
  /** @type {typeof fetch} */
  const transport = async (input, init) =>
    readCatalogBff(
      new Request(new URL(String(input), 'https://web.test'), init),
      options,
    );
  const expected = fixture.resources.filter(
    (r) => r.kind === 'Article' && !fixture.hidden.has(r.id),
  );
  const page = await readBrowserCatalog(
    { kind: 'Article' },
    undefined,
    transport,
  );
  assert.equal(page.status, 'ready');
  assert.ok(page.status === 'ready');
  assert.deepEqual(
    page.items.map((r) => r.id),
    expected.slice(0, 10).map((r) => r.id),
  );
  assert.ok(page.nextCursor);
  if (page.nextCursor) {
    const second = await readBrowserCatalog(
      { kind: 'Article', cursor: page.nextCursor },
      undefined,
      transport,
    );
    assert.ok(second.status === 'ready');
    assert.deepEqual(
      second.items.map((r) => r.id),
      expected.slice(10).map((r) => r.id),
    );
    assert.equal(
      (
        await readBrowserCatalog(
          { kind: 'Video', cursor: page.nextCursor },
          undefined,
          transport,
        )
      ).status,
      'unavailable',
    );
  }
});
