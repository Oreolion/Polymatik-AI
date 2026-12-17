import assert from 'node:assert/strict';
import test from 'node:test';
import { createApi } from '../../apps/api/src/index.ts';
import { createManagedBearerVerifier } from '../../apps/api/src/managed-session.ts';
import {
  handleMobileAuthComplete,
  handleMobileAuthExchange,
  handleMobileAuthSignOut,
  handleMobileAuthStart,
} from '../../apps/web/src/mobile-auth-handoff.ts';
import {
  buildMobileAuthStartUrl,
  computePkceChallenge,
  exchangeMobileAuthCode,
  parseMobileAuthCallbackUrl,
  revokeMobileSession,
} from '../../apps/mobile/src/auth.ts';

const env = {
  NEON_AUTH_BASE_URL:
    'https://ep-test.neonauth.c-2.eu-west-2.aws.neon.tech/neondb/auth',
  AUTH_PUBLIC_ORIGIN: 'https://polymatik-web-preview.remyoreo11.workers.dev',
  NEON_AUTH_COOKIE_SECRET: 'test-only-mobile-handoff-secret-at-least-32-chars!',
};

test('API permits non-GET private mutations from native Bearer clients only when Origin and Cookie are absent', async () => {
  const saved = new Set();
  const api = createApi({
    log: () => {},
    allowedOrigins: [env.AUTH_PUBLIC_ORIGIN],
    verifyBearer: createManagedBearerVerifier(env, {
      fetch: async (_input, init) => {
        const cookie = new Headers(init?.headers).get('cookie');
        if (cookie !== '__Secure-neon-auth.session_token=valid-mobile-tok') {
          return Response.json({ user: null, session: null });
        }
        return Response.json({
          user: { id: 'user-mobile-1' },
          session: {
            userId: 'user-mobile-1',
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          },
        });
      },
    }),
    libraryV2: {
      async page() {
        return { items: [], next_cursor: null };
      },
      async setSaved(userId, resourceId, shouldSave) {
        if (shouldSave) saved.add(`${userId}:${resourceId}`);
        else saved.delete(`${userId}:${resourceId}`);
        return { id: resourceId, saved: shouldSave };
      },
    },
  });

  // 1. Native Bearer mutation (no Origin, no Cookie) succeeds.
  const ok = await api.fetch(
    new Request('https://api.test/v2/library/atoms', {
      method: 'PUT',
      headers: { authorization: 'Bearer valid-mobile-tok' },
    }),
  );
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { id: 'atoms', saved: true });
  assert.ok(saved.has('user-mobile-1:atoms'));

  // 2. Bearer + Cookie without allowed Origin stays blocked (403 CSRF guard).
  const withCookie = await api.fetch(
    new Request('https://api.test/v2/library/atoms', {
      method: 'PUT',
      headers: {
        authorization: 'Bearer valid-mobile-tok',
        cookie: '__Secure-neon-auth.session_token=other',
      },
    }),
  );
  assert.equal(withCookie.status, 403);

  // 3. Foreign Origin even with valid Bearer stays blocked (403).
  const foreignOrigin = await api.fetch(
    new Request('https://api.test/v2/library/atoms', {
      method: 'PUT',
      headers: {
        authorization: 'Bearer valid-mobile-tok',
        origin: 'https://evil.example',
      },
    }),
  );
  assert.equal(foreignOrigin.status, 403);

  // 4. Forged Bearer without Origin/Cookie fails closed (401).
  const forged = await api.fetch(
    new Request('https://api.test/v2/library/atoms', {
      method: 'PUT',
      headers: { authorization: 'Bearer forged-tok' },
    }),
  );
  assert.equal(forged.status, 401);
});

