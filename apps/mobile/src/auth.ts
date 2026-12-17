import { createApiClient, type ApiClientOptions } from '@polymatik/api-client';

export const MOBILE_CALLBACK_URI = 'polymatik://auth/callback';

export type MobileAuthConfig = Readonly<{
  authOrigin: string;
  callbackUri: typeof MOBILE_CALLBACK_URI;
  allowInsecureHttp: boolean;
}>;

export type MobileCallbackResult =
  | { ok: true; code: string; state: string }
  | { ok: false; reason: string };

export type MobileAccountSummaryResult =
  | { status: 'authenticated'; userId: string }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

/**
 * Hardware-backed storage boundary (e.g., expo-secure-store in M1-01m-b).
 * Never implement this with AsyncStorage or plaintext files.
 */
export type MobileTokenStore = {
  getToken: () => Promise<string | null>;
  setToken: (token: string) => Promise<void>;
  clearToken: () => Promise<void>;
};

const OPAQUE_TOKEN_RE = /^[A-Za-z0-9._~%+/=-]{1,4096}$/;
const CALLBACK_CODE_RE = /^[A-Za-z0-9._~-]{1,512}$/;
const CALLBACK_STATE_RE = /^[A-Za-z0-9._~-]{8,256}$/;
const PKCE_VERIFIER_RE = /^[A-Za-z0-9._~-]{43,128}$/;
const PKCE_CHALLENGE_RE = /^[A-Za-z0-9_-]{43,128}$/;
const USER_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export type MobileAuthExchangeResult =
  | { status: 'ready'; token: string; userId: string }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

