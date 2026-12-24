import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  isMemoryItem,
  isMemoryListSnapshot,
  memoryCreateInput,
  memoryPatchInput,
  selectAgentMemoryContext,
} from '../../packages/domain-types/src/memory.ts';
import {
  MemoryError,
  postgresMemoryStorage,
} from '../../apps/api/src/memory-storage.ts';
import { createApi } from '../../apps/api/src/index.ts';
import { memoryRequest } from '../../apps/web/src/memory-api.ts';
import {
  AccountMemoryError,
  createAccountMemoryItem,
  deleteAccountMemoryItem,
  exportMemorySnapshot,
  loadAccountMemory,
  patchAccountMemoryItem,
  updateAccountMemorySettings,
} from '../../apps/web/src/account-memory.ts';

/** @typedef {import('../../packages/domain-types/src/memory.ts').MemoryItem} MemoryItem */
/** @typedef {import('../../packages/domain-types/src/memory.ts').MemoryListSnapshot} MemoryListSnapshot */
/** @typedef {import('../../apps/api/src/memory-storage.ts').MemoryRepository} MemoryRepository */

const NOW = new Date('2026-12-24T12:00:00.000Z');
const REV_1 = '11111111-1111-4111-8111-111111111111';
const ID_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ID_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ID_C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

test('0013_account_memory.sql is additive, enforces forced RLS, 100-item cap, and tombstone-only grants', async () => {
  const sql = await readFile('db/migrations/0013_account_memory.sql', 'utf8');
  assert.match(sql, /CREATE TABLE polymatik\.user_memory_settings/i);
  assert.match(sql, /CREATE TABLE polymatik\.user_memories/i);
  assert.match(sql, /slot smallint CHECK \(slot BETWEEN 0 AND 99\)/i);
  assert.match(
    sql,
    /ALTER TABLE polymatik\.user_memory_settings FORCE ROW LEVEL SECURITY/i,
  );
  assert.match(
    sql,
    /ALTER TABLE polymatik\.user_memories FORCE ROW LEVEL SECURITY/i,
  );
  assert.match(sql, /origin = 'inferred' OR confirmed = true/i);
  assert.match(
    sql,
    /GRANT SELECT,INSERT,UPDATE ON polymatik\.user_memories TO polymatik_app/i,
  );
  assert.doesNotMatch(sql, /GRANT[^;]*DELETE/i);
  assert.doesNotMatch(sql, /DROP TABLE|ALTER TABLE polymatik\.users/i);
});

test('memory domain contract validates bounds, rejects user_id injection, and enforces confirmed precedence', () => {
  assert.throws(() =>
    memoryCreateInput({
      kind: 'goal',
      value: 'Injected owner',
      user_id: 'victim',
    }),
  );
  assert.throws(() =>
    memoryCreateInput({
      kind: 'goal',
      value: 'Bad\u0000control',
    }),
  );
  assert.throws(() =>
    memoryCreateInput({
      kind: 'goal',
      value: 'Explicit must be confidence 1',
      origin: 'user_selected',
      confidence: 0.5,
    }),
  );
  assert.throws(() => memoryPatchInput({ expected_revision: REV_1 }));

  /** @type {MemoryItem} */
  const confirmedDepth = {
    memory_id: ID_A,
    kind: 'depth',
    value: 'First-principles derivations',
    origin: 'user_corrected',
    confidence: 1,
    confirmed: true,
    source_ref: null,
    consent_scope: 'agent_context',
    observed_at: '2026-12-24T10:00:00.000Z',
    expires_at: null,
    revision: REV_1,
  };
  /** @type {MemoryItem} */
  const inferredDepth = {
    memory_id: ID_B,
    kind: 'depth',
    value: 'Short summaries only',
    origin: 'inferred',
    confidence: 0.9,
    confirmed: false,
    source_ref: 'session:1',
    consent_scope: 'agent_context',
    observed_at: '2026-12-24T11:00:00.000Z',
    expires_at: null,
    revision: REV_1,
  };
  /** @type {MemoryItem} */
  const expiredGoal = {
    memory_id: ID_C,
    kind: 'goal',
    value: 'Expired goal',
    origin: 'user_selected',
    confidence: 1,
    confirmed: true,
    source_ref: null,
    consent_scope: 'agent_context',
    observed_at: '2026-11-01T00:00:00.000Z',
    expires_at: '2026-12-01T00:00:00.000Z',
    revision: REV_1,
  };

  assert.equal(isMemoryItem(confirmedDepth), true);
  assert.equal(isMemoryItem(inferredDepth), true);

  /** @type {MemoryListSnapshot} */
  const snapshot = {
    memory_enabled: true,
    settings_revision: REV_1,
    items: [inferredDepth, expiredGoal, confirmedDepth],
  };
  assert.equal(isMemoryListSnapshot(snapshot), true);

  const selected = selectAgentMemoryContext(snapshot, { now: NOW });
  assert.deepEqual(
    selected.map((s) => s.memory_id),
    [ID_A],
    'Confirmed depth blocks unconfirmed inferred depth and expired goal is excluded',
  );

  const disabled = selectAgentMemoryContext(
    { ...snapshot, memory_enabled: false },
    { now: NOW },
  );
  assert.deepEqual(disabled, []);
});

