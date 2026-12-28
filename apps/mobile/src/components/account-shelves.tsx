import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  SHELF_NAME_MAX_LENGTH,
  normalizeShelfName,
  type ShelfSummary,
} from '@polymatik/domain-types/shelves';
import { layout, radii, spacing, typography } from '@polymatik/ui-tokens';
import { useDiscoverySession } from './discovery-session';
import { usePalette } from './use-palette';

/** Opt-in Library → My shelves controls for signed-in mobile learners (Order 4 parity). */
export function MobileAccountShelves() {
  const { colors } = usePalette();
  const session = useDiscoverySession();
  const [open, setOpen] = useState(false);
  const [shelves, setShelves] = useState<ShelfSummary[]>([]);
  const [activeShelfId, setActiveShelfId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState(
    'Create private named shelves for resources you have already saved. Removing or deleting a shelf never deletes your saved copies.',
  );
  const active = useRef<AbortController | null>(null);

  // Immediately clear shelf state and cancel in-flight requests on sign-out or account switch.
  useEffect(() => {
    active.current?.abort();
    setOpen(false);
    setShelves([]);
    setActiveShelfId(null);
    setNewName('');
    setRenamingId(null);
    setRenameDraft('');
    setConflict(false);
    return () => active.current?.abort();
  }, [session.account.signedIn, session.auth.userId]);

  if (!session.account.signedIn) return null;

  function nextSignal(): AbortSignal {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    return controller.signal;
  }

  function announce(message: string) {
    setNotice(message);
    AccessibilityInfo.announceForAccessibility(message);
  }

  function handleFailureStatus(status: string, fallback: string) {
    if (status === 'aborted') return;
    if (status === 'conflict') {
      setConflict(true);
      announce(
        renamingId
          ? 'This shelf changed on another device. Reload shelves to view the latest version—your unsent name is preserved.'
          : 'This shelf changed on another device. Reload shelves before editing again.',
      );
      return;
    }
    if (status === 'limit') {
      announce(
        'Shelf limit reached (up to 50 shelves and 100 items per shelf).',
      );
      return;
    }
    if (status === 'not-found') {
      announce(
        'Save this resource to your Account Library first, or reload shelves if it was deleted elsewhere.',
      );
      return;
    }
    if (status === 'unauthenticated') {
      setShelves([]);
      setActiveShelfId(null);
      setOpen(false);
      announce('Your session expired. Sign in again to manage shelves.');
      return;
    }
    announce(fallback);
  }

  async function handleRefresh() {
    if (busy) return;
    const signal = nextSignal();
    setBusy(true);
    setConflict(false);
    setNotice('Opening your private shelves…');
    try {
      const result = await session.account.loadShelves(signal);
      if (signal.aborted) return;
      if (result.status !== 'ready') {
        handleFailureStatus(
          result.status,
          'My shelves is currently unavailable. Your saved resources remain accessible below.',
        );
        return;
      }
      const loaded = [...result.data.shelves];
      setShelves(loaded);
      if (
        activeShelfId &&
        !loaded.some((shelf) => shelf.shelf_id === activeShelfId)
      ) {
        setActiveShelfId(null);
      }
      // Keep unsent rename draft if shelf still exists so stale-write recovery never loses learner input.
      if (
        renamingId &&
        !loaded.some((shelf) => shelf.shelf_id === renamingId)
      ) {
        setRenamingId(null);
        setRenameDraft('');
      }
      setOpen(true);
      announce(
        loaded.length === 0
          ? 'No private shelves yet. Create one to organize your saved resources.'
          : renamingId && loaded.some((s) => s.shelf_id === renamingId)
            ? `Reloaded ${loaded.length} private ${loaded.length === 1 ? 'shelf' : 'shelves'}. Your unsent rename draft is ready to save or cancel.`
            : `Loaded ${loaded.length} private ${loaded.length === 1 ? 'shelf' : 'shelves'}.`,
      );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleCreate() {
    if (busy || conflict) return;
    const cleaned = normalizeShelfName(newName);
    if (!cleaned) {
      announce('Use a shelf name between 1 and 80 characters.');
      return;
    }
    const signal = nextSignal();
    setBusy(true);
    try {
      const result = await session.account.createShelf(
        { name: cleaned },
        signal,
      );
      if (signal.aborted) return;
      if (result.status !== 'ready') {
        handleFailureStatus(
          result.status,
          'Could not create the shelf right now. Your saved resources are unchanged.',
        );
        return;
      }
      setShelves((current) => [result.data, ...current]);
      setActiveShelfId(result.data.shelf_id);
      setNewName('');
      announce(`Created private shelf “${result.data.name}”.`);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleRename(shelf: ShelfSummary) {
    if (busy || conflict) return;
    const cleaned = normalizeShelfName(renameDraft);
    if (!cleaned) {
      announce('Use a shelf name between 1 and 80 characters.');
      return;
    }
    const signal = nextSignal();
    setBusy(true);
    try {
      const result = await session.account.renameShelf(
        shelf.shelf_id,
        { expected_revision: shelf.revision, name: cleaned },
        signal,
      );
      if (signal.aborted) return;
      if (result.status !== 'ready') {
        handleFailureStatus(
          result.status,
          'Could not rename this shelf right now.',
        );
        return;
      }
      setShelves((current) =>
        current.map((s) =>
          s.shelf_id === result.data.shelf_id ? result.data : s,
        ),
      );
      setRenamingId(null);
      setRenameDraft('');
      announce(`Renamed shelf to “${result.data.name}”.`);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function executeDelete(shelf: ShelfSummary) {
    if (busy || conflict) return;
    const signal = nextSignal();
    setBusy(true);
    try {
      const result = await session.account.deleteShelf(
        shelf.shelf_id,
        { expected_revision: shelf.revision },
        signal,
      );
      if (signal.aborted) return;
      if (result.status !== 'ready') {
        handleFailureStatus(
          result.status,
          'Could not delete this shelf right now.',
        );
        return;
      }
      setShelves((current) =>
        current.filter((s) => s.shelf_id !== shelf.shelf_id),
      );
      setActiveShelfId(null);
      setRenamingId(null);
      setRenameDraft('');
      announce(
        `Deleted shelf “${shelf.name}”. Every saved resource and other shelf membership stays in Account Library.`,
      );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  function confirmDelete(shelf: ShelfSummary) {
    Alert.alert(
      `Delete “${shelf.name}”?`,
      'Deleting this shelf removes only the shelf grouping. Every saved resource, other shelf membership, and study note stays in your Account Library.',
      [
        { text: 'Keep shelf', style: 'cancel' },
        {
          text: 'Delete shelf',
          style: 'destructive',
          onPress: () => void executeDelete(shelf),
        },
      ],
    );
  }

  async function handleAddItem(shelf: ShelfSummary, contentId: string) {
    if (busy || conflict) return;
    const signal = nextSignal();
    setBusy(true);
    try {
      const result = await session.account.addShelfItem(
        shelf.shelf_id,
        { expected_revision: shelf.revision, content_id: contentId },
        signal,
      );
      if (signal.aborted) return;
      if (result.status !== 'ready') {
        handleFailureStatus(
          result.status,
          'Could not add this saved resource to the shelf right now.',
        );
        return;
      }
      setShelves((current) =>
        current.map((s) =>
          s.shelf_id === result.data.shelf_id ? result.data : s,
        ),
      );
      announce(
        `Added to “${result.data.name}” (${result.data.item_count} ${result.data.item_count === 1 ? 'item' : 'items'}).`,
      );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleRemoveItem(shelf: ShelfSummary, contentId: string) {
    if (busy || conflict) return;
    const signal = nextSignal();
    setBusy(true);
    try {
      const result = await session.account.removeShelfItem(
        shelf.shelf_id,
        contentId,
        { expected_revision: shelf.revision },
        signal,
      );
      if (signal.aborted) return;
      if (result.status !== 'ready') {
        handleFailureStatus(
          result.status,
          'Could not remove this item from the shelf right now.',
        );
        return;
      }
      setShelves((current) =>
        current.map((s) =>
          s.shelf_id === result.data.shelf_id ? result.data : s,
        ),
      );
      announce(
        `Removed from “${result.data.name}”. Your saved resource and any other shelf memberships remain intact.`,
      );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  const activeShelf = shelves.find((s) => s.shelf_id === activeShelfId) ?? null;
  const savedIds = session.account.savedIds;

  return (
    <View
      testID="mobile-account-shelves"
      style={[
        styles.card,
        { borderColor: colors.controlBorder, backgroundColor: colors.surface },
      ]}
    >
      <View style={styles.headerRow}>
        <Text style={[styles.eyebrow, { color: colors.teal }]}>MY SHELVES</Text>
        <Text style={[styles.caption, { color: colors.muted }]}>
          Private to this account
        </Text>
      </View>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.ink }]}
      >
        Organize what belongs together.
      </Text>

      {!open ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open my shelves"
          accessibilityState={{ busy, disabled: busy }}
          disabled={busy}
          onPress={() => void handleRefresh()}
          style={[
            styles.button,
            {
              borderColor: colors.controlBorder,
              backgroundColor: colors.canvas,
            },
          ]}
        >
          <Text style={[styles.buttonLabel, { color: colors.accent }]}>
            {busy ? 'Opening shelves…' : 'Open my shelves'}
          </Text>
        </Pressable>
      ) : (
        <View style={styles.stack}>
          <View style={styles.inputGroup}>
            <TextInput
              accessibilityLabel="New shelf name"
              placeholder="For example: Feedback across systems"
              placeholderTextColor={colors.muted}
              value={newName}
              maxLength={SHELF_NAME_MAX_LENGTH}
              editable={!busy && !conflict}
              onChangeText={setNewName}
              style={[
                styles.input,
                {
                  color: colors.ink,
                  borderColor: colors.controlBorder,
                  backgroundColor: colors.canvas,
                },
              ]}
            />
            <View style={styles.actionRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Create shelf"
                disabled={busy || conflict}
                onPress={() => void handleCreate()}
                style={[
                  styles.primaryButton,
                  {
                    backgroundColor: colors.accent,
                    opacity: busy || conflict ? 0.5 : 1,
                  },
                ]}
              >
                <Text style={[styles.buttonLabel, { color: colors.onAccent }]}>
                  Create shelf
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  conflict ? 'Reload shelves' : 'Refresh shelves'
                }
                disabled={busy}
                onPress={() => void handleRefresh()}
                style={[
                  styles.button,
                  {
                    borderColor: colors.controlBorder,
                    backgroundColor: colors.canvas,
                  },
                ]}
              >
                <Text style={[styles.buttonLabel, { color: colors.accent }]}>
                  {conflict ? 'Reload shelves' : 'Refresh shelves'}
                </Text>
              </Pressable>
            </View>
          </View>

          {shelves.length === 0 ? (
            <Text style={[styles.caption, { color: colors.muted }]}>
              No shelves yet. Name a shelf above to organize saved resources.
            </Text>
          ) : (
            shelves.map((shelf) => {
              const isOpen = shelf.shelf_id === activeShelfId;
              return (
                <View
                  key={shelf.shelf_id}
                  style={[
                    styles.shelfRow,
                    {
                      borderColor: colors.controlBorder,
                      backgroundColor: colors.canvas,
                    },
                  ]}
                >
                  <View style={styles.shelfRowText}>
                    <Text style={[styles.shelfName, { color: colors.ink }]}>
                      {shelf.name}
                    </Text>
                    <Text style={[styles.caption, { color: colors.muted }]}>
                      {shelf.item_count}{' '}
                      {shelf.item_count === 1 ? 'item' : 'items'}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      isOpen
                        ? `Hide shelf ${shelf.name}`
                        : `Open shelf ${shelf.name}`
                    }
                    onPress={() =>
                      setActiveShelfId(isOpen ? null : shelf.shelf_id)
                    }
                    style={[
                      styles.button,
                      { borderColor: colors.controlBorder },
                    ]}
                  >
                    <Text
                      style={[styles.buttonLabel, { color: colors.accent }]}
                    >
                      {isOpen ? 'Hide shelf' : 'Open shelf'}
                    </Text>
                  </Pressable>
                </View>
              );
            })
          )}

          {activeShelf && (
            <View
              style={[
                styles.detailCard,
                {
                  borderColor: colors.controlBorder,
                  borderLeftColor: colors.teal,
                  backgroundColor: colors.canvas,
                },
              ]}
            >
              <Text style={[styles.eyebrow, { color: colors.teal }]}>
                OPEN SHELF
              </Text>
              <Text style={[styles.shelfName, { color: colors.ink }]}>
                {activeShelf.name}
              </Text>
              <View style={styles.actionRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Rename shelf ${activeShelf.name}`}
                  disabled={busy || conflict}
                  onPress={() => {
                    if (renamingId === activeShelf.shelf_id) {
                      setRenamingId(null);
                      setRenameDraft('');
                    } else {
                      setRenamingId(activeShelf.shelf_id);
                      setRenameDraft(activeShelf.name);
                    }
                  }}
                  style={[styles.button, { borderColor: colors.controlBorder }]}
                >
                  <Text style={[styles.buttonLabel, { color: colors.accent }]}>
                    {renamingId === activeShelf.shelf_id
                      ? 'Cancel rename'
                      : 'Rename shelf'}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Delete shelf ${activeShelf.name}`}
                  disabled={busy || conflict}
                  onPress={() => confirmDelete(activeShelf)}
                  style={[styles.button, { borderColor: colors.error }]}
                >
                  <Text style={[styles.buttonLabel, { color: colors.error }]}>
                    Delete shelf
                  </Text>
                </Pressable>
              </View>

              {renamingId === activeShelf.shelf_id && (
                <View style={styles.inputGroup}>
                  <TextInput
                    accessibilityLabel="Edit shelf name"
                    value={renameDraft}
                    maxLength={SHELF_NAME_MAX_LENGTH}
                    editable={!busy}
                    onChangeText={setRenameDraft}
                    style={[
                      styles.input,
                      {
                        color: colors.ink,
                        borderColor: colors.controlBorder,
                        backgroundColor: colors.surface,
                      },
                    ]}
                  />
                  <View style={styles.actionRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Save shelf name"
                      disabled={busy || conflict}
                      onPress={() => void handleRename(activeShelf)}
                      style={[
                        styles.primaryButton,
                        {
                          backgroundColor: colors.accent,
                          opacity: busy || conflict ? 0.5 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.buttonLabel, { color: colors.onAccent }]}
                      >
                        Save name
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Cancel rename draft"
                      disabled={busy}
                      onPress={() => {
                        setRenamingId(null);
                        setRenameDraft('');
                      }}
                      style={[
                        styles.button,
                        { borderColor: colors.controlBorder },
                      ]}
                    >
                      <Text
                        style={[styles.buttonLabel, { color: colors.muted }]}
                      >
                        Cancel
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}

              {savedIds.length > 0 && (
                <View style={styles.inputGroup}>
                  <Text style={[styles.caption, { color: colors.muted }]}>
                    Add from your saved Library
                  </Text>
                  {savedIds.map((contentId) => {
                    const known = session.getKnownResource(contentId);
                    const onShelf = activeShelf.items.some(
                      (i) => i.content_id === contentId,
                    );
                    if (onShelf) return null;
                    return (
                      <View
                        key={contentId}
                        style={[
                          styles.itemRow,
                          { borderColor: colors.controlBorder },
                        ]}
                      >
                        <Text
                          style={[
                            styles.caption,
                            { color: colors.ink, flex: 1 },
                          ]}
                        >
                          {known?.title ?? contentId}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Add ${known?.title ?? contentId} to ${activeShelf.name}`}
                          disabled={busy || conflict}
                          onPress={() =>
                            void handleAddItem(activeShelf, contentId)
                          }
                          style={[
                            styles.button,
                            { borderColor: colors.controlBorder },
                          ]}
                        >
                          <Text
                            style={[
                              styles.buttonLabel,
                              { color: colors.accent },
                            ]}
                          >
                            Add to shelf
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              )}

              {activeShelf.items.length === 0 ? (
                <Text style={[styles.caption, { color: colors.muted }]}>
                  This shelf is empty. Add a saved resource above.
                </Text>
              ) : (
                activeShelf.items.map((entry) => {
                  const known = session.getKnownResource(entry.content_id);
                  const otherShelves = shelves
                    .filter(
                      (s) =>
                        s.shelf_id !== activeShelf.shelf_id &&
                        s.items.some((i) => i.content_id === entry.content_id),
                    )
                    .map((s) => s.name);
                  return (
                    <View
                      key={entry.content_id}
                      style={[
                        styles.itemRow,
                        { borderColor: colors.controlBorder },
                      ]}
                    >
                      <View style={styles.shelfRowText}>
                        <Text style={[styles.itemTitle, { color: colors.ink }]}>
                          {known?.title ?? entry.content_id}
                        </Text>
                        {otherShelves.length > 0 && (
                          <Text
                            style={[styles.caption, { color: colors.teal }]}
                          >
                            Also on: {otherShelves.join(', ')}
                          </Text>
                        )}
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${known?.title ?? entry.content_id} from ${activeShelf.name}`}
                        disabled={busy || conflict}
                        onPress={() =>
                          void handleRemoveItem(activeShelf, entry.content_id)
                        }
                        style={[
                          styles.button,
                          { borderColor: colors.controlBorder },
                        ]}
                      >
                        <Text
                          style={[styles.buttonLabel, { color: colors.accent }]}
                        >
                          Remove from shelf
                        </Text>
                      </Pressable>
                    </View>
                  );
                })
              )}
            </View>
          )}
        </View>
      )}

      <Text
        selectable
        accessibilityLiveRegion="polite"
        style={[styles.caption, { color: colors.muted }]}
      >
        {notice}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radii.control,
    padding: spacing.md,
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
  },
  caption: {
    fontSize: typography.native.metadata.fontSize,
    lineHeight: typography.native.metadata.lineHeight,
  },
  stack: {
    gap: spacing.sm,
  },
  inputGroup: {
    gap: spacing.xs,
  },
  input: {
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    minHeight: layout.minimumTouchTarget,
    fontSize: typography.native.body.fontSize,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  button: {
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    minHeight: layout.minimumTouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryButton: {
    borderRadius: radii.control,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    minHeight: layout.minimumTouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  shelfRow: {
    borderWidth: 1,
    borderRadius: radii.control,
    padding: spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  shelfRowText: {
    flex: 1,
    gap: 2,
  },
  shelfName: {
    fontSize: typography.native.body.fontSize,
    fontWeight: '600',
  },
  detailCard: {
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: radii.control,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  itemRow: {
    borderWidth: 1,
    borderRadius: radii.control,
    padding: spacing.xs,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.xs,
  },
  itemTitle: {
    fontSize: typography.native.metadata.fontSize,
    fontWeight: '600',
  },
});
