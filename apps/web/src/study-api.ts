import { managedSessionCookie } from '@polymatik/domain-types/managed-session-cookie';
import {
  studyTarget,
  studyBody,
  type NoteUpdate,
  type QueueUpdate,
} from '@polymatik/domain-types/study';
import { libraryBodyError } from '@polymatik/domain-types/library-request';
import { productApiClient, type ProductApiOptions } from './product-api.ts';
const headers = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};
const failure = (status: number, code = 'STUDY_UNAVAILABLE') =>
  Response.json(
    { code, message: 'Account study access could not be completed.' },
    { status, headers },
  );
export async function studyRequest(
  request: Request,
  options: ProductApiOptions & { publicOrigin?: string },
) {
  const url = new URL(request.url),
    target = studyTarget(url.pathname, '/api/account/v2/study');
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
      ? await studyBody(request, target.kind)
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
    const result =
      target.kind === 'queue'
        ? await client.studyQueue(
            'value' in body ? (body.value as QueueUpdate) : undefined,
            undefined,
            request.signal,
          )
        : await client.studyNote(
            target.id,
            'value' in body ? (body.value as NoteUpdate) : undefined,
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
              : ['study_conflict', 'study_limit', 'account_changed'].includes(c)
                ? 409
                : 503;
      return failure(
        status,
        [
          'unauthorized',
          'study_conflict',
          'study_limit',
          'account_changed',
        ].includes(c)
          ? c.toUpperCase()
          : 'STUDY_UNAVAILABLE',
      );
    }
    return Response.json(result.data, { headers });
  } catch {
    return failure(503);
  }
}
