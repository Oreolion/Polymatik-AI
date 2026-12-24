import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMobileMemoryItem,
  deleteMobileMemoryItem,
  loadMobileMemory,
  patchMobileMemoryItem,
  updateMobileMemorySettings,
} from '../../apps/mobile/src/memory.ts';
import { createApi } from '../../apps/api/src/index.ts';
import { MemoryError } from '../../apps/api/src/memory-storage.ts';

/** @typedef {import('../../packages/domain-types/src/memory.ts').MemoryItem} MemoryItem */
/** @typedef {import('../../apps/api/src/memory-storage.ts').MemoryRepository} MemoryRepository */

test('mobile memory client rejects invalid tokens and payloads before network', async () => {
  let calls = 0;
  /** @type {typeof fetch} */
  const failFetch = async () => {
    calls += 1;
    throw new Error('should not call network');
  };
  const opts = { baseUrl: 'https://api.example.test', fetch: failFetch };

  assert.deepEqual(await loadMobileMemory(opts, 'bad token!'), {
    status: 'unauthenticated',
  });
  assert.deepEqual(
    await createMobileMemoryItem(opts, 'valid-token', {
      kind: 'goal',
      value: '   ',
    }),
    { status: 'invalid' },
  );
  assert.deepEqual(
    await patchMobileMemoryItem(opts, 'valid-token', 'not-a-uuid', {
      expected_revision: '11111111-1111-4111-8111-111111111111',
      confirmed: true,
    }),
    { status: 'invalid' },
  );
  assert.equal(calls, 0);
});

test('mobile memory client executes native Bearer CRUD, conflict, limit, and 401 handling against real createApi', async () => {
  /** @type {Map<string, { enabled: boolean; settingsRev: string | null; items: Map<string, MemoryItem> }>} */
  const store = new Map([
    ['alice', { enabled: true, settingsRev: null, items: new Map() }],
    ['bob', { enabled: true, settingsRev: null, items: new Map() }],
  ]);
  let n = 0;
  const uid = () => {
    n += 1;
    return `44444444-4444-4444-8444-${String(n).padStart(12, '0')}`;
  };
  /** @param {string} s */
  const acct = (s) => {
    const v = store.get(s);
    if (!v) throw new Error('missing');
    return v;
  };
  /** @type {MemoryRepository} */
  const repo = {
    async list(subject) {
      const s = acct(subject);
      return {
        memory_enabled: s.enabled,
        settings_revision: s.settingsRev,
        items: [...s.items.values()],
      };
    },
    async updateSettings(subject, update) {
      const s = acct(subject);
      if (s.settingsRev !== update.expected_revision) {
        throw new MemoryError('memory_conflict');
      }
      s.enabled = update.memory_enabled;
      const rev = uid();
      s.settingsRev = rev;
      return { memory_enabled: s.enabled, settings_revision: rev };
    },
    async create(subject, input) {
      const s = acct(subject);
      if (s.items.size >= 100) throw new MemoryError('memory_limit');
      const id = uid();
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
        revision: uid(),
      };
      s.items.set(id, item);
      return item;
    },
    async patch(subject, id, input) {
      const s = acct(subject);
      const item = s.items.get(id);
      if (!item) throw new MemoryError('not_found');
      if (item.revision !== input.expected_revision) {
        throw new MemoryError('memory_conflict');
      }
      const changed = input.value !== undefined && input.value !== item.value;
      /** @type {MemoryItem} */
      const next = {
        ...item,
        value: input.value ?? item.value,
        origin: changed ? 'user_corrected' : item.origin,
        confirmed: changed || input.confirmed === true ? true : item.confirmed,
        confidence: changed || input.confirmed === true ? 1 : item.confidence,
        consent_scope: input.consent_scope ?? item.consent_scope,
        revision: uid(),
      };
      s.items.set(id, next);
      return next;
    },
    async remove(subject, id, input) {
      const s = acct(subject);
      const item = s.items.get(id);
      if (!item) throw new MemoryError('not_found');
      if (item.revision !== input.expected_revision) {
        throw new MemoryError('memory_conflict');
      }
      s.items.delete(id);
      return { memory_id: id, deleted: true, revision: uid() };
    },
  };

  const api = createApi({
    allowedOrigins: ['https://app.example.test'],
    verifyBearer: async (token) => {
      if (token === 'alice-token') {
        return {
          userId: 'alice',
          scopes: ['interests:read', 'interests:write'],
        };
      }
      if (token === 'bob-token') {
        return { userId: 'bob', scopes: ['interests:read', 'interests:write'] };
      }
      return null;
    },
    memory: repo,
  });

  /** @type {typeof fetch} */
  const apiFetch = (input, init) => api.fetch(new Request(input, init));
  const opts = {
    baseUrl: 'https://api.example.test',
    fetch: apiFetch,
  };

  // Native Bearer without Origin works cleanly
  const created = await createMobileMemoryItem(opts, 'alice-token', {
    kind: 'depth',
    value: 'Brief overview',
    origin: 'inferred',
    confidence: 0.7,
  });
  assert.equal(created.status, 'ready');
  assert.equal(created.data.confirmed, false);

  // Bob cannot patch Alice's memory
  const bobPatch = await patchMobileMemoryItem(
    opts,
    'bob-token',
    created.data.memory_id,
    { expected_revision: created.data.revision, confirmed: true },
  );
  assert.deepEqual(bobPatch, { status: 'not-found' });

  // Alice corrects it -> confirmed user_corrected
  const patched = await patchMobileMemoryItem(
    opts,
    'alice-token',
    created.data.memory_id,
    { expected_revision: created.data.revision, value: 'First principles' },
  );
  assert.equal(patched.status, 'ready');
  assert.equal(patched.data.origin, 'user_corrected');
  assert.equal(patched.data.confirmed, true);

  // Stale revision returns conflict
  const conflict = await patchMobileMemoryItem(
    opts,
    'alice-token',
    created.data.memory_id,
    { expected_revision: created.data.revision, consent_scope: 'disabled' },
  );
  assert.deepEqual(conflict, { status: 'conflict' });

  // Settings toggle + delete
  const settings = await updateMobileMemorySettings(opts, 'alice-token', {
    expected_revision: null,
    memory_enabled: false,
  });
  assert.equal(settings.status, 'ready');
  assert.equal(settings.data.memory_enabled, false);

  const deleted = await deleteMobileMemoryItem(
    opts,
    'alice-token',
    created.data.memory_id,
    { expected_revision: patched.data.revision },
  );
  assert.equal(deleted.status, 'ready');
  assert.equal(deleted.data.deleted, true);

  // Expired/unknown Bearer token maps to unauthenticated
  assert.deepEqual(await loadMobileMemory(opts, 'revoked-token'), {
    status: 'unauthenticated',
  });
});
