'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  MEMORY_VALUE_MAX_LENGTH,
  type MemoryItem,
  type MemoryKind,
  type MemoryListSnapshot,
} from '@polymatik/domain-types/memory';
import {
  AccountMemoryError,
  createAccountMemoryItem,
  deleteAccountMemoryItem,
  exportMemorySnapshot,
  loadAccountMemory,
  patchAccountMemoryItem,
  updateAccountMemorySettings,
} from '../src/account-memory';

const KIND_LABELS: Record<MemoryKind, string> = {
  interest: 'Topic / interest',
  thinker: 'Thinker / creator',
  work: 'Book / work',
  goal: 'Learning goal',
  depth: 'Desired depth',
  format: 'Preferred format',
  inferred_preference: 'Inferred preference',
  semantic: 'Confirmed note',
};

const EXPLICIT_KINDS: readonly MemoryKind[] = [
  'interest',
  'thinker',
  'work',
  'goal',
  'depth',
  'format',
  'semantic',
];

export default function AccountMemory({
  accountId,
  disabled = false,
}: {
  accountId: string;
  disabled?: boolean;
}) {
  return (
    <AccountMemoryInner
      key={accountId}
      accountId={accountId}
      disabled={disabled}
    />
  );
}

function AccountMemoryInner({
  accountId,
  disabled,
}: {
  accountId: string;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<MemoryListSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [kind, setKind] = useState<MemoryKind>('goal');
  const [value, setValue] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [notice, setNotice] = useState(
    'Open your memory controls to inspect, confirm, correct, disable, export, or delete what Polymatik remembers.',
  );
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  function startRequest() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    return controller.signal;
  }

  function handleError(error: unknown, fallback: string) {
    if (error instanceof AccountMemoryError) {
      if (error.code === 'MEMORY_CONFLICT') {
        setConflict(true);
        setNotice(
          'Your memory changed in another tab or device. Reload your memory before making further edits.',
        );
        return;
      }
      if (error.code === 'MEMORY_LIMIT') {
        setNotice('Account memory supports up to 100 active items.');
        return;
      }
      if (error.code === 'UNAUTHORIZED' || error.code === 'ACCOUNT_CHANGED') {
        setSnapshot(null);
        setNotice(
          'Your session changed. Reload this page or sign in again to access memory controls.',
        );
        return;
      }
    }
    setNotice(fallback);
  }

  async function refresh() {
    if (busy || disabled) return;
    const signal = startRequest();
    setBusy(true);
    setConflict(false);
    setNotice('Loading your account memory…');
    try {
      const next = await loadAccountMemory({ accountId, signal });
      if (signal.aborted) return;
      setSnapshot(next);
      setOpen(true);
      setNotice(
        next.memory_enabled
          ? `Loaded ${next.items.length} memory ${next.items.length === 1 ? 'item' : 'items'}.`
          : 'Memory for agent context is paused. You can still browse, learn, and edit saved items.',
      );
    } catch (error) {
      if (!signal.aborted) {
        handleError(
          error,
          'Account memory is unavailable right now. Your other tools still work.',
        );
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function toggleEnabled() {
    if (!snapshot || busy || disabled || conflict) return;
    const signal = startRequest();
    setBusy(true);
    try {
      const next = await updateAccountMemorySettings(
        {
          expected_revision: snapshot.settings_revision,
          memory_enabled: !snapshot.memory_enabled,
        },
        { accountId, signal },
      );
      if (signal.aborted) return;
      setSnapshot({
        ...snapshot,
        memory_enabled: next.memory_enabled,
        settings_revision: next.settings_revision,
      });
      setNotice(
        next.memory_enabled
          ? 'Enabled approved memory for future agent context.'
          : 'Paused memory for agent context. Existing items remain editable here.',
      );
    } catch (error) {
      if (!signal.aborted) {
        handleError(error, 'Could not update your memory setting right now.');
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!snapshot || busy || disabled || conflict) return;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > MEMORY_VALUE_MAX_LENGTH) {
      setNotice(
        `Enter between 1 and ${MEMORY_VALUE_MAX_LENGTH} characters without control characters.`,
      );
      return;
    }
    const signal = startRequest();
    setBusy(true);
    try {
      const created = await createAccountMemoryItem(
        {
          kind,
          value: trimmed,
          origin: 'user_selected',
          consent_scope: 'agent_context',
        },
        { accountId, signal },
      );
      if (signal.aborted) return;
      setSnapshot({ ...snapshot, items: [created, ...snapshot.items] });
      setValue('');
      setNotice('Added confirmed memory item.');
    } catch (error) {
      if (!signal.aborted) {
        handleError(error, 'Could not add that memory item right now.');
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function applyPatch(
    item: MemoryItem,
    patch: {
      value?: string;
      confirmed?: boolean;
      consent_scope?: 'profile' | 'agent_context' | 'disabled';
    },
    successMessage: string,
  ) {
    if (!snapshot || busy || disabled || conflict) return;
    const signal = startRequest();
    setBusy(true);
    try {
      const updated = await patchAccountMemoryItem(
        item.memory_id,
        { expected_revision: item.revision, ...patch },
        { accountId, signal },
      );
      if (signal.aborted) return;
      setSnapshot({
        ...snapshot,
        items: snapshot.items.map((row) =>
          row.memory_id === updated.memory_id ? updated : row,
        ),
      });
      setEditingId(null);
      setEditDraft('');
      setNotice(successMessage);
    } catch (error) {
      if (!signal.aborted) {
        handleError(error, 'Could not update that memory item right now.');
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleDelete(item: MemoryItem) {
    if (!snapshot || busy || disabled || conflict) return;
    if (
      !window.confirm(
        'Delete this memory item? It will immediately stop appearing in agent context.',
      )
    ) {
      return;
    }
    const signal = startRequest();
    setBusy(true);
    try {
      await deleteAccountMemoryItem(
        item.memory_id,
        { expected_revision: item.revision },
        { accountId, signal },
      );
      if (signal.aborted) return;
      setSnapshot({
        ...snapshot,
        items: snapshot.items.filter((row) => row.memory_id !== item.memory_id),
      });
      if (editingId === item.memory_id) {
        setEditingId(null);
        setEditDraft('');
      }
      setNotice('Deleted memory item from your account.');
    } catch (error) {
      if (!signal.aborted) {
        handleError(error, 'Could not delete that memory item right now.');
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  function handleExport() {
    if (!snapshot) return;
    const url = URL.createObjectURL(
      new Blob([exportMemorySnapshot(snapshot)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'polymatik-account-memory.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice('Exported your account memory as JSON.');
  }

  return (
    <section
      className="profile-section account-memory"
      aria-labelledby="profile-memory-title"
    >
      <p className="eyebrow">04 / PERSONAL MEMORY</p>
      <h2 id="profile-memory-title">What Polymatik remembers.</h2>
      <p>
        Inspect explicit and inferred preferences, confirm or correct items,
        pause agent context, or delete anything permanently. Memory never proves
        mastery.
      </p>

      <div className="video-note-actions">
        {!open ? (
          <button
            type="button"
            className="detail-save"
            disabled={busy || disabled}
            onClick={() => void refresh()}
          >
            Open memory controls
          </button>
        ) : (
          <>
            <button
              type="button"
              className="detail-save"
              disabled={busy || disabled}
              onClick={() => void refresh()}
            >
              {conflict ? 'Reload account memory' : 'Refresh memory'}
            </button>
            {snapshot && (
              <button
                type="button"
                className="detail-save"
                disabled={busy || disabled || conflict}
                onClick={() => void toggleEnabled()}
              >
                {snapshot.memory_enabled
                  ? 'Pause agent memory'
                  : 'Resume agent memory'}
              </button>
            )}
            {snapshot && (
              <button
                type="button"
                className="detail-save"
                disabled={busy || disabled}
                onClick={handleExport}
              >
                Export JSON
              </button>
            )}
            <button
              type="button"
              className="detail-save"
              onClick={() => {
                active.current?.abort();
                setOpen(false);
                setSnapshot(null);
                setConflict(false);
                setEditingId(null);
              }}
            >
              Hide memory
            </button>
          </>
        )}
      </div>

      {open && snapshot && (
        <div className="account-memory-body">
          <p className="profile-caption">
            Agent memory status:{' '}
            <strong>{snapshot.memory_enabled ? 'Active' : 'Paused'}</strong> ·{' '}
            {snapshot.items.length} of 100 items
          </p>

          <form
            className="account-memory-form"
            onSubmit={(e) => void handleAdd(e)}
          >
            <label htmlFor="memory-kind">Category</label>
            <select
              id="memory-kind"
              value={kind}
              disabled={busy || disabled || conflict}
              onChange={(e) => setKind(e.target.value as MemoryKind)}
            >
              {EXPLICIT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </select>
            <label htmlFor="memory-value">Preference or learning goal</label>
            <input
              id="memory-value"
              type="text"
              value={value}
              maxLength={MEMORY_VALUE_MAX_LENGTH}
              disabled={busy || disabled || conflict}
              onChange={(e) => setValue(e.target.value)}
              placeholder="e.g. Prefer derivations before numerical shortcuts"
            />
            <button
              type="submit"
              className="detail-primary"
              disabled={busy || disabled || conflict || !value.trim()}
            >
              Add confirmed memory
            </button>
          </form>

          {snapshot.items.length === 0 ? (
            <p className="profile-caption">
              No saved memory items yet. You can add explicit preferences above
              or keep memory empty.
            </p>
          ) : (
            <ul className="account-memory-list" aria-label="Saved memory items">
              {snapshot.items.map((item) => {
                const isEditing = editingId === item.memory_id;
                return (
                  <li key={item.memory_id} className="account-memory-item">
                    <div className="account-memory-meta">
                      <span className="eyebrow">{KIND_LABELS[item.kind]}</span>
                      <span
                        className="account-memory-badge"
                        data-confirmed={item.confirmed ? 'true' : 'false'}
                      >
                        {item.confirmed
                          ? 'Confirmed'
                          : `Inferred (${Math.round(item.confidence * 100)}%)`}
                      </span>
                      <span className="profile-caption">
                        Scope: {item.consent_scope}
                      </span>
                    </div>
                    {isEditing ? (
                      <div className="account-memory-edit">
                        <input
                          type="text"
                          aria-label={`Correct ${KIND_LABELS[item.kind]}`}
                          value={editDraft}
                          maxLength={MEMORY_VALUE_MAX_LENGTH}
                          disabled={busy || disabled || conflict}
                          onChange={(e) => setEditDraft(e.target.value)}
                        />
                        <div className="video-note-actions">
                          <button
                            type="button"
                            className="detail-primary"
                            disabled={
                              busy || disabled || conflict || !editDraft.trim()
                            }
                            onClick={() =>
                              void applyPatch(
                                item,
                                { value: editDraft.trim(), confirmed: true },
                                'Saved your correction and marked it confirmed.',
                              )
                            }
                          >
                            Save correction
                          </button>
                          <button
                            type="button"
                            className="detail-save"
                            onClick={() => {
                              setEditingId(null);
                              setEditDraft('');
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="account-memory-value">{item.value}</p>
                    )}
                    {item.source_ref && (
                      <p className="profile-caption">
                        Source: {item.source_ref}
                      </p>
                    )}
                    {!isEditing && (
                      <div className="video-note-actions">
                        {!item.confirmed && (
                          <button
                            type="button"
                            className="detail-primary"
                            disabled={busy || disabled || conflict}
                            onClick={() =>
                              void applyPatch(
                                item,
                                { confirmed: true },
                                'Confirmed memory item.',
                              )
                            }
                          >
                            Confirm
                          </button>
                        )}
                        <button
                          type="button"
                          className="detail-save"
                          disabled={busy || disabled || conflict}
                          onClick={() => {
                            setEditingId(item.memory_id);
                            setEditDraft(item.value);
                          }}
                        >
                          Correct
                        </button>
                        <button
                          type="button"
                          className="detail-save"
                          disabled={busy || disabled || conflict}
                          onClick={() =>
                            void applyPatch(
                              item,
                              {
                                consent_scope:
                                  item.consent_scope === 'disabled'
                                    ? 'agent_context'
                                    : 'disabled',
                              },
                              item.consent_scope === 'disabled'
                                ? 'Re-enabled item for agent context.'
                                : 'Disabled item from agent context.',
                            )
                          }
                        >
                          {item.consent_scope === 'disabled'
                            ? 'Enable for agent'
                            : 'Disable for agent'}
                        </button>
                        <button
                          type="button"
                          className="detail-save"
                          disabled={busy || disabled || conflict}
                          onClick={() => void handleDelete(item)}
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <p className="profile-notice" role="status" aria-live="polite">
        {notice}
      </p>
    </section>
  );
}
