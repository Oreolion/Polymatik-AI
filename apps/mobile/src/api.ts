import { createApiClient, type ApiClientOptions } from '@polymatik/api-client';
import type {
  CatalogEntry,
  CatalogPageInput,
} from '@polymatik/domain-types/catalog-v2';

export type MobileApiConfig = Readonly<{
  baseUrl: string;
  allowInsecureHttp: boolean;
}>;

export type MobileCatalogPageResult =
  | {
      status: 'ready';
      items: readonly CatalogEntry[];
      nextCursor: string | null;
    }
  | { status: 'unavailable' }
  | { status: 'aborted' };

export type MobileResourceDetailResult =
  | { status: 'ready'; resource: CatalogEntry }
  | { status: 'not-found' }
  | { status: 'unavailable' }
  | { status: 'aborted' };

const RESOURCE_ID_RE = /^[a-z][a-z0-9-]{0,47}$/;

/**
 * Parse explicit public API origin for mobile.
 * HTTPS is required by default; LAN HTTP requires explicit opt-in.
 */
export function resolveMobileApiConfig(
  env: Record<string, string | undefined> = typeof process !== 'undefined'
    ? process.env
    : {},
): MobileApiConfig | null {
  const raw = env.EXPO_PUBLIC_API_ORIGIN?.trim();
  if (!raw) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (
    !['http:', 'https:'].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    !['', '/'].includes(parsed.pathname)
  ) {
    return null;
  }
  const allowInsecureHttp = env.EXPO_PUBLIC_ALLOW_INSECURE_HTTP === 'true';
  if (parsed.protocol === 'http:' && !allowInsecureHttp) {
    return null;
  }
  return { baseUrl: parsed.origin, allowInsecureHttp };
}

// Explicit origin supports a LAN IP on a physical phone; no localhost assumption.
export const loadApiHealth = (
  options: ApiClientOptions,
  signal?: AbortSignal,
) => createApiClient(options).health(signal);

export async function loadMobileCatalogPage(
  options: ApiClientOptions,
  input: CatalogPageInput = {},
  signal?: AbortSignal,
): Promise<MobileCatalogPageResult> {
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).catalogPage(input, signal);
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) {
      return {
        status: 'ready',
        items: result.data.items,
        nextCursor: result.data.next_cursor,
      };
    }
    return { status: 'unavailable' };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}

export async function loadMobileResourceDetail(
  id: string,
  options: ApiClientOptions,
  signal?: AbortSignal,
): Promise<MobileResourceDetailResult> {
  if (!RESOURCE_ID_RE.test(id)) return { status: 'not-found' };
  if (signal?.aborted) return { status: 'aborted' };
  try {
    const result = await createApiClient(options).catalogResource(id, signal);
    if (signal?.aborted) return { status: 'aborted' };
    if (result.data) return { status: 'ready', resource: result.data };
    return {
      status:
        result.error.error.code === 'not_found' ? 'not-found' : 'unavailable',
    };
  } catch {
    return signal?.aborted ? { status: 'aborted' } : { status: 'unavailable' };
  }
}
