import { managedSessionCookie } from '@polymatik/domain-types/managed-session-cookie';
import {
  accountDeleteBody,
  privacyTarget,
} from '@polymatik/domain-types/privacy';
import { libraryBodyError } from '@polymatik/domain-types/library-request';
import { productApiClient, type ProductApiOptions } from './product-api.ts';

const headers = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

const failure = (status: number, code = 'PRIVACY_UNAVAILABLE') =>
  Response.json(
    { code, message: 'Account privacy request could not be completed.' },
    { status, headers },
  );

export async function privacyRequest(
  request: Request,
  options: ProductApiOptions & { publicOrigin?: string },
) {
  const url = new URL(request.url);
  const target = privacyTarget(url.pathname, '/api/account/v2/privacy');
  if (target.kind === 'missing') return failure(404);
  if (url.search) return failure(422);

  const expectedMethod = target.kind === 'export' ? 'GET' : 'POST';
  if (request.method !== expectedMethod) return failure(405);

  const origin = request.headers.get('origin');
  if (
    (origin !== null && origin !== url.origin) ||
    (request.method !== 'GET' && origin !== url.origin)
  ) {
    return failure(403);
  }
  if (!options.publicOrigin || options.catalogVersion !== 'v2') {
    return failure(503);
  }
  if (options.publicOrigin !== url.origin) return failure(403);
  if (request.headers.has('authorization')) return failure(401, 'UNAUTHORIZED');
  const cookie = managedSessionCookie(request.headers);
  if (!cookie) return failure(401, 'UNAUTHORIZED');
  const expected = request.headers.get('x-polymatik-account');
  if (!expected || !/^[A-Za-z0-9_-]{1,128}$/.test(expected)) {
    return failure(422);
  }

  try {
    const client = productApiClient({
      ...options,
      fetch: (input, init) => {
        const next = new Headers(init?.headers);
        next.set('cookie', cookie);
        next.set('origin', options.publicOrigin ?? '');
        next.set('x-polymatik-account', expected);
        return (options.fetch ?? fetch)(input, { ...init, headers: next });
      },
    });
    let result;
    if (target.kind === 'export') {
      const bodyError = await libraryBodyError(request);
      if (bodyError) return failure(bodyError);
      result = await client.exportAccount(undefined, request.signal);
    } else {
      const parsed = await accountDeleteBody(request);
      if (parsed.error || !parsed.value) return failure(parsed.error ?? 422);
      result = await client.deleteAccount(
        parsed.value,
        undefined,
        request.signal,
      );
    }

    if (result.error) {
      const c = result.error.error.code;
      const status =
        c === 'unauthorized'
          ? 401
          : c === 'forbidden'
            ? 403
            : c === 'account_changed'
              ? 409
              : c === 'validation_error'
                ? 422
                : 503;
      return failure(
        status,
        ['unauthorized', 'account_changed', 'validation_error'].includes(c)
          ? c.toUpperCase()
          : 'PRIVACY_UNAVAILABLE',
      );
    }
    return Response.json(result.data, { status: 200, headers });
  } catch {
    return failure(503);
  }
}
