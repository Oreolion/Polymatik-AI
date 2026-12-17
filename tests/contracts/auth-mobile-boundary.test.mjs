import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../../apps/api/src/index.ts';
import { createManagedBearerVerifier } from '../../apps/api/src/managed-session.ts';
import {
  createMemoryTokenStore,
  loadMobileAccountSummary,
  parseMobileAuthCallbackUrl,
  resolveMobileAuthConfig,
} from '../../apps/mobile/src/auth.ts';

const authEnv = {
  NEON_AUTH_BASE_URL:
    'https://ep-test.neonauth.c-2.eu-west-2.aws.neon.tech/neondb/auth',
  AUTH_PUBLIC_ORIGIN: 'https://polymatik-web-preview.remyoreo11.workers.dev',
};

const localAuthEnv = {
  NEON_AUTH_BASE_URL:
    'https://ep-test.neonauth.c-2.eu-west-2.aws.neon.tech/neondb/auth',
  AUTH_PUBLIC_ORIGIN: 'http://127.0.0.1:5173',
};

/** @param {string} userId @param {string} [expiresAt] */
function neonSessionPayload(
  userId,
  expiresAt = new Date(Date.now() + 3600_000).toISOString(),
) {
  return {
    user: { id: userId, name: 'Learner' },
    session: { userId, expiresAt },
  };
}

test('createManagedBearerVerifier revalidates opaque tokens live, enforces revocation, and blocks cookie injection', async () => {
  const activeTokens = new Map([
    ['tok-alice-123', 'user-alice'],
    ['tok-bob-456', 'user-bob'],
  ]);
  /** @type {Array<{ url: string; cookie: string | null; origin: string | null }>} */
  const upstreamCalls = [];

  /** @type {typeof fetch} */
  const neonFetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    const cookie = headers.get('cookie');
    upstreamCalls.push({
      url: String(input),
      cookie,
      origin: headers.get('origin'),
    });
    const match = /^__Secure-neon-auth\.session_token=([^\s;]+)$/.exec(
      cookie ?? '',
    );
    const userId = match ? activeTokens.get(match[1] ?? '') : undefined;
    if (!userId) return Response.json({ session: null, user: null });
    return Response.json(neonSessionPayload(userId));
  };

  const api = createApi({
    log: () => {},
    verifyBearer: createManagedBearerVerifier(authEnv, { fetch: neonFetch }),
  });
  /** @type {typeof fetch} */
  const transport = async (input, init) => api.fetch(new Request(input, init));

  // Two concurrent users remain strictly isolated.
  const [alice, bob] = await Promise.all([
    loadMobileAccountSummary(
      { baseUrl: 'https://api.test', fetch: transport },
      'tok-alice-123',
    ),
    loadMobileAccountSummary(
      { baseUrl: 'https://api.test', fetch: transport },
      'tok-bob-456',
    ),
  ]);
  assert.deepEqual(alice, { status: 'authenticated', userId: 'user-alice' });
  assert.deepEqual(bob, { status: 'authenticated', userId: 'user-bob' });
  assert.equal(
    upstreamCalls[0]?.url,
    `${authEnv.NEON_AUTH_BASE_URL}/get-session?disableCookieCache=true`,
  );
  assert.equal(upstreamCalls[0]?.origin, authEnv.AUTH_PUBLIC_ORIGIN);

  // Revoking Alice's session takes effect immediately on the next request.
  activeTokens.delete('tok-alice-123');
  const revoked = await loadMobileAccountSummary(
    { baseUrl: 'https://api.test', fetch: transport },
    'tok-alice-123',
  );
  assert.deepEqual(revoked, { status: 'unauthenticated' });

  // Cookie injection, whitespace, control characters, and empty tokens fail BEFORE contacting Neon.
  const callsBeforeBad = upstreamCalls.length;
  const verifier = createManagedBearerVerifier(authEnv, { fetch: neonFetch });
  for (const malicious of [
    '',
    'tok-alice-123; __Secure-neon-auth.session_token=tok-bob-456',
    'tok\r\ninjected',
    'tok with spaces',
    'a'.repeat(4097),
  ]) {
    assert.equal(await verifier(malicious), null, malicious);
  }
  assert.equal(upstreamCalls.length, callsBeforeBad);
});

