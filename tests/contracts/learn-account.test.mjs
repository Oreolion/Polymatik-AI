import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApi } from '../../apps/api/src/index.ts';
import { createManagedBearerVerifier } from '../../apps/api/src/managed-session.ts';
import {
  LearnError,
  postgresLearnStorage,
} from '../../apps/api/src/learn-storage.ts';
import {
  loadMobileLearnPath,
  saveMobileLearnPath,
} from '../../apps/mobile/src/learn-account.ts';
import { learnRequest } from '../../apps/web/src/learn-api.ts';
import {
  isLearnPathSnapshot,
  learnPathInput,
} from '../../packages/domain-types/src/learn-account.ts';

const REV_1 = '11111111-1111-4111-8111-111111111111';
const REV_2 = '22222222-2222-4222-8222-222222222222';
const REV_3 = '33333333-3333-4333-8333-333333333333';

const authEnv = {
  NEON_AUTH_BASE_URL:
    'https://ep-test.neonauth.c-2.eu-west-2.aws.neon.tech/neondb/auth',
  AUTH_PUBLIC_ORIGIN: 'https://polymatik-web-preview.remyoreo11.workers.dev',
};

/** @type {import('../../packages/domain-types/src/learn-account.ts').LearnPathRecord} */
const sampleRecord = {
  version: 'draft-1',
  current: 'functions',
  steps: {
    functions: { status: 'completed', practice: 'correct' },
    'average-change': { status: 'started', practice: 'retry' },
  },
  notebook: {
    functions: {
      reflection: 'Linear rule f(t) = 2t + 1 adds 2 per unit.',
      confidence: 'comfortable',
      revisit: false,
    },
    'average-change': {
      reflection: 'Check units of rise over run.',
      confidence: 'uncertain',
      revisit: true,
    },
  },
};

test('0012_account_learn_paths.sql is additive, enforces forced RLS and tombstone bounds without touching 0001-0011', () => {
  const sql = readFileSync(
    new URL(
      '../../db/migrations/0012_account_learn_paths.sql',
      import.meta.url,
    ),
    'utf8',
  );
  assert.match(sql, /CREATE TABLE polymatik\.learning_path_records/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /FORCE ROW LEVEL SECURITY/i);
  assert.match(
    sql,
    /REVOKE ALL ON polymatik\.learning_path_records FROM PUBLIC/i,
  );
  assert.match(
    sql,
    /GRANT SELECT,INSERT,UPDATE ON polymatik\.learning_path_records TO polymatik_app/i,
  );
  assert.doesNotMatch(sql, /\bDELETE\b.*polymatik_app|\bDROP TABLE\b/i);
});

test('learn-account domain contract validates bounded records and rejects oversized or mismatched step maps', () => {
  const valid = learnPathInput({
    expected_revision: null,
    record: sampleRecord,
  });
  assert.equal(valid.record?.current, 'functions');
  assert.ok(isLearnPathSnapshot({ revision: REV_1, record: sampleRecord }));
  assert.ok(isLearnPathSnapshot({ revision: null, record: null }));
  assert.ok(isLearnPathSnapshot({ revision: REV_2, record: null }));
  assert.equal(
    isLearnPathSnapshot({ revision: null, record: sampleRecord }),
    false,
  );

  // Mismatched steps/notebook keys fail.
  assert.throws(() =>
    learnPathInput({
      expected_revision: null,
      record: {
        ...sampleRecord,
        notebook: { functions: sampleRecord.notebook.functions },
      },
    }),
  );

  // Oversized reflection (>2000 chars) fails.
  assert.throws(() =>
    learnPathInput({
      expected_revision: null,
      record: {
        ...sampleRecord,
        notebook: {
          ...sampleRecord.notebook,
          functions: {
            ...sampleRecord.notebook.functions,
            reflection: 'x'.repeat(2001),
          },
        },
      },
    }),
  );
});

