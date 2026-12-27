import { readBoundedBody } from '@polymatik/domain-types/bounded-body';
import {
  isShelfListSnapshot,
  isShelfSummary,
  shelfContentId,
  shelfCreateInput,
  shelfId,
  shelfItemAddInput,
  shelfItemRemoveInput,
  type ShelfCreateInput,
  type ShelfItemAddInput,
  type ShelfItemRemoveInput,
  type ShelfListSnapshot,
  type ShelfSummary,
} from '@polymatik/domain-types/shelves';

type Options = {
  accountId: string;
  signal?: AbortSignal;
  fetch?: typeof fetch;
};

export class AccountShelvesError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super('Account shelves request failed.');
    this.status = status;
    this.code = code;
  }
}

async function sendShelf<T>(
  path: string,
  method: 'GET' | 'POST' | 'DELETE',
  body: unknown,
  validate: (value: unknown) => value is T,
  options: Options,
): Promise<T> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(options.accountId)) {
    throw new AccountShelvesError(422, 'INVALID_ACCOUNT');
  }
  const signal = AbortSignal.any([
    ...(options.signal ? [options.signal] : []),
    AbortSignal.timeout(10000),
  ]);
  signal.throwIfAborted();
  const response = await (options.fetch ?? fetch)(path, {
    method,
    credentials: 'same-origin',
    redirect: 'manual',
    signal,
    headers: {
      accept: 'application/json',
      'x-polymatik-account': options.accountId,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (
    response.type === 'opaqueredirect' ||
    (response.status >= 300 && response.status < 400) ||
    !response.body
  ) {
    throw new AccountShelvesError(502, 'INVALID_RESPONSE');
  }
  const value: unknown = JSON.parse(
    new TextDecoder().decode(
      await readBoundedBody(response.body, 65536, signal),
    ),
  );
  signal.throwIfAborted();
  if (!response.ok) {
    const code =
      value &&
      typeof value === 'object' &&
      typeof Reflect.get(value, 'code') === 'string'
        ? String(Reflect.get(value, 'code'))
        : 'SHELVES_UNAVAILABLE';
    throw new AccountShelvesError(
      response.status,
      [
        'SHELF_CONFLICT',
        'SHELF_LIMIT',
        'ACCOUNT_CHANGED',
        'UNAUTHORIZED',
        'NOT_FOUND',
      ].includes(code)
        ? code
        : 'SHELVES_UNAVAILABLE',
    );
  }
  if (!validate(value)) {
    throw new AccountShelvesError(502, 'INVALID_RESPONSE');
  }
  return value;
}

export function loadAccountShelves(
  options: Options,
): Promise<ShelfListSnapshot> {
  return sendShelf(
    '/api/account/v2/shelves',
    'GET',
    undefined,
    isShelfListSnapshot,
    options,
  );
}

export function createAccountShelf(
  input: ShelfCreateInput,
  options: Options,
): Promise<ShelfSummary> {
  return sendShelf(
    '/api/account/v2/shelves',
    'POST',
    shelfCreateInput(input),
    isShelfSummary,
    options,
  );
}

export function addAccountShelfItem(
  id: string,
  input: ShelfItemAddInput,
  options: Options,
): Promise<ShelfSummary> {
  if (!shelfId(id)) throw new AccountShelvesError(422, 'INVALID_SHELF');
  return sendShelf(
    `/api/account/v2/shelves/${id}/items`,
    'POST',
    shelfItemAddInput(input),
    isShelfSummary,
    options,
  );
}

export function removeAccountShelfItem(
  id: string,
  contentId: string,
  input: ShelfItemRemoveInput,
  options: Options,
): Promise<ShelfSummary> {
  if (!shelfId(id) || !shelfContentId(contentId)) {
    throw new AccountShelvesError(422, 'INVALID_SHELF_ITEM');
  }
  return sendShelf(
    `/api/account/v2/shelves/${id}/items/${encodeURIComponent(contentId)}`,
    'DELETE',
    shelfItemRemoveInput(input),
    isShelfSummary,
    options,
  );
}
