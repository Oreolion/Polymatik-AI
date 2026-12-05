'use client';
import { useEffect, useRef, useState } from 'react';
import ActionIcon from './action-icon';
import type { WebResource } from '../src/catalog';
import { resolveDeviceResources } from '../src/catalog-browser';
import {
  changeQueue,
  readQueue,
  saveQueue,
  queueKey,
} from '../src/video-workspace';

export default function VideoQueue({
  resource,
  closePlayer,
}: {
  resource: WebResource;
  closePlayer: () => void;
}) {
  const [queue, setQueue] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [revision, setRevision] = useState(0);
  const [titles, setTitles] = useState<
    Record<string, { title: string; id: string }>
  >({});
  const [loading, setLoading] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    function load(event?: StorageEvent) {
      if (event && event.key !== null && event.key !== queueKey) return;
      try {
        const result = readQueue(window.localStorage);
        setQueue(result.value ?? []);
        setReady(result.status === 'ready');
        if (result.status === 'ready')
          setMessage('Watch later loaded from this browser.');
        if (result.status !== 'ready')
          setMessage(
            'Watch later storage could not be read. Existing data was not changed.',
          );
      } catch {
        setMessage(
          'Watch later is unavailable because browser storage is blocked.',
        );
      }
    }
    load();
    window.addEventListener('storage', load);
    return () => window.removeEventListener('storage', load);
  }, [revision]);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    void resolveDeviceResources(
      queue.filter((id) => id !== resource.id),
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        const entries: Record<string, { title: string; id: string }> = {};
        for (const item of result.items.filter(
          (item) => item.kind === 'Video',
        )) {
          for (const alias of result.savedAs[item.id] ?? [])
            entries[alias] = { title: item.title, id: item.id };
        }
        setTitles(entries);
        setLoading(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [queue, open, revision, resource.id]);
  function change(id: string, action: 'add' | 'remove' | 'up' | 'down') {
    try {
      // Re-read at each explicit action so an idle tab does not overwrite a newer queue.
      const current = readQueue(window.localStorage);
      if (current.status !== 'ready') throw new Error();
      const next = changeQueue(current.value ?? [], id, action);
      if (saveQueue(window.localStorage, next, current.raw) !== 'saved')
        throw new Error();
      setQueue(next);
      if (action === 'remove')
        requestAnimationFrame(() => heading.current?.focus());
      setMessage(
        action === 'add'
          ? 'Added to Watch later in this browser.'
          : 'Watch later updated.',
      );
    } catch {
      setMessage(
        'Could not update Watch later. It holds up to 20 lessons; check storage and try again.',
      );
    }
  }
  return (
    <section className="video-queue" aria-labelledby="watch-later-heading">
      <div className="video-queue-heading">
        <div>
          <p className="eyebrow">A DELIBERATE NEXT STEP</p>
          <h3 id="watch-later-heading" tabIndex={-1} ref={heading}>
            Watch later <span>{queue.length} / 20</span>
          </h3>
        </div>
        <div className="video-note-actions">
          <button
            type="button"
            className="detail-save"
            disabled={
              !ready || queue.includes(resource.id) || queue.length >= 20
            }
            onClick={() => change(resource.id, 'add')}
          >
            {queue.includes(resource.id) ? 'In Watch later' : 'Add this lesson'}
          </button>
          <button
            type="button"
            className="detail-save"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Hide queue' : 'Show queue'}
          </button>
        </div>
      </div>
      <p className="video-local-scope">
        An ordered list in this browser, shared by anyone using it. It does not
        sync to your account. Choose each lesson yourself; nothing auto-plays.
      </p>
      {open && (
        <>
          {queue.length === 0 ? (
            <p>
              Your queue is empty. Add a lesson, then return here from any video
              page.
            </p>
          ) : (
            <ol className="video-queue-list" aria-busy={loading}>
              {queue.map((id, index) => {
                const item =
                  id === resource.id
                    ? { id, title: resource.title }
                    : titles[id];
                const title =
                  item?.title ??
                  (loading
                    ? `Loading lesson ${index + 1}…`
                    : `Unavailable lesson (${id})`);
                return (
                  <li key={id}>
                    <span className="video-queue-number" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="video-queue-title">
                      {item ? (
                        <a
                          href={`/resource/${encodeURIComponent(item.id)}?from=discover&kind=Video#resource-video`}
                          aria-current={id === resource.id ? 'page' : undefined}
                          onClick={closePlayer}
                        >
                          {title}
                        </a>
                      ) : (
                        <span>{title}</span>
                      )}
                      {id === resource.id && <small>Current lesson</small>}
                      {!item && !loading && (
                        <small>
                          The source remains in your queue. Retry or remove it.
                        </small>
                      )}
                    </div>
                    <div className="video-queue-tools">
                      <button
                        type="button"
                        disabled={index === 0}
                        aria-label={`Move ${title} earlier`}
                        onClick={() => change(id, 'up')}
                      >
                        <ActionIcon name="up" />
                      </button>
                      <button
                        type="button"
                        disabled={index === queue.length - 1}
                        aria-label={`Move ${title} later`}
                        onClick={() => change(id, 'down')}
                      >
                        <ActionIcon name="down" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${title} from Watch later`}
                        onClick={() => change(id, 'remove')}
                      >
                        <ActionIcon name="close" />
                        Remove
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          <div className="video-note-actions">
            <button
              type="button"
              className="detail-save"
              onClick={() => setRevision((v) => v + 1)}
            >
              <ActionIcon name="retry" />
              Retry titles / storage
            </button>
            {(queue.length > 0 || !ready) && (
              <button
                type="button"
                className="detail-save"
                onClick={() => {
                  if (
                    !window.confirm(
                      'Clear all lessons from Watch later in this browser? Lesson notes stay saved.',
                    )
                  )
                    return;
                  try {
                    const current = readQueue(window.localStorage);
                    if (
                      saveQueue(window.localStorage, [], current.raw) !==
                      'saved'
                    )
                      throw new Error();
                    setQueue([]);
                    setReady(true);
                    requestAnimationFrame(() => heading.current?.focus());
                    setMessage('Watch later cleared. Lesson notes retained.');
                  } catch {
                    setMessage(
                      'Could not clear Watch later. Please try again.',
                    );
                  }
                }}
              >
                Clear Watch later
              </button>
            )}
          </div>
        </>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