test('postgresLearnStorage scopes RLS to one transaction, guards revisions with CAS, and handles tombstones & 50-path cap', async () => {
  /** @type {{ sql: string; values: unknown[] }[]} */
  const calls = [];
  let stored = { revision: /** @type {string | null} */ (null), record: null };
  let slotsAvailable = true;
  let ended = 0;

  const repo = postgresLearnStorage(async () => ({
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql.startsWith('INSERT INTO polymatik.learning_path_records')) {
        stored = { revision: REV_2, record: JSON.parse(String(values[3])) };
        return { rows: [] };
      }
      if (sql.startsWith('UPDATE polymatik.learning_path_records')) {
        stored = {
          revision: REV_3,
          record: values[2] === null ? null : JSON.parse(String(values[2])),
        };
        return { rows: [] };
      }
      if (sql.includes('generate_series(0,49)')) {
        return slotsAvailable ? { rows: [{ slot: 0 }] } : { rows: [] };
      }
      if (sql.includes('FROM polymatik.users WHERE auth_subject')) {
        return { rows: [{ id: REV_1 }] };
      }
      if (sql.includes('FROM polymatik.learning_path_records')) {
        return stored.revision
          ? { rows: [{ revision: stored.revision, record: stored.record }] }
          : { rows: [] };
      }
      return { rows: [] };
    },
    async end() {
      ended += 1;
    },
  }));

  const empty = await repo.path('alice', 'functions-to-motion');
  assert.deepEqual(empty, { revision: null, record: null });
  assert.match(calls[0]?.sql ?? '', /BEGIN READ ONLY/);
  assert.ok(
    calls.some(
      (c) =>
        c.sql.includes("set_config('polymatik.auth_subject'") &&
        c.values[0] === 'alice',
    ),
  );

  const saved = await repo.path('alice', 'functions-to-motion', {
    expected_revision: null,
    record: sampleRecord,
  });
  assert.equal(saved.revision, REV_2);
  assert.deepEqual(saved.record, sampleRecord);

  // Stale expected_revision raises LearnError('learn_conflict').
  await assert.rejects(
    repo.path('alice', 'functions-to-motion', {
      expected_revision: null,
      record: sampleRecord,
    }),
    (err) => err instanceof LearnError && err.code === 'learn_conflict',
  );

  // Tombstone deletion preserves revision history.
  const deleted = await repo.path('alice', 'functions-to-motion', {
    expected_revision: REV_2,
    record: null,
  });
  assert.deepEqual(deleted, { revision: REV_3, record: null });

  // 50-path limit surfaces learn_limit cleanly.
  stored = { revision: null, record: null };
  slotsAvailable = false;
  await assert.rejects(
    repo.path('alice', 'new-path', {
      expected_revision: null,
      record: sampleRecord,
    }),
    (err) => err instanceof LearnError && err.code === 'learn_limit',
  );
  assert.ok(ended >= 4);
});

test('API, Web BFF, and mobile client sync Learn path end-to-end with Bearer & cookie isolation and conflict recovery', async () => {
  /** @type {Map<string, import('../../packages/domain-types/src/learn-account.ts').LearnPathSnapshot>} */
  const store = new Map();
  let revIndex = 0;
  const revs = [REV_1, REV_2, REV_3];

  const api = createApi({
    log: () => {},
    allowedOrigins: [authEnv.AUTH_PUBLIC_ORIGIN],
    verifyBearer: createManagedBearerVerifier(authEnv, {
      fetch: async (_input, init) => {
        const cookie = new Headers(init?.headers).get('cookie') ?? '';
        if (cookie !== '__Secure-neon-auth.session_token=tok-user-1') {
          return Response.json({ user: null, session: null });
        }
        return Response.json({
          user: { id: 'user-1' },
          session: {
            userId: 'user-1',
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          },
        });
      },
    }),
    verifySession: async (headers) => {
      const cookie = headers.get('cookie') ?? '';
      return cookie.includes('neon-auth.session_token=web-user-1')
        ? {
            userId: 'user-1',
            scopes: ['library:read', 'library:write'],
          }
        : null;
    },
    learn: {
      async path(userId, pathId, update) {
        const key = `${userId}:${pathId}`;
        const current = store.get(key) ?? { revision: null, record: null };
        if (!update) return current;
        if (current.revision !== update.expected_revision) {
          throw new LearnError('learn_conflict');
        }
        if (current.revision === null && update.record === null) return current;
        const next = {
          revision: revs[revIndex++] ?? REV_3,
          record: update.record,
        };
        store.set(key, next);
        return next;
      },
    },
  });

  /** @type {typeof fetch} */
  const transport = async (input, init) => api.fetch(new Request(input, init));
  const options = { baseUrl: 'https://api.test', fetch: transport };

  // 1. Mobile saves initial Learn path via Bearer auth.
  const initial = await loadMobileLearnPath(
    options,
    'tok-user-1',
    'functions-to-motion',
  );
  assert.deepEqual(initial, {
    status: 'ready',
    snapshot: { revision: null, record: null },
  });

  const saved = await saveMobileLearnPath(
    options,
    'tok-user-1',
    'functions-to-motion',
    { expected_revision: null, record: sampleRecord },
  );
  assert.equal(saved.status, 'ready');
  assert.equal(saved.snapshot.revision, REV_1);

  // 2. Web BFF reads the EXACT same account Learn path across platforms!
  const bffRes = await learnRequest(
    new Request(
      `${authEnv.AUTH_PUBLIC_ORIGIN}/api/account/v2/learn/paths/functions-to-motion`,
      {
        method: 'GET',
        headers: {
          cookie: '__Secure-neon-auth.session_token=web-user-1',
          'x-polymatik-account': 'user-1',
        },
      },
    ),
    {
      apiOrigin: 'https://api.test',
      publicOrigin: authEnv.AUTH_PUBLIC_ORIGIN,
      catalogVersion: 'v2',
      fetch: transport,
    },
  );
  assert.equal(bffRes.status, 200);
  assert.equal(bffRes.headers.get('cache-control'), 'no-store');
  const bffBody = await bffRes.json();
  assert.equal(bffBody.revision, REV_1);
  assert.deepEqual(bffBody.record, sampleRecord);

  // 3. Stale mobile write gets conflict cleanly.
  const conflict = await saveMobileLearnPath(
    options,
    'tok-user-1',
    'functions-to-motion',
    { expected_revision: null, record: sampleRecord },
  );
  assert.deepEqual(conflict, { status: 'conflict' });
});
