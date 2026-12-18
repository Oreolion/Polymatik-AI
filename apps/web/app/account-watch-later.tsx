'use client';
import { useEffect, useRef, useState } from 'react';
import {
  AccountQueueShelf,
  emptyQueueShelf,
  queueLessonHref,
} from '../src/account-queue-shelf';
import ActionIcon from './action-icon';

export default function AccountWatchLater({
  accountId,
}: {
  accountId: string;
}) {
  // Identity changes must create fresh state even if the caller omits a key.
  return <QueueForAccount key={accountId} accountId={accountId} />;
}
function QueueForAccount({ accountId }: { accountId: string }) {
  const [state, setState] = useState(emptyQueueShelf);
  const shelf = useRef<AccountQueueShelf | null>(null);
  const [mounted, setMounted] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const open = useRef<HTMLButtonElement>(null);
  const previousPhase = useRef(state.phase);
  useEffect(() => {
    const instance = new AccountQueueShelf(accountId, setState);
    shelf.current = instance;
    setState(instance.snapshot);
    setMounted(true);
    if (window.location.hash === '#watch-later') heading.current?.focus();
    return () => {
      instance.dispose();
      if (shelf.current === instance) shelf.current = null;
    };
  }, [accountId]);
  useEffect(() => {
    if (state.phase === 'closed' && previousPhase.current !== 'closed')
      open.current?.focus();
    previousPhase.current = state.phase;
  }, [state.phase]);
  const next = state.rows.find((row) => row.status === 'ready');
  const nextHref = next ? queueLessonHref(next) : null;
  const editable = state.phase === 'ready' && !state.busy;
  async function change(id: string, action: 'up' | 'down' | 'remove') {
    if (
      action === 'remove' &&
      !window.confirm(
        'Remove this lesson from account Watch later? Its notes, check-ins and browser queue stay unchanged.',
      )
    )
      return;
    const instance = shelf.current;
    if (!instance) return;
    await instance.change(id, action);
    if (
      shelf.current === instance &&
      action === 'remove' &&
      instance.snapshot.phase === 'ready' &&
      !instance.snapshot.queue?.ids.includes(id)
    )
      heading.current?.focus();
  }
  return (
    <section
      id="watch-later"
      className="account-watch-later"
      aria-labelledby="account-watch-title"
    >
      <header className="account-watch-header">
        <div>
          <p className="eyebrow">YOUR NEXT INVESTIGATION</p>
          <h2 id="account-watch-title" tabIndex={-1} ref={heading}>
            Continue learning.
          </h2>
          <p>
            Your account Watch later, in your order. Open a lesson for its
            player and notes.
          </p>
        </div>
        <span className="account-watch-scope">Private account queue</span>
      </header>
      {state.phase === 'closed' ? (
        <div className="account-watch-closed">
          <p>
            Return to the lessons you chose. Opening a lesson does not mark it
            watched or complete.
          </p>
          <button
            ref={open}
            type="button"
            className="detail-primary"
            disabled={!mounted}
            onClick={() => void shelf.current?.load()}
          >
            <ActionIcon name="play" />
            Open account Watch later
          </button>
        </div>
      ) : (
        <>
          <div className="account-watch-toolbar">
            {state.queue && (
              <span>{state.queue.ids.length} of 20 queue places</span>
            )}
            {nextHref && (
              <a href={nextHref} className="detail-primary">
                <ActionIcon name="play" />
                {state.rows[0]?.status === 'ready'
                  ? 'Open next lesson'
                  : 'Open next available lesson'}
              </a>
            )}
            {state.phase !== 'blocked' && (
              <button
                type="button"
                className="detail-save"
                disabled={state.busy}
                onClick={() => void shelf.current?.load()}
              >
                <ActionIcon name="retry" />
                Refresh account queue
              </button>
            )}
            <button
              type="button"
              className="detail-save"
              onClick={() => shelf.current?.close()}
            >
              Hide queue
            </button>
          </div>
          {state.queue && state.queue.ids.length === 0 && (
            <div className="account-watch-empty">
              <h3>A little room for your next question.</h3>
              <p>
                Add a video from its resource page with{' '}
                <strong>Add lesson to account queue</strong>. Bookmarks, browser
                Watch later and this queue are separate choices.
              </p>
              <a className="detail-save" href="/?kind=Video#discover">
                Explore videos →
              </a>
            </div>
          )}
          {!!state.rows.length && (
            <ol
              className="account-watch-list"
              aria-label="Account Watch later lessons"
              aria-busy={state.busy}
            >
              {state.rows.map((row, index) => {
                const href = queueLessonHref(row);
                const title = row.resource?.title ?? `Lesson ${row.id}`;
                return (
                  <li key={row.id}>
                    <span
                      className="account-watch-position"
                      aria-label={`Queue position ${index + 1}`}
                    >
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="account-watch-lesson">
                      {href && row.resource ? (
                        <>
                          <p className="eyebrow">
                            {row.resource.topic} · VIDEO
                          </p>
                          <h3>
                            <a href={href}>{row.resource.title}</a>
                          </h3>
                          <p className="account-watch-attribution">
                            {row.resource.source} · {row.resource.publisher}
                          </p>
                          <p className="account-watch-description">
                            {row.resource.description}
                          </p>
                          <a className="account-watch-open" href={href}>
                            Open lesson & notes →
                          </a>
                        </>
                      ) : (
                        <>
                          <h3>
                            {row.status === 'not-found'
                              ? 'Lesson not available in the catalog'
                              : row.status === 'not-video'
                                ? 'This resource is no longer a video'
                                : 'Lesson details could not be loaded'}
                          </h3>
                          <p>
                            {row.status === 'unavailable'
                              ? 'This may be a temporary outage. Retry lesson details; the queued lesson is retained.'
                              : 'Your queue place is retained. You can refresh or remove it.'}
                          </p>
                          <small>Resource: {row.id}</small>
                        </>
                      )}
                    </div>
                    <div className="video-queue-tools account-watch-actions">
                      <button
                        type="button"
                        disabled={!editable || index === 0}
                        aria-label={`Move ${title} earlier`}
                        onClick={() => void change(row.id, 'up')}
                      >
                        <ActionIcon name="up" />
                      </button>
                      <button
                        type="button"
                        disabled={!editable || index === state.rows.length - 1}
                        aria-label={`Move ${title} later`}
                        onClick={() => void change(row.id, 'down')}
                      >
                        <ActionIcon name="down" />
                      </button>
                      <button
                        type="button"
                        disabled={!editable}
                        aria-label={`Remove ${title} from account Watch later`}
                        onClick={() => void change(row.id, 'remove')}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {state.phase === 'ready' && !!state.rows.length && (
            <button
              type="button"
              className="detail-save"
              disabled={state.busy}
              onClick={() => void shelf.current?.refreshDetails()}
            >
              Retry lesson details
            </button>
          )}
          {state.phase === 'blocked' && (
            <a className="detail-save" href="/profile">
              Open Profile to check sign-in
            </a>
          )}
        </>
      )}
      <p role="status" aria-live="polite" className="account-watch-status">
        {state.message}
      </p>
      <p className="account-watch-privacy">
        Browser Watch later and Library saves stay separate. No playback, watch
        history or lesson notes are loaded by this shelf.
      </p>
    </section>
  );
}
