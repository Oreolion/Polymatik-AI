import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../../apps/api/src/index.ts';
import { StudyError } from '../../apps/api/src/study.ts';
import { studyRequest } from '../../apps/web/src/study-api.ts';
import {
  accountNote,
  accountQueue,
  AccountStudyError,
  toAccountNote,
} from '../../apps/web/src/account-study.ts';
import { createApiClient } from '../../packages/api-client/src/index.ts';
const origin = 'https://app.test';
const rev = '7ee4e34a-c012-4a62-989f-0123456789ab';
const note = {
  text: 'A private explanation',
  seconds: 90,
  watched: true,
  practiced: false,
};
function fixture() {
  let revoked = false,
    calls = 0;
  /** @type {Map<string,import('../../packages/domain-types/src/study.ts').StudySnapshot>} */
  const notes = new Map();
  /** @type {Map<string,import('../../packages/domain-types/src/study.ts').QueueSnapshot>} */
  const queues = new Map();
  const api = createApi({
    allowedOrigins: [origin],
    log: () => {},
    verifySession: async (headers) => {
      const user = /session_token=(alice|bob)/.exec(
        headers.get('cookie') ?? '',
      )?.[1];
      return !revoked && user
        ? { userId: user, scopes: ['library:read', 'library:write'] }
        : null;
    },
    study: {
      async note(subject, id, update) {
        calls++;
        const key = `${subject}:${id}`,
          current = notes.get(key) ?? { revision: null, note: null };
        if (!update) return current;
        if (current.revision !== update.expected_revision)
          throw new StudyError('study_conflict');
        const value = { revision: crypto.randomUUID(), note: update.note };
        notes.set(key, value);
        return value;
      },
      async queue(subject, update) {
        calls++;
        const current = queues.get(subject) ?? { revision: null, ids: [] };
        if (!update) return current;
        if (current.revision !== update.expected_revision)
          throw new StudyError('study_conflict');
        const value = { revision: crypto.randomUUID(), ids: update.ids };
        queues.set(subject, value);
        return value;
      },
    },
  });
  /** @type {typeof fetch} */
  const transport = async (input, init) =>
    api.fetch(new Request(String(input), init));
  const options = {
    apiOrigin: 'https://api.test',
    publicOrigin: origin,
    catalogVersion: 'v2',
    fetch: transport,
  };
  function call(
    user = 'alice',
    path = 'notes/lesson-a',
    method = 'GET',
    body = /** @type {unknown} */ (undefined),
    extra = /** @type {Record<string,string>} */ ({}),
  ) {
    return studyRequest(
      new Request(`${origin}/api/account/v2/study/${path}`, {
        method,
        headers: {
          cookie: `neon-auth.session_token=${user}`,
          origin,
          'x-polymatik-account': user,
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...extra,
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      }),
      options,
    );
  }
  return {
    api,
    options,
    call,
    calls: () => calls,
    revoke: () => {
      revoked = true;
    },
  };
}
test('same-origin study BFF and API independently enforce users, revisions, tombstones and queue order', async () => {
  const f = fixture();
  assert.deepEqual(await (await f.call()).json(), {
    revision: null,
    note: null,
  });
  const saved = await (
    await f.call('alice', 'notes/lesson-a', 'PUT', {
      expected_revision: null,
      note,
    })
  ).json();
  assert.deepEqual(saved.note, note);
  assert.deepEqual(await (await f.call('bob')).json(), {
    revision: null,
    note: null,
  });
  const conflict = await f.call('alice', 'notes/lesson-a', 'PUT', {
    expected_revision: null,
    note,
  });
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).code, 'STUDY_CONFLICT');
  const deleted = await (
    await f.call('alice', 'notes/lesson-a', 'PUT', {
      expected_revision: saved.revision,
      note: null,
    })
  ).json();
  assert.equal(deleted.note, null);
  assert.notEqual(deleted.revision, saved.revision);
  assert.equal(
    (
      await f.call('alice', 'notes/lesson-a', 'PUT', {
        expected_revision: saved.revision,
        note,
      })
    ).status,
    409,
  );
  const q = await (
    await f.call('alice', 'queue', 'PUT', {
      expected_revision: null,
      ids: ['lesson-b', 'lesson-a'],
    })
  ).json();
  assert.deepEqual(q.ids, ['lesson-b', 'lesson-a']);
  assert.deepEqual(await (await f.call('bob', 'queue')).json(), {
    revision: null,
    ids: [],
  });
  assert.equal(
    (
      await f.call('alice', 'queue', 'PUT', {
        expected_revision: null,
        ids: [],
      })
    ).status,
    409,
  );
  f.revoke();
  assert.equal((await f.call()).status, 401);
});
test('study refuses identity injection, foreign writes, invalid paths, bodies and methods before storage', async () => {
  const f = fixture();
  for (const [
    path,
    method,
    body,
    extra,
    status,
  ] of /** @type {[string,string,unknown,Record<string,string>,number][]} */ ([
    [
      'queue',
      'PUT',
      { expected_revision: null, ids: [] },
      { origin: 'https://evil.test' },
      403,
    ],
    [
      'notes/lesson-a',
      'PUT',
      { expected_revision: null, note, user_id: 'bob' },
      {},
      422,
    ],
    [
      'notes/lesson-a',
      'PUT',
      { expected_revision: null, note },
      { 'x-polymatik-account': 'bob' },
      409,
    ],
    ['notes/lesson-a?user=bob', 'GET', undefined, {}, 422],
    ['notes/a%2Fb', 'GET', undefined, {}, 422],
    ['queue', 'POST', {}, {}, 405],
    ['queue', 'PUT', { expected_revision: null, ids: ['a', 'a'] }, {}, 422],
    [
      'queue',
      'PUT',
      { expected_revision: null, ids: [] },
      { authorization: 'Bearer forged' },
      401,
    ],
    [
      'notes/lesson-a',
      'PUT',
      { expected_revision: null, note: { ...note, text: 'x'.repeat(50000) } },
      {},
      413,
    ],
  ]))
    assert.equal(
      (await f.call('alice', path, method, body, extra)).status,
      status,
      path,
    );
  assert.equal(f.calls(), 0);
  const direct = await f.api.fetch(
    new Request('https://api.test/v2/study/queue', {
      method: 'PUT',
      headers: {
        cookie: 'neon-auth.session_token=alice',
        'content-type': 'application/json',
      },
      body: '{}',
    }),
  );
  assert.equal(direct.status, 403);
});
test('unconfigured or failing study storage is closed and never replaced by browser or public data', async () => {
  const api = createApi({
    log: () => {},
    verifySession: async () => ({ userId: 'alice', scopes: ['library:read'] }),
  });
  const response = await api.fetch(
    new Request('https://api.test/v2/study/queue'),
  );
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await response.json()).error.code, 'study_unavailable');
  const denied = createApi({
    log: () => {},
    study: {
      note: async () => {
        throw Error('must not run');
      },
      queue: async () => {
        throw Error('must not run');
      },
    },
  });
  assert.equal(
    (await denied.fetch(new Request('https://api.test/v2/study/queue'))).status,
    401,
  );
});
test('browser study client bounds/validates responses, retains failures and supports cancellation', async () => {
  /** @type {typeof fetch} */
  const fetcher = async (input, init) => {
    assert.equal(input, '/api/account/v2/study/notes/lesson-a');
    assert.equal(
      new Headers(init?.headers).get('x-polymatik-account'),
      'alice',
    );
    assert.equal(init?.redirect, 'manual');
    return Response.json({ revision: rev, note });
  };
  assert.deepEqual(
    await accountNote('lesson-a', undefined, {
      accountId: 'alice',
      fetch: fetcher,
    }),
    { revision: rev, note },
  );
  await assert.rejects(
    accountQueue(undefined, {
      accountId: 'alice',
      fetch: async () => Response.json({ revision: rev, ids: ['a', 'a'] }),
    }),
    (e) => e instanceof AccountStudyError && e.status === 502,
  );
  await assert.rejects(
    accountNote('lesson-a', undefined, {
      accountId: 'alice',
      fetch: async () =>
        Response.json({ code: 'STUDY_CONFLICT' }, { status: 409 }),
    }),
    (e) => e instanceof AccountStudyError && e.code === 'STUDY_CONFLICT',
  );
  await assert.rejects(
    accountNote('lesson-a', undefined, {
      accountId: 'alice',
      fetch: async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'https://evil.test' },
        }),
    }),
  );
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(
    accountNote('lesson-a', undefined, {
      accountId: 'alice',
      signal: abort.signal,
      fetch: fetcher,
    }),
  );
  assert.deepEqual(
    toAccountNote({
      text: 'x',
      timestamp: '1:30',
      watched: true,
      practiced: false,
    }),
    { ...note, text: 'x' },
  );
  assert.throws(() =>
    toAccountNote({
      text: 'x',
      timestamp: '99:99',
      watched: false,
      practiced: false,
    }),
  );
});
test('shared product client rejects invalid inputs and corrupt or oversized study successes', async () => {
  const client = createApiClient({
    baseUrl: 'https://api.test',
    fetch: async () => Response.json({ revision: rev, ids: ['a', 'a'] }),
  });
  await assert.rejects(client.studyQueue());
  assert.throws(() => client.studyNote('../x'));
  const bad = createApiClient({
    baseUrl: 'https://api.test',
    fetch: async () => new Response('x'.repeat(66000)),
  });
  await assert.rejects(bad.studyNote('lesson-a'));
});

