import { readBoundedBody } from '@polymatik/domain-types/bounded-body';
import {
  isMemoryDeleteResult,
  isMemoryItem,
  isMemoryListSnapshot,
  isMemorySettingsSnapshot,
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

type Options = {
  accountId: string;
  signal?: AbortSignal;
  fetch?: typeof fetch;
};

export class AccountMemoryError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super('Account memory request failed.');
    this.status = status;
    this.code = code;
  }
}

async function sendMemory<T>(
  path: string,
  method: 'GET' | 'PUT' | 'POST' | 'PATCH' | 'DELETE',
  body: unknown,
  validate: (value: unknown) => value is T,
  options: Options,
): Promise<T> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(options.accountId)) {
    throw new AccountMemoryError(422, 'INVALID_ACCOUNT');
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
    throw new AccountMemoryError(502, 'INVALID_RESPONSE');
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
        : 'MEMORY_UNAVAILABLE';
    throw new AccountMemoryError(
      response.status,
      [
        'MEMORY_CONFLICT',
        'MEMORY_LIMIT',
        'ACCOUNT_CHANGED',
        'UNAUTHORIZED',
        'NOT_FOUND',
      ].includes(code)
        ? code
        : 'MEMORY_UNAVAILABLE',
    );
  }
  if (!validate(value)) {
    throw new AccountMemoryError(502, 'INVALID_RESPONSE');
  }
  return value;
}

export function loadAccountMemory(
  options: Options,
): Promise<MemoryListSnapshot> {
  return sendMemory(
    '/api/account/v2/memory',
    'GET',
    undefined,
    isMemoryListSnapshot,
    options,
  );
}

export function updateAccountMemorySettings(
  update: MemorySettingsUpdate,
  options: Options,
): Promise<MemorySettingsSnapshot> {
  return sendMemory(
    '/api/account/v2/memory/settings',
    'PUT',
    memorySettingsInput(update),
    isMemorySettingsSnapshot,
    options,
  );
}

export function createAccountMemoryItem(
  input: MemoryCreateInput,
  options: Options,
): Promise<MemoryItem> {
  return sendMemory(
    '/api/account/v2/memory/items',
    'POST',
    memoryCreateInput(input),
    isMemoryItem,
    options,
  );
}

export function patchAccountMemoryItem(
  id: string,
  input: MemoryPatchInput,
  options: Options,
): Promise<MemoryItem> {
  if (!memoryId(id)) throw new AccountMemoryError(422, 'INVALID_MEMORY_ID');
  return sendMemory(
    `/api/account/v2/memory/items/${id}`,
    'PATCH',
    memoryPatchInput(input),
    isMemoryItem,
    options,
  );
}

export function deleteAccountMemoryItem(
  id: string,
  input: MemoryDeleteInput,
  options: Options,
): Promise<MemoryDeleteResult> {
  if (!memoryId(id)) throw new AccountMemoryError(422, 'INVALID_MEMORY_ID');
  return sendMemory(
    `/api/account/v2/memory/items/${id}`,
    'DELETE',
    memoryDeleteInput(input),
    isMemoryDeleteResult,
    options,
  );
}

export function exportMemorySnapshot(snapshot: MemoryListSnapshot): string {
  return JSON.stringify(
    {
      exported_at: new Date().toISOString(),
      memory_enabled: snapshot.memory_enabled,
      items: snapshot.items.map((item) => ({
        memory_id: item.memory_id,
        kind: item.kind,
        value: item.value,
        origin: item.origin,
        confidence: item.confidence,
        confirmed: item.confirmed,
        source_ref: item.source_ref,
        consent_scope: item.consent_scope,
        observed_at: item.observed_at,
        expires_at: item.expires_at,
      })),
    },
    null,
    2,
  );
}