test('stateless encrypted PKCE handoff completes end-to-end without leaking raw tokens in deep links', async () => {
  const state = 'mobile_state_9876543210';
  const verifier = 'mobile_pkce_verifier_with_high_entropy_0123456789abcdef';
  const challenge = await computePkceChallenge(verifier);
  const issuedToken = 'opaque_neon_session_token_secret_value_123456';

  const startUrl = buildMobileAuthStartUrl(
    {
      authOrigin: env.AUTH_PUBLIC_ORIGIN,
      callbackUri: 'polymatik://auth/callback',
      allowInsecureHttp: false,
    },
    state,
    challenge,
  );

  // Step 1: /api/auth/mobile/start initiates Neon social sign-in & sets signed PKCE cookie.
  const startResponse = await handleMobileAuthStart(
    new Request(startUrl, { method: 'GET' }),
    env,
    {
      fetch: async (input, init) => {
        assert.equal(String(input), `${env.NEON_AUTH_BASE_URL}/sign-in/social`);
        assert.equal(init?.method, 'POST');
        const body = JSON.parse(String(init?.body ?? '{}'));
        assert.equal(body.provider, 'google');
        assert.equal(
          body.callbackURL,
          `${env.AUTH_PUBLIC_ORIGIN}/api/auth/mobile/complete`,
        );
        return new Response(
          JSON.stringify({
            url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=test',
          }),
          {
            status: 200,
            headers: {
              'content-type': 'application/json',
              'set-cookie':
                '__Secure-neon-auth.state=oauth_state_1; Path=/; HttpOnly; Secure',
            },
          },
        );
      },
    },
  );
  assert.equal(startResponse.status, 302);
  assert.match(
    startResponse.headers.get('location') ?? '',
    /^https:\/\/accounts\.google\.com\//,
  );
  const cookies = startResponse.headers
    .getSetCookie()
    .map((entry) => entry.split(';')[0])
    .join('; ');
  assert.match(cookies, /polymatik_mobile_pkce=/);

  // Step 2: /api/auth/mobile/complete exchanges verifier with Neon and emits AES-GCM code.
  const completeResponse = await handleMobileAuthComplete(
    new Request(
      `${env.AUTH_PUBLIC_ORIGIN}/api/auth/mobile/complete?neon_auth_session_verifier=ver_abc123`,
      { method: 'GET', headers: { cookie: cookies } },
    ),
    env,
    {
      fetch: async (input) => {
        assert.equal(
          String(input),
          `${env.NEON_AUTH_BASE_URL}/get-session?disableCookieCache=true&neon_auth_session_verifier=ver_abc123`,
        );
        return new Response(
          JSON.stringify({
            user: { id: 'user-mobile-pkce' },
            session: {
              userId: 'user-mobile-pkce',
              expiresAt: new Date(Date.now() + 3600_000).toISOString(),
            },
          }),
          {
            status: 200,
            headers: {
              'content-type': 'application/json',
              'set-cookie': `__Secure-neon-auth.session_token=${issuedToken}; Path=/; HttpOnly; Secure`,
            },
          },
        );
      },
    },
  );
  assert.equal(completeResponse.status, 302);
  const deepLink = completeResponse.headers.get('location') ?? '';
  assert.ok(deepLink.startsWith('polymatik://auth/callback?'));
  // Raw session token must NEVER appear in the deep-link URL!
  assert.ok(!deepLink.includes(issuedToken));

  const parsedCallback = parseMobileAuthCallbackUrl(deepLink, state);
  assert.equal(parsedCallback.ok, true);
  if (!parsedCallback.ok) throw new Error('expected ok callback');

  // Step 3: Wrong PKCE verifier is rejected (401).
  const wrongVerifier = await handleMobileAuthExchange(
    new Request(`${env.AUTH_PUBLIC_ORIGIN}/api/auth/mobile/exchange`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        code: parsedCallback.code,
        code_verifier: 'wrong_verifier_0123456789abcdefghijklmnopqrstuvwxyz',
      }),
    }),
    env,
  );
  assert.equal(wrongVerifier.status, 401);

  // Step 4: Matching PKCE verifier redeems the opaque token via mobile helper.
  const exchanged = await exchangeMobileAuthCode(
    {
      authOrigin: env.AUTH_PUBLIC_ORIGIN,
      callbackUri: 'polymatik://auth/callback',
      allowInsecureHttp: false,
    },
    parsedCallback.code,
    verifier,
    async (input, init) =>
      handleMobileAuthExchange(new Request(input, init), env),
  );
  assert.deepEqual(exchanged, {
    status: 'ready',
    token: issuedToken,
    userId: 'user-mobile-pkce',
  });

  // Step 5: Mobile sign-out revokes the session on Neon Auth.
  let revokedCookie = '';
  const signOutOk = await revokeMobileSession(
    {
      authOrigin: env.AUTH_PUBLIC_ORIGIN,
      callbackUri: 'polymatik://auth/callback',
      allowInsecureHttp: false,
    },
    issuedToken,
    async (input, init) =>
      handleMobileAuthSignOut(new Request(input, init), env, {
        fetch: async (upstream, upstreamInit) => {
          assert.equal(String(upstream), `${env.NEON_AUTH_BASE_URL}/sign-out`);
          revokedCookie =
            new Headers(upstreamInit?.headers).get('cookie') ?? '';
          return Response.json({ success: true });
        },
      }),
  );
  assert.equal(signOutOk, true);
  assert.equal(
    revokedCookie,
    `__Secure-neon-auth.session_token=${issuedToken}`,
  );
});

