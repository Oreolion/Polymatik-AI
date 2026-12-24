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
  MEMORY_VALUE_MAX_LENGTH,
  type MemoryItem,
  type MemoryKind,
  type MemoryListSnapshot,
} from '@polymatik/domain-types/memory';
import { layout, radii, spacing, typography } from '@polymatik/ui-tokens';
import { useDiscoverySession } from './discovery-session';
import { usePalette } from './use-palette';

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
  'goal',
  'interest',
  'depth',
  'format',
  'thinker',
  'work',
  'semantic',
];

/** Opt-in Profile → Memory controls for signed-in mobile users. Never implies mastery. */
export function MobileAccountMemory() {
  const { colors } = usePalette();
  const session = useDiscoverySession();
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<MemoryListSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [kind, setKind] = useState<MemoryKind>('goal');
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [notice, setNotice] = useState(
    'Open memory controls to inspect, confirm, correct, pause, or delete what Polymatik remembers.',
  );
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!session.account.signedIn) {
      active.current?.abort();
      setOpen(false);
      setSnapshot(null);
      setConflict(false);
      setEditingId(null);
      setEditDraft('');
      setDraft('');
    }
    return () => active.current?.abort();
  }, [session.account.signedIn]);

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
        'Memory changed on another device. Reload your account memory before editing again.',
      );
      return;
    }
    if (status === 'limit') {
      announce('Account memory supports up to 100 active items.');
      return;
    }
    if (status === 'unauthenticated') {
      setSnapshot(null);
      setOpen(false);
      announce('Your session expired. Sign in again to manage memory.');
      return;
    }
    announce(fallback);
  }

  async function handleRefresh() {
    if (busy) return;
    const signal = nextSignal();
    setBusy(true);
    setConflict(false);
    setNotice('Loading account memory…');
    try {
      const result = await session.account.loadMemory(signal);
      if (signal.aborted) return;
      if (result.status !== 'ready') {
        handleFailureStatus(
          result.status,
          'Account memory is unavailable right now.',
        );
        return;
      }
      setSnapshot(result.data);
      setOpen(true);
      announce(
        result.data.memory_enabled
          ? `Loaded ${result.data.items.length} memory ${result.data.items.length === 1 ? 'item' : 'items'}.`
          : 'Agent memory is paused. Existing items stay editable here.',
      );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleToggleEnabled() {
    if (!snapshot || busy || conflict) return;
    const signal = nextSignal();
    setBusy(true);
    try {
      const result = await session.account.updateMemorySettings(
        {
          expected_revision: snapshot.settings_revision,
          memory_enabled: !snapshot.memory_enabled,
        },
        signal,
      );
      if (signal.aborted) return;
      if (result.status !== 'ready') {
        handleFailureStatus(
          result.status,
          'Could not update your memory setting right now.',
        );
        return;
      }
      setSnapshot({
        ...snapshot,
        memory_enabled: result.data.memory_enabled,
        settings_revision: result.data.settings_revision,
      });
      announce(
        result.data.memory_enabled
          ? 'Resumed approved memory for future agent context.'
          : 'Paused memory for future agent context.',
      );
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleAdd() {
    if (!snapshot || busy || conflict) return;
    const trimmed = draft.trim();
    if (!trimmed || trimmed.length > MEMORY_VALUE_MAX_LENGTH) {
      announce(
        `Enter between 1 and ${MEMORY_VALUE_MAX_LENGTH} characters without control characters.`,
      );
      return;
    }
    const signal = nextSignal();
    setBusy(true);
    try {
      const result = await session.account.createMemoryItem(
        {
          kind,
          value: trimmed,
          origin: 'user_selected',
          consent_scope: 'agent_context',
        },
        signal,
      );
      if (signal.aborted) return;
      if (result.status !== 'ready') {
        handleFailureStatus(
          result.status,
          'Could not add that memory item right now.',
        );
        return;
      }
      setSnapshot({ ...snapshot, items: [result.data, ...snapshot.items] });
      setDraft('');
      announce('Added confirmed memory item.');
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
    if (!snapshot || busy || conflict) return;
    const signal = nextSignal();
    setBusy(true);
    try {
      const result = await session.account.patchMemoryItem(
        item.memory_id,
        { expected_revision: item.revision, ...patch },
        signal,
      );
      if (signal.aborted) return;
      if (result.status !== 'ready') {
        handleFailureStatus(
          result.status,
          'Could not update that memory item right now.',
        );
        return;
      }
      setSnapshot({
        ...snapshot,
        items: snapshot.items.map((row) =>
          row.memory_id === result.data.memory_id ? result.data : row,
        ),
      });
      setEditingId(null);
      setEditDraft('');
      announce(successMessage);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function executeDelete(item: MemoryItem) {
    if (!snapshot || busy || conflict) return;
    const signal = nextSignal();
    setBusy(true);
    try {
      const result = await session.account.deleteMemoryItem(
        item.memory_id,
        { expected_revision: item.revision },
        signal,
      );
      if (signal.aborted) return;
      if (result.status !== 'ready') {
        handleFailureStatus(
          result.status,
          'Could not delete that memory item right now.',
        );
        return;
      }
      setSnapshot({
        ...snapshot,
        items: snapshot.items.filter((row) => row.memory_id !== item.memory_id),
      });
      if (editingId === item.memory_id) {
        setEditingId(null);
        setEditDraft('');
      }
      announce('Deleted memory item from your account.');
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  function confirmDelete(item: MemoryItem) {
    Alert.alert(
      'Delete memory item?',
      'It will immediately stop appearing in agent context.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void executeDelete(item),
        },
      ],
    );
  }

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.controlBorder,
        },
      ]}
    >
      <Text style={[styles.eyebrow, { color: colors.teal }]}>
        PERSONAL MEMORY
      </Text>
      <Text selectable style={[styles.copy, { color: colors.muted }]}>
        Inspect confirmed and inferred preferences, correct or delete items, or
        pause agent memory. Memory never proves mastery.
      </Text>

      <View style={styles.actionsRow}>
        {!open ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open memory controls"
            disabled={busy}
            onPress={() => void handleRefresh()}
            style={[
              styles.secondaryButton,
              {
                borderColor: colors.controlBorder,
                backgroundColor: colors.canvas,
              },
            ]}
          >
            <Text style={[styles.buttonText, { color: colors.ink }]}>
              {busy ? 'Loading…' : 'Open memory controls'}
            </Text>
          </Pressable>
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleRefresh()}
              style={[
                styles.secondaryButton,
                {
                  borderColor: colors.controlBorder,
                  backgroundColor: colors.canvas,
                },
              ]}
            >
              <Text style={[styles.buttonText, { color: colors.ink }]}>
                {conflict ? 'Reload account memory' : 'Refresh memory'}
              </Text>
            </Pressable>
            {snapshot && (
              <Pressable
                accessibilityRole="button"
                disabled={busy || conflict}
                onPress={() => void handleToggleEnabled()}
                style={[
                  styles.secondaryButton,
                  {
                    borderColor: colors.controlBorder,
                    backgroundColor: colors.canvas,
                    opacity: busy || conflict ? 0.55 : 1,
                  },
                ]}
              >
                <Text style={[styles.buttonText, { color: colors.ink }]}>
                  {snapshot.memory_enabled
                    ? 'Pause agent memory'
                    : 'Resume agent memory'}
                </Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                active.current?.abort();
                setOpen(false);
                setSnapshot(null);
                setConflict(false);
                setEditingId(null);
              }}
              style={[
                styles.secondaryButton,
                {
                  borderColor: colors.controlBorder,
                  backgroundColor: colors.canvas,
                },
              ]}
            >
              <Text style={[styles.buttonText, { color: colors.ink }]}>
                Hide memory
              </Text>
            </Pressable>
          </>
        )}
      </View>

      {open && snapshot && (
        <View style={styles.body}>
          <Text selectable style={[styles.meta, { color: colors.muted }]}>
            Agent memory: {snapshot.memory_enabled ? 'Active' : 'Paused'} ·{' '}
            {snapshot.items.length} of 100 items
          </Text>

          <View style={styles.kindRow}>
            {EXPLICIT_KINDS.map((option) => {
              const activeKind = kind === option;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="button"
                  accessibilityState={{ selected: activeKind }}
                  disabled={busy || conflict}
                  onPress={() => setKind(option)}
                  style={[
                    styles.kindChip,
                    {
                      borderColor: colors.controlBorder,
                      backgroundColor: activeKind ? colors.ink : colors.canvas,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: activeKind ? colors.canvas : colors.ink },
                    ]}
                  >
                    {KIND_LABELS[option]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            accessibilityLabel="Preference or learning goal"
            value={draft}
            onChangeText={setDraft}
            maxLength={MEMORY_VALUE_MAX_LENGTH}
            editable={!busy && !conflict}
            placeholder="e.g. Prefer derivations before shortcuts"
            placeholderTextColor={colors.muted}
            style={[
              styles.input,
              {
                borderColor: colors.controlBorder,
                backgroundColor: colors.canvas,
                color: colors.ink,
              },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            disabled={busy || conflict || !draft.trim()}
            onPress={() => void handleAdd()}
            style={[
              styles.primaryButton,
              {
                backgroundColor: colors.accent,
                opacity: busy || conflict || !draft.trim() ? 0.55 : 1,
              },
            ]}
          >
            <Text style={[styles.primaryText, { color: colors.onAccent }]}>
              Add confirmed memory
            </Text>
          </Pressable>

          {snapshot.items.length === 0 ? (
            <Text selectable style={[styles.meta, { color: colors.muted }]}>
              No saved memory items yet.
            </Text>
          ) : (
            snapshot.items.map((item) => {
              const editing = editingId === item.memory_id;
              return (
                <View
                  key={item.memory_id}
                  style={[
                    styles.itemCard,
                    {
                      borderColor: colors.controlBorder,
                      backgroundColor: colors.canvas,
                    },
                  ]}
                >
                  <View style={styles.itemHeader}>
                    <Text style={[styles.eyebrow, { color: colors.muted }]}>
                      {KIND_LABELS[item.kind]}
                    </Text>
                    <Text
                      style={[
                        styles.badge,
                        {
                          color: item.confirmed ? colors.teal : colors.ink,
                          borderColor: item.confirmed
                            ? colors.teal
                            : colors.controlBorder,
                        },
                      ]}
                    >
                      {item.confirmed
                        ? 'Confirmed'
                        : `Inferred (${Math.round(item.confidence * 100)}%)`}
                    </Text>
                  </View>
                  {editing ? (
                    <View style={styles.editBox}>
                      <TextInput
                        accessibilityLabel={`Correct ${KIND_LABELS[item.kind]}`}
                        value={editDraft}
                        onChangeText={setEditDraft}
                        maxLength={MEMORY_VALUE_MAX_LENGTH}
                        editable={!busy && !conflict}
                        style={[
                          styles.input,
                          {
                            borderColor: colors.controlBorder,
                            backgroundColor: colors.surface,
                            color: colors.ink,
                          },
                        ]}
                      />
                      <View style={styles.actionsRow}>
                        <Pressable
                          accessibilityRole="button"
                          disabled={busy || conflict || !editDraft.trim()}
                          onPress={() =>
                            void applyPatch(
                              item,
                              { value: editDraft.trim(), confirmed: true },
                              'Saved your correction and marked it confirmed.',
                            )
                          }
                          style={[
                            styles.primaryButton,
                            { backgroundColor: colors.accent },
                          ]}
                        >
                          <Text
                            style={[
                              styles.primaryText,
                              { color: colors.onAccent },
                            ]}
                          >
                            Save correction
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            setEditingId(null);
                            setEditDraft('');
                          }}
                          style={[
                            styles.secondaryButton,
                            {
                              borderColor: colors.controlBorder,
                              backgroundColor: colors.surface,
                            },
                          ]}
                        >
                          <Text
                            style={[styles.buttonText, { color: colors.ink }]}
                          >
                            Cancel
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <Text
                      selectable
                      style={[styles.value, { color: colors.ink }]}
                    >
                      {item.value}
                    </Text>
                  )}
                  <Text
                    selectable
                    style={[styles.meta, { color: colors.muted }]}
                  >
                    Scope: {item.consent_scope}
                    {item.source_ref ? ` · Source: ${item.source_ref}` : ''}
                  </Text>
                  {!editing && (
                    <View style={styles.actionsRow}>
                      {!item.confirmed && (
                        <Pressable
                          accessibilityRole="button"
                          disabled={busy || conflict}
                          onPress={() =>
                            void applyPatch(
                              item,
                              { confirmed: true },
                              'Confirmed memory item.',
                            )
                          }
                          style={[
                            styles.primaryButton,
                            { backgroundColor: colors.accent },
                          ]}
                        >
                          <Text
                            style={[
                              styles.primaryText,
                              { color: colors.onAccent },
                            ]}
                          >
                            Confirm
                          </Text>
                        </Pressable>
                      )}
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy || conflict}
                        onPress={() => {
                          setEditingId(item.memory_id);
                          setEditDraft(item.value);
                        }}
                        style={[
                          styles.secondaryButton,
                          {
                            borderColor: colors.controlBorder,
                            backgroundColor: colors.surface,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.buttonText, { color: colors.ink }]}
                        >
                          Correct
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy || conflict}
                        onPress={() =>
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
                        style={[
                          styles.secondaryButton,
                          {
                            borderColor: colors.controlBorder,
                            backgroundColor: colors.surface,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.buttonText, { color: colors.ink }]}
                        >
                          {item.consent_scope === 'disabled'
                            ? 'Enable for agent'
                            : 'Disable for agent'}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy || conflict}
                        onPress={() => confirmDelete(item)}
                        style={[
                          styles.secondaryButton,
                          {
                            borderColor: colors.controlBorder,
                            backgroundColor: colors.surface,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.buttonText, { color: colors.ink }]}
                        >
                          Delete
                        </Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              );
            })
          )}
        </View>
      )}

      <Text
        accessibilityLiveRegion="polite"
        style={[styles.meta, { color: colors.muted }]}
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
    padding: spacing.lg,
    gap: spacing.sm,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },
  copy: {
    fontSize: typography.native.metadata.fontSize,
    lineHeight: typography.native.metadata.lineHeight,
  },
  meta: {
    fontSize: typography.native.metadata.fontSize,
    lineHeight: typography.native.metadata.lineHeight,
  },
  body: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  kindRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  kindChip: {
    minHeight: 36,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    minHeight: layout.minimumTouchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: typography.native.body.fontSize,
  },
  primaryButton: {
    minHeight: layout.minimumTouchTarget,
    borderRadius: radii.control,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryButton: {
    minHeight: layout.minimumTouchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  itemCard: {
    borderWidth: 1,
    borderRadius: radii.control,
    padding: spacing.md,
    gap: spacing.xs,
  },
  itemHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  badge: {
    fontSize: 12,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  value: {
    fontSize: typography.native.body.fontSize,
    lineHeight: typography.native.body.lineHeight,
  },
  editBox: {
    gap: spacing.sm,
  },
});