export function buildMobileAuthStartUrl(
  config: MobileAuthConfig,
  state: string,
  codeChallenge: string,
): string {
  if (
    !CALLBACK_STATE_RE.test(state) ||
    !PKCE_CHALLENGE_RE.test(codeChallenge)
  ) {
    throw new TypeError('Invalid PKCE start parameters.');
  }
  const params = new URLSearchParams({
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
  return `${config.authOrigin}/api/auth/mobile/start?${params.toString()}`;
}

export async function computePkceChallenge(verifier: string): Promise<string> {
  if (!PKCE_VERIFIER_RE.test(verifier)) {
    throw new TypeError('Invalid PKCE verifier.');
  }
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  );
  const bytes = new Uint8Array(digest);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

export async function exchangeMobileAuthCode(
  config: MobileAuthConfig,
  code: string,
  codeVerifier: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<MobileAuthExchangeResult> {
  if (!CALLBACK_CODE_RE.test(code) || !PKCE_VERIFIER_RE.test(codeVerifier)) {
    return { status: 'unauthenticated' };
  }
  if (signal?.aborted) return { status: 'aborted' };
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 10_000);
  try {
    const response = await fetchImpl(
      `${config.authOrigin}/api/auth/mobile/exchange`,
      {
        method: 'POST',
        credentials: 'omit',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ code, code_verifier: codeVerifier }),
      },
    );
    if (signal?.aborted) return { status: 'aborted' };
    if (response.status === 401) return { status: 'unauthenticated' };
    if (!response.ok) return { status: 'unavailable' };
    const body: unknown = await response.json();
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      !('token' in body) ||
      !('user_id' in body) ||
      !isValidOpaqueBearerToken(body.token) ||
      typeof body.user_id !== 'string' ||
      !USER_ID_RE.test(body.user_id)
    ) {
      return { status: 'unavailable' };
    }
    return { status: 'ready', token: body.token, userId: body.user_id };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export async function revokeMobileSession(
  config: MobileAuthConfig,
  token: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<boolean> {
  if (!isValidOpaqueBearerToken(token)) return false;
  if (signal?.aborted) return false;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 10_000);
  try {
    const response = await fetchImpl(
      `${config.authOrigin}/api/auth/mobile/sign-out`,
      {
        method: 'POST',
        credentials: 'omit',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${token}`,
        },
      },
    );
    return response.ok || response.status === 401;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export function isValidOpaqueBearerToken(value: unknown): value is string {
  return typeof value === 'string' && OPAQUE_TOKEN_RE.test(value);
}

/**
 * Parse explicit auth origin for mobile system-browser OAuth handoff.
 * Fails closed unless explicitly configured with a safe HTTP(S) origin.
 */
export function resolveMobileAuthConfig(
  env: Record<string, string | undefined> = typeof process !== 'undefined'
    ? process.env
    : {},
): MobileAuthConfig | null {
  const raw = env.EXPO_PUBLIC_AUTH_ORIGIN?.trim();
  if (!raw) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (
    !['http:', 'https:'].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    !['', '/'].includes(parsed.pathname)
  ) {
    return null;
  }
  const allowInsecureHttp = env.EXPO_PUBLIC_ALLOW_INSECURE_HTTP === 'true';
  if (parsed.protocol === 'http:' && !allowInsecureHttp) {
    return null;
  }
  return {
    authOrigin: parsed.origin,
    callbackUri: MOBILE_CALLBACK_URI,
    allowInsecureHttp,
  };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Validate an OAuth deep-link callback returned to the mobile app.
 * Accepts ONLY a single-use PKCE/exchange code + matching state; rejects raw
 * session tokens, fabricated session parameters, foreign schemes, and extra keys.
 */
export function parseMobileAuthCallbackUrl(
  rawUrl: string,
  expectedState: string,
): MobileCallbackResult {
  if (
    typeof rawUrl !== 'string' ||
    rawUrl.length === 0 ||
    rawUrl.length > 2048 ||
    !CALLBACK_STATE_RE.test(expectedState)
  ) {
    return { ok: false, reason: 'invalid_input' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'malformed_url' };
  }
  if (
    parsed.protocol !== 'polymatik:' ||
    parsed.hostname !== 'auth' ||
    parsed.pathname !== '/callback' ||
    parsed.username ||
    parsed.password ||
    parsed.hash
  ) {
    return { ok: false, reason: 'disallowed_destination' };
  }
  const keys = [...parsed.searchParams.keys()];
  if (
    keys.length !== 2 ||
    parsed.searchParams.getAll('code').length !== 1 ||
    parsed.searchParams.getAll('state').length !== 1
  ) {
    return { ok: false, reason: 'unexpected_parameters' };
  }
  const code = parsed.searchParams.get('code') ?? '';
  const state = parsed.searchParams.get('state') ?? '';
  if (!CALLBACK_CODE_RE.test(code) || !CALLBACK_STATE_RE.test(state)) {
    return { ok: false, reason: 'invalid_parameters' };
  }
  if (!timingSafeEqual(state, expectedState)) {
    return { ok: false, reason: 'state_mismatch' };
  }
  return { ok: true, code, state };
}

/** Session-memory-only token store for tests and non-persistent preview runs. */
export function createMemoryTokenStore(): MobileTokenStore {
  let token: string | null = null;
  return {
    async getToken() {
      return token;
    },
    async setToken(value: string) {
      if (!isValidOpaqueBearerToken(value)) {
        throw new TypeError('Invalid session token.');
      }
      token = value;
    },
    async clearToken() {
      token = null;
    },
  };
}

/** Verify current mobile bearer identity against `/v1/me` without caching claims. */
export async function loadMobileAccountSummary(
  options: ApiClientOptions,
  token: string,
  signal?: AbortSignal,
): Promise<MobileAccountSummaryResult> {
  if (!isValidOpaqueBearerToken(token)) {
    return { status: 'unauthenticated' };
  }
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).me(token, signal);
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) {
      return { status: 'authenticated', userId: result.data.user_id };
    }
    if (result.error.error.code === 'unauthorized') {
      return { status: 'unauthenticated' };
    }
    return { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}
