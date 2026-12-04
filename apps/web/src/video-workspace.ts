/** Optional browser-only study data. Never an account record or ranking signal. */
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export type StudyDraft = {
  text: string;
  timestamp: string;
  watched: boolean;
  practiced: boolean;
};
export type LocalRead<T> = {
  status: 'ready' | 'invalid' | 'unavailable';
  value: T | null;
  raw: string | null;
};
export type SaveResult = 'saved' | 'conflict' | 'invalid' | 'unavailable';
export const queueKey = 'polymatik.video.queue.v1';
const validId = (id: string) => /^[a-z][a-z0-9-]{0,47}$/.test(id);
export function studyKey(id: string) {
  if (!validId(id)) throw new TypeError('Invalid resource identity.');
  return `polymatik.video.study.v1.${id}`;
}
/** A manual locator, not an observation of the external player. Maximum 24h. */
export function manualTimestamp(value: string): number | null {
  if (!/^\d{1,2}:\d{2}(?::\d{2})?$/.test(value)) return null;
  const parts = value.split(':').map(Number);
  const [a = 0, b = 0, c = 0] = parts;
  const seconds = parts.length === 2 ? a * 60 + b : a * 3600 + b * 60 + c;
  return b < 60 && c < 60 && seconds <= 86400 ? seconds : null;
}
function validDraft(value: unknown): value is StudyDraft {
  if (!value || typeof value !== 'object') return false;
  const v = value as StudyDraft;
  return (
    Object.keys(v).length === 4 &&
    typeof v.text === 'string' &&
    v.text.length <= 8000 &&
    typeof v.timestamp === 'string' &&
    (v.timestamp === '' || manualTimestamp(v.timestamp) !== null) &&
    typeof v.watched === 'boolean' &&
    typeof v.practiced === 'boolean'
  );
}
const validQueue = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length <= 20 &&
  v.every((id) => typeof id === 'string' && validId(id)) &&
  new Set(v).size === v.length;
function read<T>(
  store: Store,
  key: string,
  valid: (v: unknown) => v is T,
): LocalRead<T> {
  let raw: string | null = null;
  try {
    raw = store.getItem(key);
    if (raw === null) return { status: 'ready', value: null, raw };
    if (raw.length > 50000) return { status: 'invalid', value: null, raw };
    const parsed: unknown = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Object.keys(parsed).length !== 2 ||
      !('v' in parsed) ||
      parsed.v !== 1 ||
      !('data' in parsed) ||
      !valid(parsed.data)
    )
      return { status: 'invalid', value: null, raw };
    return { status: 'ready', value: parsed.data, raw };
  } catch {
    return {
      status: raw === null ? 'unavailable' : 'invalid',
      value: null,
      raw,
    };
  }
}
function save<T>(
  store: Store,
  key: string,
  value: T | null,
  expected: string | null,
  valid: (v: unknown) => v is T,
): SaveResult {
  if (value !== null && !valid(value)) return 'invalid';
  try {
    // Detect an already changed tab before writing; localStorage offers no atomic CAS.
    if (store.getItem(key) !== expected) return 'conflict';
    if (value === null) store.removeItem(key);
    else store.setItem(key, JSON.stringify({ v: 1, data: value }));
    return 'saved';
  } catch {
    return 'unavailable';
  }
}
export const readStudy = (store: Store, id: string) =>
  read(store, studyKey(id), validDraft);
export function studySnapshot(value: StudyDraft): string {
  if (!validDraft(value)) throw new TypeError('Invalid study draft.');
  return JSON.stringify({ v: 1, data: value });
}
export const saveStudy = (
  store: Store,
  id: string,
  value: StudyDraft | null,
  expected: string | null,
) => save(store, studyKey(id), value, expected, validDraft);
export const readQueue = (store: Store) => read(store, queueKey, validQueue);
export const saveQueue = (
  store: Store,
  value: string[],
  expected: string | null,
) => save(store, queueKey, value, expected, validQueue);
export function changeQueue(
  ids: readonly string[],
  id: string,
  action: 'add' | 'remove' | 'up' | 'down',
): string[] {
  if (!validQueue(ids) || !validId(id)) throw new TypeError('Invalid queue.');
  const result = [...ids];
  const index = result.indexOf(id);
  if (action === 'add' && index < 0) {
    if (result.length === 20) throw new RangeError('Queue is full.');
    result.push(id);
  } else if (action === 'remove' && index >= 0) result.splice(index, 1);
  else if (index >= 0 && (action === 'up' || action === 'down')) {
    const destination = index + (action === 'up' ? -1 : 1);
    if (destination >= 0 && destination < result.length) {
      result.splice(index, 1);
      result.splice(destination, 0, id);
    }
  }
  return result;
}
