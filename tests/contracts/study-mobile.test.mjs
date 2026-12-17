import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../../apps/api/src/index.ts';
import { createManagedBearerVerifier } from '../../apps/api/src/managed-session.ts';
import { StudyError } from '../../apps/api/src/study.ts';
import {
  formatStudyTimestamp,
  loadMobileStudyNote,
  loadMobileStudyQueue,
  moveQueueId,
  parseStudyTimestamp,
  saveMobileStudyNote,
  saveMobileStudyQueue,
  toggleQueueId,
} from '../../apps/mobile/src/study.ts';

/** @typedef {import('../../packages/domain-types/src/study.ts').StudySnapshot} StudySnapshot */
/** @typedef {import('../../packages/domain-types/src/study.ts').QueueSnapshot} QueueSnapshot */

const authEnv = {
  NEON_AUTH_BASE_URL:
    'https://ep-test.neonauth.c-2.eu-west-2.aws.neon.tech/neondb/auth',
  AUTH_PUBLIC_ORIGIN: 'https://polymatik-web-preview.remyoreo11.workers.dev',
};

const REV_1 = '11111111-1111-4111-8111-111111111111';
const REV_2 = '22222222-2222-4222-8222-222222222222';
const REV_3 = '33333333-3333-4333-8333-333333333333';
const REV_4 = '44444444-4444-4444-8444-444444444444';

function createStudyTestApi(options = { simulateLimit: false }) {
  const activeTokens = new Map([['tok-user-1', 'user-1']]);
  /** @type {Map<string, StudySnapshot>} */
  const notes = new Map();
  /** @type {QueueSnapshot} */
  let queue = { revision: null, ids: [] };
  let revCounter = 0;
  const nextRev = () => {
    revCounter += 1;
    return [REV_1, REV_2, REV_3, REV_4][revCounter - 1] ?? REV_4;
  };

  const api = createApi({
    log: () => {},
    allowedOrigins: [authEnv.AUTH_PUBLIC_ORIGIN],
    verifyBearer: createManagedBearerVerifier(authEnv, {
      fetch: async (_input, init) => {
        const cookie = new Headers(init?.headers).get('cookie') ?? '';
        const match = /^__Secure-neon-auth\.session_token=([^\s;]+)$/.exec(
          cookie,
        );
        const uid = match ? activeTokens.get(match[1] ?? '') : undefined;
        if (!uid) return Response.json({ user: null, session: null });
        return Response.json({
          user: { id: uid },
          session: {
            userId: uid,
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          },
        });
      },
    }),
    study: {
      async note(_userId, id, update) {
        const current = notes.get(id) ?? { revision: null, note: null };
        if (!update) return current;
        if (current.revision !== update.expected_revision) {
          throw new StudyError('study_conflict');
        }
        if (id === 'non-video') {
          throw new StudyError('not_found');
        }
        if (options.simulateLimit && update.note !== null) {
          throw new StudyError('study_limit');
        }
        if (current.revision === null && update.note === null) {
          return current;
        }
        const saved = { revision: nextRev(), note: update.note };
        notes.set(id, saved);
        return saved;
      },
      async queue(_userId, update) {
        if (!update) return queue;
        if (queue.revision !== update.expected_revision) {
          throw new StudyError('study_conflict');
        }
        queue = { revision: nextRev(), ids: [...update.ids] };
        return queue;
      },
    },
  });

  return {
    activeTokens,
    notes,
    /** @type {typeof fetch} */
    transport: async (input, init) => api.fetch(new Request(input, init)),
  };
}

test('study timestamp parser/formatter and queue list helpers enforce strict bounds', () => {
  assert.equal(parseStudyTimestamp(''), null);
  assert.equal(parseStudyTimestamp('   '), null);
  assert.equal(parseStudyTimestamp('90'), 90);
  assert.equal(parseStudyTimestamp('05:30'), 330);
  assert.equal(parseStudyTimestamp('1:02:03'), 3723);
  assert.equal(parseStudyTimestamp('24:00:00'), 86400);
  assert.equal(parseStudyTimestamp('24:00:01'), 'invalid');
  assert.equal(parseStudyTimestamp('05:60'), 'invalid');
  assert.equal(parseStudyTimestamp('-10'), 'invalid');
  assert.equal(parseStudyTimestamp('abc'), 'invalid');

  assert.equal(formatStudyTimestamp(null), '');
  assert.equal(formatStudyTimestamp(0), '0:00');
  assert.equal(formatStudyTimestamp(330), '5:30');
  assert.equal(formatStudyTimestamp(3723), '1:02:03');

  assert.deepEqual(toggleQueueId(['v-1'], 'v-2'), ['v-1', 'v-2']);
  assert.deepEqual(toggleQueueId(['v-1', 'v-2'], 'v-1'), ['v-2']);
  const full = Array.from({ length: 20 }, (_, index) => `v-${index + 1}`);
  assert.equal(toggleQueueId(full, 'v-21'), null);

  assert.deepEqual(moveQueueId(['v-1', 'v-2', 'v-3'], 'v-2', 'up'), [
    'v-2',
    'v-1',
    'v-3',
  ]);
  assert.deepEqual(moveQueueId(['v-1', 'v-2', 'v-3'], 'v-2', 'down'), [
    'v-1',
    'v-3',
    'v-2',
  ]);
  assert.deepEqual(moveQueueId(['v-1', 'v-2'], 'v-1', 'up'), ['v-1', 'v-2']);
});

