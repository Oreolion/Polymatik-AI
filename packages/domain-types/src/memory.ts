import {
  BodyLimitError,
  readBoundedBody,
} from '@polymatik/domain-types/bounded-body';

export const memoryKinds = [
  'interest',
  'thinker',
  'work',
  'goal',
  'depth',
  'format',
  'inferred_preference',
  'semantic',
] as const;

export type MemoryKind = (typeof memoryKinds)[number];

export const memoryOrigins = [
  'user_selected',
  'user_corrected',
  'inferred',
] as const;

export type MemoryOrigin = (typeof memoryOrigins)[number];

export const memoryConsentScopes = [
  'profile',
  'agent_context',
  'disabled',
] as const;

export type MemoryConsentScope = (typeof memoryConsentScopes)[number];

/** Private user memory record returned to verified owner; never includes user_id. */
export type MemoryItem = {
  memory_id: string;
  kind: MemoryKind;
  value: string;
  origin: MemoryOrigin;
  confidence: number;
  confirmed: boolean;
  source_ref: string | null;
  consent_scope: MemoryConsentScope;
  observed_at: string;
  expires_at: string | null;
  revision: string;
};

export type MemoryListSnapshot = {
  memory_enabled: boolean;
  settings_revision: string | null;
  items: MemoryItem[];
};

export type MemoryCreateInput = {
  kind: MemoryKind;
  value: string;
  origin?: 'user_selected' | 'inferred';
  confidence?: number;
  source_ref?: string | null;
  consent_scope?: 'profile' | 'agent_context';
  expires_at?: string | null;
};

export type MemoryPatchInput = {
  expected_revision: string;
  value?: string;
  confirmed?: boolean;
  consent_scope?: MemoryConsentScope;
};

export type MemoryDeleteInput = {
  expected_revision: string;
};

export type MemorySettingsUpdate = {
  expected_revision: string | null;
  memory_enabled: boolean;
};

export type MemorySettingsSnapshot = {
  memory_enabled: boolean;
  settings_revision: string;
};

export type MemoryDeleteResult = {
  memory_id: string;
  deleted: true;
  revision: string;
};

export type AgentMemorySnippet = {
  memory_id: string;
  kind: MemoryKind;
  value: string;
  origin: MemoryOrigin;
  confidence: number;
  confirmed: boolean;
  observed_at: string;
  expires_at: string | null;
  consent_scope: 'agent_context';
};

export const MEMORY_MAX_ITEMS = 100;
export const MEMORY_VALUE_MAX_LENGTH = 240;
export const MEMORY_SOURCE_REF_MAX_LENGTH = 120;
export const AGENT_MEMORY_MAX_SNIPPETS = 8;
export const AGENT_MEMORY_MAX_CHARS = 1600;