test('postgresMemoryStorage enforces transaction-local RLS, CAS conflicts, 100-item cap, correction upgrade, and tombstones', async () => {
  /** @type {Map<string, { memory_enabled: boolean; settings_revision: string }>} */
  const settings = new Map();
  /** @type {Map<string, Record<string, unknown>>} */
  const memories = new Map();
  let seq = 0;
  const nextUuid = () => {
    seq += 1;
    const hex = String(seq).padStart(12, '0');
    return `00000000-0000-4000-8000-${hex}`;
  };

  /** @type {string[]} */
  const observedSql = [];

  const storage = postgresMemoryStorage(async () => {
    /** @type {string} */
    let activeSubject = '';
    return {
      async query(text, params = []) {
        observedSql.push(text);
        if (
          text.startsWith('BEGIN') ||
          text.startsWith('SET LOCAL') ||
          text === 'COMMIT' ||
          text === 'ROLLBACK'
        ) {
          return { rows: [] };
        }
        if (text.includes("set_config('polymatik.auth_subject'")) {
          activeSubject = String(params[0]);
          return { rows: [] };
        }
        if (
          text.includes('pg_advisory_xact_lock') ||
          text.startsWith('INSERT INTO polymatik.users')
        ) {
          return { rows: [] };
        }
        if (text.startsWith('SELECT id FROM polymatik.users')) {
          return { rows: [{ id: `u-${activeSubject}` }] };
        }
        if (text.includes('FROM polymatik.user_memory_settings')) {
          const row = settings.get(activeSubject);
          return { rows: row ? [row] : [] };
        }
        if (text.startsWith('INSERT INTO polymatik.user_memory_settings')) {
          settings.set(activeSubject, {
            memory_enabled: Boolean(params[1]),
            settings_revision: nextUuid(),
          });
          return { rows: [] };
        }
        if (text.startsWith('UPDATE polymatik.user_memory_settings')) {
          settings.set(activeSubject, {
            memory_enabled: Boolean(params[1]),
            settings_revision: nextUuid(),
          });
          return { rows: [] };
        }
        if (text.includes('generate_series(0,99)')) {
          const used = new Set(
            [...memories.values()]
              .filter((m) => m.owner === activeSubject && m.slot !== null)
              .map((m) => m.slot),
          );
          for (let s = 0; s < 100; s += 1) {
            if (!used.has(s)) return { rows: [{ slot: s }] };
          }
          return { rows: [] };
        }
        if (text.startsWith('INSERT INTO polymatik.user_memories')) {
          const id = nextUuid();
          memories.set(id, {
            memory_id: id,
            owner: activeSubject,
            slot: params[1],
            kind: params[2],
            value: params[3],
            origin: params[4],
            confidence: params[5],
            confirmed: params[6],
            source_ref: params[7],
            consent_scope: params[8],
            observed_at: '2026-12-24T12:00:00.000Z',
            expires_at: params[9],
            revision: nextUuid(),
            deleted_at: null,
          });
          return { rows: [{ memory_id: id }] };
        }
        if (
          text.includes('AND m.memory_id = $2::uuid') &&
          text.startsWith('SELECT')
        ) {
          const item = memories.get(String(params[1]));
          return {
            rows: item && item.owner === activeSubject ? [item] : [],
          };
        }
        if (
          text.includes('AND m.deleted_at IS NULL') &&
          text.startsWith('SELECT')
        ) {
          return {
            rows: [...memories.values()].filter(
              (m) => m.owner === activeSubject && m.deleted_at === null,
            ),
          };
        }
        if (text.includes('SET value = $3')) {
          const item = memories.get(String(params[1]));
          if (!item) return { rows: [] };
          item.value = params[2];
          item.origin = params[3];
          item.confidence = params[4];
          item.confirmed = params[5];
          item.consent_scope = params[6];
          item.revision = nextUuid();
          return { rows: [] };
        }
        if (text.includes('SET slot = NULL')) {
          const item = memories.get(String(params[1]));
          if (!item) return { rows: [] };
          item.slot = null;
          item.consent_scope = 'disabled';
          item.deleted_at = '2026-12-24T12:05:00.000Z';
          item.revision = nextUuid();
          return {
            rows: [{ memory_id: item.memory_id, revision: item.revision }],
          };
        }
        throw new Error(`Unexpected SQL: ${text}`);
      },
      async end() {},
    };
  });

  const initial = await storage.list('alice');
  assert.deepEqual(initial, {
    memory_enabled: true,
    settings_revision: null,
    items: [],
  });

  const toggled = await storage.updateSettings('alice', {
    expected_revision: null,
    memory_enabled: false,
  });
  assert.equal(toggled.memory_enabled, false);
  await assert.rejects(
    storage.updateSettings('alice', {
      expected_revision: null,
      memory_enabled: true,
    }),
    (err) => err instanceof MemoryError && err.code === 'memory_conflict',
  );

  const inferred = await storage.create('alice', {
    kind: 'depth',
    value: 'Brief overview',
    origin: 'inferred',
    confidence: 0.7,
    source_ref: 'session:abc',
  });
  assert.equal(inferred.confirmed, false);
  assert.equal(inferred.origin, 'inferred');

  // Bob cannot patch or delete Alice's memory ID
  await assert.rejects(
    storage.patch('bob', inferred.memory_id, {
      expected_revision: inferred.revision,
      confirmed: true,
    }),
    (err) => err instanceof MemoryError && err.code === 'not_found',
  );
  await assert.rejects(
    storage.remove('bob', inferred.memory_id, {
      expected_revision: inferred.revision,
    }),
    (err) => err instanceof MemoryError && err.code === 'not_found',
  );

  // Alice corrects inferred item -> becomes user_corrected, confirmed=true, confidence=1
  const corrected = await storage.patch('alice', inferred.memory_id, {
    expected_revision: inferred.revision,
    value: 'Detailed mathematical derivations',
  });
  assert.equal(corrected.origin, 'user_corrected');
  assert.equal(corrected.confirmed, true);
  assert.equal(corrected.confidence, 1);

  // Stale revision fails with memory_conflict
  await assert.rejects(
    storage.patch('alice', inferred.memory_id, {
      expected_revision: inferred.revision,
      consent_scope: 'disabled',
    }),
    (err) => err instanceof MemoryError && err.code === 'memory_conflict',
  );

  // Tombstone delete removes item from list and blocks stale resurrection
  const deleted = await storage.remove('alice', corrected.memory_id, {
    expected_revision: corrected.revision,
  });
  assert.equal(deleted.deleted, true);
  assert.equal((await storage.list('alice')).items.length, 0);
  await assert.rejects(
    storage.patch('alice', corrected.memory_id, {
      expected_revision: corrected.revision,
      confirmed: true,
    }),
    (err) => err instanceof MemoryError && err.code === 'memory_conflict',
  );

  assert.ok(
    observedSql.some((s) => s.includes("set_config('polymatik.auth_subject'")),
    'RLS subject must be configured per transaction',
  );
});

