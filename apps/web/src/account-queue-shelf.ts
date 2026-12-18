import {
  isQueueResult,
  type QueueSnapshot,
  type QueueUpdate,
} from '@polymatik/domain-types/study';
import { accountQueue, AccountStudyError } from './account-study.ts';
import { resolveDeviceResources } from './catalog-browser.ts';
import { changeQueue } from './video-workspace.ts';
import type { WebResource } from './catalog.ts';

export type ShelfRow = {
  id: string;
  status: 'ready' | 'not-found' | 'unavailable' | 'not-video';
  resource?: WebResource;
};
export type ShelfState = {
  phase: 'closed' | 'loading' | 'ready' | 'refresh-required' | 'blocked';
  busy: boolean;
  queue: QueueSnapshot | null;
  rows: ShelfRow[];
  message: string;
};
type Services = {
  queue: typeof accountQueue;
  resolve: typeof resolveDeviceResources;
};
export function emptyQueueShelf(): ShelfState {
  return {
    phase: 'closed',
    busy: false,
    queue: null,
    rows: [],
    message:
      'Open your account Watch later when you are ready. Nothing plays automatically.',
  };
}
export function queueLessonHref(row: ShelfRow) {
  return row.status === 'ready' && row.resource
    ? `/resource/${encodeURIComponent(row.resource.id)}?from=account-library#resource-video`
    : null;
}
/** One account and one mounted shelf. No private read before explicit load(). */
export class AccountQueueShelf {
  private value = emptyQueueShelf();
  private active: AbortController | null = null;
  private serial = 0;
  private disposed = false;
  private readonly accountId: string;
  private readonly notify: (state: ShelfState) => void;
  private readonly services: Services;
  constructor(
    accountId: string,
    notify: (state: ShelfState) => void,
    services: Services = {
      queue: accountQueue,
      resolve: resolveDeviceResources,
    },
  ) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(accountId))
      throw new TypeError('Invalid account.');
    this.accountId = accountId;
    this.notify = notify;
    this.services = services;
  }
  get snapshot(): ShelfState {
    return structuredClone(this.value);
  }
  private emit(patch: Partial<ShelfState>) {
    if (this.disposed) return;
    this.value = { ...this.value, ...patch };
    this.notify(this.snapshot);
  }
  private begin() {
    this.active?.abort();
    this.active = new AbortController();
    const serial = ++this.serial;
    return { serial, signal: this.active.signal };
  }
  private current(serial: number, signal: AbortSignal) {
    return !this.disposed && serial === this.serial && !signal.aborted;
  }
  private fail(error: unknown, write: boolean) {
    const blocked =
      error instanceof AccountStudyError &&
      (error.status === 401 ||
        error.status === 403 ||
        error.code === 'ACCOUNT_CHANGED');
    if (blocked) {
      this.emit({
        phase: 'blocked',
        busy: false,
        queue: null,
        rows: [],
        message:
          'Your account session changed or expired. Open Profile to check your sign-in before loading private study data again.',
      });
    } else {
      this.emit({
        phase: 'refresh-required',
        busy: false,
        message:
          error instanceof AccountStudyError && error.code === 'STUDY_CONFLICT'
            ? 'Your account queue changed elsewhere. Refresh it before making another change.'
            : write
              ? 'The update could not be confirmed. The last accepted queue is shown. Refresh before editing again; the server may have received the change.'
              : 'The account queue could not be refreshed. Retry to load its current state before editing.',
      });
    }
  }
  private async metadata(
    queue: QueueSnapshot,
    signal: AbortSignal,
  ): Promise<ShelfRow[]> {
    if (!queue.ids.length) return [];
    try {
      const result = await this.services.resolve([...queue.ids], signal);
      signal.throwIfAborted();
      return queue.ids.map((id) => {
        const resource = result.items.find(
          (item) => item.id === id || result.savedAs[item.id]?.includes(id),
        );
        if (resource)
          return resource.kind === 'Video'
            ? { id, status: 'ready', resource }
            : { id, status: 'not-video' };
        return {
          id,
          status:
            result.unresolved.find((r) => r.id === id)?.status === 'not-found'
              ? 'not-found'
              : 'unavailable',
        };
      });
    } catch {
      signal.throwIfAborted();
      return queue.ids.map((id) => ({ id, status: 'unavailable' }));
    }
  }
  async load() {
    if (this.disposed || this.value.phase === 'blocked') return;
    const { serial, signal } = this.begin();
    this.emit({
      phase: 'loading',
      busy: true,
      message: 'Loading your private account queue…',
    });
    try {
      const queue = await this.services.queue(undefined, {
        accountId: this.accountId,
        signal,
      });
      if (!this.current(serial, signal)) return;
      if (!isQueueResult(queue))
        throw new AccountStudyError(502, 'INVALID_RESPONSE');
      const rows = await this.metadata(queue, signal);
      if (!this.current(serial, signal)) return;
      this.emit({
        queue: structuredClone(queue),
        rows,
        phase: 'ready',
        busy: false,
        message: rows.some((r) => r.status === 'unavailable')
          ? 'Queue loaded. Some lesson details could not be loaded; you can retry their metadata.'
          : 'Your account queue is up to date. Opening a lesson does not mark it watched.',
      });
    } catch (error) {
      if (this.current(serial, signal)) this.fail(error, false);
    }
  }
  async refreshDetails() {
    if (
      this.disposed ||
      this.value.busy ||
      this.value.phase !== 'ready' ||
      !this.value.queue
    )
      return;
    const queue = structuredClone(this.value.queue);
    const { serial, signal } = this.begin();
    this.emit({ busy: true, message: 'Refreshing public lesson details…' });
    try {
      const rows = await this.metadata(queue, signal);
      if (this.current(serial, signal))
        this.emit({
          rows,
          busy: false,
          message: rows.some((r) => r.status === 'unavailable')
            ? 'Some details are still unavailable. Your account queue is retained.'
            : 'Lesson details refreshed. Your account queue was not changed.',
        });
    } catch {
      /* Only cancellation reaches here; a later operation owns the state. */
    }
  }
  async change(id: string, action: 'up' | 'down' | 'remove') {
    if (
      this.disposed ||
      this.value.busy ||
      this.value.phase !== 'ready' ||
      !this.value.queue ||
      !this.value.queue.ids.includes(id)
    )
      return;
    const ids = changeQueue(this.value.queue.ids, id, action);
    if (JSON.stringify(ids) === JSON.stringify(this.value.queue.ids)) return;
    const update: QueueUpdate = {
      expected_revision: this.value.queue.revision,
      ids,
    };
    const { serial, signal } = this.begin();
    this.emit({ busy: true, message: 'Updating your account queue…' });
    try {
      const queue = await this.services.queue(update, {
        accountId: this.accountId,
        signal,
      });
      if (!this.current(serial, signal)) return;
      if (!isQueueResult(queue, update))
        throw new AccountStudyError(502, 'INVALID_RESPONSE');
      const rows = queue.ids.map(
        (queuedId) =>
          this.value.rows.find((row) => row.id === queuedId) ?? {
            id: queuedId,
            status: 'unavailable' as const,
          },
      );
      this.emit({
        queue: structuredClone(queue),
        rows,
        phase: 'ready',
        busy: false,
        message:
          'Account queue updated. Lesson notes and browser Watch later are unchanged.',
      });
    } catch (error) {
      if (this.current(serial, signal)) this.fail(error, true);
    }
  }
  close() {
    this.active?.abort();
    ++this.serial;
    this.emit(emptyQueueShelf());
  }
  dispose() {
    this.active?.abort();
    ++this.serial;
    this.disposed = true;
    this.value = emptyQueueShelf();
  }
}
