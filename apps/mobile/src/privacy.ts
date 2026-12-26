import { createApiClient, type ApiClientOptions } from '@polymatik/api-client';
import {
  ACCOUNT_DELETE_CONFIRMATION,
  accountDeleteInput,
  type AccountDeleteInput,
  type AccountExportArchive,
  type AccountPurgeResult,
} from '@polymatik/domain-types/privacy';

const OPAQUE_TOKEN_RE = /^[A-Za-z0-9._~%+/=-]{1,4096}$/;

const isValidToken = (value: unknown): value is string =>
  typeof value === 'string' && OPAQUE_TOKEN_RE.test(value);

function isUnauthorizedError(code: string): boolean {
  return code === 'unauthorized' || code === 'forbidden';
}

export type MobilePrivacyResult<T> =
  | { status: 'ready'; data: T }
  | { status: 'invalid' }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

export async function exportMobileAccountData(
  options: ApiClientOptions,
  token: string,
  signal?: AbortSignal,
): Promise<MobilePrivacyResult<AccountExportArchive>> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const client = createApiClient(options);
    const result = await client.exportAccount(token, signal);
    if (result.error) {
      const code = result.error.error.code;
      if (isUnauthorizedError(code)) return { status: 'unauthenticated' };
      if (code === 'validation_error') return { status: 'invalid' };
      return { status: 'unavailable' };
    }
    return { status: 'ready', data: result.data };
  } catch {
    if (signal?.aborted) return { status: 'aborted' };
    return { status: 'unavailable' };
  }
}

export async function deleteMobileAccountData(
  options: ApiClientOptions,
  token: string,
  confirm: string,
  signal?: AbortSignal,
): Promise<MobilePrivacyResult<AccountPurgeResult>> {
  if (!isValidToken(token)) return { status: 'unauthenticated' };
  let payload: AccountDeleteInput;
  try {
    payload = accountDeleteInput({ confirm });
  } catch {
    return { status: 'invalid' };
  }
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const client = createApiClient(options);
    const result = await client.deleteAccount(payload, token, signal);
    if (result.error) {
      const code = result.error.error.code;
      if (isUnauthorizedError(code)) return { status: 'unauthenticated' };
      if (code === 'validation_error') return { status: 'invalid' };
      return { status: 'unavailable' };
    }
    return { status: 'ready', data: result.data };
  } catch {
    if (signal?.aborted) return { status: 'aborted' };
    return { status: 'unavailable' };
  }
}

export { ACCOUNT_DELETE_CONFIRMATION };
