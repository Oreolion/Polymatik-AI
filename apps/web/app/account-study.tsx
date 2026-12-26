'use client';
import { useEffect, useRef, useState } from 'react';
import type {
  StudySnapshot,
  QueueSnapshot,
} from '@polymatik/domain-types/study';
import {
  accountNote,
  accountQueue,
  AccountStudyError,
  toAccountNote,
  formatStudyTime,
} from '../src/account-study';
import {
  readQueue,
  changeQueue,
  manualTimestamp,
  type StudyDraft,
} from '../src/video-workspace';
import { resolveDeviceResources } from '../src/catalog-browser';
import type { WebResource } from '../src/catalog';
import { useManagedClient, type AuthClient } from './use-managed-client';
import ActionIcon from './action-icon';
const empty: StudyDraft = {
  text: '',
  timestamp: '',
  watched: false,
  practiced: false,
};
export default function AccountStudy({
  resource,
  browserDraft,
  autoResume = false,
}: {
  resource: WebResource;
  browserDraft: StudyDraft;
  autoResume?: boolean;
}) {
  const [open, setOpen] = useState(autoResume);
  const [openedOnce, setOpenedOnce] = useState(autoResume);
  return (
    <section
      id="account-study"
      className="account-study"
      aria-label="Private account study"
    >
      <p className="eyebrow">CONTINUE ON ANOTHER DEVICE</p>
      <h3>Private account study</h3>
      <p>
        Save lesson notes and Watch later to your signed-in account. Browser
        notes stay separate. Nothing is copied when you sign in.
      </p>
      <a className="detail-save" href="/library#watch-later">
        Open Watch later in Library →
      </a>
      <button
        className="detail-save"
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpenedOnce(true);
          setOpen(!open);
        }}
      >
        {open ? 'Hide account study' : 'Open account study'}
      </button>
      <div hidden={!open}>
        {openedOnce && (
          <ManagedStudy
            resource={resource}
            browserDraft={browserDraft}
            autoResume={autoResume}
          />
        )}
      </div>
    </section>
  );
}
function ManagedStudy(props: {
  resource: WebResource;
  browserDraft: StudyDraft;
  autoResume: boolean;
}) {
  const { client, loadFailed } = useManagedClient();
  if (loadFailed)
    return (
      <p role="alert">
        Account tools could not load. Your browser draft is unchanged.{' '}
        <a href="/profile">Open Profile to retry</a>.
      </p>
    );
  return client ? (
    <SessionStudy {...props} client={client} />
  ) : (
    <p role="status">Checking account…</p>
  );
}
function SessionStudy({
  client,
  ...props
}: {
  client: AuthClient;
  resource: WebResource;
  browserDraft: StudyDraft;
  autoResume: boolean;
}) {
  const { data, isPending, error } = client.useSession();
  if (isPending && !data?.user) return <p role="status">Checking account…</p>;
  if (!data?.user)
    return (
      <p>
        <a href="/sign-in">Sign in</a> to open private study storage. Browser
        work remains here.
      </p>
    );
  return (
    <StudyEditor
      key={`${data.user.id}:${props.resource.id}`}
      {...props}
      accountId={data.user.id}
      sessionReady={!isPending && !error}
    />
  );
}
function StudyEditor({
  resource,
  browserDraft,
  accountId,
  sessionReady,
  autoResume,
}: {
  resource: WebResource;
  browserDraft: StudyDraft;
  accountId: string;
  sessionReady: boolean;
  autoResume: boolean;
}) {
  const [note, setNote] = useState<StudySnapshot | null>(null),
    [queue, setQueue] = useState<QueueSnapshot | null>(null);
  const [draft, setDraft] = useState<StudyDraft>(empty),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [accessBlocked, setBlocked] = useState(false);
  // A background session check must not unmount and erase a dirty editor.
  // Sign-out (no user) and account switching still unmount the old keyed editor.
  const blocked = accessBlocked || !sessionReady;
  const [message, setMessage] = useState(
    autoResume
      ? 'Resuming your private account notes…'
      : 'Account notes load only when you choose Load account notes.',
  );
  const [titles, setTitles] = useState<Record<string, string>>({});
  const active = useRef<AbortController | null>(null);
  const resumedOnce = useRef(false);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (!autoResume || !sessionReady || accessBlocked || resumedOnce.current)
      return;
    resumedOnce.current = true;
    void run(loadNote);
  }, [autoResume, sessionReady, accessBlocked]);
  useEffect(() => {
    const leaving = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const following = (event: MouseEvent) => {
      if (
        !dirty ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor =
        event.target instanceof Element
          ? event.target.closest('a[href]')
          : null;
      if (
        anchor instanceof HTMLAnchorElement &&
        anchor.target !== '_blank' &&
        !anchor.hasAttribute('download') &&
        !window.confirm(
          'Account notes have unsaved changes. Leave anyway? Save or download your draft first.',
        )
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener('beforeunload', leaving);
    document.addEventListener('click', following, true);
    return () => {
      window.removeEventListener('beforeunload', leaving);
      document.removeEventListener('click', following, true);
    };
  }, [dirty]);
  async function run(operation: (signal: AbortSignal) => Promise<void>) {
    if (active.current || blocked) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    try {
      await operation(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        const changed =
          error instanceof AccountStudyError &&
          ['ACCOUNT_CHANGED', 'UNAUTHORIZED'].includes(error.code);
        if (
          changed ||
          (error instanceof AccountStudyError &&
            [401, 403].includes(error.status))
        )
          setBlocked(true);
        setMessage(
          changed
            ? 'Your account changed. Download this draft, then open Profile and reload.'
            : error instanceof AccountStudyError &&
                error.code === 'STUDY_CONFLICT'
              ? 'Another tab or device changed the account copy. Your draft is retained. Load the latest account version before saving again.'
              : error instanceof AccountStudyError &&
                  error.code === 'STUDY_LIMIT'
                ? 'The account limit is 200 active lesson notes. Download this draft or remove an unneeded account copy before trying again.'
                : 'Account study is unavailable or this lesson is no longer public. Your draft and browser copies are unchanged. Retry or download before leaving.',
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  const options = (signal: AbortSignal) => ({ accountId, signal });
  const invalidTime =
    draft.timestamp !== '' && manualTimestamp(draft.timestamp) === null;
  function apply(value: StudySnapshot) {
    setNote(value);
    setDraft(
      value.note
        ? {
            text: value.note.text,
            timestamp: formatStudyTime(value.note.seconds),
            watched: value.note.watched,
            practiced: value.note.practiced,
          }
        : empty,
    );
    setDirty(false);
  }
  function download() {
    const blob = new Blob(
      [
        `${resource.title}\n${resource.url}\nManual timestamp: ${draft.timestamp}\nWatched (self-reported): ${draft.watched}\nPracticed (self-reported): ${draft.practiced}\n\n${draft.text}\n`,
      ],
      { type: 'text/plain;charset=utf-8' },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${resource.id}-account-notes.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const edit = (patch: Partial<StudyDraft>) => {
    setDraft((v) => ({ ...v, ...patch }));
    setDirty(true);
  };
  async function loadNote(signal: AbortSignal) {
    const value = await accountNote(resource.id, undefined, options(signal));
    if (signal.aborted) return;
    if (!dirty) apply(value);
    else {
      setNote(value);
      setMessage(
        'Latest account version reviewed below. Your draft is retained; choose which version to use before saving.',
      );
    }
    if (!dirty)
      setMessage(
        value.note
          ? 'Account notes loaded.'
          : 'No account notes yet. Write here or explicitly copy your browser draft.',
      );
  }
  async function loadQueue(signal: AbortSignal) {
    const value = await accountQueue(undefined, options(signal));
    if (signal.aborted) return;
    setQueue(value);
    setMessage('Account Watch later loaded. Browser queue is unchanged.');
    const resolved = await resolveDeviceResources(value.ids, signal);
    if (signal.aborted) return;
    const found: Record<string, string> = {};
    for (const item of resolved.items.filter((i) => i.kind === 'Video'))
      found[item.id] = item.title;
    setTitles(found);
  }
  function mutateQueue(ids: string[]) {
    if (!queue) return;
    void run(async (signal) => {
      const value = await accountQueue(
        { expected_revision: queue.revision, ids },
        options(signal),
      );
      if (!signal.aborted) {
        setQueue(value);
        setMessage('Account Watch later saved.');
      }
    });
  }
  return (
    <div className="account-study-editor" aria-busy={busy}>
      <p className="video-local-scope">
        Private to this account. Saves are explicit; activity check-ins do not
        measure mastery. Download unsaved work before signing out or switching
        accounts.
      </p>
      {!sessionReady && (
        <p role="status">
          Account verification is paused. Your editor draft is retained;
          download it or wait for verification before saving.
        </p>
      )}
      <div className="video-note-actions">
        <button
          className="detail-save"
          type="button"
          disabled={busy || blocked}
          onClick={() => void run(loadNote)}
        >
          Load latest account notes
        </button>
        <button
          className="detail-save"
          type="button"
          disabled={busy || blocked || !note}
          onClick={() => {
            if (
              dirty &&
              !window.confirm(
                'Replace the account editor draft with this browser draft? Account storage changes only when you save.',
              )
            )
              return;
            setDraft({ ...browserDraft });
            setDirty(true);
            setMessage(
              'Browser draft copied into the account editor. Review it, then choose Save to account.',
            );
          }}
        >
          Copy browser draft to editor
        </button>
      </div>
      {note && (
        <>
          <label htmlFor="account-lesson-note">Account lesson notes</label>
          <textarea
            id="account-lesson-note"
            rows={6}
            maxLength={8000}
            value={draft.text}
            disabled={busy || blocked}
            onChange={(e) => edit({ text: e.target.value })}
          />
          <label htmlFor="account-lesson-time">
            Manual timestamp (optional)
          </label>
          <input
            id="account-lesson-time"
            aria-invalid={invalidTime}
            aria-describedby="account-time-help"
            maxLength={8}
            placeholder="12:30"
            value={draft.timestamp}
            disabled={busy || blocked}
            onChange={(e) => edit({ timestamp: e.target.value })}
          />
          <p id="account-time-help">
            Use m:ss or h:mm:ss, up to 24 hours. This locator is manual;
            playback is not tracked.
          </p>
          <fieldset className="video-study-markers" disabled={busy || blocked}>
            <legend>Your own account check-in</legend>
            <label>
              <input
                type="checkbox"
                checked={draft.watched}
                onChange={(e) => edit({ watched: e.target.checked })}
              />{' '}
              I watched this lesson
            </label>
            <label>
              <input
                type="checkbox"
                checked={draft.practiced}
                onChange={(e) => edit({ practiced: e.target.checked })}
              />{' '}
              I tried an exercise or explanation
            </label>
          </fieldset>
          {dirty && (
            <details className="account-study-latest">
              <summary>Review last loaded account version</summary>
              <p>
                Timestamp:{' '}
                {formatStudyTime(note.note?.seconds ?? null) || 'None'} ·
                Watched: {note.note?.watched ? 'Yes' : 'No'} · Practiced:{' '}
                {note.note?.practiced ? 'Yes' : 'No'}
              </p>
              <pre>{note.note?.text ?? 'No stored note.'}</pre>
              <button
                className="detail-save"
                type="button"
                disabled={busy || blocked}
                onClick={() => {
                  if (
                    window.confirm(
                      'Replace this unsaved account draft with the last loaded account version? Download first to keep your current draft.',
                    )
                  )
                    apply(note);
                }}
              >
                Use loaded version
              </button>
            </details>
          )}
          <div className="video-note-actions">
            <button
              className="detail-primary"
              type="button"
              disabled={busy || blocked || !dirty || invalidTime}
              onClick={() =>
                void run(async (signal) => {
                  const value = await accountNote(
                    resource.id,
                    {
                      expected_revision: note.revision,
                      note: toAccountNote(draft),
                    },
                    options(signal),
                  );
                  if (!signal.aborted) {
                    apply(value);
                    setMessage('Notes saved privately in your account.');
                  }
                })
              }
            >
              <ActionIcon name="save" />
              Save to account
            </button>
            <button className="detail-save" type="button" onClick={download}>
              <ActionIcon name="download" />
              Download account draft
            </button>
            <button
              className="detail-save"
              type="button"
              disabled={busy || blocked || !note.note}
              onClick={() => {
                if (
                  !window.confirm(
                    'Remove this lesson’s notes and check-ins from your account? Your editor draft and browser copy are retained.',
                  )
                )
                  return;
                void run(async (signal) => {
                  const value = await accountNote(
                    resource.id,
                    { expected_revision: note.revision, note: null },
                    options(signal),
                  );
                  if (!signal.aborted) {
                    setNote(value);
                    setDirty(true);
                    setMessage(
                      'Account copy removed. Your editor draft is retained; download it or save to account again.',
                    );
                  }
                });
              }}
            >
              Remove account copy
            </button>
          </div>
        </>
      )}
      <h4>Account Watch later</h4>
      <p>
        Up to 20 lessons, in your order. Nothing auto-plays. Unavailable lessons
        can be removed.
      </p>
      <button
        className="detail-save"
        type="button"
        disabled={busy || blocked}
        onClick={() => void run(loadQueue)}
      >
        Load / refresh account queue
      </button>
      {queue && (
        <>
          <div className="video-note-actions">
            <button
              className="detail-save"
              type="button"
              disabled={
                busy ||
                blocked ||
                queue.ids.includes(resource.id) ||
                queue.ids.length >= 20
              }
              onClick={() =>
                mutateQueue(changeQueue(queue.ids, resource.id, 'add'))
              }
            >
              Add lesson to account queue
            </button>
            <button
              className="detail-save"
              type="button"
              disabled={busy || blocked}
              onClick={() => {
                try {
                  const browser = readQueue(window.localStorage);
                  if (browser.status !== 'ready') throw new Error();
                  const next = [
                    ...new Set([...queue.ids, ...(browser.value ?? [])]),
                  ];
                  if (next.length > 20) {
                    setMessage(
                      'Combined queue exceeds 20. Remove lessons before copying.',
                    );
                    return;
                  }
                  if (
                    window.confirm(
                      `Add ${next.length - queue.ids.length} browser lessons to the account queue? Existing order is preserved. Browser data stays unchanged.`,
                    )
                  )
                    mutateQueue(next);
                } catch {
                  setMessage(
                    'Browser queue could not be read. Account queue is unchanged.',
                  );
                }
              }}
            >
              Copy browser queue…
            </button>
          </div>
          <ol className="video-queue-list">
            {queue.ids.map((id, index) => (
              <li key={id}>
                <div className="video-queue-title">
                  {titles[id] || id === resource.id ? (
                    <a
                      href={`/resource/${encodeURIComponent(id)}?from=account-library#resource-video`}
                    >
                      {titles[id] ?? resource.title}
                    </a>
                  ) : (
                    <span>Unavailable lesson ({id})</span>
                  )}
                </div>
                <div className="video-queue-tools">
                  <button
                    type="button"
                    disabled={busy || blocked || index === 0}
                    aria-label={`Move ${titles[id] ?? id} earlier`}
                    onClick={() =>
                      mutateQueue(changeQueue(queue.ids, id, 'up'))
                    }
                  >
                    <ActionIcon name="up" />
                  </button>
                  <button
                    type="button"
                    disabled={busy || blocked || index === queue.ids.length - 1}
                    aria-label={`Move ${titles[id] ?? id} later`}
                    onClick={() =>
                      mutateQueue(changeQueue(queue.ids, id, 'down'))
                    }
                  >
                    <ActionIcon name="down" />
                  </button>
                  <button
                    type="button"
                    disabled={busy || blocked}
                    aria-label={`Remove ${titles[id] ?? id} from account queue`}
                    onClick={() =>
                      mutateQueue(changeQueue(queue.ids, id, 'remove'))
                    }
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ol>
          {queue.ids.length > 0 && (
            <button
              className="detail-save"
              type="button"
              disabled={busy || blocked}
              onClick={() => {
                if (
                  window.confirm(
                    'Clear account Watch later? Lesson notes and browser queue stay unchanged.',
                  )
                )
                  mutateQueue([]);
              }}
            >
              Clear account queue
            </button>
          )}
        </>
      )}
      <p role="status" aria-live="polite">
        {busy ? 'Accessing private account storage…' : message}
      </p>
      {blocked && <a href="/profile">Open Profile</a>}
    </div>
  );
}
