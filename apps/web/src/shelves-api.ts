import { managedSessionCookie } from '@polymatik/domain-types/managed-session-cookie';
import { libraryBodyError } from '@polymatik/domain-types/library-request';
import {
  shelfBody,
  shelfCreateInput,
  shelfDeleteInput,
  shelfItemAddInput,
  shelfItemRemoveInput,
  shelfRenameInput,
  shelfTarget,
} from '@polymatik/domain-types/shelves';
import { productApiClient, type ProductApiOptions } from './product-api.ts';

const headers = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

const failure = (status: number, code = 'SHELVES_UNAVAILABLE') =>
  Response.json(
    { code, message: 'Account shelves access could not be completed.' },
    { status, headers },
  );

export async function shelvesRequest(
  request: Request,
  options: ProductApiOptions & { publicOrigin?: string },
) {
  const url = new URL(request.url);
  const target = shelfTarget(url.pathname, '/api/account/v2/shelves');
  if (target.kind === 'missing') return failure(404);
  if (target.kind === 'invalid' || url.search) return failure(422);

  const allowedMethods =
    target.kind === 'list'
      ? ['GET', 'POST']
      : target.kind === 'shelf'
        ? ['PATCH', 'DELETE']
        : target.kind === 'items'
          ? ['POST']
          : ['DELETE'];
  if (!allowedMethods.includes(request.method)) return failure(405);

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
    let successStatus = 200;
    if (target.kind === 'list' && request.method === 'GET') {
      const bodyError = await libraryBodyError(request);
      if (bodyError) return failure(bodyError);
      result = await client.shelvesList(undefined, request.signal);
    } else if (target.kind === 'list' && request.method === 'POST') {
      const parsed = await shelfBody(request, shelfCreateInput);
      if (parsed.error || !parsed.value) return failure(parsed.error ?? 422);
      result = await client.createShelf(
        parsed.value,
        undefined,
        request.signal,
      );
      successStatus = 201;
    } else if (target.kind === 'shelf' && request.method === 'PATCH') {
      const parsed = await shelfBody(request, shelfRenameInput);
      if (parsed.error || !parsed.value) return failure(parsed.error ?? 422);
      result = await client.renameShelf(
        target.shelfId,
        parsed.value,
        undefined,
        request.signal,
      );
    } else if (target.kind === 'shelf' && request.method === 'DELETE') {
      const parsed = await shelfBody(request, shelfDeleteInput);
      if (parsed.error || !parsed.value) return failure(parsed.error ?? 422);
      result = await client.deleteShelf(
        target.shelfId,
        parsed.value,
        undefined,
        request.signal,
      );
    } else if (target.kind === 'items') {
      const parsed = await shelfBody(request, shelfItemAddInput);
      if (parsed.error || !parsed.value) return failure(parsed.error ?? 422);
      result = await client.addShelfItem(
        target.shelfId,
        parsed.value,
        undefined,
        request.signal,
      );
    } else if (target.kind === 'item') {
      const parsed = await shelfBody(request, shelfItemRemoveInput);
      if (parsed.error || !parsed.value) return failure(parsed.error ?? 422);
      result = await client.removeShelfItem(
        target.shelfId,
        target.contentId,
        parsed.value,
        undefined,
        request.signal,
      );
    } else {
      return failure(405);
    }

    if (result.error) {
      const c = result.error.error.code;
      const status =
        c === 'unauthorized'
          ? 401
          : c === 'forbidden'
            ? 403
            : c === 'not_found'
              ? 404
              : c === 'account_changed' ||
                  c === 'shelf_conflict' ||
                  c === 'shelf_limit'
                ? 409
                : c === 'validation_error'
                  ? 422
                  : 503;
      const code =
        c === 'unauthorized'
          ? 'UNAUTHORIZED'
          : c === 'account_changed'
            ? 'ACCOUNT_CHANGED'
            : c === 'shelf_conflict'
              ? 'SHELF_CONFLICT'
              : c === 'shelf_limit'
                ? 'SHELF_LIMIT'
                : c === 'not_found'
                  ? 'NOT_FOUND'
                  : 'SHELVES_UNAVAILABLE';
      return failure(status, code);
    }
    return Response.json(result.data, { status: successStatus, headers });
  } catch {
    return failure(503);
  }
}
