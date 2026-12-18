import { managedSessionCookie } from '@polymatik/domain-types/managed-session-cookie';
import {
  learnPathTarget,
  learnPathBody,
  type LearnPathUpdate,
} from '@polymatik/domain-types/learn-account';
import { libraryBodyError } from '@polymatik/domain-types/library-request';
import { productApiClient, type ProductApiOptions } from './product-api.ts';

const headers = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

const failure = (status: number, code = 'LEARN_UNAVAILABLE') =>
  Response.json(
    { code, message: 'Account learning path access could not be completed.' },
    { status, headers },
  );

export async function learnRequest(
  request: Request,
  options: ProductApiOptions & { publicOrigin?: string },
) {
  const url = new URL(request.url);
  const target = learnPathTarget(url.pathname, '/api/account/v2/learn');
  if (target.kind === 'missing') return failure(404);
  if (target.kind === 'invalid' || url.search) return failure(422);
  if (!['GET', 'PUT'].includes(request.method)) return failure(405);
  const origin = request.headers.get('origin');
  if (
    (origin !== null && origin !== url.origin) ||
    (request.method !== 'GET' && origin !== url.origin)
  )
    return failure(403);
  if (!options.publicOrigin || options.catalogVersion !== 'v2')
    return failure(503);
  if (options.publicOrigin !== url.origin) return failure(403);
  if (request.headers.has('authorization')) return failure(401, 'UNAUTHORIZED');
  const cookie = managedSessionCookie(request.headers);
  if (!cookie) return failure(401, 'UNAUTHORIZED');
  const expected = request.headers.get('x-polymatik-account');
  if (!expected || !/^[A-Za-z0-9_-]{1,128}$/.test(expected))
    return failure(422);
  const body =
    request.method === 'PUT'
      ? await learnPathBody(request)
      : { error: await libraryBodyError(request) };
  if (body.error) return failure(body.error);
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
    const result = await client.learnPath(
      target.id,
      'value' in body ? (body.value as LearnPathUpdate) : undefined,
      undefined,
      request.signal,
    );
    if (result.error) {
      const c = result.error.error.code;
      const status =
        c === 'unauthorized'
          ? 401
          : c === 'forbidden'
            ? 403
            : c === 'not_found'
              ? 404
              : ['learn_conflict', 'learn_limit', 'account_changed'].includes(c)
                ? 409
                : 503;
      return failure(
        status,
        [
          'unauthorized',
          'learn_conflict',
          'learn_limit',
          'account_changed',
        ].includes(c)
          ? c.toUpperCase()
          : 'LEARN_UNAVAILABLE',
      );
    }
    return Response.json(result.data, { headers });
  } catch {
    return failure(503);
  }
}
