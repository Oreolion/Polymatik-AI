import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AccountLearnError,
  accountLearnPath,
  mergeLearnPathRecord,
  toLearnPathRecord,
} from '../../apps/web/src/account-learn.ts';
import { emptyProgress } from '../../apps/web/src/learning-path.ts';
import { emptyNotebook } from '../../apps/web/src/learning-desk.ts';

const REV_1 = '11111111-1111-4111-8111-111111111111';
const REV_2 = '22222222-2222-4222-8222-222222222222';

test('toLearnPathRecord and mergeLearnPathRecord round-trip web progress & notebook across all 5 canonical steps', () => {
  const progress = emptyProgress();
  progress.current = 'smaller-windows';
  progress.steps.functions = { status: 'completed', practice: 'correct' };
  const notebook = emptyNotebook();
  notebook.steps['smaller-windows'] = {
    reflection: 'Secant slopes approach 4 as h shrinks.',
    confidence: 'comfortable',
    revisit: true,
  };

  const record = toLearnPathRecord(progress, notebook);
  assert.equal(record.version, 'draft-1');
  assert.equal(record.current, 'smaller-windows');
  assert.deepEqual(Object.keys(record.steps), [
    'functions',
    'average-change',
    'smaller-windows',
    'accumulation',
    'motion',
  ]);
  assert.deepEqual(record.steps.functions, {
    status: 'completed',
    practice: 'correct',
  });
  assert.equal(
    record.notebook['smaller-windows']?.reflection,
    'Secant slopes approach 4 as h shrinks.',
  );

  const restored = mergeLearnPathRecord(record);
  assert.deepEqual(restored.progress, progress);
  assert.deepEqual(restored.notebook, notebook);
});

test('accountLearnPath validates account ID, sends same-origin BFF requests, and maps 409 conflict & tombstone cleanly', async () => {
  const record = toLearnPathRecord(emptyProgress(), emptyNotebook());

  await assert.rejects(
    accountLearnPath('functions-to-motion', undefined, {
      accountId: 'bad id!',
    }),
    (err) => err instanceof AccountLearnError && err.code === 'INVALID_ACCOUNT',
  );

  /** @type {{ url: string; method: string; header: string | null }[]} */
  const seen = [];
  /** @type {typeof fetch} */
  const mockFetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    seen.push({
      url: String(input),
      method: init?.method ?? 'GET',
      header: headers.get('x-polymatik-account'),
    });
    if (init?.method === 'PUT') {
      const body = JSON.parse(String(init.body ?? '{}'));
      if (body.expected_revision === null) {
        return Response.json(
          { code: 'LEARN_CONFLICT', message: 'Changed elsewhere.' },
          { status: 409 },
        );
      }
      return Response.json({ revision: REV_2, record: body.record });
    }
    return Response.json({ revision: REV_1, record });
  };

  const loaded = await accountLearnPath('functions-to-motion', undefined, {
    accountId: 'user-web-1',
    fetch: mockFetch,
  });
  assert.equal(loaded.revision, REV_1);
  assert.deepEqual(seen[0], {
    url: '/api/account/v2/learn/paths/functions-to-motion',
    method: 'GET',
    header: 'user-web-1',
  });

  await assert.rejects(
    accountLearnPath(
      'functions-to-motion',
      { expected_revision: null, record },
      { accountId: 'user-web-1', fetch: mockFetch },
    ),
    (err) =>
      err instanceof AccountLearnError &&
      err.status === 409 &&
      err.code === 'LEARN_CONFLICT',
  );

  const cleared = await accountLearnPath(
    'functions-to-motion',
    { expected_revision: REV_1, record: null },
    { accountId: 'user-web-1', fetch: mockFetch },
  );
  assert.deepEqual(cleared, { revision: REV_2, record: null });
});
