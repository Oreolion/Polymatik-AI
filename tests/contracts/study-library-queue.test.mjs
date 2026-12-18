import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import * as shelfModule from '../../apps/web/src/account-queue-shelf.ts';
import { AccountQueueShelf } from '../../apps/web/src/account-queue-shelf.ts';
import { AccountStudyError } from '../../apps/web/src/account-study.ts';

const a = '11111111-1111-4111-8111-111111111111';
const b = '22222222-2222-4222-8222-222222222222';
const c = '33333333-3333-4333-8333-333333333333';
/** @returns {import('../../packages/domain-types/src/catalog-v2.ts').CatalogEntry} */
const video = (id = 'video-one') => ({
  id,
  title: 'A lesson',
  source: 'An educator',
  publisher: 'Publisher',
  kind: 'Video',
  topic: 'Mathematics',
  url: 'https://example.org/lesson',
  description: 'An attributed lesson.',
  note: 'A source',
  secondary_subjects: [],
  cover: null,
});

test('the shelf performs no implicit account read and keeps stored order while resolving canonical metadata', async () => {
  /** @type {{ update: import('../../packages/domain-types/src/study.ts').QueueUpdate | undefined; account: string }[]} */
  const calls = [];
  const shelf = new AccountQueueShelf('alice', () => {}, {
    async queue(update, options) {
      calls.push({ update, account: options.accountId });
      return { revision: a, ids: ['old-video', 'missing-video', 'slow-video'] };
    },
    async resolve() {
      return {
        items: [video()],
        savedAs: { 'video-one': ['old-video'] },
        unresolved: [
          { id: 'missing-video', status: 'not-found' },
          { id: 'slow-video', status: 'unavailable' },
        ],
      };
    },
  });
  assert.equal(calls.length, 0);
  assert.equal(shelf.snapshot.phase, 'closed');
  await shelf.load();
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.account, 'alice');
  assert.deepEqual(
    shelf.snapshot.rows.map((r) => r.id),
    ['old-video', 'missing-video', 'slow-video'],
  );
  assert.equal(shelf.snapshot.rows[0]?.resource?.id, 'video-one');
  assert.equal(shelf.snapshot.rows[1]?.status, 'not-found');
  assert.equal(shelf.snapshot.rows[2]?.status, 'unavailable');
  shelf.dispose();
});

test('reordering/removal uses the last accepted revision, never reorders optimistically and never alters notes', async () => {
  /** @type {import('../../packages/domain-types/src/study.ts').QueueUpdate[]} */
  const writes = [];
  let stored = { revision: a, ids: ['video-one', 'video-two'] };
  const shelf = new AccountQueueShelf('alice', () => {}, {
    async queue(update) {
      if (update) {
        writes.push(update);
        stored = { revision: writes.length === 1 ? b : c, ids: update.ids };
      }
      return structuredClone(stored);
    },
    async resolve() {
      return {
        items: [video(), video('video-two')],
        savedAs: { 'video-one': ['video-one'], 'video-two': ['video-two'] },
        unresolved: [],
      };
    },
  });
  await shelf.load();
  await shelf.change('video-two', 'up');
  assert.deepEqual(writes, [
    { expected_revision: a, ids: ['video-two', 'video-one'] },
  ]);
  assert.deepEqual(
    shelf.snapshot.rows.map((r) => r.id),
    ['video-two', 'video-one'],
  );
  // A no-op is not a write, so no revision is consumed.
  await shelf.change('video-two', 'up');
  assert.equal(writes.length, 1);
  await shelf.change('video-one', 'remove');
  assert.deepEqual(writes[1], { expected_revision: b, ids: ['video-two'] });
  assert.deepEqual(shelf.snapshot.queue?.ids, ['video-two']);
  shelf.dispose();
});

test('conflicts and ambiguous write failures freeze edits until an explicit successful refresh', async () => {
  for (const error of [
    new AccountStudyError(409, 'STUDY_CONFLICT'),
    new Error('private transport detail'),
  ]) {
    let writes = 0;
    const shelf = new AccountQueueShelf('alice', () => {}, {
      async queue(update) {
        if (update) {
          writes++;
          throw error;
        }
        return { revision: a, ids: ['video-one'] };
      },
      async resolve() {
        return {
          items: [video()],
          savedAs: { 'video-one': ['video-one'] },
          unresolved: [],
        };
      },
    });
    await shelf.load();
    await shelf.change('video-one', 'remove');
    assert.equal(shelf.snapshot.phase, 'refresh-required');
    assert.deepEqual(shelf.snapshot.queue?.ids, ['video-one']);
    assert.ok(!shelf.snapshot.message.includes('private transport detail'));
    await shelf.change('video-one', 'remove');
    assert.equal(writes, 1);
    await shelf.load();
    assert.equal(shelf.snapshot.phase, 'ready');
    shelf.dispose();
  }
});

test('auth changes erase cached private rows and cannot produce a fallback or another user-selected request', async () => {
  let revoked = false;
  const shelf = new AccountQueueShelf('alice', () => {}, {
    async queue(_update, options) {
      assert.equal(options.accountId, 'alice');
      if (revoked) throw new AccountStudyError(409, 'ACCOUNT_CHANGED');
      return { revision: a, ids: ['video-one'] };
    },
    async resolve() {
      return {
        items: [video()],
        savedAs: { 'video-one': ['video-one'] },
        unresolved: [],
      };
    },
  });
  await shelf.load();
  revoked = true;
  await shelf.load();
  assert.equal(shelf.snapshot.phase, 'blocked');
  assert.equal(shelf.snapshot.queue, null);
  assert.deepEqual(shelf.snapshot.rows, []);
  shelf.dispose();
});

