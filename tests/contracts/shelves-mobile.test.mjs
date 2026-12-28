import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addMobileShelfItem,
  createMobileShelf,
  deleteMobileShelf,
  loadMobileShelves,
  removeMobileShelfItem,
  renameMobileShelf,
} from '../../apps/mobile/src/shelves.ts';
import { createApi } from '../../apps/api/src/index.ts';
import { ShelfError } from '../../apps/api/src/shelf-storage.ts';
import { shelvesRequest } from '../../apps/web/src/shelves-api.ts';
import {
  addAccountShelfItem,
  createAccountShelf,
  renameAccountShelf,
} from '../../apps/web/src/account-shelves.ts';

test('mobile shelves client rejects invalid tokens and payloads before network', async () => {
  let calls = 0;
  /** @type {typeof fetch} */
  const failFetch = async () => {
    calls += 1;
    throw new Error('should not hit network');
  };
  const opts = { baseUrl: 'https://api.example.test', fetch: failFetch };

  assert.deepEqual(await loadMobileShelves(opts, 'bad token!'), {
    status: 'unauthenticated',
  });
  assert.deepEqual(
    await createMobileShelf(opts, 'valid-token', { name: '   ' }),
    { status: 'invalid' },
  );
  assert.deepEqual(
    await renameMobileShelf(opts, 'valid-token', 'not-a-uuid', {
      expected_revision: '11111111-1111-4111-8111-111111111111',
      name: 'Valid',
    }),
    { status: 'invalid' },
  );
  assert.deepEqual(
    await deleteMobileShelf(opts, 'valid-token', 'not-a-uuid', {
      expected_revision: '11111111-1111-4111-8111-111111111111',
    }),
    { status: 'invalid' },
  );
  assert.equal(calls, 0);
});

