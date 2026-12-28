'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AccountLibraryItem } from '@polymatik/domain-types/account-v2';
import {
  SHELF_NAME_MAX_LENGTH,
  normalizeShelfName,
  type ShelfSummary,
} from '@polymatik/domain-types/shelves';
import {
  AccountShelvesError,
  addAccountShelfItem,
  createAccountShelf,
  deleteAccountShelf,
  loadAccountShelves,
  removeAccountShelfItem,
  renameAccountShelf,
} from '../src/account-shelves';
import { readLibraryPage } from '../src/account-library-v2';

export default function AccountShelves({ accountId }: { accountId: string }) {
  // Keyed by accountId so account switches immediately drop prior shelf state.
  return <ShelvesForAccount key={accountId} accountId={accountId} />;
}

function ShelvesForAccount({ accountId }: { accountId: string }) {
  const [open, setOpen] = useState(false);
  const [shelves, setShelves] = useState<ShelfSummary[]>([]);
  const [savedItems, setSavedItems] = useState<AccountLibraryItem[]>([]);
  const [activeShelfId, setActiveShelfId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [renamingShelfId, setRenamingShelfId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedContentId, setSelectedContentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [notice, setNotice] = useState(
    'Group already-saved resources into private named shelves. Removing or deleting a shelf always keeps your saved copies in Account Library.',
  );
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  function nextSignal() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    return controller.signal;
  }

  function handleError(error: unknown, fallback: string) {
    if (error instanceof AccountShelvesError) {
      if (error.code === 'UNAUTHORIZED' || error.code === 'ACCOUNT_CHANGED') {
        setBlocked(true);
        setShelves([]);
        setSavedItems([]);
        setActiveShelfId(null);
        setRenamingShelfId(null);
        setRenameDraft('');
        setConfirmDeleteId(null);
        setNotice(
          'Your account session changed. Open Profile and reload before accessing private shelves.',
        );
        return;
      }
      if (error.code === 'SHELF_CONFLICT') {
        setConflict(true);
        setNotice(
          renamingShelfId
            ? 'This shelf changed in another tab or device. Reload shelves to view the latest version—your unsent shelf name is preserved.'
            : 'This shelf changed in another tab or device. Reload shelves before making further edits.',
        );
        return;
      }
      if (error.code === 'SHELF_LIMIT') {
        setNotice(
          'Shelf limit reached (up to 50 shelves and 100 items per shelf).',
        );
        return;
      }
      if (error.code === 'NOT_FOUND') {
        setNotice(
          'Save this resource in your Account Library before adding it to a shelf, or reload shelves if it was deleted elsewhere.',
        );
        return;
      }
    }
    setNotice(fallback);
  }

  async function refresh() {
    if (busy || blocked) return;
    const signal = nextSignal();
    setBusy(true);
    setConflict(false);
    setConfirmDeleteId(null);
    setNotice('Opening your private shelves…');
    try {
      const [shelfSnap, libPage] = await Promise.all([
        loadAccountShelves({ accountId, signal }),
        readLibraryPage({}, { accountId, signal }).catch(() => ({
          items: [] as AccountLibraryItem[],
          next_cursor: null,
        })),
      ]);
      if (signal.aborted) return;
      setShelves([...shelfSnap.shelves]);
      setSavedItems([...libPage.items]);
      if (libPage.items.length > 0 && !selectedContentId) {
        setSelectedContentId(libPage.items[0]!.id);
      }
      if (
        activeShelfId &&
        !shelfSnap.shelves.some((s) => s.shelf_id === activeShelfId)
      ) {
        setActiveShelfId(null);
      }
      // Keep an unsent rename draft if the shelf still exists so conflict recovery never loses learner input.
      if (
        renamingShelfId &&
        !shelfSnap.shelves.some((s) => s.shelf_id === renamingShelfId)
      ) {
        setRenamingShelfId(null);
        setRenameDraft('');
      }
      setOpen(true);
      setNotice(
        shelfSnap.shelves.length === 0
          ? 'No private shelves yet. Create one to organize your saved resources.'
          : renamingShelfId &&
              shelfSnap.shelves.some((s) => s.shelf_id === renamingShelfId)
            ? `Reloaded ${shelfSnap.shelves.length} private ${shelfSnap.shelves.length === 1 ? 'shelf' : 'shelves'}. Your unsent rename draft is ready to save or cancel.`
            : `Loaded ${shelfSnap.shelves.length} private ${shelfSnap.shelves.length === 1 ? 'shelf' : 'shelves'}.`,
      );
    } catch (error) {
      if (!signal.aborted) {
        handleError(
          error,
          'My shelves is currently unavailable. Your saved resources in Account Library remain fully accessible below.',
        );
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || blocked || conflict) return;
    const cleaned = normalizeShelfName(newName);
    if (!cleaned) {
      setNotice('Use a shelf name between 1 and 80 characters.');
      return;
    }
    const signal = nextSignal();
    setBusy(true);
    try {
      const created = await createAccountShelf(
        { name: cleaned },
        { accountId, signal },
      );
      if (signal.aborted) return;
      setShelves((current) => [created, ...current]);
      setActiveShelfId(created.shelf_id);
      setRenamingShelfId(null);
      setConfirmDeleteId(null);
      setNewName('');
      setNotice(`Created private shelf “${created.name}”.`);
    } catch (error) {
      if (!signal.aborted) {
        handleError(
          error,
          'Could not create the shelf right now. Your saved resources are unchanged.',
        );
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleRename(
    event: FormEvent<HTMLFormElement>,
    shelf: ShelfSummary,
  ) {
    event.preventDefault();
    if (busy || blocked || conflict) return;
    const cleaned = normalizeShelfName(renameDraft);
    if (!cleaned) {
      setNotice('Use a shelf name between 1 and 80 characters.');
      return;
    }
    const signal = nextSignal();
    setBusy(true);
    try {
      const updated = await renameAccountShelf(
        shelf.shelf_id,
        { expected_revision: shelf.revision, name: cleaned },
        { accountId, signal },
      );
      if (signal.aborted) return;
      setShelves((current) =>
        current.map((s) => (s.shelf_id === updated.shelf_id ? updated : s)),
      );
      setRenamingShelfId(null);
      setRenameDraft('');
      setNotice(`Renamed shelf to “${updated.name}”.`);
    } catch (error) {
      if (!signal.aborted) {
        handleError(error, 'Could not rename this shelf right now.');
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleDelete(shelf: ShelfSummary) {
    if (busy || blocked || conflict) return;
    const signal = nextSignal();
    setBusy(true);
    try {
      await deleteAccountShelf(
        shelf.shelf_id,
        { expected_revision: shelf.revision },
        { accountId, signal },
      );
      if (signal.aborted) return;
      setShelves((current) =>
        current.filter((s) => s.shelf_id !== shelf.shelf_id),
      );
      setActiveShelfId(null);
      setRenamingShelfId(null);
      setRenameDraft('');
      setConfirmDeleteId(null);
      setNotice(
        `Deleted shelf “${shelf.name}”. Every saved resource, other shelf membership, and study note remains in Account Library.`,
      );
    } catch (error) {
      if (!signal.aborted) {
        handleError(error, 'Could not delete this shelf right now.');
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleAddItem(shelf: ShelfSummary) {
    if (busy || blocked || conflict || !selectedContentId) return;
    const signal = nextSignal();
    setBusy(true);
    try {
      const updated = await addAccountShelfItem(
        shelf.shelf_id,
        {
          expected_revision: shelf.revision,
          content_id: selectedContentId,
        },
        { accountId, signal },
      );
      if (signal.aborted) return;
      setShelves((current) =>
        current.map((s) => (s.shelf_id === updated.shelf_id ? updated : s)),
      );
      const alreadyExisted = shelf.items.some(
        (i) => i.content_id === selectedContentId,
      );
      setNotice(
        alreadyExisted
          ? `Already on “${updated.name}” (${updated.item_count} ${updated.item_count === 1 ? 'item' : 'items'}).`
          : `Added to “${updated.name}” (${updated.item_count} ${updated.item_count === 1 ? 'item' : 'items'}).`,
      );
    } catch (error) {
      if (!signal.aborted) {
        handleError(
          error,
          'Could not add this saved resource to the shelf right now.',
        );
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleRemoveItem(shelf: ShelfSummary, contentId: string) {
    if (busy || blocked || conflict) return;
    const signal = nextSignal();
    setBusy(true);
    try {
      const updated = await removeAccountShelfItem(
        shelf.shelf_id,
        contentId,
        { expected_revision: shelf.revision },
        { accountId, signal },
      );
      if (signal.aborted) return;
      setShelves((current) =>
        current.map((s) => (s.shelf_id === updated.shelf_id ? updated : s)),
      );
      setNotice(
        `Removed from “${updated.name}”. Your saved resource and any other shelf memberships remain intact.`,
      );
    } catch (error) {
      if (!signal.aborted) {
        handleError(
          error,
          'Could not remove this item from the shelf right now.',
        );
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  const savedById = new Map(savedItems.map((item) => [item.id, item]));
  const activeShelf = shelves.find((s) => s.shelf_id === activeShelfId) ?? null;

  return (
    <section
      id="my-shelves"
      className="profile-section account-shelves"
      aria-labelledby="my-shelves-title"
      aria-busy={busy || undefined}
    >
      <div className="account-library-heading">
        <p className="eyebrow">MY SHELVES</p>
        <span className="account-library-privacy">Private to this account</span>
      </div>
      <h2 id="my-shelves-title">Organize what belongs together.</h2>
      <p>
        Create private named shelves for resources you have already saved. A
        resource can belong to multiple shelves, and removing or deleting a
        shelf never deletes your Library save.
      </p>

      {!open ? (
        <div className="video-note-actions">
          <button
            type="button"
            className="detail-save"
            disabled={busy || blocked}
            onClick={() => void refresh()}
          >
            Open my shelves
          </button>
        </div>
      ) : (
        <>
          <form
            className="shelf-create-form"
            onSubmit={(event) => void handleCreate(event)}
          >
            <label htmlFor="new-shelf-name">New shelf name</label>
            <div className="shelf-create-row">
              <input
                id="new-shelf-name"
                type="text"
                maxLength={SHELF_NAME_MAX_LENGTH}
                value={newName}
                disabled={busy || blocked || conflict}
                placeholder="For example: Feedback across systems"
                onChange={(e) => setNewName(e.target.value)}
              />
              <button
                type="submit"
                className="detail-primary"
                disabled={busy || blocked || conflict}
              >
                Create shelf
              </button>
              <button
                type="button"
                className="detail-save"
                disabled={busy || blocked}
                onClick={() => void refresh()}
              >
                {conflict ? 'Reload shelves' : 'Refresh shelves'}
              </button>
            </div>
          </form>

          {shelves.length === 0 ? (
            <div className="account-library-empty">
              <h3>No shelves yet.</h3>
              <p>
                Name a shelf above to gather saved resources around a question
                or theme.
              </p>
            </div>
          ) : (
            <ul className="shelf-grid" aria-label="Your private shelves">
              {shelves.map((shelf) => {
                const isOpen = shelf.shelf_id === activeShelfId;
                return (
                  <li key={shelf.shelf_id} className="shelf-card">
                    <div className="shelf-card-head">
                      <div>
                        <h3>{shelf.name}</h3>
                        <p className="profile-caption">
                          {shelf.item_count}{' '}
                          {shelf.item_count === 1 ? 'item' : 'items'}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="detail-save"
                        aria-expanded={isOpen}
                        onClick={() => {
                          setConfirmDeleteId(null);
                          if (isOpen) {
                            setActiveShelfId(null);
                          } else {
                            setActiveShelfId(shelf.shelf_id);
                          }
                        }}
                      >
                        {isOpen ? 'Hide shelf' : 'Open shelf'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {activeShelf && (
            <div
              className="shelf-detail-panel"
              aria-label={`Shelf ${activeShelf.name}`}
            >
              <div className="shelf-detail-head">
                <div>
                  <p className="eyebrow">OPEN SHELF</p>
                  <h3>{activeShelf.name}</h3>
                  <span className="profile-caption">
                    {activeShelf.item_count}{' '}
                    {activeShelf.item_count === 1 ? 'item' : 'items'}
                  </span>
                </div>
                <div className="shelf-manage-actions">
                  <button
                    type="button"
                    className="detail-save"
                    disabled={busy || blocked || conflict}
                    onClick={() => {
                      setConfirmDeleteId(null);
                      if (renamingShelfId === activeShelf.shelf_id) {
                        setRenamingShelfId(null);
                        setRenameDraft('');
                      } else {
                        setRenamingShelfId(activeShelf.shelf_id);
                        setRenameDraft(activeShelf.name);
                      }
                    }}
                  >
                    {renamingShelfId === activeShelf.shelf_id
                      ? 'Cancel rename'
                      : 'Rename shelf'}
                  </button>
                  <button
                    type="button"
                    className="detail-save shelf-danger-button"
                    disabled={busy || blocked || conflict}
                    onClick={() => {
                      setConfirmDeleteId(
                        confirmDeleteId === activeShelf.shelf_id
                          ? null
                          : activeShelf.shelf_id,
                      );
                    }}
                  >
                    Delete shelf
                  </button>
                </div>
              </div>

              {renamingShelfId === activeShelf.shelf_id && (
                <form
                  className="shelf-rename-form"
                  onSubmit={(event) => void handleRename(event, activeShelf)}
                >
                  <label htmlFor="rename-shelf-input">Shelf name</label>
                  <div className="shelf-create-row">
                    <input
                      id="rename-shelf-input"
                      type="text"
                      maxLength={SHELF_NAME_MAX_LENGTH}
                      value={renameDraft}
                      disabled={busy || blocked}
                      onChange={(e) => setRenameDraft(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="detail-primary"
                      disabled={busy || blocked || conflict}
                    >
                      Save name
                    </button>
                    <button
                      type="button"
                      className="detail-save"
                      disabled={busy || blocked}
                      onClick={() => {
                        setRenamingShelfId(null);
                        setRenameDraft('');
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {confirmDeleteId === activeShelf.shelf_id && (
                <div className="shelf-delete-confirm" role="alertdialog">
                  <p>
                    Deleting “{activeShelf.name}” removes only this shelf
                    grouping. Every saved resource, other shelf membership, and
                    study note stays in your Account Library.
                  </p>
                  <div className="shelf-manage-actions">
                    <button
                      type="button"
                      className="detail-primary shelf-danger-confirm"
                      disabled={busy || blocked || conflict}
                      onClick={() => void handleDelete(activeShelf)}
                    >
                      Confirm delete shelf
                    </button>
                    <button
                      type="button"
                      className="detail-save"
                      disabled={busy || blocked}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Keep shelf
                    </button>
                  </div>
                </div>
              )}

              {savedItems.length > 0 ? (
                <div className="shelf-add-bar">
                  <label htmlFor="shelf-add-select">
                    Add from your saved Library
                  </label>
                  <div className="shelf-create-row">
                    <select
                      id="shelf-add-select"
                      value={selectedContentId}
                      disabled={busy || blocked || conflict}
                      onChange={(e) => setSelectedContentId(e.target.value)}
                    >
                      {savedItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.resource?.title ?? item.id}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="detail-primary"
                      disabled={
                        busy || blocked || conflict || !selectedContentId
                      }
                      onClick={() => void handleAddItem(activeShelf)}
                    >
                      Add to shelf
                    </button>
                  </div>
                </div>
              ) : (
                <p className="profile-caption">
                  Save resources to your Account Library first, then add them to
                  this shelf.
                </p>
              )}

              {activeShelf.items.length === 0 ? (
                <p className="profile-caption">
                  This shelf is empty. Choose a saved resource above to add it.
                </p>
              ) : (
                <ul className="shelf-items-list">
                  {activeShelf.items.map((entry) => {
                    const resolved = savedById.get(entry.content_id)?.resource;
                    const otherShelves = shelves
                      .filter(
                        (s) =>
                          s.shelf_id !== activeShelf.shelf_id &&
                          s.items.some(
                            (item) => item.content_id === entry.content_id,
                          ),
                      )
                      .map((s) => s.name);
                    return (
                      <li key={entry.content_id}>
                        <div className="shelf-item-info">
                          <a
                            href={`/resource/${encodeURIComponent(entry.content_id)}?from=account-library`}
                          >
                            {resolved?.title ?? entry.content_id}
                          </a>
                          <span>
                            {resolved
                              ? `${resolved.topic} · ${resolved.kind} · ${resolved.publisher}`
                              : `Saved reference: ${entry.content_id}`}
                          </span>
                          {otherShelves.length > 0 && (
                            <span className="shelf-item-other">
                              Also on: {otherShelves.join(', ')}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="detail-save"
                          disabled={busy || blocked || conflict}
                          onClick={() =>
                            void handleRemoveItem(activeShelf, entry.content_id)
                          }
                        >
                          Remove from shelf
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="profile-caption">
                Removing an item from a shelf never deletes your underlying save
                or study notes.
              </p>
            </div>
          )}
        </>
      )}

      <p role="status" aria-live="polite" className="learning-caption">
        {notice}
      </p>
      {blocked && (
        <a className="detail-save" href="/profile">
          Open Profile
        </a>
      )}
    </section>
  );
}
