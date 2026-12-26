'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ACCOUNT_DELETE_CONFIRMATION,
  AccountPrivacyError,
  deleteAccountData,
  exportAccountData,
} from '../src/account-privacy';

export default function AccountPrivacy({
  accountId,
  disabled = false,
  onPurged,
}: {
  accountId: string;
  disabled?: boolean;
  onPurged: () => Promise<void> | void;
}) {
  return (
    <AccountPrivacyInner
      key={accountId}
      accountId={accountId}
      disabled={disabled}
      onPurged={onPurged}
    />
  );
}

function AccountPrivacyInner({
  accountId,
  disabled,
  onPurged,
}: {
  accountId: string;
  disabled: boolean;
  onPurged: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null);
  const [showDelete, setShowDelete] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [notice, setNotice] = useState(
    'Download a portable JSON copy of your saved Library, interests, study notes, learning paths, and memory, or permanently purge your account data.',
  );
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  function nextSignal() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    return controller.signal;
  }

  async function handleExport() {
    if (busy || disabled) return;
    const signal = nextSignal();
    setBusy('export');
    setNotice('Preparing your account data archive…');
    try {
      const archive = await exportAccountData({ accountId, signal });
      if (signal.aborted) return;
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(archive, null, 2)], {
          type: 'application/json',
        }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = 'polymatik-account-export.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(
        `Exported ${archive.saved_items.length} saved items, ${archive.video_notes.length} video notes, ${archive.learning_paths.length} learning paths, and ${archive.memory.items.length} memory items.`,
      );
    } catch (error) {
      if (signal.aborted) return;
      if (
        error instanceof AccountPrivacyError &&
        (error.code === 'UNAUTHORIZED' || error.code === 'ACCOUNT_CHANGED')
      ) {
        setNotice(
          'Your session changed. Reload this page or sign in again before exporting.',
        );
        return;
      }
      setNotice(
        'Could not export your account data right now. Please try again.',
      );
    } finally {
      if (!signal.aborted) setBusy(null);
    }
  }

  async function handleDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || disabled) return;
    if (confirmText.trim() !== ACCOUNT_DELETE_CONFIRMATION) {
      setNotice(
        `Type "${ACCOUNT_DELETE_CONFIRMATION}" exactly to confirm permanent account data deletion.`,
      );
      return;
    }
    if (
      !window.confirm(
        'Permanently delete all saved resources, interests, study notes, learning paths, dismissals, and memory from your Polymatik account? This cannot be undone.',
      )
    ) {
      return;
    }
    const signal = nextSignal();
    setBusy('delete');
    setNotice('Purging your account data…');
    try {
      await deleteAccountData(confirmText.trim(), { accountId, signal });
      if (signal.aborted) return;
      setConfirmText('');
      setShowDelete(false);
      setNotice('Your account data has been permanently deleted. Signing out…');
      await onPurged();
    } catch (error) {
      if (signal.aborted) return;
      if (
        error instanceof AccountPrivacyError &&
        (error.code === 'UNAUTHORIZED' || error.code === 'ACCOUNT_CHANGED')
      ) {
        setNotice(
          'Your session changed. Reload this page or sign in again before deleting.',
        );
        return;
      }
      setNotice(
        'Account deletion could not be completed right now. No partial data was removed.',
      );
    } finally {
      if (!signal.aborted) setBusy(null);
    }
  }

  return (
    <section
      className="profile-section account-privacy"
      aria-labelledby="profile-privacy-title"
    >
      <p className="eyebrow">05 / DATA & PRIVACY</p>
      <h2 id="profile-privacy-title">Your data belongs to you.</h2>
      <p>
        Export everything stored on your account in one JSON file, or
        permanently delete all account records across Library, Interests, Video
        Study, Learn paths, and Memory. Device-only browser saves stay separate.
      </p>

      <div className="video-note-actions">
        <button
          type="button"
          className="detail-save"
          disabled={Boolean(busy) || disabled}
          onClick={() => void handleExport()}
        >
          {busy === 'export' ? 'Exporting…' : 'Export all account data (JSON)'}
        </button>
        <button
          type="button"
          className="detail-save account-privacy-danger-toggle"
          aria-expanded={showDelete}
          disabled={Boolean(busy) || disabled}
          onClick={() => {
            setShowDelete((open) => !open);
            setConfirmText('');
          }}
        >
          {showDelete ? 'Cancel account deletion' : 'Delete account data'}
        </button>
      </div>

      {showDelete && (
        <form
          className="account-privacy-danger"
          onSubmit={(e) => void handleDelete(e)}
        >
          <p>
            <strong>Permanent action:</strong> deletes your saved Library,
            subject interests, feed history, video notes & queue, synced Learn
            paths, and personal memory, then signs you out.
          </p>
          <label htmlFor="account-delete-confirm">
            Type <code>{ACCOUNT_DELETE_CONFIRMATION}</code> to confirm
          </label>
          <input
            id="account-delete-confirm"
            type="text"
            autoComplete="off"
            value={confirmText}
            disabled={Boolean(busy) || disabled}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={ACCOUNT_DELETE_CONFIRMATION}
          />
          <button
            type="submit"
            className="detail-save account-privacy-danger-submit"
            disabled={
              Boolean(busy) ||
              disabled ||
              confirmText.trim() !== ACCOUNT_DELETE_CONFIRMATION
            }
          >
            {busy === 'delete'
              ? 'Deleting account data…'
              : 'Permanently delete account data'}
          </button>
        </form>
      )}

      <p className="profile-notice" role="status" aria-live="polite">
        {notice}
      </p>
    </section>
  );
}
