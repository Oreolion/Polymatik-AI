import { createApiClient, type ApiClientOptions } from '@polymatik/api-client';
import {
  memoryCreateInput,
  memoryDeleteInput,
  memoryId,
  memoryPatchInput,
  memorySettingsInput,
  type MemoryCreateInput,
  type MemoryDeleteInput,
  type MemoryDeleteResult,
  type MemoryItem,
  type MemoryListSnapshot,
  type MemoryPatchInput,
  type MemorySettingsSnapshot,
  type MemorySettingsUpdate,
} from '@polymatik/domain-types/memory';

const OPAQUE_TOKEN_RE = /^[A-Za-z0-9._~%+/=-]{1,4096}$/;

const isValidToken = (value: unknown): value is string =>
  typeof value === 'string' && OPAQUE_TOKEN_RE.test(value);

function isUnauthorizedError(code: string): boolean {
  return code === 'unauthorized' || code === 'forbidden';
}

export type MobileMemoryResult<T> =
  | { status: 'ready'; data: T }
  | { status: 'invalid' }
  | { status: 'conflict' }
  | { status: 'limit' }
  | { status: 'not-found' }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

async function runMemoryCall<T>(
  options: ApiClientOptions,
  token: string,
  call: (
    client: ReturnType<typeof createApiClient>,
  ) => Promise<
    | { data: T; error?: never }
    | { data?: never; error: { error: { code: string } } }
  >,
  signal?: AbortSignal,
): Promise<MobileMemoryResult<T>> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const client = createApiClient(options);
    const result = await call(client);
    if (result.error) {
      const code = result.error.error.code;
      if (isUnauthorizedError(code)) return { status: 'unauthenticated' };
      if (code === 'memory_conflict') return { status: 'conflict' };
      if (code === 'memory_limit') return { status: 'limit' };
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

export function loadMobileMemory(
  options: ApiClientOptions,
  token: string,
  signal?: AbortSignal,
): Promise<MobileMemoryResult<MemoryListSnapshot>> {
  return runMemoryCall(
    options,
    token,
    (client) => client.memoryList(token, signal),
    signal,
  );
}

export function updateMobileMemorySettings(
  options: ApiClientOptions,
  token: string,
  update: MemorySettingsUpdate,
  signal?: AbortSignal,
): Promise<MobileMemoryResult<MemorySettingsSnapshot>> {
  let validated: MemorySettingsUpdate;
  try {
    validated = memorySettingsInput(update);
  } catch {
    return Promise.resolve({ status: 'invalid' });
  }
  return runMemoryCall(
    options,
    token,
    (client) => client.updateMemorySettings(validated, token, signal),
    signal,
  );
}

export function createMobileMemoryItem(
  options: ApiClientOptions,
  token: string,
  input: MemoryCreateInput,
  signal?: AbortSignal,
): Promise<MobileMemoryResult<MemoryItem>> {
  let validated: MemoryCreateInput;
  try {
    validated = memoryCreateInput(input);
  } catch {
    return Promise.resolve({ status: 'invalid' });
  }
  return runMemoryCall(
    options,
    token,
    (client) => client.createMemoryItem(validated, token, signal),
    signal,
  );
}

export function patchMobileMemoryItem(
  options: ApiClientOptions,
  token: string,
  id: string,
  input: MemoryPatchInput,
  signal?: AbortSignal,
): Promise<MobileMemoryResult<MemoryItem>> {
  let validated: MemoryPatchInput;
  try {
    if (!memoryId(id)) return Promise.resolve({ status: 'invalid' });
    validated = memoryPatchInput(input);
  } catch {
    return Promise.resolve({ status: 'invalid' });
  }
  return runMemoryCall(
    options,
    token,
    (client) => client.patchMemoryItem(id, validated, token, signal),
    signal,
  );
}

export function deleteMobileMemoryItem(
  options: ApiClientOptions,
  token: string,
  id: string,
  input: MemoryDeleteInput,
  signal?: AbortSignal,
): Promise<MobileMemoryResult<MemoryDeleteResult>> {
  let validated: MemoryDeleteInput;
  try {
    if (!memoryId(id)) return Promise.resolve({ status: 'invalid' });
    validated = memoryDeleteInput(input);
  } catch {
    return Promise.resolve({ status: 'invalid' });
  }
  return runMemoryCall(
    options,
    token,
    (client) => client.deleteMemoryItem(id, validated, token, signal),
    signal,
  );
}
