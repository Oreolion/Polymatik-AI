'use client';
import { useEffect, useRef, useState } from 'react';
import type { PathProgress } from '../../../packages/domain-types/src/learning-path';
import type { LearningNotebook } from '../src/learning-desk';
import { starterPath } from '../src/learning-path';
import {
  AccountLearnError,
  accountLearnPath,
  mergeLearnPathRecord,
  toLearnPathRecord,
} from '../src/account-learn';
import { useManagedClient, type AuthClient } from './use-managed-client';

export default function AccountLearn({
  progress,
  notebook,
  onApply,
}: {
  progress: PathProgress;
  notebook: LearningNotebook;
  onApply: (progress: PathProgress, notebook: LearningNotebook) => void;
}) {
  const [open, setOpen] = useState(false);
  const [openedOnce, setOpenedOnce] = useState(false);
  return (
    <section
      className="learning-account-card"
      aria-label="Private account learning sync"
    >
      <div className="learning-account-copy">
        <p className="eyebrow">CONTINUE ON ANOTHER DEVICE</p>
        <h3>Account learning sync</h3>
        <p>
          Explicitly save or reload this path&apos;s progress and reflections on
          your signed-in account so web and mobile stay in sync. Nothing syncs
          in the background, and progress never scores mastery.
        </p>
      </div>
      <div className="learning-account-toggle">
        <button
          className="detail-save"
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpenedOnce(true);
            setOpen(!open);
          }}
        >
          {open ? 'Hide account sync' : 'Open account sync'}
        </button>
      </div>
      <div className="learning-account-drawer" hidden={!open}>
        {openedOnce && (
          <ManagedLearn
            progress={progress}
            notebook={notebook}
            onApply={onApply}
          />
        )}
      </div>
    </section>
  );
}

function ManagedLearn(props: {
  progress: PathProgress;
  notebook: LearningNotebook;
  onApply: (progress: PathProgress, notebook: LearningNotebook) => void;
}) {
  const { client, loadFailed } = useManagedClient();
  if (loadFailed) {
    return (
      <p role="alert">
        Account tools could not load. Your browser work is unchanged.{' '}
        <a href="/profile">Open Profile to retry</a>.
      </p>
    );
  }
  return client ? (
    <SessionLearn {...props} client={client} />
  ) : (
    <p role="status">Checking account…</p>
  );
}

function SessionLearn({
  client,
  ...props
}: {
  client: AuthClient;
  progress: PathProgress;
  notebook: LearningNotebook;
  onApply: (progress: PathProgress, notebook: LearningNotebook) => void;
}) {
  const { data, isPending, error } = client.useSession();
  if (isPending && !data?.user) return <p role="status">Checking account…</p>;
  if (!data?.user) {
    return (
      <p>
        <a href="/sign-in">Sign in</a> to save or load this learning path across
        devices. Browser progress stays here.
      </p>
    );
  }
  return (
    <LearnAccountEditor
      key={data.user.id}
      {...props}
      accountId={data.user.id}
      sessionReady={!isPending && !error}
    />
  );
}