test('API + Web BFF + browser memory client enforce auth, isolation, CAS, and route-template logging end-to-end', async () => {
  /** @type {Map<string, { enabled: boolean; settingsRev: string | null; items: Map<string, MemoryItem> }>} */
  const state = new Map([
    ['alice', { enabled: true, settingsRev: null, items: new Map() }],
    ['bob', { enabled: true, settingsRev: null, items: new Map() }],
  ]);
  /** @type {Array<{ route: string; status: number }>} */
  const logs = [];
  let revCounter = 0;
  const nextId = () => {
    revCounter += 1;
    return `33333333-3333-4333-8333-${String(revCounter).padStart(12, '0')}`;
  };

  /** @param {string} subject */
  const accountState = (subject) => {
    const s = state.get(subject);
    if (!s) throw new Error(`Unknown fixture user ${subject}`);
    return s;
  };

  /** @type {MemoryRepository} */
  const memoryRepo = {
    async list(subject) {
      const s = accountState(subject);
      return {
        memory_enabled: s.enabled,
        settings_revision: s.settingsRev,
        items: [...s.items.values()],
      };
    },
    async updateSettings(subject, update) {
      const s = accountState(subject);
      if (s.settingsRev !== update.expected_revision) {
        throw new MemoryError('memory_conflict');
      }
      s.enabled = update.memory_enabled;
      const rev = nextId();
      s.settingsRev = rev;
      return { memory_enabled: s.enabled, settings_revision: rev };
    },
    async create(subject, input) {
      const s = accountState(subject);
      const id = nextId();
      /** @type {MemoryItem} */
      const item = {
        memory_id: id,
        kind: input.kind,
        value: input.value,
        origin: input.origin ?? 'user_selected',
        confidence:
          (input.origin ?? 'user_selected') === 'user_selected'
            ? 1
            : (input.confidence ?? 0.6),
        confirmed: (input.origin ?? 'user_selected') === 'user_selected',
        source_ref: input.source_ref ?? null,
        consent_scope: input.consent_scope ?? 'agent_context',
        observed_at: '2026-12-24T12:00:00.000Z',
        expires_at: input.expires_at ?? null,
        revision: nextId(),
      };
      s.items.set(id, item);
      return item;
    },
    async patch(subject, id, input) {
      const s = accountState(subject);
      const item = s.items.get(id);
      if (!item) throw new MemoryError('not_found');
      if (item.revision !== input.expected_revision) {
        throw new MemoryError('memory_conflict');
      }
      const valueChanged =
        input.value !== undefined && input.value !== item.value;
      /** @type {MemoryItem} */
      const updated = {
        ...item,
        value: input.value ?? item.value,
        origin: valueChanged ? 'user_corrected' : item.origin,
        confirmed:
          valueChanged || input.confirmed === true ? true : item.confirmed,
        confidence:
          valueChanged || input.confirmed === true ? 1 : item.confidence,
        consent_scope: input.consent_scope ?? item.consent_scope,
        revision: nextId(),
      };
      s.items.set(id, updated);
      return updated;
    },
    async remove(subject, id, input) {
      const s = accountState(subject);
      const item = s.items.get(id);
      if (!item) throw new MemoryError('not_found');
      if (item.revision !== input.expected_revision) {
        throw new MemoryError('memory_conflict');
      }
      s.items.delete(id);
      return { memory_id: id, deleted: true, revision: nextId() };
    },
  };

  const api = createApi({
    allowedOrigins: ['https://app.example.test'],
    verifySession: async (headers) => {
      const cookie = headers.get('cookie') ?? '';
      if (cookie.includes('alice-session')) {
        return {
          userId: 'alice',
          scopes: ['interests:read', 'interests:write'],
        };
      }
      if (cookie.includes('bob-session')) {
        return { userId: 'bob', scopes: ['interests:read', 'interests:write'] };
      }
      return null;
    },
    memory: memoryRepo,
    log: (entry) => logs.push(entry),
  });

  /**
   * @param {string | null} sessionToken
   * @returns {typeof fetch}
   */
  const bffFetch = (sessionToken) => async (path, init) => {
    const req = new Request(`https://app.example.test${String(path)}`, {
      ...init,
      headers: {
        ...Object.fromEntries(new Headers(init?.headers)),
        origin: 'https://app.example.test',
        ...(sessionToken
          ? { cookie: `__Secure-neon-auth.session_token=${sessionToken}` }
          : {}),
      },
    });
    return memoryRequest(req, {
      apiOrigin: 'https://api.example.test',
      publicOrigin: 'https://app.example.test',
      catalogVersion: 'v2',
      fetch: (apiUrl, apiInit) => api.fetch(new Request(apiUrl, apiInit)),
    });
  };

  // Unauthenticated fails with 401
  await assert.rejects(
    loadAccountMemory({ accountId: 'alice', fetch: bffFetch(null) }),
    (err) => err instanceof AccountMemoryError && err.status === 401,
  );

  // Account mismatch fails with 409 ACCOUNT_CHANGED
  await assert.rejects(
    loadAccountMemory({ accountId: 'bob', fetch: bffFetch('alice-session') }),
    (err) =>
      err instanceof AccountMemoryError &&
      err.status === 409 &&
      err.code === 'ACCOUNT_CHANGED',
  );

  // Alice creates, pauses, corrects, exports, and deletes memory cleanly
  const created = await createAccountMemoryItem(
    {
      kind: 'goal',
      value: 'Master Fourier analysis intuition',
      origin: 'inferred',
      confidence: 0.75,
    },
    { accountId: 'alice', fetch: bffFetch('alice-session') },
  );
  assert.equal(created.confirmed, false);

  // Bob cannot see or touch Alice's memory
  const bobList = await loadAccountMemory({
    accountId: 'bob',
    fetch: bffFetch('bob-session'),
  });
  assert.equal(bobList.items.length, 0);
  await assert.rejects(
    patchAccountMemoryItem(
      created.memory_id,
      { expected_revision: created.revision, confirmed: true },
      { accountId: 'bob', fetch: bffFetch('bob-session') },
    ),
    (err) => err instanceof AccountMemoryError && err.status === 404,
  );

  const patched = await patchAccountMemoryItem(
    created.memory_id,
    {
      expected_revision: created.revision,
      value: 'Build Fourier intuition',
      confirmed: true,
    },
    { accountId: 'alice', fetch: bffFetch('alice-session') },
  );
  assert.equal(patched.origin, 'user_corrected');
  assert.equal(patched.confirmed, true);

  const settingsRes = await updateAccountMemorySettings(
    { expected_revision: null, memory_enabled: false },
    { accountId: 'alice', fetch: bffFetch('alice-session') },
  );
  assert.equal(settingsRes.memory_enabled, false);

  const exported = JSON.parse(
    exportMemorySnapshot(
      await loadAccountMemory({
        accountId: 'alice',
        fetch: bffFetch('alice-session'),
      }),
    ),
  );
  assert.equal(exported.memory_enabled, false);
  assert.equal(exported.items.length, 1);
  assert.equal(exported.items[0].value, 'Build Fourier intuition');

  const deleted = await deleteAccountMemoryItem(
    patched.memory_id,
    { expected_revision: patched.revision },
    { accountId: 'alice', fetch: bffFetch('alice-session') },
  );
  assert.equal(deleted.deleted, true);

  // Logs use only route templates, never memory UUIDs or values
  const logText = JSON.stringify(logs);
  assert.ok(logs.some((l) => l.route === '/v2/memory/items/{id}'));
  assert.ok(!logText.includes(created.memory_id));
  assert.ok(!logText.includes('Fourier'));
});
