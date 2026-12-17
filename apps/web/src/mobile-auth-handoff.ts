import {
  BodyLimitError,
  readBoundedBody,
} from '@polymatik/domain-types/bounded-body';
import {
  authFailure,
  managedAuthSettings,
  type ManagedAuthEnvironment,
} from './managed-auth-request.ts';

type Options = { fetch?: typeof fetch; now?: () => number };

const PKCE_COOKIE_NAME = 'polymatik_mobile_pkce';
const PKCE_TTL_MS = 5 * 60 * 1000;
const EXCHANGE_TTL_MS = 90 * 1000;
const STATE_RE = /^[A-Za-z0-9._~-]{8,256}$/;
const CHALLENGE_RE = /^[A-Za-z0-9_-]{43,128}$/;
const VERIFIER_RE = /^[A-Za-z0-9._~-]{43,128}$/;
const OPAQUE_TOKEN_RE = /^[A-Za-z0-9._~%+/=-]{1,4096}$/;
const NEON_VERIFIER_RE = /^[A-Za-z0-9._~-]{1,512}$/;
const USER_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const MOBILE_CALLBACK_URI = 'polymatik://auth/callback';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const padded = value
    .replaceAll('-', '+')
    .replaceAll('_', '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=');
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function deriveHmacKey(secret: string, purpose: string) {
  const material = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`${purpose}:${secret}`),
  );
  return crypto.subtle.importKey(
    'raw',
    material,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

async function deriveAesKey(secret: string, purpose: string) {
  const material = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`${purpose}:${secret}`),
  );
  return crypto.subtle.importKey('raw', material, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

async function signPkceCookie(
  payload: { state: string; code_challenge: string; exp: number },
  secret: string,
): Promise<string> {
  const data = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await deriveHmacKey(secret, 'polymatik-mobile-pkce-v1');
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, encoder.encode(data)),
  );
  return `${data}.${toBase64Url(sig)}`;
}

