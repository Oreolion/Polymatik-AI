import { createApiClient, type ApiClientOptions } from '@polymatik/api-client';
import {
  shelfContentId,
  shelfCreateInput,
  shelfDeleteInput,
  shelfId,
  shelfItemAddInput,
  shelfItemRemoveInput,
  shelfRenameInput,
  type ShelfCreateInput,
  type ShelfDeleteInput,
  type ShelfDeleteResult,
  type ShelfItemAddInput,
  type ShelfItemRemoveInput,
  type ShelfListSnapshot,
  type ShelfRenameInput,
  type ShelfSummary,
} from '@polymatik/domain-types/shelves';

const OPAQUE_TOKEN_RE = /^[A-Za-z0-9._~%+/=-]{1,4096}$/;

const isValidToken = (value: unknown): value is string =>
  typeof value === 'string' && OPAQUE_TOKEN_RE.test(value);

function isUnauthorizedError(code: string): boolean {
  return code === 'unauthorized' || code === 'forbidden';
}

export type MobileShelvesResult<T> =
  | { status: 'ready'; data: T }
  | { status: 'invalid' }
  | { status: 'conflict' }
  | { status: 'limit' }
  | { status: 'not-found' }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

async function runShelfCall<T>(
  options: ApiClientOptions,
  token: string,
  call: (
    client: ReturnType<typeof createApiClient>,
  ) => Promise<
    | { data: T; error?: never }
    | { data?: never; error: { error: { code: string } } }
  >,
  signal?: AbortSignal,
): Promise<MobileShelvesResult<T>> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const client = createApiClient(options);
    const result = await call(client);
    if (result.error) {
      const code = result.error.error.code;
      if (isUnauthorizedError(code)) return { status: 'unauthenticated' };
      if (code === 'shelf_conflict') return { status: 'conflict' };
      if (code === 'shelf_limit') return { status: 'limit' };
      if (code === 'not_found') return { status: 'not-found' };
      if (code === 'validation_error') return { status: 'invalid' };
      return { status: 'unavailable' };
    }
    return { status: 'ready', data: result.data };
  } catch {
    if (signal?.aborted) return { status: 'aborted' };
    return { status: 'unavailable' };
  }
}

export function loadMobileShelves(
  options: ApiClientOptions,
  token: string,
  signal?: AbortSignal,
): Promise<MobileShelvesResult<ShelfListSnapshot>> {
  return runShelfCall(
    options,
    token,
    (client) => client.shelvesList(token, signal),
    signal,
  );
}

export function createMobileShelf(
  options: ApiClientOptions,
  token: string,
  input: ShelfCreateInput,
  signal?: AbortSignal,
): Promise<MobileShelvesResult<ShelfSummary>> {
  let validated: ShelfCreateInput;
  try {
    validated = shelfCreateInput(input);
  } catch {
    return Promise.resolve({ status: 'invalid' });
  }
  return runShelfCall(
    options,
    token,
    (client) => client.createShelf(validated, token, signal),
    signal,
  );
}

export function renameMobileShelf(
  options: ApiClientOptions,
  token: string,
  id: string,
  input: ShelfRenameInput,
  signal?: AbortSignal,
): Promise<MobileShelvesResult<ShelfSummary>> {
  let validated: ShelfRenameInput;
  try {
    if (!shelfId(id)) return Promise.resolve({ status: 'invalid' });
    validated = shelfRenameInput(input);
  } catch {
    return Promise.resolve({ status: 'invalid' });
  }
  return runShelfCall(
    options,
    token,
    (client) => client.renameShelf(id, validated, token, signal),
    signal,
  );
}

export function deleteMobileShelf(
  options: ApiClientOptions,
  token: string,
  id: string,
  input: ShelfDeleteInput,
  signal?: AbortSignal,
): Promise<MobileShelvesResult<ShelfDeleteResult>> {
  let validated: ShelfDeleteInput;
  try {
    if (!shelfId(id)) return Promise.resolve({ status: 'invalid' });
    validated = shelfDeleteInput(input);
  } catch {
    return Promise.resolve({ status: 'invalid' });
  }
  return runShelfCall(
    options,
    token,
    (client) => client.deleteShelf(id, validated, token, signal),
    signal,
  );
}

export function addMobileShelfItem(
  options: ApiClientOptions,
  token: string,
  id: string,
  input: ShelfItemAddInput,
  signal?: AbortSignal,
): Promise<MobileShelvesResult<ShelfSummary>> {
  let validated: ShelfItemAddInput;
  try {
    if (!shelfId(id)) return Promise.resolve({ status: 'invalid' });
    validated = shelfItemAddInput(input);
  } catch {
    return Promise.resolve({ status: 'invalid' });
  }
  return runShelfCall(
    options,
    token,
    (client) => client.addShelfItem(id, validated, token, signal),
    signal,
  );
}

export function removeMobileShelfItem(
  options: ApiClientOptions,
  token: string,
  id: string,
  contentId: string,
  input: ShelfItemRemoveInput,
  signal?: AbortSignal,
): Promise<MobileShelvesResult<ShelfSummary>> {
  let validated: ShelfItemRemoveInput;
  try {
    if (!shelfId(id) || !shelfContentId(contentId)) {
      return Promise.resolve({ status: 'invalid' });
    }
    validated = shelfItemRemoveInput(input);
  } catch {
    return Promise.resolve({ status: 'invalid' });
  }
  return runShelfCall(
    options,
    token,
    (client) => client.removeShelfItem(id, contentId, validated, token, signal),
    signal,
  );
}