const UUID_RE =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const hasExactKeys = (v: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(v).length === keys.length &&
  keys.every((key) => Object.hasOwn(v, key));

const hasAllowedKeys = (v: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(v).every((key) => keys.includes(key));

export const memoryId = (v: unknown): v is string =>
  typeof v === 'string' && UUID_RE.test(v);

export const isMemoryKind = (v: unknown): v is MemoryKind =>
  typeof v === 'string' && (memoryKinds as readonly string[]).includes(v);

export const isMemoryOrigin = (v: unknown): v is MemoryOrigin =>
  typeof v === 'string' && (memoryOrigins as readonly string[]).includes(v);

export const isMemoryConsentScope = (v: unknown): v is MemoryConsentScope =>
  typeof v === 'string' &&
  (memoryConsentScopes as readonly string[]).includes(v);

const isIsoTimestamp = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.length >= 20 &&
  v.length <= 40 &&
  Number.isFinite(Date.parse(v));

function isBoundedText(v: unknown, max: number): v is string {
  return (
    typeof v === 'string' &&
    v.trim().length >= 1 &&
    v.trim().length <= max &&
    !CONTROL_CHAR_RE.test(v)
  );
}

function isSourceRef(v: unknown): v is string | null {
  return (
    v === null ||
    (typeof v === 'string' &&
      v.trim().length >= 1 &&
      v.trim().length <= MEMORY_SOURCE_REF_MAX_LENGTH &&
      !CONTROL_CHAR_RE.test(v))
  );
}

function isConfidence(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
}

export function isMemoryItem(v: unknown): v is MemoryItem {
  if (
    !isObject(v) ||
    !hasExactKeys(v, [
      'memory_id',
      'kind',
      'value',
      'origin',
      'confidence',
      'confirmed',
      'source_ref',
      'consent_scope',
      'observed_at',
      'expires_at',
      'revision',
    ])
  ) {
    return false;
  }
  if (
    !memoryId(v.memory_id) ||
    !isMemoryKind(v.kind) ||
    !isBoundedText(v.value, MEMORY_VALUE_MAX_LENGTH) ||
    !isMemoryOrigin(v.origin) ||
    !isConfidence(v.confidence) ||
    typeof v.confirmed !== 'boolean' ||
    !isSourceRef(v.source_ref) ||
    !isMemoryConsentScope(v.consent_scope) ||
    !isIsoTimestamp(v.observed_at) ||
    !(v.expires_at === null || isIsoTimestamp(v.expires_at)) ||
    !memoryId(v.revision)
  ) {
    return false;
  }
  if (
    (v.origin === 'user_selected' || v.origin === 'user_corrected') &&
    !v.confirmed
  ) {
    return false;
  }
  return true;
}

export function isMemoryListSnapshot(v: unknown): v is MemoryListSnapshot {
  return (
    isObject(v) &&
    hasExactKeys(v, ['memory_enabled', 'settings_revision', 'items']) &&
    typeof v.memory_enabled === 'boolean' &&
    (v.settings_revision === null || memoryId(v.settings_revision)) &&
    Array.isArray(v.items) &&
    v.items.length <= MEMORY_MAX_ITEMS &&
    v.items.every(isMemoryItem)
  );
}

export function isMemorySettingsSnapshot(
  v: unknown,
): v is MemorySettingsSnapshot {
  return (
    isObject(v) &&
    hasExactKeys(v, ['memory_enabled', 'settings_revision']) &&
    typeof v.memory_enabled === 'boolean' &&
    memoryId(v.settings_revision)
  );
}

export function isMemoryDeleteResult(v: unknown): v is MemoryDeleteResult {
  return (
    isObject(v) &&
    hasExactKeys(v, ['memory_id', 'deleted', 'revision']) &&
    memoryId(v.memory_id) &&
    v.deleted === true &&
    memoryId(v.revision)
  );
}

export function memoryCreateInput(v: unknown): MemoryCreateInput {
  if (
    !isObject(v) ||
    !hasAllowedKeys(v, [
      'kind',
      'value',
      'origin',
      'confidence',
      'source_ref',
      'consent_scope',
      'expires_at',
    ]) ||
    !isMemoryKind(v.kind) ||
    !isBoundedText(v.value, MEMORY_VALUE_MAX_LENGTH)
  ) {
    throw new TypeError('Invalid memory creation payload.');
  }
  const origin = v.origin === undefined ? 'user_selected' : v.origin;
  if (origin !== 'user_selected' && origin !== 'inferred') {
    throw new TypeError('Invalid memory origin.');
  }
  const confidence =
    v.confidence === undefined
      ? origin === 'user_selected'
        ? 1
        : 0.6
      : v.confidence;
  if (!isConfidence(confidence)) {
    throw new TypeError('Invalid memory confidence.');
  }
  if (origin === 'user_selected' && confidence !== 1) {
    throw new TypeError('Explicit user memories always have confidence 1.0.');
  }
  const source_ref = v.source_ref === undefined ? null : v.source_ref;
  if (!isSourceRef(source_ref)) {
    throw new TypeError('Invalid memory source reference.');
  }
  const consent_scope =
    v.consent_scope === undefined ? 'agent_context' : v.consent_scope;
  if (consent_scope !== 'profile' && consent_scope !== 'agent_context') {
    throw new TypeError('Invalid memory consent scope.');
  }
  const expires_at = v.expires_at === undefined ? null : v.expires_at;
  if (expires_at !== null && !isIsoTimestamp(expires_at)) {
    throw new TypeError('Invalid memory expiration.');
  }
  return {
    kind: v.kind,
    value: v.value.trim(),
    origin,
    confidence,
    source_ref: source_ref === null ? null : source_ref.trim(),
    consent_scope,
    expires_at,
  };
}

export function memoryPatchInput(v: unknown): MemoryPatchInput {
  if (
    !isObject(v) ||
    !hasAllowedKeys(v, [
      'expected_revision',
      'value',
      'confirmed',
      'consent_scope',
    ]) ||
    !memoryId(v.expected_revision)
  ) {
    throw new TypeError('Invalid memory update payload.');
  }
  const out: MemoryPatchInput = { expected_revision: v.expected_revision };
  let changed = false;
  if (v.value !== undefined) {
    if (!isBoundedText(v.value, MEMORY_VALUE_MAX_LENGTH)) {
      throw new TypeError('Invalid memory value.');
    }
    out.value = v.value.trim();
    changed = true;
  }
  if (v.confirmed !== undefined) {
    if (typeof v.confirmed !== 'boolean') {
      throw new TypeError('Invalid memory confirmation.');
    }
    out.confirmed = v.confirmed;
    changed = true;
  }
  if (v.consent_scope !== undefined) {
    if (!isMemoryConsentScope(v.consent_scope)) {
      throw new TypeError('Invalid memory consent scope.');
    }
    out.consent_scope = v.consent_scope;
    changed = true;
  }
  if (!changed) {
    throw new TypeError('Memory update must specify at least one change.');
  }
  return out;
}

export function memoryDeleteInput(v: unknown): MemoryDeleteInput {
  if (
    !isObject(v) ||
    !hasExactKeys(v, ['expected_revision']) ||
    !memoryId(v.expected_revision)
  ) {
    throw new TypeError('Invalid memory delete payload.');
  }
  return { expected_revision: v.expected_revision };
}

export function memorySettingsInput(v: unknown): MemorySettingsUpdate {
  if (
    !isObject(v) ||
    !hasExactKeys(v, ['expected_revision', 'memory_enabled']) ||
    !(v.expected_revision === null || memoryId(v.expected_revision)) ||
    typeof v.memory_enabled !== 'boolean'
  ) {
    throw new TypeError('Invalid memory settings payload.');
  }
  return {
    expected_revision: v.expected_revision,
    memory_enabled: v.memory_enabled,
  };
}

export function memoryTarget(
  path: string,
  prefix: string,
):
  | { kind: 'list' }
  | { kind: 'settings' }
  | { kind: 'items' }
  | { kind: 'item'; id: string }
  | { kind: 'invalid' }
  | { kind: 'missing' } {
  if (path === prefix) return { kind: 'list' };
  if (!path.startsWith(`${prefix}/`)) return { kind: 'missing' };
  if (path === `${prefix}/settings`) return { kind: 'settings' };
  if (path === `${prefix}/items`) return { kind: 'items' };
  const match = new RegExp(`^${prefix}/items/([^/]+)$`).exec(path);
  if (!match) return { kind: 'invalid' };
  try {
    const id = decodeURIComponent(match[1] ?? '');
    return memoryId(id) ? { kind: 'item', id } : { kind: 'invalid' };
  } catch {
    return { kind: 'invalid' };
  }
}

export async function memoryBody<T>(
  request: Request,
  parse: (value: unknown) => T,
): Promise<{ value?: T; error?: 400 | 413 | 415 | 422 }> {
  const type = (request.headers.get('content-type') ?? '')
    .split(';')[0]
    ?.trim()
    .toLowerCase();
  if (type !== 'application/json') return { error: 415 };
  if (!request.body) return { error: 400 };
  let text: string;
  try {
    const bytes = await readBoundedBody(request.body, 8192, request.signal);
    text = new TextDecoder().decode(bytes);
  } catch (error) {
    return { error: error instanceof BodyLimitError ? 413 : 400 };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: 400 };
  }
  try {
    return { value: parse(parsed) };
  } catch {
    return { error: 422 };
  }
}

/**
 * Deterministic bounded context selector for profile-aware agent runs.
 * - Disabled global memory or non-agent consent scopes return empty.
 * - Expired items are omitted.
 * - Confirmed user preferences take strict precedence over unconfirmed inferred items
 *   and are never overridden by inferred preferences of the same kind.
 */
export function selectAgentMemoryContext(
  snapshot: MemoryListSnapshot,
  options: {
    now?: Date;
    maxSnippets?: number;
    maxChars?: number;
    includeUnconfirmedInferred?: boolean;
  } = {},
): AgentMemorySnippet[] {
  if (!snapshot.memory_enabled) return [];
  const nowMs = (options.now ?? new Date()).getTime();
  const maxSnippets = Math.min(
    Math.max(1, options.maxSnippets ?? AGENT_MEMORY_MAX_SNIPPETS),
    AGENT_MEMORY_MAX_SNIPPETS,
  );
  const maxChars = Math.min(
    Math.max(64, options.maxChars ?? AGENT_MEMORY_MAX_CHARS),
    AGENT_MEMORY_MAX_CHARS,
  );
  const includeInferred = options.includeUnconfirmedInferred ?? true;

  const eligible = snapshot.items.filter((item) => {
    if (item.consent_scope !== 'agent_context') return false;
    if (item.expires_at !== null && Date.parse(item.expires_at) <= nowMs) {
      return false;
    }
    if (!item.confirmed && !includeInferred) return false;
    return true;
  });

  // Confirmed kinds lock out unconfirmed inferred preferences for the same kind
  // so model-inferred signals can never override confirmed user choices.
  const confirmedKinds = new Set(
    eligible.filter((item) => item.confirmed).map((item) => item.kind),
  );
  const filtered = eligible.filter((item) => {
    if (item.confirmed) return true;
    if (item.kind === 'inferred_preference' && confirmedKinds.has('interest')) {
      return true;
    }
    return !confirmedKinds.has(item.kind);
  });

  // Sort: confirmed first, then higher confidence, then most recent observed_at, then deterministic id.
  const sorted = [...filtered].sort((a, b) => {
    if (a.confirmed !== b.confirmed) return a.confirmed ? -1 : 1;
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    const tDiff = Date.parse(b.observed_at) - Date.parse(a.observed_at);
    if (tDiff !== 0) return tDiff;
    return a.memory_id.localeCompare(b.memory_id);
  });

  const selected: AgentMemorySnippet[] = [];
  let usedChars = 0;
  for (const item of sorted) {
    if (selected.length >= maxSnippets) break;
    const cost = item.kind.length + item.value.length + 16;
    if (usedChars + cost > maxChars) continue;
    usedChars += cost;
    selected.push({
      memory_id: item.memory_id,
      kind: item.kind,
      value: item.value,
      origin: item.origin,
      confidence: item.confidence,
      confirmed: item.confirmed,
      observed_at: item.observed_at,
      expires_at: item.expires_at,
      consent_scope: 'agent_context',
    });
  }
  return selected;
}
