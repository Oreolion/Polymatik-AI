import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  ACCOUNT_DELETE_CONFIRMATION,
  ACCOUNT_EXPORT_SCHEMA_VERSION,
  accountDeleteInput,
  isAccountExportArchive,
  isAccountPurgeResult,
} from '../../packages/domain-types/src/privacy.ts';
import { postgresPrivacyStorage } from '../../apps/api/src/privacy-storage.ts';
import { createApi } from '../../apps/api/src/index.ts';
import { privacyRequest } from '../../apps/web/src/privacy-api.ts';
import {
  AccountPrivacyError,
  deleteAccountData,
  exportAccountData,
} from '../../apps/web/src/account-privacy.ts';
import {
  deleteMobileAccountData,
  exportMobileAccountData,
} from '../../apps/mobile/src/privacy.ts';

/** @typedef {import('../../packages/domain-types/src/privacy.ts').AccountExportArchive} AccountExportArchive */
/** @typedef {import('../../packages/domain-types/src/privacy.ts').AccountPurgeResult} AccountPurgeResult */
/** @typedef {import('../../apps/api/src/privacy-storage.ts').PrivacyRepository} PrivacyRepository */

test('0014_account_privacy_purge.sql defines zero-arg SECURITY DEFINER purge without granting raw DELETE to polymatik_app', async () => {
  const sql = await readFile(
    'db/migrations/0014_account_privacy_purge.sql',
    'utf8',
  );
  assert.match(
    sql,
    /CREATE OR REPLACE FUNCTION polymatik\.purge_own_account\(\)/i,
  );
  assert.match(sql, /SECURITY DEFINER/i);
  assert.match(sql, /SET search_path = pg_catalog, polymatik/i);
  assert.match(sql, /current_setting\('polymatik\.auth_subject', true\)/i);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION polymatik\.purge_own_account\(\) FROM PUBLIC/i,
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION polymatik\.purge_own_account\(\) TO polymatik_app/i,
  );
  assert.doesNotMatch(sql, /GRANT\s+DELETE/i);
  assert.doesNotMatch(sql, /DROP TABLE|TRUNCATE/i);
});

test('privacy domain contract validates export archive, rejects user_id exposure, and requires exact delete phrase', () => {
  assert.throws(() => accountDeleteInput({ confirm: 'delete my account' }));
  assert.throws(() =>
    accountDeleteInput({
      confirm: ACCOUNT_DELETE_CONFIRMATION,
      user_id: 'victim',
    }),
  );
  assert.deepEqual(
    accountDeleteInput({ confirm: ACCOUNT_DELETE_CONFIRMATION }),
    { confirm: ACCOUNT_DELETE_CONFIRMATION },
  );

  /** @type {AccountExportArchive} */
  const archive = {
    schema_version: ACCOUNT_EXPORT_SCHEMA_VERSION,
    exported_at: '2026-12-26T10:00:00.000Z',
    saved_items: [{ id: 'atoms', saved_at: '2026-12-25T10:00:00.000Z' }],
    interests: { status: 'selected', subjects: ['Physics', 'Mathematics'] },
    feed_dismissals: [
      { id: 'theory', dismissed_at: '2026-12-25T11:00:00.000Z' },
    ],
    video_queue: ['math-calculus'],
    video_notes: [
      {
        id: 'math-calculus',
        note_text: 'Review derivatives intuition',
        manual_seconds: 120,
        watched: true,
        practiced: false,
        updated_at: '2026-12-25T12:00:00.000Z',
      },
    ],
    learning_paths: [],
    memory: { memory_enabled: true, items: [] },
  };
  assert.equal(isAccountExportArchive(archive), true);
  assert.equal(
    isAccountExportArchive({ ...archive, user_id: 'leaked-internal-id' }),
    false,
  );
  assert.equal(
    isAccountPurgeResult({
      deleted: true,
      purged_at: '2026-12-26T10:05:00.000Z',
      counts: {
        saved_items: 1,
        interests: 1,
        feed_batches: 0,
        feed_dismissals: 1,
        video_notes: 1,
        video_queue_items: 1,
        learning_paths: 0,
        memories: 0,
      },
    }),
    true,
  );
});