function LearnAccountEditor({
  progress,
  notebook,
  onApply,
  accountId,
  sessionReady,
}: {
  progress: PathProgress;
  notebook: LearningNotebook;
  onApply: (progress: PathProgress, notebook: LearningNotebook) => void;
  accountId: string;
  sessionReady: boolean;
}) {
  const [revision, setRevision] = useState<string | null>(null);
  const [hasRecord, setHasRecord] = useState(false);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState(
    'Account path records only load or save when you choose an action below.',
  );
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  function startRequest() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    return controller.signal;
  }

  async function handleLoad() {
    if (busy || !sessionReady) return;
    const signal = startRequest();
    setBusy(true);
    setConflict(false);
    setMessage('Loading account learning path…');
    try {
      const snapshot = await accountLearnPath(starterPath.id, undefined, {
        accountId,
        signal,
      });
      if (signal.aborted) return;
      setRevision(snapshot.revision);
      if (snapshot.record) {
        const merged = mergeLearnPathRecord(snapshot.record);
        onApply(merged.progress, merged.notebook);
        setHasRecord(true);
        setMessage('Loaded your saved learning path from your account.');
      } else {
        setHasRecord(false);
        setMessage(
          'No saved learning path record is stored on your account yet.',
        );
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof AccountLearnError) {
        if (error.code === 'UNAUTHORIZED' || error.code === 'ACCOUNT_CHANGED') {
          setMessage(
            'Your session changed. Reload this page or sign in again before syncing.',
          );
          return;
        }
      }
      setMessage(
        'Could not load your account learning path right now. Your current work is unchanged.',
      );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleSave() {
    if (busy || !sessionReady) return;
    const signal = startRequest();
    setBusy(true);
    setConflict(false);
    setMessage('Saving learning path to your account…');
    try {
      const snapshot = await accountLearnPath(
        starterPath.id,
        {
          expected_revision: revision,
          record: toLearnPathRecord(progress, notebook),
        },
        { accountId, signal },
      );
      if (signal.aborted) return;
      setRevision(snapshot.revision);
      setHasRecord(snapshot.record !== null);
      setMessage('Saved path progress and reflections to your account.');
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof AccountLearnError) {
        if (error.code === 'LEARN_CONFLICT') {
          setConflict(true);
          setMessage(
            'Your account copy changed on another device or tab. Current edits are kept; reload the account copy before saving again.',
          );
          return;
        }
        if (error.code === 'LEARN_LIMIT') {
          setMessage(
            'Account learning records support up to 50 learning paths.',
          );
          return;
        }
        if (error.code === 'UNAUTHORIZED' || error.code === 'ACCOUNT_CHANGED') {
          setMessage(
            'Your session changed. Reload this page or sign in again before saving.',
          );
          return;
        }
      }
      setMessage(
        'Could not save your learning path right now. Your current work is unchanged.',
      );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleClear() {
    if (busy || !sessionReady || !hasRecord) return;
    if (
      !window.confirm(
        'Remove the saved learning path record from your account? Local tab and browser progress stay unchanged.',
      )
    ) {
      return;
    }
    const signal = startRequest();
    setBusy(true);
    setConflict(false);
    setMessage('Clearing saved account learning path…');
    try {
      const snapshot = await accountLearnPath(
        starterPath.id,
        { expected_revision: revision, record: null },
        { accountId, signal },
      );
      if (signal.aborted) return;
      setRevision(snapshot.revision);
      setHasRecord(false);
      setMessage(
        'Cleared the saved path record from your account. Local work stays here until reset.',
      );
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof AccountLearnError) {
        if (error.code === 'LEARN_CONFLICT') {
          setConflict(true);
          setMessage(
            'Your account copy changed elsewhere. Reload the account copy before clearing.',
          );
          return;
        }
        if (error.code === 'UNAUTHORIZED' || error.code === 'ACCOUNT_CHANGED') {
          setMessage(
            'Your session changed. Reload this page or sign in again before clearing.',
          );
          return;
        }
      }
      setMessage('Could not clear the saved account learning path right now.');
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  return (
    <div className="learning-account-panel">
      <div className="video-note-actions">
        <button
          type="button"
          className="detail-primary"
          disabled={busy || !sessionReady || conflict}
          onClick={() => void handleSave()}
        >
          {busy ? 'Working…' : 'Save to account'}
        </button>
        <button
          type="button"
          className="detail-save"
          disabled={busy || !sessionReady}
          onClick={() => void handleLoad()}
        >
          {conflict ? 'Reload account copy' : 'Load from account'}
        </button>
        {hasRecord && (
          <button
            type="button"
            className="detail-save"
            disabled={busy || !sessionReady || conflict}
            onClick={() => void handleClear()}
          >
            Clear account record
          </button>
        )}
      </div>
      <p className="learning-caption" role="status">
        {message}
      </p>
    </div>
  );
}