test('study logs only route templates and bounds replies to the attempted revisioned change', async () => {
  /** @type {Record<string,unknown>[]} */
  const logs = [];
  const api = createApi({
    log: (entry) => logs.push(entry),
    verifySession: async () => ({ userId: 'alice', scopes: ['library:read'] }),
    study: {
      note: async () => ({ revision: rev, note }),
      queue: async () => ({ revision: null, ids: [] }),
    },
  });
  const response = await api.fetch(
    new Request('https://api.test/v2/study/notes/private-lesson'),
  );
  assert.equal(response.status, 200);
  assert.equal(logs[0]?.route, '/v2/study/notes/{id}');
  assert.ok(!JSON.stringify(logs).includes(note.text));
  const stale = createApiClient({
    baseUrl: 'https://api.test',
    fetch: async () => Response.json({ revision: rev, note }),
  });
  await assert.rejects(
    stale.studyNote('lesson-a', { expected_revision: rev, note }),
  );
  const changed = createApiClient({
    baseUrl: 'https://api.test',
    fetch: async () =>
      Response.json({ revision: crypto.randomUUID(), ids: ['wrong-lesson'] }),
  });
  await assert.rejects(
    changed.studyQueue({ expected_revision: null, ids: ['lesson-a'] }),
  );
});