test('metadata failure retains an editable accepted queue and never labels an outage as a missing lesson', async () => {
  const shelf = new AccountQueueShelf('alice', () => {}, {
    async queue() {
      return { revision: a, ids: ['video-one'] };
    },
    async resolve() {
      throw new Error('offline');
    },
  });
  await shelf.load();
  assert.equal(shelf.snapshot.phase, 'ready');
  assert.equal(shelf.snapshot.rows[0]?.status, 'unavailable');
  assert.equal(shelf.snapshot.queue?.revision, a);
  shelf.dispose();
});

test('disposing or superseding a slow read aborts it and ignores a late private result even when transport ignores cancellation', async () => {
  /** @type {{release?: (value: import('../../packages/domain-types/src/study.ts').QueueSnapshot) => void; signal?: AbortSignal}} */
  const late = {};
  const messages = [];
  const shelf = new AccountQueueShelf(
    'alice',
    (state) => messages.push(state),
    {
      queue(_update, options) {
        if (options.signal) late.signal = options.signal;
        return new Promise((resolve) => {
          late.release = resolve;
        });
      },
      async resolve() {
        assert.fail('metadata must not load after disposal');
      },
    },
  );
  const pending = shelf.load();
  shelf.dispose();
  assert.ok(late.signal?.aborted);
  const count = messages.length;
  late.release?.({ revision: a, ids: ['video-one'] });
  await pending;
  assert.equal(messages.length, count);
  assert.equal(shelf.snapshot.queue, null);
  assert.deepEqual(shelf.snapshot.rows, []);
});

test('a newer load wins over a late response and empty queues need no catalog lookup', async () => {
  /** @type {{release?: (value: import('../../packages/domain-types/src/study.ts').QueueSnapshot) => void}} */
  const late = {};
  let count = 0;
  const shelf = new AccountQueueShelf('alice', () => {}, {
    async queue() {
      if (++count === 1)
        return new Promise((resolve) => {
          late.release = resolve;
        });
      return { revision: b, ids: [] };
    },
    async resolve() {
      assert.fail('an empty or superseded queue must not resolve metadata');
    },
  });
  const first = shelf.load();
  await shelf.load();
  late.release?.({ revision: a, ids: ['video-one'] });
  await first;
  assert.equal(shelf.snapshot.queue?.revision, b);
  assert.deepEqual(shelf.snapshot.rows, []);
  shelf.dispose();
});

test('hiding an in-flight write conceals the queue and reopening reads committed truth rather than claiming rollback', async () => {
  /** @type {{release?: () => void; signal?: AbortSignal}} */
  const late = {};
  let stored = { revision: a, ids: ['video-one'] };
  const shelf = new AccountQueueShelf('alice', () => {}, {
    async queue(update, options) {
      if (update) {
        if (options.signal) late.signal = options.signal;
        await new Promise((resolve) => {
          late.release = () => resolve(undefined);
        });
        // A real server can commit despite the browser aborting its response.
        stored = { revision: b, ids: update.ids };
      }
      return structuredClone(stored);
    },
    async resolve() {
      return {
        items: [video()],
        savedAs: { 'video-one': ['video-one'] },
        unresolved: [],
      };
    },
  });
  await shelf.load();
  const pending = shelf.change('video-one', 'remove');
  assert.equal(shelf.snapshot.busy, true);
  assert.deepEqual(shelf.snapshot.queue?.ids, ['video-one']);
  shelf.close();
  assert.ok(late.signal?.aborted);
  assert.equal(shelf.snapshot.phase, 'closed');
  assert.equal(shelf.snapshot.queue, null);
  late.release?.();
  await pending;
  assert.equal(shelf.snapshot.phase, 'closed');
  assert.equal(shelf.snapshot.queue, null);
  await shelf.load();
  assert.deepEqual(shelf.snapshot.queue, { revision: b, ids: [] });
  shelf.dispose();
});

test('the actual shelf renders an explicit open action without fetching or rendering an account identity on the server', () => {
  const file = new URL(
    '../../apps/web/app/account-watch-later.tsx',
    import.meta.url,
  );
  const require = createRequire(file);
  const { createElement } = require(require.resolve('react'));
  const { renderToStaticMarkup } = require(require.resolve('react-dom/server'));
  function component(/** @type {URL} */ source) {
    const target = { exports: /** @type {Record<string,any>} */ ({}) };
    const js = ts.transpileModule(readFileSync(source, 'utf8'), {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.CommonJS,
      },
    }).outputText;
    compileFunction(js, ['require', 'module', 'exports'])(
      (/** @type {string} */ id) =>
        id === '../src/account-queue-shelf'
          ? shelfModule
          : id === './action-icon'
            ? component(
                new URL('../../apps/web/app/action-icon.tsx', import.meta.url),
              )
            : require(id),
      target,
      target.exports,
    );
    return target.exports;
  }
  const markup = renderToStaticMarkup(
    createElement(component(file).default, {
      accountId: 'synthetic-private-identity',
    }),
  );
  assert.match(markup, /id="watch-later"/);
  assert.match(markup, /Continue learning/);
  assert.match(markup, /Open account Watch later/);
  assert.match(markup, /role="status"/);
  assert.ok(!markup.includes('synthetic-private-identity'));
  assert.ok(!markup.includes('video-one'));
  assert.ok(!markup.includes('<iframe'));
});
