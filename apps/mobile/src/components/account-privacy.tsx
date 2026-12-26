import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { layout, radii, spacing, typography } from '@polymatik/ui-tokens';
import { ACCOUNT_DELETE_CONFIRMATION } from '../privacy';
import { useDiscoverySession } from './discovery-session';
import { usePalette } from './use-palette';

/** Opt-in Profile → Data & Privacy controls (export + permanent in-app account data deletion). */
export function MobileAccountPrivacy() {
  const { colors } = usePalette();
  const session = useDiscoverySession();
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null);
  const [showDelete, setShowDelete] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [notice, setNotice] = useState(
    'Export a JSON copy of your account data or permanently delete all saved Library, interests, study notes, learning paths, and memory.',
  );
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!session.account.signedIn) {
      active.current?.abort();
      setShowDelete(false);
      setConfirmText('');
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

  async function handleExport() {
    if (busy) return;
    const signal = nextSignal();
    setBusy('export');
    setNotice('Preparing your account data archive…');
    try {
      const result = await session.account.exportAccountData(signal);
      if (signal.aborted) return;
      if (result.status === 'unauthenticated') {
        announce('Your session expired. Sign in again to export your data.');
        return;
      }
      if (result.status !== 'ready') {
        announce('Could not export your account data right now.');
        return;
      }
      const archive = result.data;
      const summary = `Exported ${archive.saved_items.length} saved items, ${archive.video_notes.length} video notes, ${archive.learning_paths.length} learning paths, and ${archive.memory.items.length} memory items.`;
      await Share.share({
        title: 'Polymatik AI Account Export',
        message: JSON.stringify(archive, null, 2),
      }).catch(() => {});
      announce(summary);
    } finally {
      if (!signal.aborted) setBusy(null);
    }
  }

  async function executeDelete() {
    if (busy) return;
    const signal = nextSignal();
    setBusy('delete');
    setNotice('Permanently deleting your account data…');
    try {
      const result = await session.account.deleteAccountData(
        confirmText.trim(),
        signal,
      );
      if (signal.aborted) return;
      if (result.status === 'invalid') {
        announce(
          `Type "${ACCOUNT_DELETE_CONFIRMATION}" exactly to confirm deletion.`,
        );
        return;
      }
      if (result.status === 'unauthenticated') {
        announce('Your session expired. Sign in again before deleting.');
        return;
      }
      if (result.status !== 'ready') {
        announce(
          'Account deletion could not be completed right now. No partial data was removed.',
        );
        return;
      }
      setConfirmText('');
      setShowDelete(false);
      announce('Your account data has been permanently deleted.');
    } finally {
      if (!signal.aborted) setBusy(null);
    }
  }

  function promptDelete() {
    if (confirmText.trim() !== ACCOUNT_DELETE_CONFIRMATION) {
      announce(
        `Type "${ACCOUNT_DELETE_CONFIRMATION}" exactly to confirm deletion.`,
      );
      return;
    }
    Alert.alert(
      'Permanently delete account data?',
      'This deletes all saved resources, interests, feed history, video study notes & queue, synced learning paths, and personal memory, then signs you out. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete permanently',
          style: 'destructive',
          onPress: () => void executeDelete(),
        },
      ],
    );
  }

  const canConfirmDelete =
    !busy && confirmText.trim() === ACCOUNT_DELETE_CONFIRMATION;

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
        DATA & PRIVACY
      </Text>
      <Text selectable style={[styles.copy, { color: colors.muted }]}>
        Export a portable JSON archive of your account or permanently erase all
        account records on this server.
      </Text>

      <View style={styles.actionsRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Export all account data"
          disabled={Boolean(busy)}
          onPress={() => void handleExport()}
          style={[
            styles.secondaryButton,
            {
              borderColor: colors.controlBorder,
              backgroundColor: colors.canvas,
            },
          ]}
        >
          <Text style={[styles.buttonText, { color: colors.ink }]}>
            {busy === 'export' ? 'Exporting…' : 'Export account data'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            showDelete ? 'Cancel account deletion' : 'Delete account data'
          }
          disabled={Boolean(busy)}
          onPress={() => {
            setShowDelete((open) => !open);
            setConfirmText('');
          }}
          style={[
            styles.secondaryButton,
            {
              borderColor: colors.error,
              backgroundColor: colors.canvas,
            },
          ]}
        >
          <Text style={[styles.buttonText, { color: colors.error }]}>
            {showDelete ? 'Cancel deletion' : 'Delete account data'}
          </Text>
        </Pressable>
      </View>

      {showDelete && (
        <View
          style={[
            styles.dangerBox,
            {
              borderColor: colors.error,
              backgroundColor: colors.canvas,
            },
          ]}
        >
          <Text selectable style={[styles.copy, { color: colors.ink }]}>
            Type {ACCOUNT_DELETE_CONFIRMATION} to permanently erase your account
            data and sign out.
          </Text>
          <TextInput
            accessibilityLabel="Confirm account deletion phrase"
            value={confirmText}
            onChangeText={setConfirmText}
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!busy}
            placeholder={ACCOUNT_DELETE_CONFIRMATION}
            placeholderTextColor={colors.muted}
            style={[
              styles.input,
              {
                borderColor: colors.controlBorder,
                backgroundColor: colors.surface,
                color: colors.ink,
              },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Permanently delete account data"
            disabled={!canConfirmDelete}
            onPress={promptDelete}
            style={[
              styles.dangerButton,
              {
                borderColor: colors.error,
                backgroundColor: colors.surface,
                opacity: canConfirmDelete ? 1 : 0.5,
              },
            ]}
          >
            <Text style={[styles.buttonText, { color: colors.error }]}>
              {busy === 'delete'
                ? 'Deleting account data…'
                : 'Permanently delete account data'}
            </Text>
          </Pressable>
        </View>
      )}

      <Text
        accessibilityLiveRegion="polite"
        style={[styles.copy, { color: colors.muted }]}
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
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  secondaryButton: {
    minHeight: layout.minimumTouchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerButton: {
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
  dangerBox: {
    borderWidth: 1,
    borderRadius: radii.control,
    padding: spacing.md,
    gap: spacing.sm,
  },
  input: {
    minHeight: layout.minimumTouchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: typography.native.body.fontSize,
  },
});