test('mobile handoff endpoints reject unsafe redirects, tampered codes, missing PKCE cookie, and malformed sign-out tokens', async () => {
  const badStart = await handleMobileAuthStart(
    new Request(
      `${env.AUTH_PUBLIC_ORIGIN}/api/auth/mobile/start?state=short&code_challenge=bad&code_challenge_method=plain`,
    ),
    env,
  );
  assert.equal(badStart.status, 422);

  // Non-Google redirect target from upstream fails closed (502).
  const evilRedirect = await handleMobileAuthStart(
    new Request(
      `${env.AUTH_PUBLIC_ORIGIN}/api/auth/mobile/start?state=valid_state_12345&code_challenge=${'A'.repeat(43)}&code_challenge_method=S256`,
    ),
    env,
    {
      fetch: async () =>
        Response.json({ url: 'https://evil.example/phish' }, { status: 200 }),
    },
  );
  assert.equal(evilRedirect.status, 502);

  // Neon Auth social/init redirect target on the configured NEON_AUTH_BASE_URL origin is allowed (302).
  const neonInitRedirect = await handleMobileAuthStart(
    new Request(
      `${env.AUTH_PUBLIC_ORIGIN}/api/auth/mobile/start?state=valid_state_12345&code_challenge=${'A'.repeat(43)}&code_challenge_method=S256`,
    ),
    env,
    {
      fetch: async () =>
        Response.json(
          { url: `${env.NEON_AUTH_BASE_URL}/sign-in/social/init?token=tok_1` },
          { status: 200 },
        ),
    },
  );
  assert.equal(neonInitRedirect.status, 302);
  assert.equal(
    neonInitRedirect.headers.get('location'),
    `${env.NEON_AUTH_BASE_URL}/sign-in/social/init?token=tok_1`,
  );

  // Complete without signed PKCE cookie fails closed (400/401).
  const noCookie = await handleMobileAuthComplete(
    new Request(
      `${env.AUTH_PUBLIC_ORIGIN}/api/auth/mobile/complete?neon_auth_session_verifier=ver_123`,
    ),
    env,
  );
  assert.equal(noCookie.status, 401);

  // Tampered exchange code fails closed (401).
  const tampered = await handleMobileAuthExchange(
    new Request(`${env.AUTH_PUBLIC_ORIGIN}/api/auth/mobile/exchange`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        code: 'not-a-valid-encrypted-code',
        code_verifier: 'v'.repeat(43),
      }),
    }),
    env,
  );
  assert.equal(tampered.status, 401);

  // Malformed sign-out bearer fails BEFORE contacting Neon.
  let called = 0;
  const badSignOut = await handleMobileAuthSignOut(
    new Request(`${env.AUTH_PUBLIC_ORIGIN}/api/auth/mobile/sign-out`, {
      method: 'POST',
      headers: { authorization: 'Bearer bad; injected=1' },
    }),
    env,
    {
      fetch: async () => {
        called += 1;
        return Response.json({ success: true });
      },
    },
  );
  assert.equal(badSignOut.status, 401);
  assert.equal(called, 0);
});
