import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  isShelfDeleteResult,
  isShelfListSnapshot,
  isShelfSummary,
  normalizeShelfName,
  shelfCreateInput,
  shelfDeleteInput,
  shelfItemAddInput,
  shelfItemRemoveInput,
  shelfRenameInput,
  shelfTarget,
} from '../../packages/domain-types/src/shelves.ts';
import { createApi } from '../../apps/api/src/index.ts';
import {
  ShelfError,
  postgresShelfStorage,
} from '../../apps/api/src/shelf-storage.ts';
import { shelvesRequest } from '../../apps/web/src/shelves-api.ts';
import {
  addAccountShelfItem,
  createAccountShelf,
  deleteAccountShelf,
  loadAccountShelves,
  removeAccountShelfItem,
  renameAccountShelf,
} from '../../apps/web/src/account-shelves.ts';

const REV_1 = '11111111-1111-4111-8111-111111111111';
const REV_2 = '22222222-2222-4222-8222-222222222222';
const REV_3 = '33333333-3333-4333-8333-333333333333';
const REV_4 = '44444444-4444-4444-8444-444444444444';
const SHELF_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SHELF_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

test('0015_account_shelves.sql is additive, enforces forced RLS, same-owner saved_items FK, and atomic purge cleanup', () => {
  const sql = readFileSync(
    new URL('../../db/migrations/0015_account_shelves.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, /CREATE TABLE polymatik\.user_shelves/i);
  assert.match(sql, /CREATE TABLE polymatik\.user_shelf_items/i);
  assert.match(sql, /PRIMARY KEY \(shelf_id, content_id\)/i);
  assert.match(
    sql,
    /FOREIGN KEY \(user_id, content_id\)\s+REFERENCES polymatik\.saved_items \(user_id, content_id\)\s+ON DELETE CASCADE/i,
  );
  assert.match(
    sql,
    /ALTER TABLE polymatik\.user_shelves FORCE ROW LEVEL SECURITY/i,
  );
  assert.match(
    sql,
    /ALTER TABLE polymatik\.user_shelf_items FORCE ROW LEVEL SECURITY/i,
  );
  assert.match(
    sql,
    /DELETE FROM polymatik\.user_shelf_items WHERE user_id = v_user_id/i,
  );
  assert.match(
    sql,
    /DELETE FROM polymatik\.user_shelves WHERE user_id = v_user_id/i,
  );
  assert.doesNotMatch(sql, /\bDROP TABLE\b/i);
});

test('shelves domain validators enforce bounded names, strict routes, and reject leaked user_id', () => {
  assert.equal(
    normalizeShelfName('  Feedback   across systems '),
    'Feedback across systems',
  );
  assert.equal(normalizeShelfName(''), null);
  assert.equal(normalizeShelfName('Line\nBreak'), null);
  assert.deepEqual(shelfCreateInput({ name: 'Feedback across systems' }), {
    name: 'Feedback across systems',
  });
  assert.throws(() => shelfCreateInput({ name: '   ' }));
  assert.deepEqual(
    shelfItemAddInput({ expected_revision: REV_1, content_id: 'atoms' }),
    { expected_revision: REV_1, content_id: 'atoms' },
  );
  assert.throws(() =>
    shelfItemAddInput({ expected_revision: 'bad', content_id: 'atoms' }),
  );
  assert.deepEqual(shelfItemRemoveInput({ expected_revision: REV_1 }), {
    expected_revision: REV_1,
  });
  assert.deepEqual(
    shelfRenameInput({ expected_revision: REV_1, name: '  Control   loops ' }),
    { expected_revision: REV_1, name: 'Control loops' },
  );
  assert.throws(() =>
    shelfRenameInput({ expected_revision: REV_1, name: '   ' }),
  );
  assert.deepEqual(shelfDeleteInput({ expected_revision: REV_1 }), {
    expected_revision: REV_1,
  });
  assert.equal(
    isShelfDeleteResult({
      shelf_id: SHELF_A,
      deleted: true,
      revision: REV_2,
    }),
    true,
  );
  assert.equal(
    isShelfDeleteResult({
      shelf_id: SHELF_A,
      deleted: true,
      revision: REV_2,
      user_id: 'alice',
    }),
    false,
  );
  assert.deepEqual(shelfTarget('/v2/shelves', '/v2/shelves'), { kind: 'list' });
  assert.deepEqual(shelfTarget(`/v2/shelves/${SHELF_A}`, '/v2/shelves'), {
    kind: 'shelf',
    shelfId: SHELF_A,
  });
  assert.deepEqual(shelfTarget(`/v2/shelves/${SHELF_A}/items`, '/v2/shelves'), {
    kind: 'items',
    shelfId: SHELF_A,
  });
  assert.deepEqual(
    shelfTarget(`/v2/shelves/${SHELF_A}/items/atoms`, '/v2/shelves'),
    { kind: 'item', shelfId: SHELF_A, contentId: 'atoms' },
  );
  assert.deepEqual(shelfTarget('/v2/shelves/not-a-uuid/items', '/v2/shelves'), {
    kind: 'invalid',
  });

  const validShelf = {
    shelf_id: SHELF_A,
    name: 'Feedback across systems',
    revision: REV_1,
    created_at: '2026-12-27T12:00:00.000Z',
    updated_at: '2026-12-27T12:00:00.000Z',
    item_count: 1,
    items: [
      {
        content_id: 'atoms',
        position: 0,
        added_at: '2026-12-27T12:01:00.000Z',
      },
    ],
  };
  assert.equal(isShelfSummary(validShelf), true);
  assert.equal(isShelfListSnapshot({ shelves: [validShelf] }), true);
  assert.equal(
    isShelfSummary({ ...validShelf, user_id: 'alice' }),
    false,
    'never accept leaked internal user_id',
  );
});

test('owned saved item add, idempotent duplicate add, another user item rejection, and membership removal retaining underlying save', async () => {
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

  const api = createApi({
    allowedOrigins: ['https://app.test'],
    log: () => {},
    verifySession: async (headers) => {
      const id = /neon-auth\.session_token=(alice|bob)/.exec(
        headers.get('cookie') ?? '',
      )?.[1];
      return id
        ? {
            userId: id,
            scopes: ['library:read', 'library:write'],
          }
        : null;
    },
    shelves: {
      async list(subject) {
        return {
          shelves: [...(shelvesByOwner.get(subject)?.values() ?? [])],
        };
      },
      async create(subject, input) {
        const own = shelvesByOwner.get(subject) ?? new Map();
        shelvesByOwner.set(subject, own);
        const now = '2026-12-27T12:00:00.000Z';
        const id = own.size === 0 ? SHELF_A : SHELF_B;
        const shelf = {
          shelf_id: id,
          name: input.name,
          revision: REV_1,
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
        const updated = {
          ...shelf,
          name: input.name,
          revision: REV_4,
          updated_at: '2026-12-27T12:12:00.000Z',
        };
        shelvesByOwner.get(subject)?.set(id, updated);
        return structuredClone(updated);
      },
      async remove(subject, id, input) {
        const shelf = shelvesByOwner.get(subject)?.get(id);
        if (!shelf) throw new ShelfError('not_found');
        if (shelf.revision !== input.expected_revision) {
          throw new ShelfError('shelf_conflict');
        }
        shelvesByOwner.get(subject)?.delete(id);
        return { shelf_id: id, deleted: true, revision: REV_4 };
      },
      async addItem(subject, id, input) {
        const shelf = shelvesByOwner.get(subject)?.get(id);
        if (!shelf) throw new ShelfError('not_found');
        if (shelf.revision !== input.expected_revision) {
          throw new ShelfError('shelf_conflict');
        }
        // Must belong to THIS owner's saved_items (never another user's save!).
        if (!savedItems.get(subject)?.has(input.content_id)) {
          throw new ShelfError('item_not_saved');
        }
        // Idempotent duplicate add: keep count stable and do not duplicate.
        if (shelf.items.some((item) => item.content_id === input.content_id)) {
          return structuredClone(shelf);
        }
        const updated = {
          ...shelf,
          revision: REV_2,
          updated_at: '2026-12-27T12:05:00.000Z',
          item_count: shelf.items.length + 1,
          items: [
            ...shelf.items,
            {
              content_id: input.content_id,
              position: shelf.items.length,
              added_at: '2026-12-27T12:05:00.000Z',
            },
          ],
        };
        shelvesByOwner.get(subject)?.set(id, updated);
        return structuredClone(updated);
      },
      async removeItem(subject, id, contentId, input) {
        const shelf = shelvesByOwner.get(subject)?.get(id);
        if (!shelf) throw new ShelfError('not_found');
        if (shelf.revision !== input.expected_revision) {
          throw new ShelfError('shelf_conflict');
        }
        const remaining = shelf.items.filter((i) => i.content_id !== contentId);
        const updated = {
          ...shelf,
          revision: REV_3,
          updated_at: '2026-12-27T12:10:00.000Z',
          item_count: remaining.length,
          items: remaining,
        };
        shelvesByOwner.get(subject)?.set(id, updated);
        return structuredClone(updated);
      },
    },
  });

  /** @param {'alice'|'bob'} user @returns {typeof fetch} */
  const bffFetch = (user) => async (input, init) =>
    shelvesRequest(
      new Request(`https://app.test${input}`, {
        ...init,
        headers: {
          ...init?.headers,
          origin: 'https://app.test',
          cookie: `__Secure-neon-auth.session_token=${user}`,
        },
      }),
      {
        apiOrigin: 'https://api.test',
        publicOrigin: 'https://app.test',
        catalogVersion: 'v2',
        fetch: (url, opts) => api.fetch(new Request(url, opts)),
      },
    );

  // 1. Alice creates a private shelf.
  const created = await createAccountShelf(
    { name: 'Feedback across systems' },
    { accountId: 'alice', fetch: bffFetch('alice') },
  );
  assert.equal(created.shelf_id, SHELF_A);
  assert.equal(created.item_count, 0);

  // 2. Alice adds an owned saved item.
  const added = await addAccountShelfItem(
    SHELF_A,
    { expected_revision: created.revision, content_id: 'fixture-0' },
    { accountId: 'alice', fetch: bffFetch('alice') },
  );
  assert.equal(added.item_count, 1);
  assert.equal(added.items[0]?.content_id, 'fixture-0');

  // 3. Duplicate add is idempotent and keeps count at 1.
  const duplicate = await addAccountShelfItem(
    SHELF_A,
    { expected_revision: added.revision, content_id: 'fixture-0' },
    { accountId: 'alice', fetch: bffFetch('alice') },
  );
  assert.equal(duplicate.item_count, 1);

  // 4. Adding another user's saved item (fixture-2 belongs only to Bob) fails closed without leaking Bob's save.
  await assert.rejects(
    addAccountShelfItem(
      SHELF_A,
      { expected_revision: duplicate.revision, content_id: 'fixture-2' },
      { accountId: 'alice', fetch: bffFetch('alice') },
    ),
    (error) =>
      error instanceof Error &&
      'status' in error &&
      error.status === 404 &&
      !error.message.includes('bob'),
  );

  // 5. Bob cannot see or mutate Alice's shelf.
  const bobList = await loadAccountShelves({
    accountId: 'bob',
    fetch: bffFetch('bob'),
  });
  assert.deepEqual(bobList.shelves, []);
  await assert.rejects(
    addAccountShelfItem(
      SHELF_A,
      { expected_revision: duplicate.revision, content_id: 'fixture-2' },
      { accountId: 'bob', fetch: bffFetch('bob') },
    ),
    (error) =>
      error instanceof Error && 'status' in error && error.status === 404,
  );

  // 6. Stale revision fails closed with 409 SHELF_CONFLICT.
  await assert.rejects(
    removeAccountShelfItem(
      SHELF_A,
      'fixture-0',
      { expected_revision: REV_1 },
      { accountId: 'alice', fetch: bffFetch('alice') },
    ),
    (error) =>
      error instanceof Error && 'status' in error && error.status === 409,
  );

  // 7. Removing membership removes it from the shelf while retaining Alice's underlying saved item.
  const removed = await removeAccountShelfItem(
    SHELF_A,
    'fixture-0',
    { expected_revision: duplicate.revision },
    { accountId: 'alice', fetch: bffFetch('alice') },
  );
  assert.equal(removed.item_count, 0);
  assert.equal(
    savedItems.get('alice')?.has('fixture-0'),
    true,
    'removing a shelf membership must preserve the underlying Account Library save',
  );

  // 8. Order 4: multi-shelf membership, rename with CAS conflict, and delete preserving other shelves & saves.
  const shelfB = await createAccountShelf(
    { name: 'Systems & Dynamics' },
    { accountId: 'alice', fetch: bffFetch('alice') },
  );
  assert.equal(shelfB.shelf_id, SHELF_B);
  const reAddedA = await addAccountShelfItem(
    SHELF_A,
    { expected_revision: removed.revision, content_id: 'fixture-0' },
    { accountId: 'alice', fetch: bffFetch('alice') },
  );
  const addedB = await addAccountShelfItem(
    SHELF_B,
    { expected_revision: shelfB.revision, content_id: 'fixture-0' },
    { accountId: 'alice', fetch: bffFetch('alice') },
  );
  assert.equal(reAddedA.item_count, 1);
  assert.equal(addedB.item_count, 1);

  // Stale rename rejected with 409, fresh rename succeeds, Bob cannot rename/delete Alice's shelf.
  await assert.rejects(
    renameAccountShelf(
      SHELF_A,
      { expected_revision: REV_1, name: 'Stale rename' },
      { accountId: 'alice', fetch: bffFetch('alice') },
    ),
    (error) =>
      error instanceof Error && 'status' in error && error.status === 409,
  );
  await assert.rejects(
    renameAccountShelf(
      SHELF_A,
      { expected_revision: reAddedA.revision, name: 'Bob hijack' },
      { accountId: 'bob', fetch: bffFetch('bob') },
    ),
    (error) =>
      error instanceof Error && 'status' in error && error.status === 404,
  );
  const renamedA = await renameAccountShelf(
    SHELF_A,
    { expected_revision: reAddedA.revision, name: 'Feedback & Delays' },
    { accountId: 'alice', fetch: bffFetch('alice') },
  );
  assert.equal(renamedA.name, 'Feedback & Delays');
  assert.equal(renamedA.item_count, 1);

  // Deleting Shelf A removes only Shelf A while preserving Shelf B and Alice's saved item.
  const deletedA = await deleteAccountShelf(
    SHELF_A,
    { expected_revision: renamedA.revision },
    { accountId: 'alice', fetch: bffFetch('alice') },
  );
  assert.equal(deletedA.deleted, true);
  const afterDelete = await loadAccountShelves({
    accountId: 'alice',
    fetch: bffFetch('alice'),
  });
  assert.equal(afterDelete.shelves.length, 1);
  assert.equal(afterDelete.shelves[0]?.shelf_id, SHELF_B);
  assert.equal(afterDelete.shelves[0]?.items[0]?.content_id, 'fixture-0');
  assert.equal(
    savedItems.get('alice')?.has('fixture-0'),
    true,
    'deleting a shelf must never delete the underlying saved item',
  );
});

test('postgresShelfStorage sets transaction-local RLS subject and validates input before DB access', async () => {
  /** @type {string[]} */
  const queries = [];
  const storage = postgresShelfStorage(async () => ({
    async query(sql) {
      queries.push(sql);
      return { rows: [] };
    },
    async end() {},
  }));
  const empty = await storage.list('alice');
  assert.deepEqual(empty.shelves, []);
  assert.ok(queries.some((q) => q.includes('BEGIN READ ONLY')));
  assert.ok(
    queries.some((q) => q.includes("set_config('polymatik.auth_subject'")),
  );
  await assert.rejects(storage.create('bad subject!', { name: 'Test' }));
});