test('postgresPrivacyStorage sets transaction-local RLS subject for export and invokes zero-arg purge_own_account', async () => {
  /** @type {string[]} */
  const sqlLog = [];
  const storage = postgresPrivacyStorage(async () => ({
    async query(text) {
      sqlLog.push(text);
      if (
        text.startsWith('BEGIN') ||
        text.startsWith('SET LOCAL') ||
        text.includes("set_config('polymatik.auth_subject'") ||
        text === 'COMMIT' ||
        text === 'ROLLBACK'
      ) {
        return { rows: [] };
      }
      if (text.includes('FROM polymatik.saved_items')) {
        return {
          rows: [{ id: 'atoms', saved_at: '2026-12-25T10:00:00.000Z' }],
        };
      }
      if (text.includes('FROM polymatik.user_interests')) {
        return { rows: [{ status: 'selected', subjects: ['Physics'] }] };
      }
      if (text.includes('polymatik.purge_own_account()')) {
        return {
          rows: [
            {
              result: {
                deleted: true,
                purged_at: '2026-12-26T10:05:00.000Z',
                counts: {
                  saved_items: 1,
                  interests: 1,
                  feed_batches: 0,
                  feed_dismissals: 0,
                  video_notes: 0,
                  video_queue_items: 0,
                  learning_paths: 0,
                  memories: 0,
                },
              },
            },
          ],
        };
      }
      return { rows: [] };
    },
    async end() {},
  }));

  const exported = await storage.exportAccount('alice');
  assert.equal(exported.saved_items.length, 1);
  assert.deepEqual(exported.interests, {
    status: 'selected',
    subjects: ['Physics'],
  });
  assert.ok(sqlLog.some((s) => s === 'BEGIN READ ONLY'));
  assert.ok(
    sqlLog.some((s) => s.includes("set_config('polymatik.auth_subject'")),
  );

  const purged = await storage.purgeAccount('alice');
  assert.equal(purged.deleted, true);
  assert.equal(purged.counts.saved_items, 1);
  assert.ok(sqlLog.some((s) => s.includes('polymatik.purge_own_account()')));
});