test('createManagedBearerVerifier uses non-secure cookie name for localhost dev and fails closed on expiry or upstream outage', async () => {
  /** @type {string | null} */
  let seenCookie = null;
  const localVerifier = createManagedBearerVerifier(localAuthEnv, {
    fetch: async (_input, init) => {
      seenCookie = new Headers(init?.headers).get('cookie');
      return Response.json(neonSessionPayload('user-local'));
    },
  });
  const principal = await localVerifier('dev-token-789');
  assert.equal(principal?.userId, 'user-local');
  assert.equal(seenCookie, 'neon-auth.session_token=dev-token-789');

  // Expired session returns null (401).
  const expiredVerifier = createManagedBearerVerifier(authEnv, {
    fetch: async () =>
      Response.json(
        neonSessionPayload(
          'user-expired',
          new Date(Date.now() - 1000).toISOString(),
        ),
      ),
  });
  assert.equal(await expiredVerifier('expired-token'), null);

  // Mismatched session.userId vs user.id fails closed (throws -> 503).
  const mismatchVerifier = createManagedBearerVerifier(authEnv, {
    fetch: async () =>
      Response.json({
        user: { id: 'user-a' },
        session: {
          userId: 'user-b',
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        },
      }),
  });
  await assert.rejects(mismatchVerifier('mismatch-token'));

  // Missing env config fails closed -> loadMobileAccountSummary reports unavailable.
  const unconfiguredApi = createApi({
    log: () => {},
    verifyBearer: createManagedBearerVerifier({}),
  });
  const unavailable = await loadMobileAccountSummary(
    {
      baseUrl: 'https://api.test',
      fetch: async (input, init) =>
        unconfiguredApi.fetch(new Request(input, init)),
    },
    'some-valid-token',
  );
  assert.deepEqual(unavailable, { status: 'unavailable' });
});

test('resolveMobileAuthConfig and parseMobileAuthCallbackUrl enforce strict scheme, state, and no-token-in-URL rules', () => {
  assert.equal(resolveMobileAuthConfig({}), null);
  assert.deepEqual(
    resolveMobileAuthConfig({
      EXPO_PUBLIC_AUTH_ORIGIN:
        'https://polymatik-web-preview.remyoreo11.workers.dev/',
    }),
    {
      authOrigin: 'https://polymatik-web-preview.remyoreo11.workers.dev',
      callbackUri: 'polymatik://auth/callback',
      allowInsecureHttp: false,
    },
  );
  assert.equal(
    resolveMobileAuthConfig({
      EXPO_PUBLIC_AUTH_ORIGIN: 'http://192.168.1.25:5173',
    }),
    null,
  );
  assert.deepEqual(
    resolveMobileAuthConfig({
      EXPO_PUBLIC_AUTH_ORIGIN: 'http://192.168.1.25:5173',
      EXPO_PUBLIC_ALLOW_INSECURE_HTTP: 'true',
    }),
    {
      authOrigin: 'http://192.168.1.25:5173',
      callbackUri: 'polymatik://auth/callback',
      allowInsecureHttp: true,
    },
  );

  // Valid PKCE exchange code + matching state.
  const state = 'state_9f8e7d6c5b4a3210';
  const parsed = parseMobileAuthCallbackUrl(
    `polymatik://auth/callback?code=pkce_code_123456&state=${state}`,
    state,
  );
  assert.deepEqual(parsed, {
    ok: true,
    code: 'pkce_code_123456',
    state,
  });

  // Reject mismatched state, raw tokens in URL, fabricated params, foreign schemes, and wrong paths.
  for (const badUrl of [
    `polymatik://auth/callback?code=pkce_code_123456&state=wrong-state`,
    `polymatik://auth/callback?state=${state}`,
    `polymatik://auth/callback?code=abc&state=${state}&token=leaked`,
    `polymatik://auth/callback?code=abc&state=${state}&session_token=leaked`,
    `polymatik://auth/callback?authenticated=true&user_id=forged`,
    `https://evil.example/auth/callback?code=abc&state=${state}`,
    `polymatik://other/path?code=abc&state=${state}`,
    `javascript:alert(1)`,
    `polymatik://auth/callback?code=${'a'.repeat(2100)}&state=${state}`,
  ]) {
    const result = parseMobileAuthCallbackUrl(badUrl, state);
    assert.equal(result.ok, false, badUrl);
  }
});

test('createMemoryTokenStore stays bounded and loadMobileAccountSummary rejects malformed tokens before network', async () => {
  const store = createMemoryTokenStore();
  assert.equal(await store.getToken(), null);
  await store.setToken('opaque-token-abc');
  assert.equal(await store.getToken(), 'opaque-token-abc');
  await store.clearToken();
  assert.equal(await store.getToken(), null);
  await assert.rejects(store.setToken('bad; token'));

  let networkCalls = 0;
  const result = await loadMobileAccountSummary(
    {
      baseUrl: 'https://api.test',
      fetch: async () => {
        networkCalls += 1;
        return Response.json({ user_id: 'should-not-run' });
      },
    },
    'bad; token',
  );
  assert.deepEqual(result, { status: 'unauthenticated' });
  assert.equal(networkCalls, 0);

  const controller = new AbortController();
  controller.abort();
  const aborted = await loadMobileAccountSummary(
    { baseUrl: 'https://api.test', fetch: async () => Response.json({}) },
    'valid-token-123',
    controller.signal,
  );
  assert.deepEqual(aborted, { status: 'aborted' });
});