async function verifyPkceCookie(
  rawCookieHeader: string | null,
  secret: string,
  now: number,
): Promise<{ state: string; code_challenge: string; exp: number } | null> {
  if (!rawCookieHeader || rawCookieHeader.length > 16_384) return null;
  const match = rawCookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${PKCE_COOKIE_NAME}=`));
  if (!match) return null;
  const value = match.slice(PKCE_COOKIE_NAME.length + 1);
  const dot = value.indexOf('.');
  if (dot <= 0 || value.indexOf('.', dot + 1) !== -1) return null;
  const data = value.slice(0, dot);
  const sigText = value.slice(dot + 1);
  const sigBytes = fromBase64Url(sigText);
  const dataBytes = fromBase64Url(data);
  if (!sigBytes || !dataBytes) return null;
  const key = await deriveHmacKey(secret, 'polymatik-mobile-pkce-v1');
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    new Uint8Array(sigBytes),
    encoder.encode(data),
  );
  if (!valid) return null;
  try {
    const parsed: unknown = JSON.parse(decoder.decode(dataBytes));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return null;
    const record = parsed as Record<string, unknown>;
    if (
      typeof record.state !== 'string' ||
      !STATE_RE.test(record.state) ||
      typeof record.code_challenge !== 'string' ||
      !CHALLENGE_RE.test(record.code_challenge) ||
      typeof record.exp !== 'number' ||
      !Number.isFinite(record.exp) ||
      record.exp <= now
    ) {
      return null;
    }
    return {
      state: record.state,
      code_challenge: record.code_challenge,
      exp: record.exp,
    };
  } catch {
    return null;
  }
}

async function encryptExchangeCode(
  payload: {
    token: string;
    user_id: string;
    code_challenge: string;
    exp: number;
  },
  secret: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(secret, 'polymatik-mobile-exchange-v1');
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      encoder.encode(JSON.stringify(payload)),
    ),
  );
  const combined = new Uint8Array(iv.length + cipher.length);
  combined.set(iv, 0);
  combined.set(cipher, iv.length);
  return toBase64Url(combined);
}

async function decryptExchangeCode(
  code: string,
  secret: string,
  now: number,
): Promise<{
  token: string;
  user_id: string;
  code_challenge: string;
  exp: number;
} | null> {
  if (code.length < 32 || code.length > 512) return null;
  const bytes = fromBase64Url(code);
  if (!bytes || bytes.length <= 28) return null;
  const iv = bytes.slice(0, 12);
  const cipher = bytes.slice(12);
  try {
    const key = await deriveAesKey(secret, 'polymatik-mobile-exchange-v1');
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipher,
    );
    const parsed: unknown = JSON.parse(decoder.decode(new Uint8Array(plain)));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return null;
    const record = parsed as Record<string, unknown>;
    if (
      typeof record.token !== 'string' ||
      !OPAQUE_TOKEN_RE.test(record.token) ||
      typeof record.user_id !== 'string' ||
      !USER_ID_RE.test(record.user_id) ||
      typeof record.code_challenge !== 'string' ||
      !CHALLENGE_RE.test(record.code_challenge) ||
      typeof record.exp !== 'number' ||
      !Number.isFinite(record.exp) ||
      record.exp <= now
    ) {
      return null;
    }
    return {
      token: record.token,
      user_id: record.user_id,
      code_challenge: record.code_challenge,
      exp: record.exp,
    };
  } catch {
    return null;
  }
}

async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return toBase64Url(new Uint8Array(digest));
}

function extractNeonSessionToken(setCookies: readonly string[]): string | null {
  for (const cookie of setCookies) {
    const pair = cookie.split(';')[0]?.trim() ?? '';
    const match = /^(?:__Secure-)?neon-auth\.session_token=(.+)$/.exec(pair);
    const value = match?.[1];
    if (value && OPAQUE_TOKEN_RE.test(value)) return value;
  }
  return null;
}

function neonCookiesFromHeader(raw: string | null): string {
  return (raw ?? '')
    .split(';')
    .map((value) => value.trim())
    .filter((value) => /^(?:__Secure-|__Host-)?neon-auth\.[^=;]+=/.test(value))
    .join('; ');
}

function isGoogleAuthorizeUrl(raw: unknown, baseUrl: string): raw is string {
  if (typeof raw !== 'string' || raw.length > 4096) return false;
  try {
    const target = new URL(raw);
    const authBase = new URL(baseUrl);
    if (target.protocol !== 'https:' || target.username || target.password) {
      return false;
    }
    return (
      target.hostname === 'accounts.google.com' ||
      (target.origin === authBase.origin &&
        target.pathname === `${authBase.pathname}/sign-in/social/init`)
    );
  } catch {
    return false;
  }
}

/**
 * GET /api/auth/mobile/start?state=...&code_challenge=...&code_challenge_method=S256
 * Initiates Google OAuth via Neon Auth on the trusted web origin and binds PKCE
 * state in a short-lived HttpOnly cookie before redirecting to Google.
 */
export async function handleMobileAuthStart(
  request: Request,
  env: ManagedAuthEnvironment,
  options: Options = {},
): Promise<Response> {
  if (request.method !== 'GET') return authFailure(405);
  const settings = managedAuthSettings(env);
  if (!settings) return authFailure(503);
  const url = new URL(request.url);
  if (url.origin !== settings.origin) return authFailure(403);
  if (url.href.length > 4096) return authFailure(414);

  const state = url.searchParams.get('state') ?? '';
  const challenge = url.searchParams.get('code_challenge') ?? '';
  const method = url.searchParams.get('code_challenge_method') ?? '';
  if (
    !STATE_RE.test(state) ||
    !CHALLENGE_RE.test(challenge) ||
    method !== 'S256'
  ) {
    return authFailure(422);
  }

  const now = (options.now ?? Date.now)();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const upstream = await (options.fetch ?? fetch)(
      `${settings.baseUrl}/sign-in/social`,
      {
        method: 'POST',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          origin: settings.origin,
          'x-neon-auth-middleware': 'true',
        },
        body: JSON.stringify({
          provider: 'google',
          callbackURL: `${settings.origin}/api/auth/mobile/complete`,
          errorCallbackURL: `${settings.origin}/api/auth/mobile/complete?error=1`,
          disableRedirect: true,
        }),
      },
    );
    if (!upstream.ok || !upstream.body) {
      await upstream.body?.cancel();
      return authFailure(502);
    }
    const bytes = await readBoundedBody(
      upstream.body,
      16_384,
      controller.signal,
    );
    const body: unknown = JSON.parse(decoder.decode(bytes));
    const googleUrl =
      body && typeof body === 'object' && 'url' in body ? body.url : null;
    if (!isGoogleAuthorizeUrl(googleUrl, settings.baseUrl))
      return authFailure(502);

    const signed = await signPkceCookie(
      { state, code_challenge: challenge, exp: now + PKCE_TTL_MS },
      settings.secret,
    );
    const secureFlag = settings.origin.startsWith('https://') ? '; Secure' : '';
    const headers = new Headers({
      location: googleUrl,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    for (const cookie of upstream.headers.getSetCookie()) {
      headers.append('set-cookie', cookie);
    }
    headers.append(
      'set-cookie',
      `${PKCE_COOKIE_NAME}=${signed}; Path=/api/auth/mobile; HttpOnly; SameSite=Lax; Max-Age=300${secureFlag}`,
    );
    return new Response(null, { status: 302, headers });
  } catch {
    return authFailure(503);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * GET /api/auth/mobile/complete?neon_auth_session_verifier=...
 * Exchanges the Neon OAuth verifier for an opaque session token, encrypts it
 * into a 90s PKCE-bound code, and redirects to polymatik://auth/callback.
 */
export async function handleMobileAuthComplete(
  request: Request,
  env: ManagedAuthEnvironment,
  options: Options = {},
): Promise<Response> {
  if (request.method !== 'GET') return authFailure(405);
  const settings = managedAuthSettings(env);
  if (!settings) return authFailure(503);
  const url = new URL(request.url);
  if (url.origin !== settings.origin) return authFailure(403);

  const now = (options.now ?? Date.now)();
  const pkce = await verifyPkceCookie(
    request.headers.get('cookie'),
    settings.secret,
    now,
  );
  if (!pkce) return authFailure(401);

  if (url.searchParams.has('error')) return authFailure(401);
  const verifier = url.searchParams.get('neon_auth_session_verifier') ?? '';
  if (!NEON_VERIFIER_RE.test(verifier)) return authFailure(422);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const neonCookies = neonCookiesFromHeader(request.headers.get('cookie'));
    const upstreamHeaders = new Headers({
      accept: 'application/json',
      origin: settings.origin,
      'x-neon-auth-middleware': 'true',
    });
    if (neonCookies) upstreamHeaders.set('cookie', neonCookies);

    const upstream = await (options.fetch ?? fetch)(
      `${settings.baseUrl}/get-session?disableCookieCache=true&neon_auth_session_verifier=${encodeURIComponent(verifier)}`,
      {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: upstreamHeaders,
      },
    );
    if (!upstream.ok || !upstream.body) {
      await upstream.body?.cancel();
      return authFailure(401);
    }
    const bytes = await readBoundedBody(
      upstream.body,
      65_536,
      controller.signal,
    );
    const data: unknown = JSON.parse(decoder.decode(bytes));
    if (!data || typeof data !== 'object' || Array.isArray(data))
      return authFailure(401);
    const record = data as Record<string, unknown>;
    const user = record.user as Record<string, unknown> | null;
    const session = record.session as Record<string, unknown> | null;
    const userId = user && typeof user.id === 'string' ? user.id : null;
    const expiresAt =
      session && typeof session.expiresAt === 'string'
        ? Date.parse(session.expiresAt)
        : NaN;
    if (
      !userId ||
      !USER_ID_RE.test(userId) ||
      !session ||
      session.userId !== userId ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= now
    ) {
      return authFailure(401);
    }

    const token = extractNeonSessionToken(upstream.headers.getSetCookie());
    if (!token) return authFailure(401);

    const code = await encryptExchangeCode(
      {
        token,
        user_id: userId,
        code_challenge: pkce.code_challenge,
        exp: now + EXCHANGE_TTL_MS,
      },
      settings.secret,
    );
    const secureFlag = settings.origin.startsWith('https://') ? '; Secure' : '';
    const redirectTarget = `${MOBILE_CALLBACK_URI}?code=${encodeURIComponent(code)}&state=${encodeURIComponent(pkce.state)}`;
    const headers = new Headers({
      location: redirectTarget,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    headers.append(
      'set-cookie',
      `${PKCE_COOKIE_NAME}=; Path=/api/auth/mobile; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`,
    );
    return new Response(null, { status: 302, headers });
  } catch {
    return authFailure(503);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * POST /api/auth/mobile/exchange
 * Verifies the PKCE code_verifier against the encrypted code's challenge and
 * returns the opaque Neon Auth session token over TLS JSON (never in URLs).
 */
export async function handleMobileAuthExchange(
  request: Request,
  env: ManagedAuthEnvironment,
  options: Options = {},
): Promise<Response> {
  if (request.method !== 'POST') return authFailure(405);
  const settings = managedAuthSettings(env);
  if (!settings) return authFailure(503);
  const url = new URL(request.url);
  if (url.origin !== settings.origin) return authFailure(403);
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
    'application/json'
  ) {
    return authFailure(415);
  }
  if (!request.body) return authFailure(422);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const bytes = await readBoundedBody(request.body, 4096, controller.signal);
    const raw: unknown = JSON.parse(decoder.decode(bytes));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
      return authFailure(422);
    const data = raw as Record<string, unknown>;
    const keys = Object.keys(data);
    if (
      keys.length !== 2 ||
      typeof data.code !== 'string' ||
      typeof data.code_verifier !== 'string' ||
      !VERIFIER_RE.test(data.code_verifier)
    ) {
      return authFailure(422);
    }

    const now = (options.now ?? Date.now)();
    const decrypted = await decryptExchangeCode(
      data.code,
      settings.secret,
      now,
    );
    if (!decrypted) return authFailure(401);

    const computedChallenge = await sha256Base64Url(data.code_verifier);
    if (!timingSafeEqual(computedChallenge, decrypted.code_challenge)) {
      return authFailure(401);
    }

    return Response.json(
      { token: decrypted.token, user_id: decrypted.user_id },
      {
        status: 200,
        headers: {
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      },
    );
  } catch (error) {
    if (error instanceof BodyLimitError) return authFailure(413);
    if (error instanceof SyntaxError) return authFailure(422);
    return authFailure(503);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * POST /api/auth/mobile/sign-out
 * Immediately revokes the mobile opaque session token on Neon Auth.
 */
export async function handleMobileAuthSignOut(
  request: Request,
  env: ManagedAuthEnvironment,
  options: Options = {},
): Promise<Response> {
  if (request.method !== 'POST') return authFailure(405);
  const settings = managedAuthSettings(env);
  if (!settings) return authFailure(503);
  const url = new URL(request.url);
  if (url.origin !== settings.origin) return authFailure(403);

  const authHeader = request.headers.get('authorization') ?? '';
  const match = /^Bearer ([^\s]{1,4096})$/i.exec(authHeader);
  const token = match?.[1];
  if (!token || !OPAQUE_TOKEN_RE.test(token)) return authFailure(401);

  const prefix = settings.origin.startsWith('https://') ? '__Secure-' : '';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const upstream = await (options.fetch ?? fetch)(
      `${settings.baseUrl}/sign-out`,
      {
        method: 'POST',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          cookie: `${prefix}neon-auth.session_token=${token}`,
          origin: settings.origin,
          'x-neon-auth-middleware': 'true',
        },
        body: '{}',
      },
    );
    await upstream.body?.cancel();
    if (!upstream.ok && upstream.status !== 401) return authFailure(502);
    return Response.json(
      { signed_out: true },
      {
        status: 200,
        headers: {
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      },
    );
  } catch {
    return authFailure(503);
  } finally {
    clearTimeout(timer);
  }
}