test('API + Web BFF + Mobile privacy clients enforce auth, scopes, confirmation phrase, isolation, and clean logs', async () => {
  /** @type {Map<string, { saved: string[]; purged: boolean }>} */
  const accounts = new Map([
    ['alice', { saved: ['atoms'], purged: false }],
    ['bob', { saved: ['theory'], purged: false }],
  ]);
  /** @type {Array<{ route: string; status: number }>} */
  const logs = [];

  /** @type {PrivacyRepository} */
  const repo = {
    async exportAccount(subject) {
      const a = accounts.get(subject);
      return {
        schema_version: ACCOUNT_EXPORT_SCHEMA_VERSION,
        exported_at: '2026-12-26T10:00:00.000Z',
        saved_items: (a?.saved ?? []).map((id) => ({
          id,
          saved_at: '2026-12-25T10:00:00.000Z',
        })),
        interests: { status: 'not_started', subjects: [] },
        feed_dismissals: [],
        video_queue: [],
        video_notes: [],
        learning_paths: [],
        memory: { memory_enabled: true, items: [] },
      };
    },
    async purgeAccount(subject) {
      const a = accounts.get(subject);
      const savedCount = a?.saved.length ?? 0;
      if (a) {
        a.saved = [];
        a.purged = true;
      }
      return {
        deleted: true,
        purged_at: '2026-12-26T10:05:00.000Z',
        counts: {
          saved_items: savedCount,
          interests: 0,
          feed_batches: 0,
          feed_dismissals: 0,
          video_notes: 0,
          video_queue_items: 0,
          learning_paths: 0,
          memories: 0,
        },
      };
    },
  };

  const api = createApi({
    allowedOrigins: ['https://app.example.test'],
    verifySession: async (headers) => {
      const cookie = headers.get('cookie') ?? '';
      if (cookie.includes('alice-session')) {
        return {
          userId: 'alice',
          scopes: ['profile:read', 'library:write', 'interests:write'],
        };
      }
      if (cookie.includes('read-only-session')) {
        return { userId: 'alice', scopes: ['profile:read'] };
      }
      return null;
    },
    verifyBearer: async (token) => {
      if (token === 'bob-token') {
        return {
          userId: 'bob',
          scopes: ['profile:read', 'library:write', 'interests:write'],
        };
      }
      return null;
    },
    privacy: repo,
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
    return privacyRequest(req, {
      apiOrigin: 'https://api.example.test',
      publicOrigin: 'https://app.example.test',
      catalogVersion: 'v2',
      fetch: (apiUrl, apiInit) => api.fetch(new Request(apiUrl, apiInit)),
    });
  };

  // Unauthenticated denied with 401
  await assert.rejects(
    exportAccountData({ accountId: 'alice', fetch: bffFetch(null) }),
    (err) => err instanceof AccountPrivacyError && err.status === 401,
  );

  // Wrong confirmation rejected client-side before network
  await assert.rejects(
    deleteAccountData('wrong phrase', {
      accountId: 'alice',
      fetch: bffFetch('alice-session'),
    }),
    (err) =>
      err instanceof AccountPrivacyError &&
      err.code === 'CONFIRMATION_REQUIRED',
  );

  // Read-only scope cannot delete account (403)
  await assert.rejects(
    deleteAccountData(ACCOUNT_DELETE_CONFIRMATION, {
      accountId: 'alice',
      fetch: bffFetch('read-only-session'),
    }),
    (err) => err instanceof AccountPrivacyError && err.status === 403,
  );

  // Alice exports & deletes via Web BFF -> Bob stays completely untouched!
  const aliceExport = await exportAccountData({
    accountId: 'alice',
    fetch: bffFetch('alice-session'),
  });
  assert.deepEqual(
    aliceExport.saved_items.map((x) => x.id),
    ['atoms'],
  );

  const alicePurge = await deleteAccountData(ACCOUNT_DELETE_CONFIRMATION, {
    accountId: 'alice',
    fetch: bffFetch('alice-session'),
  });
  assert.equal(alicePurge.deleted, true);
  assert.equal(alicePurge.counts.saved_items, 1);

  // Mobile Bearer: Bob still has his saved item and can export/delete independently
  /** @type {typeof fetch} */
  const mobileFetch = (input, init) => api.fetch(new Request(input, init));
  const bobExport = await exportMobileAccountData(
    { baseUrl: 'https://api.example.test', fetch: mobileFetch },
    'bob-token',
  );
  assert.equal(bobExport.status, 'ready');
  assert.deepEqual(
    bobExport.data.saved_items.map((x) => x.id),
    ['theory'],
  );

  const bobInvalid = await deleteMobileAccountData(
    { baseUrl: 'https://api.example.test', fetch: mobileFetch },
    'bob-token',
    'nope',
  );
  assert.deepEqual(bobInvalid, { status: 'invalid' });

  const bobPurge = await deleteMobileAccountData(
    { baseUrl: 'https://api.example.test', fetch: mobileFetch },
    'bob-token',
    ACCOUNT_DELETE_CONFIRMATION,
  );
  assert.equal(bobPurge.status, 'ready');
  assert.equal(bobPurge.data.counts.saved_items, 1);

  assert.ok(logs.some((l) => l.route === '/v2/account/export'));
  assert.ok(logs.some((l) => l.route === '/v2/account/delete'));
});