test('mobile study note loads, saves with optimistic revision, detects conflict/limit, and deletes via tombstone', async () => {
  const { transport, activeTokens } = createStudyTestApi();
  const options = { baseUrl: 'https://api.test', fetch: transport };

  const initial = await loadMobileStudyNote(options, 'tok-user-1', 'm-calc');
  assert.deepEqual(initial, {
    status: 'ready',
    snapshot: { revision: null, note: null },
  });

  const created = await saveMobileStudyNote(options, 'tok-user-1', 'm-calc', {
    expected_revision: null,
    note: {
      text: 'Area under rate curve equals total change.',
      seconds: 330,
      watched: true,
      practiced: false,
    },
  });
  assert.equal(created.status, 'ready');
  assert.equal(created.snapshot.revision, REV_1);
  assert.equal(created.snapshot.note?.seconds, 330);

  // Stale expected_revision returns conflict cleanly.
  const conflict = await saveMobileStudyNote(options, 'tok-user-1', 'm-calc', {
    expected_revision: null,
    note: {
      text: 'Stale write',
      seconds: null,
      watched: false,
      practiced: false,
    },
  });
  assert.deepEqual(conflict, { status: 'conflict' });

  // Tombstone deletion succeeds with matching revision.
  const deleted = await saveMobileStudyNote(options, 'tok-user-1', 'm-calc', {
    expected_revision: REV_1,
    note: null,
  });
  assert.equal(deleted.status, 'ready');
  assert.equal(deleted.snapshot.note, null);
  assert.equal(deleted.snapshot.revision, REV_2);

  // Limit error surfaces distinct status.
  const limitedApi = createStudyTestApi({ simulateLimit: true });
  const limited = await saveMobileStudyNote(
    { baseUrl: 'https://api.test', fetch: limitedApi.transport },
    'tok-user-1',
    'm-calc',
    {
      expected_revision: null,
      note: { text: 'note', seconds: null, watched: false, practiced: false },
    },
  );
  assert.deepEqual(limited, { status: 'limit' });

  // Revoked token fails closed.
  activeTokens.delete('tok-user-1');
  assert.deepEqual(await loadMobileStudyNote(options, 'tok-user-1', 'm-calc'), {
    status: 'unauthenticated',
  });
});

test('mobile Watch later queue loads, saves with revision, handles conflict, and rejects invalid payloads before network', async () => {
  const { transport } = createStudyTestApi();
  let calls = 0;
  const options = {
    baseUrl: 'https://api.test',
    /** @type {typeof fetch} */
    fetch: async (input, init) => {
      calls += 1;
      return transport(input, init);
    },
  };

  // Duplicate IDs fail locally before network.
  assert.deepEqual(
    await saveMobileStudyQueue(options, 'tok-user-1', {
      expected_revision: null,
      ids: ['m-calc', 'm-calc'],
    }),
    { status: 'invalid' },
  );
  assert.equal(calls, 0);

  const empty = await loadMobileStudyQueue(options, 'tok-user-1');
  assert.deepEqual(empty, {
    status: 'ready',
    snapshot: { revision: null, ids: [] },
  });

  const saved = await saveMobileStudyQueue(options, 'tok-user-1', {
    expected_revision: null,
    ids: ['m-calc'],
  });
  assert.equal(saved.status, 'ready');
  assert.deepEqual(saved.snapshot.ids, ['m-calc']);

  const conflict = await saveMobileStudyQueue(options, 'tok-user-1', {
    expected_revision: null,
    ids: [],
  });
  assert.deepEqual(conflict, { status: 'conflict' });
});
