import { readBoundedBody } from '@polymatik/domain-types/bounded-body';
import {
  ACCOUNT_DELETE_CONFIRMATION,
  ACCOUNT_EXPORT_MAX_BYTES,
  accountDeleteInput,
  isAccountExportArchive,
  isAccountPurgeResult,
  type AccountExportArchive,
  type AccountPurgeResult,
} from '@polymatik/domain-types/privacy';

type Options = {
  accountId: string;
  signal?: AbortSignal;
  fetch?: typeof fetch;
};

export class AccountPrivacyError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super('Account privacy request failed.');
    this.status = status;
    this.code = code;
  }
}

async function sendPrivacy<T>(
  path: string,
  method: 'GET' | 'POST',
  body: unknown,
  validate: (value: unknown) => value is T,
  maxBytes: number,
  options: Options,
): Promise<T> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(options.accountId)) {
    throw new AccountPrivacyError(422, 'INVALID_ACCOUNT');
  }
  const signal = AbortSignal.any([
    ...(options.signal ? [options.signal] : []),
    AbortSignal.timeout(15000),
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
    throw new AccountPrivacyError(502, 'INVALID_RESPONSE');
  }
  const value: unknown = JSON.parse(
    new TextDecoder().decode(
      await readBoundedBody(response.body, maxBytes, signal),
    ),
  );
  signal.throwIfAborted();
  if (!response.ok) {
    const code =
      value &&
      typeof value === 'object' &&
      typeof Reflect.get(value, 'code') === 'string'
        ? String(Reflect.get(value, 'code'))
        : 'PRIVACY_UNAVAILABLE';
    throw new AccountPrivacyError(
      response.status,
      ['UNAUTHORIZED', 'ACCOUNT_CHANGED', 'VALIDATION_ERROR'].includes(code)
        ? code
        : 'PRIVACY_UNAVAILABLE',
    );
  }
  if (!validate(value)) {
    throw new AccountPrivacyError(502, 'INVALID_RESPONSE');
  }
  return value;
}

export function exportAccountData(
  options: Options,
): Promise<AccountExportArchive> {
  return sendPrivacy(
    '/api/account/v2/privacy/export',
    'GET',
    undefined,
    isAccountExportArchive,
    ACCOUNT_EXPORT_MAX_BYTES,
    options,
  );
}

export function deleteAccountData(
  confirm: string,
  options: Options,
): Promise<AccountPurgeResult> {
  let payload;
  try {
    payload = accountDeleteInput({ confirm });
  } catch {
    return Promise.reject(
      new AccountPrivacyError(422, 'CONFIRMATION_REQUIRED'),
    );
  }
  return sendPrivacy(
    '/api/account/v2/privacy/delete',
    'POST',
    payload,
    isAccountPurgeResult,
    8192,
    options,
  );
}

export { ACCOUNT_DELETE_CONFIRMATION };
