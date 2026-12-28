/**
 * Private named bookshelf contracts for Order 3 (Handoff V2).
 *
 * Invariants:
 * - Shelves are private by default and never expose internal user_id.
 * - Memberships reference only already-saved resources belonging to the same owner.
 * - Duplicate add on the same shelf is idempotent (stable item_count, no duplicate row).
 * - Removing a shelf membership preserves the underlying Account Library save
 *   and all memberships on other shelves.
 */

import {
  BodyLimitError,
  readBoundedBody,
} from '@polymatik/domain-types/bounded-body';

export const SHELF_MAX_COUNT = 50;
export const SHELF_MAX_ITEMS = 100;
export const SHELF_NAME_MAX_LENGTH = 80;

export type ShelfItemSummary = {
  content_id: string;
  position: number;
  added_at: string;
};

export type ShelfSummary = {
  shelf_id: string;
  name: string;
  revision: string;
  created_at: string;
  updated_at: string;
  item_count: number;
  items: readonly ShelfItemSummary[];
};

export type ShelfListSnapshot = {
  shelves: readonly ShelfSummary[];
};

export type ShelfCreateInput = {
  name: string;
};

export type ShelfRenameInput = {
  expected_revision: string;
  name: string;
};

export type ShelfDeleteInput = {
  expected_revision: string;
};

export type ShelfDeleteResult = {
  shelf_id: string;
  deleted: true;
  revision: string;
};

export type ShelfItemAddInput = {
  expected_revision: string;
  content_id: string;
};

export type ShelfItemRemoveInput = {
  expected_revision: string;
};

const UUID_RE =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const RESOURCE_ID_RE = /^[a-z][a-z0-9-]{0,47}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const hasExactKeys = (v: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(v).length === keys.length &&
  keys.every((key) => Object.hasOwn(v, key));

const isIsoTimestamp = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.length >= 20 &&
  v.length <= 40 &&
  Number.isFinite(Date.parse(v));

export const shelfId = (v: unknown): v is string =>
  typeof v === 'string' && UUID_RE.test(v);

export const shelfContentId = (v: unknown): v is string =>
  typeof v === 'string' && RESOURCE_ID_RE.test(v);

export function normalizeShelfName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (CONTROL_CHAR_RE.test(raw)) return null;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 1 || trimmed.length > SHELF_NAME_MAX_LENGTH) return null;
  return trimmed;
}

export function isShelfItemSummary(v: unknown): v is ShelfItemSummary {
  return (
    isObject(v) &&
    hasExactKeys(v, ['content_id', 'position', 'added_at']) &&
    shelfContentId(v.content_id) &&
    typeof v.position === 'number' &&
    Number.isInteger(v.position) &&
    v.position >= 0 &&
    isIsoTimestamp(v.added_at)
  );
}

export function isShelfSummary(v: unknown): v is ShelfSummary {
  if (
    !isObject(v) ||
    !hasExactKeys(v, [
      'shelf_id',
      'name',
      'revision',
      'created_at',
      'updated_at',
      'item_count',
      'items',
    ])
  ) {
    return false;
  }
  if (
    !shelfId(v.shelf_id) ||
    normalizeShelfName(v.name) === null ||
    !shelfId(v.revision) ||
    !isIsoTimestamp(v.created_at) ||
    !isIsoTimestamp(v.updated_at) ||
    typeof v.item_count !== 'number' ||
    !Number.isInteger(v.item_count) ||
    !Array.isArray(v.items) ||
    v.items.length > SHELF_MAX_ITEMS ||
    v.item_count !== v.items.length
  ) {
    return false;
  }
  const seen = new Set<string>();
  for (const item of v.items) {
    if (!isShelfItemSummary(item) || seen.has(item.content_id)) return false;
    seen.add(item.content_id);
  }
  return true;
}

export function isShelfListSnapshot(v: unknown): v is ShelfListSnapshot {
  if (
    !isObject(v) ||
    !hasExactKeys(v, ['shelves']) ||
    !Array.isArray(v.shelves) ||
    v.shelves.length > SHELF_MAX_COUNT
  ) {
    return false;
  }
  const seen = new Set<string>();
  for (const shelf of v.shelves) {
    if (!isShelfSummary(shelf) || seen.has(shelf.shelf_id)) return false;
    seen.add(shelf.shelf_id);
  }
  return true;
}

