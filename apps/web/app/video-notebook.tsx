'use client';
import { useEffect, useRef, useState } from 'react';
import ActionIcon from './action-icon';
import AccountStudy from './account-study';
import {
  manualTimestamp,
  readStudy,
  saveStudy,
  studyKey,
  studySnapshot,
  type StudyDraft,
} from '../src/video-workspace';
import type { WebResource } from '../src/catalog';
import { videoEmbed } from '../src/video';

const empty: StudyDraft = {
  text: '',
  timestamp: '',
  watched: false,
  practiced: false,
};
export default function VideoNotebook({
  resource,
  resumeAccountStudy = false,
}: {
  resource: WebResource;
  resumeAccountStudy?: boolean;
}) {
  const [draft, setDraft] = useState<StudyDraft>(empty);
  const [ready, setReady] = useState(false);
  const [remember, setRemember] = useState(false);
  const [status, setStatus] = useState(
    'Notes stay in this tab until you choose to keep them.',
  );
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const raw = useRef<string | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  function load() {
    try {
      const result = readStudy(window.localStorage, resource.id);
      raw.current = result.raw;
      if (result.status !== 'ready') {
        setConflict(true);
        setStatus(
          'Stored notes could not be read. Your current draft is retained. Download it before clearing or replacing anything.',
        );
        return;
      }
      setDraft(result.value ?? empty);
      setRemember(result.value !== null);
      setDirty(false);
      setConflict(false);
      setStatus(
        result.value
          ? 'Loaded from this browser.'
          : 'Notes stay in this tab until you choose to keep them.',
      );
    } catch {
      setStatus(
        'Browser storage is blocked. You can still write and download notes.',
      );
    }
  }
  useEffect(() => {
    load();
    setReady(true);
  }, [resource.id]); // Component is keyed to the canonical lesson.
  function persist() {
    try {
      const result = saveStudy(
        window.localStorage,
        resource.id,
        draft,
        raw.current,
      );
      if (result === 'saved') {
        raw.current = studySnapshot(draft);
        setRemember(true);
        setDirty(false);
        setConflict(false);
        setStatus('Saved in this browser.');
      } else {
        setConflict(result === 'conflict');
        setStatus(
          result === 'conflict'
            ? 'Another tab changed these notes. Your draft is retained; download it before loading the stored version.'
            : result === 'invalid'
              ? 'Check the manual timestamp before saving.'
              : 'Could not save. Your draft is still here. Retry or download it before leaving.',
        );
      }
    } catch {
      setStatus('Could not save. Retry or download your draft before leaving.');
    }
  }
  useEffect(() => {
    if (!ready || !remember || !dirty || conflict) return;
    const timer = setTimeout(persist, 600);
    return () => clearTimeout(timer);
  }, [draft, ready, remember, dirty, conflict]);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === studyKey(resource.id) || event.key === null) {
        setConflict(true);
        setStatus(
          'Stored notes changed in another tab. Your draft is retained; download it before loading the stored version.',
        );
      }
    };
    window.addEventListener('storage', changed);
    const leaving = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', leaving);
    // Also guard ordinary same-document router links, which may not unload.
    const following = (event: MouseEvent) => {
      if (
        !dirty ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link =
        event.target instanceof Element
          ? event.target.closest('a[href]')
          : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.target === '_blank' ||
        link.hasAttribute('download')
      )
        return;
      const destination = new URL(link.href, window.location.href);
      if (
        destination.origin === window.location.origin &&
        destination.pathname === window.location.pathname &&
        destination.search === window.location.search
      )
        return;
      if (
        !window.confirm(
          'This lesson has unsaved notes or check-ins. Leave anyway? Save or download them first to keep a copy.',
        )
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    document.addEventListener('click', following, true);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener('beforeunload', leaving);
      document.removeEventListener('click', following, true);
    };
  }, [resource.id, dirty]);
  function edit(patch: Partial<StudyDraft>) {
    setDraft((value) => ({ ...value, ...patch }));
    setDirty(true);
    setStatus(
      remember
        ? 'Unsaved changes…'
        : 'Draft in this tab. Download or keep it before leaving.',
    );
  }
  function download() {
    const text = `${resource.title}\n${resource.url}\n${draft.timestamp ? `Manual timestamp: ${draft.timestamp}\n` : ''}Watched (self-reported): ${draft.watched}\nPracticed (self-reported): ${draft.practiced}\n\n${draft.text}\n`;
    const url = URL.createObjectURL(
      new Blob([text], { type: 'text/plain;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `${resource.id}-notes.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const seconds = draft.timestamp ? manualTimestamp(draft.timestamp) : null;
  const sourceAt =
    seconds !== null && videoEmbed(resource)
      ? `${resource.url}&t=${seconds}s`
      : null;
  return (
    <aside className="video-notebook" aria-labelledby="lesson-notes-heading">
      {resumeAccountStudy && (
        <AccountStudy
          key={resource.id}
          resource={resource}
          browserDraft={draft}
          autoResume
        />
      )}
      <p className="eyebrow">MAKE THE IDEA YOURS</p>
      <h3 id="lesson-notes-heading">Your lesson notes</h3>
      <p className="video-local-scope">
        Browser only, separate from your account. Anyone using this browser can
        read stored notes, even after sign-out.
      </p>
      <label htmlFor="lesson-note">
        What clicked? What would you like to test?
      </label>
      <textarea
        id="lesson-note"
        ref={editor}
        value={draft.text}
        maxLength={8000}
        rows={7}
        disabled={!ready}
        onChange={(event) => edit({ text: event.target.value })}
        placeholder="Explain one idea in your own words…"
      />
      <div className="video-note-locator">
        <label htmlFor="lesson-timestamp">
          Manual timestamp <span>(optional)</span>
        </label>
        <input
          id="lesson-timestamp"
          disabled={!ready}
          value={draft.timestamp}
          maxLength={8}
          placeholder="12:30"
          aria-describedby="timestamp-help"
          aria-invalid={draft.timestamp !== '' && seconds === null}
          onChange={(event) => edit({ timestamp: event.target.value })}
        />
        <p id="timestamp-help">
          Use m:ss or h:mm:ss. This is your locator; playback is not tracked.
        </p>
        {sourceAt && (
          <a href={sourceAt} target="_blank" rel="noreferrer">
            Open source at {draft.timestamp} ↗
          </a>
        )}
      </div>
      <fieldset className="video-study-markers" disabled={!ready}>
        <legend>Your own check-in</legend>
        <label>
          <input
            type="checkbox"
            checked={draft.watched}
            onChange={(event) => edit({ watched: event.target.checked })}
          />{' '}
          I watched this lesson
        </label>
        <label>
          <input
            type="checkbox"
            checked={draft.practiced}
            onChange={(event) => edit({ practiced: event.target.checked })}
          />{' '}
          I tried an exercise or explanation
        </label>
        <p>
          Self-reported activity, not a mastery score or recommendation signal.
        </p>
      </fieldset>
      <div className="video-note-actions">
        <button
          type="button"
          className="detail-save"
          disabled={!ready || conflict}
          onClick={persist}
        >
          {remember ? 'Save now / retry' : 'Keep notes in this browser'}
        </button>
        <button
          type="button"
          className="detail-save"
          disabled={!ready}
          onClick={download}
        >
          <ActionIcon name="download" />
          Download notes
        </button>
        {conflict && (
          <button type="button" className="detail-save" onClick={load}>
            Replace draft with stored version
          </button>
        )}
        {(remember || conflict) && (
          <button
            type="button"
            className="detail-save"
            onClick={() => {
              if (
                !window.confirm(
                  'Remove this lesson’s stored notes and check-ins from this browser? Your current draft stays in this tab.',
                )
              )
                return;
              try {
                const current = readStudy(window.localStorage, resource.id);
                if (
                  saveStudy(
                    window.localStorage,
                    resource.id,
                    null,
                    current.raw,
                  ) !== 'saved'
                )
                  throw new Error();
                raw.current = null;
                setRemember(false);
                setConflict(false);
                setDirty(true);
                requestAnimationFrame(() => editor.current?.focus());
                setStatus(
                  'Stored copy removed. This draft is only in this tab.',
                );
              } catch {
                setStatus(
                  'Could not remove the stored copy. Your draft is retained.',
                );
              }
            }}
          >
            Remove stored copy
          </button>
        )}
      </div>
      <p role="status" className="video-note-status">
        {status}
      </p>
      {remember && (
        <p className="video-local-scope">
          Changes auto-save after a short pause. Download a copy for backup;
          browser data can be cleared.
        </p>
      )}
      {!resumeAccountStudy && (
        <AccountStudy
          key={resource.id}
          resource={resource}
          browserDraft={draft}
        />
      )}
    </aside>
  );
}