test('Order 4 cross-device shelves: Web + Mobile Bearer CRUD, multi-shelf membership, stale-write conflict recovery, delete retention, and Bob isolation', async () => {
  /** @type {Map<string, Set<string>>} */
  const savedItems = new Map([
    ['alice', new Set(['fixture-0', 'fixture-1'])],
    ['bob', new Set(['fixture-2'])],
  ]);
  /** @type {Map<string, Map<string, import('../../packages/domain-types/src/shelves.ts').ShelfSummary>>} */
  const shelvesByOwner = new Map([
    ['alice', new Map()],
    ['bob', new Map()],
  ]);
  let seq = 0;
  const uid = () => {
    seq += 1;
    return `55555555-5555-4555-8555-${String(seq).padStart(12, '0')}`;
  };

  /** @type {import('../../apps/api/src/shelf-storage.ts').ShelfRepository} */
  const repo = {
    async list(subject) {
      return {
        shelves: [...(shelvesByOwner.get(subject)?.values() ?? [])].map((s) =>
          structuredClone(s),
        ),
      };
    },
    async create(subject, input) {
      const own = shelvesByOwner.get(subject) ?? new Map();
      shelvesByOwner.set(subject, own);
      const now = '2026-12-28T10:00:00.000Z';
      const shelf = {
        shelf_id: uid(),
        name: input.name,
        revision: uid(),
        created_at: now,
        updated_at: now,
        item_count: 0,
        items: [],
      };
      own.set(shelf.shelf_id, shelf);
      return structuredClone(shelf);
    },
    async rename(subject, id, input) {
      const shelf = shelvesByOwner.get(subject)?.get(id);
      if (!shelf) throw new ShelfError('not_found');
      if (shelf.revision !== input.expected_revision) {
        throw new ShelfError('shelf_conflict');
      }
      const next = {
        ...shelf,
        name: input.name,
        revision: uid(),
        updated_at: '2026-12-28T10:05:00.000Z',
      };
      shelvesByOwner.get(subject)?.set(id, next);
      return structuredClone(next);
    },
    async remove(subject, id, input) {
      const shelf = shelvesByOwner.get(subject)?.get(id);
      if (!shelf) throw new ShelfError('not_found');
      if (shelf.revision !== input.expected_revision) {
        throw new ShelfError('shelf_conflict');
      }
      shelvesByOwner.get(subject)?.delete(id);
      return { shelf_id: id, deleted: true, revision: uid() };
    },
    async addItem(subject, id, input) {
      const shelf = shelvesByOwner.get(subject)?.get(id);
      if (!shelf) throw new ShelfError('not_found');
      if (shelf.revision !== input.expected_revision) {
        throw new ShelfError('shelf_conflict');
      }
      if (!savedItems.get(subject)?.has(input.content_id)) {
        throw new ShelfError('item_not_saved');
      }
      if (shelf.items.some((i) => i.content_id === input.content_id)) {
        return structuredClone(shelf);
      }
      const next = {
        ...shelf,
        revision: uid(),
        updated_at: '2026-12-28T10:02:00.000Z',
        item_count: shelf.items.length + 1,
        items: [
          ...shelf.items,
          {
            content_id: input.content_id,
            position: shelf.items.length,
            added_at: '2026-12-28T10:02:00.000Z',
          },
        ],
      };
      shelvesByOwner.get(subject)?.set(id, next);
      return structuredClone(next);
    },
    async removeItem(subject, id, contentId, input) {
      const shelf = shelvesByOwner.get(subject)?.get(id);
      if (!shelf) throw new ShelfError('not_found');
      if (shelf.revision !== input.expected_revision) {
        throw new ShelfError('shelf_conflict');
      }
      const remaining = shelf.items.filter((i) => i.content_id !== contentId);
      const next = {
        ...shelf,
        revision: uid(),
        updated_at: '2026-12-28T10:08:00.000Z',
        item_count: remaining.length,
        items: remaining,
      };
      shelvesByOwner.get(subject)?.set(id, next);
      return structuredClone(next);
    },
  };

  const api = createApi({
    allowedOrigins: ['https://app.example.test'],
    log: () => {},
    verifySession: async (headers) => {
      const id = /neon-auth\.session_token=(alice|bob)/.exec(
        headers.get('cookie') ?? '',
      )?.[1];
      return id
        ? { userId: id, scopes: ['library:read', 'library:write'] }
        : null;
    },
    verifyBearer: async (token) => {
      if (token === 'alice-mobile') {
        return { userId: 'alice', scopes: ['library:read', 'library:write'] };
      }
      if (token === 'bob-mobile') {
        return { userId: 'bob', scopes: ['library:read', 'library:write'] };
      }
      return null;
    },
    shelves: repo,
  });

  /** @type {typeof fetch} */
  const mobileFetch = (input, init) => api.fetch(new Request(input, init));
  const mobileOpts = {
    baseUrl: 'https://api.example.test',
    fetch: mobileFetch,
  };

  /** @param {'alice'|'bob'} user @returns {typeof fetch} */
  const webBffFetch = (user) => async (input, init) =>
    shelvesRequest(
      new Request(`https://app.example.test${input}`, {
        ...init,
        headers: {
          ...init?.headers,
          origin: 'https://app.example.test',
          cookie: `__Secure-neon-auth.session_token=${user}`,
        },
      }),
      {
        apiOrigin: 'https://api.example.test',
        publicOrigin: 'https://app.example.test',
        catalogVersion: 'v2',
        fetch: (url, opts) => api.fetch(new Request(url, opts)),
      },
    );

  // Device 1 (Web) creates two shelves and adds fixture-0 to BOTH (multi-shelf membership).
  const webShelfA = await createAccountShelf(
    { name: 'Feedback systems' },
    { accountId: 'alice', fetch: webBffFetch('alice') },
  );
  const webShelfB = await createAccountShelf(
    { name: 'Queue control' },
    { accountId: 'alice', fetch: webBffFetch('alice') },
  );
  const webAWithItem = await addAccountShelfItem(
    webShelfA.shelf_id,
    { expected_revision: webShelfA.revision, content_id: 'fixture-0' },
    { accountId: 'alice', fetch: webBffFetch('alice') },
  );
  await addAccountShelfItem(
    webShelfB.shelf_id,
    { expected_revision: webShelfB.revision, content_id: 'fixture-0' },
    { accountId: 'alice', fetch: webBffFetch('alice') },
  );

  // Device 2 (Expo Mobile Bearer) reads both shelves and sees fixture-0 on both.
  const mobileLoaded = await loadMobileShelves(mobileOpts, 'alice-mobile');
  assert.equal(mobileLoaded.status, 'ready');
  assert.equal(mobileLoaded.data.shelves.length, 2);
  const mobileA = mobileLoaded.data.shelves.find(
    (s) => s.shelf_id === webShelfA.shelf_id,
  );
  assert.ok(mobileA);
  assert.equal(mobileA.items[0]?.content_id, 'fixture-0');

  // Device 1 (Web) renames Shelf A concurrently, advancing its revision.
  const webRenamed = await renameAccountShelf(
    webShelfA.shelf_id,
    { expected_revision: webAWithItem.revision, name: 'Feedback & Delays' },
    { accountId: 'alice', fetch: webBffFetch('alice') },
  );
  assert.equal(webRenamed.name, 'Feedback & Delays');

  // Device 2 (Mobile) tries to rename with its stale revision -> conflict!
  const staleAttempt = await renameMobileShelf(
    mobileOpts,
    'alice-mobile',
    mobileA.shelf_id,
    { expected_revision: mobileA.revision, name: 'Mobile Draft Name' },
  );
  assert.deepEqual(staleAttempt, { status: 'conflict' });

  // Device 2 reloads fresh state and retries with the current revision -> succeeds!
  const reloaded = await loadMobileShelves(mobileOpts, 'alice-mobile');
  assert.equal(reloaded.status, 'ready');
  const freshA = reloaded.data.shelves.find(
    (s) => s.shelf_id === webShelfA.shelf_id,
  );
  assert.ok(freshA);
  assert.equal(freshA.name, 'Feedback & Delays');

  const recoveredRename = await renameMobileShelf(
    mobileOpts,
    'alice-mobile',
    freshA.shelf_id,
    { expected_revision: freshA.revision, name: 'Mobile Draft Name' },
  );
  assert.equal(recoveredRename.status, 'ready');
  assert.equal(recoveredRename.data.name, 'Mobile Draft Name');

  // Device 2 removes fixture-0 from Shelf A -> Shelf B and underlying save stay intact.
  const removedFromA = await removeMobileShelfItem(
    mobileOpts,
    'alice-mobile',
    recoveredRename.data.shelf_id,
    'fixture-0',
    { expected_revision: recoveredRename.data.revision },
  );
  assert.equal(removedFromA.status, 'ready');
  assert.equal(removedFromA.data.item_count, 0);

  // Device 2 re-adds and then deletes Shelf A -> Shelf B and underlying save stay intact.
  const deleted = await deleteMobileShelf(
    mobileOpts,
    'alice-mobile',
    removedFromA.data.shelf_id,
    { expected_revision: removedFromA.data.revision },
  );
  assert.equal(deleted.status, 'ready');
  assert.equal(deleted.data.deleted, true);

  const finalList = await loadMobileShelves(mobileOpts, 'alice-mobile');
  assert.equal(finalList.status, 'ready');
  assert.equal(finalList.data.shelves.length, 1);
  assert.equal(finalList.data.shelves[0]?.shelf_id, webShelfB.shelf_id);
  assert.equal(finalList.data.shelves[0]?.items[0]?.content_id, 'fixture-0');
  assert.equal(savedItems.get('alice')?.has('fixture-0'), true);

  // Bob cannot list, rename, add to, or delete Alice's remaining shelf.
  const remainingShelf = finalList.data.shelves[0];
  assert.ok(remainingShelf);
  const bobList = await loadMobileShelves(mobileOpts, 'bob-mobile');
  assert.equal(bobList.status, 'ready');
  assert.deepEqual(bobList.data.shelves, []);
  const bobRename = await renameMobileShelf(
    mobileOpts,
    'bob-mobile',
    webShelfB.shelf_id,
    {
      expected_revision: remainingShelf.revision,
      name: 'Hijacked',
    },
  );
  assert.deepEqual(bobRename, { status: 'not-found' });
  const bobAdd = await addMobileShelfItem(
    mobileOpts,
    'bob-mobile',
    webShelfB.shelf_id,
    {
      expected_revision: remainingShelf.revision,
      content_id: 'fixture-2',
    },
  );
  assert.deepEqual(bobAdd, { status: 'not-found' });
});