export function isShelfDeleteResult(v: unknown): v is ShelfDeleteResult {
  return (
    isObject(v) &&
    hasExactKeys(v, ['shelf_id', 'deleted', 'revision']) &&
    shelfId(v.shelf_id) &&
    v.deleted === true &&
    shelfId(v.revision)
  );
}

export function shelfCreateInput(v: unknown): ShelfCreateInput {
  if (!isObject(v) || !hasExactKeys(v, ['name'])) {
    throw new TypeError('Invalid shelf payload.');
  }
  const name = normalizeShelfName(v.name);
  if (!name) {
    throw new TypeError('Use a shelf name between 1 and 80 characters.');
  }
  return { name };
}

export function shelfRenameInput(v: unknown): ShelfRenameInput {
  if (
    !isObject(v) ||
    !hasExactKeys(v, ['expected_revision', 'name']) ||
    !shelfId(v.expected_revision)
  ) {
    throw new TypeError('Invalid shelf rename payload.');
  }
  const name = normalizeShelfName(v.name);
  if (!name) {
    throw new TypeError('Use a shelf name between 1 and 80 characters.');
  }
  return { expected_revision: v.expected_revision, name };
}

export function shelfDeleteInput(v: unknown): ShelfDeleteInput {
  if (
    !isObject(v) ||
    !hasExactKeys(v, ['expected_revision']) ||
    !shelfId(v.expected_revision)
  ) {
    throw new TypeError('Invalid shelf delete payload.');
  }
  return { expected_revision: v.expected_revision };
}

export function shelfItemAddInput(v: unknown): ShelfItemAddInput {
  if (
    !isObject(v) ||
    !hasExactKeys(v, ['expected_revision', 'content_id']) ||
    !shelfId(v.expected_revision) ||
    !shelfContentId(v.content_id)
  ) {
    throw new TypeError('Invalid shelf item add payload.');
  }
  return {
    expected_revision: v.expected_revision,
    content_id: v.content_id,
  };
}

export function shelfItemRemoveInput(v: unknown): ShelfItemRemoveInput {
  if (
    !isObject(v) ||
    !hasExactKeys(v, ['expected_revision']) ||
    !shelfId(v.expected_revision)
  ) {
    throw new TypeError('Invalid shelf item remove payload.');
  }
  return { expected_revision: v.expected_revision };
}

export function shelfTarget(
  path: string,
  prefix: string,
):
  | { kind: 'list' }
  | { kind: 'shelf'; shelfId: string }
  | { kind: 'items'; shelfId: string }
  | { kind: 'item'; shelfId: string; contentId: string }
  | { kind: 'invalid' }
  | { kind: 'missing' } {
  if (path === prefix) return { kind: 'list' };
  if (!path.startsWith(`${prefix}/`)) return { kind: 'missing' };
  const rest = path.slice(prefix.length + 1);
  if (!rest.includes('/')) {
    try {
      const id = decodeURIComponent(rest);
      return shelfId(id) ? { kind: 'shelf', shelfId: id } : { kind: 'invalid' };
    } catch {
      return { kind: 'invalid' };
    }
  }
  const itemsMatch = /^([^/]+)\/items$/.exec(rest);
  if (itemsMatch) {
    try {
      const id = decodeURIComponent(itemsMatch[1] ?? '');
      return shelfId(id) ? { kind: 'items', shelfId: id } : { kind: 'invalid' };
    } catch {
      return { kind: 'invalid' };
    }
  }
  const itemMatch = /^([^/]+)\/items\/([^/]+)$/.exec(rest);
  if (itemMatch) {
    try {
      const id = decodeURIComponent(itemMatch[1] ?? '');
      const contentId = decodeURIComponent(itemMatch[2] ?? '');
      return shelfId(id) && shelfContentId(contentId)
        ? { kind: 'item', shelfId: id, contentId }
        : { kind: 'invalid' };
    } catch {
      return { kind: 'invalid' };
    }
  }
  return { kind: 'invalid' };
}

export async function shelfBody<T>(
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
    const bytes = await readBoundedBody(request.body, 4096, request.signal);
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
