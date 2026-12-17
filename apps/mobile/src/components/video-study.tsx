import { useCallback, useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { layout, radii, spacing, typography } from '@polymatik/ui-tokens';
import {
  MAX_STUDY_NOTE_LENGTH,
  MAX_WATCH_QUEUE_SIZE,
  formatStudyTimestamp,
  parseStudyTimestamp,
  toggleQueueId,
} from '../study';
import { DiscoveryIcon } from './discovery-icon';
import { useDiscoverySession } from './discovery-session';
import { RouteButton } from './route-button';
import { usePalette } from './use-palette';

const serif = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});

type Feedback = {
  tone: 'neutral' | 'error' | 'conflict';
  message: string;
};

/** Private account video study notes and Watch later queue for Video resources. */
export function VideoStudy({ resourceId }: { resourceId: string }) {
  const { colors } = usePalette();
  const session = useDiscoverySession();
  const signedIn = session.account.signedIn;
  const loadStudyNote = session.account.loadStudyNote;
  const saveStudyNote = session.account.saveStudyNote;
  const loadStudyQueue = session.account.loadStudyQueue;
  const saveStudyQueue = session.account.saveStudyQueue;

  const [loadStatus, setLoadStatus] = useState<
    'loading' | 'ready' | 'unavailable'
  >('loading');
  const [noteRevision, setNoteRevision] = useState<string | null>(null);
  const [hasSavedNote, setHasSavedNote] = useState(false);
  const [text, setText] = useState('');
  const [timestampText, setTimestampText] = useState('');
  const [watched, setWatched] = useState(false);
  const [practiced, setPracticed] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [noteFeedback, setNoteFeedback] = useState<Feedback | null>(null);

  const [queueRevision, setQueueRevision] = useState<string | null>(null);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [savingQueue, setSavingQueue] = useState(false);
  const [queueFeedback, setQueueFeedback] = useState<Feedback | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const applyNoteSnapshot = useCallback(
    (snapshot: {
      revision: string | null;
      note: {
        text: string;
        seconds: number | null;
        watched: boolean;
        practiced: boolean;
      } | null;
    }) => {
      setNoteRevision(snapshot.revision);
      if (snapshot.note) {
        setHasSavedNote(true);
        setText(snapshot.note.text);
        setTimestampText(formatStudyTimestamp(snapshot.note.seconds));
        setWatched(snapshot.note.watched);
        setPracticed(snapshot.note.practiced);
      } else {
        setHasSavedNote(false);
        setText('');
        setTimestampText('');
        setWatched(false);
        setPracticed(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!signedIn) {
      setLoadStatus('loading');
      setNoteRevision(null);
      setHasSavedNote(false);
      setText('');
      setTimestampText('');
      setWatched(false);
      setPracticed(false);
      setNoteFeedback(null);
      setQueueRevision(null);
      setQueueIds([]);
      setQueueFeedback(null);
      return;
    }

    const controller = new AbortController();
    setLoadStatus('loading');
    setNoteFeedback(null);
    setQueueFeedback(null);

    void Promise.all([
      loadStudyNote(resourceId, controller.signal),
      loadStudyQueue(controller.signal),
    ]).then(([noteResult, queueResult]) => {
      if (controller.signal.aborted) return;
      if (
        noteResult.status === 'aborted' ||
        queueResult.status === 'aborted' ||
        noteResult.status === 'unauthenticated' ||
        queueResult.status === 'unauthenticated'
      ) {
        return;
      }
      if (noteResult.status === 'ready') {
        applyNoteSnapshot(noteResult.snapshot);
      }
      if (queueResult.status === 'ready') {
        setQueueRevision(queueResult.snapshot.revision);
        setQueueIds([...queueResult.snapshot.ids]);
      }
      if (noteResult.status === 'ready' || queueResult.status === 'ready') {
        setLoadStatus('ready');
      } else {
        setLoadStatus('unavailable');
      }
    });

    return () => controller.abort();
  }, [
    resourceId,
    signedIn,
    reloadTick,
    loadStudyNote,
    loadStudyQueue,
    applyNoteSnapshot,
  ]);

  async function handleReloadNote() {
    setSavingNote(true);
    setNoteFeedback(null);
    try {
      const result = await loadStudyNote(resourceId);
      if (result.status === 'ready') {
        applyNoteSnapshot(result.snapshot);
        AccessibilityInfo.announceForAccessibility(
          'Reloaded account study note.',
        );
      } else if (result.status !== 'unauthenticated') {
        setNoteFeedback({
          tone: 'error',
          message: 'Could not reload your account copy right now.',
        });
      }
    } finally {
      setSavingNote(false);
    }
  }

  async function handleSaveNote() {
    if (savingNote) return;
    const seconds = parseStudyTimestamp(timestampText);
    if (seconds === 'invalid') {
      setNoteFeedback({
        tone: 'error',
        message: 'Use mm:ss, hh:mm:ss, or seconds (up to 24:00:00).',
      });
      return;
    }
    if (text.includes('\0') || text.length > MAX_STUDY_NOTE_LENGTH) {
      setNoteFeedback({
        tone: 'error',
        message: `Study notes must be plain text up to ${MAX_STUDY_NOTE_LENGTH} characters.`,
      });
      return;
    }

    setSavingNote(true);
    setNoteFeedback(null);
    try {
      const result = await saveStudyNote(resourceId, {
        expected_revision: noteRevision,
        note: { text, seconds, watched, practiced },
      });
      if (result.status === 'ready') {
        applyNoteSnapshot(result.snapshot);
        setNoteFeedback({ tone: 'neutral', message: 'Study note saved.' });
        AccessibilityInfo.announceForAccessibility('Study note saved.');
        return;
      }
      if (result.status === 'conflict') {
        setNoteFeedback({
          tone: 'conflict',
          message:
            'This note changed on another device. Your local draft is kept; reload the account copy before saving again.',
        });
        return;
      }
      if (result.status === 'limit') {
        setNoteFeedback({
          tone: 'error',
          message:
            'Account notes support up to 200 videos. Delete another note first.',
        });
        return;
      }
      if (result.status !== 'unauthenticated') {
        setNoteFeedback({
          tone: 'error',
          message: 'Could not save your study note right now.',
        });
      }
    } finally {
      setSavingNote(false);
    }
  }

  async function handleDeleteNote() {
    if (savingNote || !hasSavedNote) return;
    setSavingNote(true);
    setNoteFeedback(null);
    try {
      const result = await saveStudyNote(resourceId, {
        expected_revision: noteRevision,
        note: null,
      });
      if (result.status === 'ready') {
        applyNoteSnapshot(result.snapshot);
        setNoteFeedback({ tone: 'neutral', message: 'Study note deleted.' });
        AccessibilityInfo.announceForAccessibility('Study note deleted.');
        return;
      }
      if (result.status === 'conflict') {
        setNoteFeedback({
          tone: 'conflict',
          message:
            'This note changed on another device. Reload the account copy before deleting.',
        });
        return;
      }
      if (result.status !== 'unauthenticated') {
        setNoteFeedback({
          tone: 'error',
          message: 'Could not delete your study note right now.',
        });
      }
    } finally {
      setSavingNote(false);
    }
  }

  async function handleToggleQueue() {
    if (savingQueue) return;
    const nextIds = toggleQueueId(queueIds, resourceId);
    if (!nextIds) {
      setQueueFeedback({
        tone: 'error',
        message: `Watch later holds up to ${MAX_WATCH_QUEUE_SIZE} videos. Remove one before adding another.`,
      });
      return;
    }
    setSavingQueue(true);
    setQueueFeedback(null);
    try {
      const result = await saveStudyQueue({
        expected_revision: queueRevision,
        ids: nextIds,
      });
      if (result.status === 'ready') {
        setQueueRevision(result.snapshot.revision);
        setQueueIds([...result.snapshot.ids]);
        const added = result.snapshot.ids.includes(resourceId);
        AccessibilityInfo.announceForAccessibility(
          added ? 'Added to Watch later.' : 'Removed from Watch later.',
        );
        return;
      }
      if (result.status === 'conflict') {
        setQueueFeedback({
          tone: 'conflict',
          message:
            'Your Watch later queue changed on another device. Reload to sync.',
        });
        return;
      }
      if (result.status !== 'unauthenticated') {
        setQueueFeedback({
          tone: 'error',
          message: 'Could not update Watch later right now.',
        });
      }
    } finally {
      setSavingQueue(false);
    }
  }

  async function handleReloadQueue() {
    setSavingQueue(true);
    setQueueFeedback(null);
    try {
      const result = await loadStudyQueue();
      if (result.status === 'ready') {
        setQueueRevision(result.snapshot.revision);
        setQueueIds([...result.snapshot.ids]);
      } else if (result.status !== 'unauthenticated') {
        setQueueFeedback({
          tone: 'error',
          message: 'Could not reload Watch later right now.',
        });
      }
    } finally {
      setSavingQueue(false);
    }
  }

  if (!signedIn) {
    return (
      <View
        testID="video-study"
        style={[
          styles.panel,
          {
            backgroundColor: colors.surface,
            borderColor: colors.controlBorder,
          },
        ]}
      >
        <Text style={[styles.eyebrow, { color: colors.teal }]}>
          VIDEO STUDY
        </Text>
        <Text
          accessibilityRole="header"
          style={[styles.heading, { color: colors.ink }]}
        >
          Private study notes & Watch later
        </Text>
        <Text selectable style={[styles.body, { color: colors.muted }]}>
          Sign in to keep private video notes, manual timestamps, and a 20-item
          Watch later queue synced to your account. Playback is never
          auto-played or tracked.
        </Text>
        {session.auth.configured && (
          <View style={styles.actionRow}>
            <RouteButton href="/sign-in">Sign in</RouteButton>
          </View>
        )}
      </View>
    );
  }

  const inQueue = queueIds.includes(resourceId);

  return (
    <View
      testID="video-study"
      style={[
        styles.panel,
        {
          backgroundColor: colors.surface,
          borderColor: colors.controlBorder,
        },
      ]}
    >
      <Text style={[styles.eyebrow, { color: colors.teal }]}>VIDEO STUDY</Text>
      <Text
        accessibilityRole="header"
        style={[styles.heading, { color: colors.ink }]}
      >
        Private study notes & Watch later
      </Text>

      {loadStatus === 'loading' && (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.accent} />
          <Text style={[styles.metadata, { color: colors.muted }]}>
            Loading account study notes…
          </Text>
        </View>
      )}

      {loadStatus === 'unavailable' && (
        <View style={styles.feedbackBlock} accessibilityLiveRegion="polite">
          <Text style={[styles.body, { color: colors.error }]}>
            Account video study is unavailable right now.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry loading video study"
            onPress={() => setReloadTick((count) => count + 1)}
            style={[
              styles.secondaryButton,
              { borderColor: colors.accent, backgroundColor: colors.canvas },
            ]}
          >
            <DiscoveryIcon name="refresh" color={colors.accent} />
            <Text style={[styles.buttonLabel, { color: colors.accent }]}>
              Retry
            </Text>
          </Pressable>
        </View>
      )}

      {loadStatus === 'ready' && (
        <>
          <View style={styles.queueRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                inQueue ? 'Remove from Watch later' : 'Add to Watch later'
              }
              accessibilityState={{
                selected: inQueue,
                busy: savingQueue,
                disabled: savingQueue,
              }}
              disabled={savingQueue}
              onPress={() => void handleToggleQueue()}
              style={[
                styles.secondaryButton,
                {
                  borderColor: inQueue ? colors.accent : colors.controlBorder,
                  backgroundColor: inQueue ? colors.accent : colors.canvas,
                },
              ]}
            >
              <DiscoveryIcon
                name={inQueue ? 'saved' : 'bookmark'}
                color={inQueue ? colors.onAccent : colors.ink}
              />
              <Text
                style={[
                  styles.buttonLabel,
                  { color: inQueue ? colors.onAccent : colors.ink },
                ]}
              >
                {inQueue ? 'In Watch later' : 'Add to Watch later'}
              </Text>
            </Pressable>
            <Text style={[styles.metadata, { color: colors.muted }]}>
              {queueIds.length} / {MAX_WATCH_QUEUE_SIZE} queued
            </Text>
          </View>

          {queueFeedback && (
            <View accessibilityLiveRegion="polite" style={styles.feedbackBlock}>
              <Text
                style={[
                  styles.metadata,
                  {
                    color:
                      queueFeedback.tone === 'neutral'
                        ? colors.teal
                        : colors.error,
                  },
                ]}
              >
                {queueFeedback.message}
              </Text>
              {queueFeedback.tone === 'conflict' && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Reload Watch later"
                  onPress={() => void handleReloadQueue()}
                  style={[
                    styles.secondaryButton,
                    {
                      borderColor: colors.accent,
                      backgroundColor: colors.canvas,
                    },
                  ]}
                >
                  <DiscoveryIcon name="refresh" color={colors.accent} />
                  <Text style={[styles.buttonLabel, { color: colors.accent }]}>
                    Reload Watch later
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          <Text style={[styles.fieldLabel, { color: colors.ink }]}>
            Your notes
          </Text>
          <TextInput
            accessibilityLabel="Video study notes"
            placeholder="Write your own notes or questions about this video…"
            placeholderTextColor={colors.muted}
            value={text}
            onChangeText={setText}
            maxLength={MAX_STUDY_NOTE_LENGTH}
            multiline
            textAlignVertical="top"
            editable={!savingNote}
            style={[
              styles.notesInput,
              {
                color: colors.ink,
                borderColor: colors.controlBorder,
                backgroundColor: colors.canvas,
              },
            ]}
          />

          <Text style={[styles.fieldLabel, { color: colors.ink }]}>
            Manual timestamp (optional)
          </Text>
          <TextInput
            accessibilityLabel="Manual timestamp (mm:ss)"
            placeholder="e.g. 05:30"
            placeholderTextColor={colors.muted}
            value={timestampText}
            onChangeText={setTimestampText}
            maxLength={10}
            editable={!savingNote}
            style={[
              styles.input,
              {
                color: colors.ink,
                borderColor: colors.controlBorder,
                backgroundColor: colors.canvas,
              },
            ]}
          />

          <View style={styles.toggleRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Watched"
              accessibilityState={{ selected: watched, disabled: savingNote }}
              disabled={savingNote}
              onPress={() => setWatched((current) => !current)}
              style={[
                styles.toggleChip,
                {
                  borderColor: watched ? colors.accent : colors.controlBorder,
                  backgroundColor: watched ? colors.accent : colors.canvas,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipLabel,
                  { color: watched ? colors.onAccent : colors.ink },
                ]}
              >
                {watched ? 'Watched ✓' : 'Watched'}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Practiced"
              accessibilityState={{ selected: practiced, disabled: savingNote }}
              disabled={savingNote}
              onPress={() => setPracticed((current) => !current)}
              style={[
                styles.toggleChip,
                {
                  borderColor: practiced ? colors.accent : colors.controlBorder,
                  backgroundColor: practiced ? colors.accent : colors.canvas,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipLabel,
                  { color: practiced ? colors.onAccent : colors.ink },
                ]}
              >
                {practiced ? 'Practiced ✓' : 'Practiced'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.actionRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save study note"
              accessibilityState={{ busy: savingNote, disabled: savingNote }}
              disabled={savingNote}
              onPress={() => void handleSaveNote()}
              style={({ pressed }) => [
                styles.primaryButton,
                {
                  backgroundColor: savingNote
                    ? colors.controlBorder
                    : pressed
                      ? colors.ink
                      : colors.accent,
                },
              ]}
            >
              <Text
                style={[
                  styles.buttonLabel,
                  { color: savingNote ? colors.muted : colors.onAccent },
                ]}
              >
                {savingNote ? 'Saving…' : 'Save note'}
              </Text>
            </Pressable>

            {hasSavedNote && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Delete study note"
                accessibilityState={{ disabled: savingNote }}
                disabled={savingNote}
                onPress={() => void handleDeleteNote()}
                style={[
                  styles.secondaryButton,
                  {
                    borderColor: colors.controlBorder,
                    backgroundColor: colors.canvas,
                  },
                ]}
              >
                <DiscoveryIcon name="close" color={colors.ink} />
                <Text style={[styles.buttonLabel, { color: colors.ink }]}>
                  Delete note
                </Text>
              </Pressable>
            )}
          </View>

          {noteFeedback && (
            <View accessibilityLiveRegion="polite" style={styles.feedbackBlock}>
              <Text
                style={[
                  styles.metadata,
                  {
                    color:
                      noteFeedback.tone === 'neutral'
                        ? colors.teal
                        : colors.error,
                  },
                ]}
              >
                {noteFeedback.message}
              </Text>
              {noteFeedback.tone === 'conflict' && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Reload account copy"
                  onPress={() => void handleReloadNote()}
                  style={[
                    styles.secondaryButton,
                    {
                      borderColor: colors.accent,
                      backgroundColor: colors.canvas,
                    },
                  ]}
                >
                  <DiscoveryIcon name="refresh" color={colors.accent} />
                  <Text style={[styles.buttonLabel, { color: colors.accent }]}>
                    Reload account copy
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          <Text selectable style={[styles.metadata, { color: colors.muted }]}>
            Manual timestamps and Watched/Practiced marks are your own private
            reminders. They never track playback automatically or claim mastery.
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    padding: spacing.lg,
    gap: spacing.md,
  },
  eyebrow: {
    ...typography.native.metadata,
    letterSpacing: 1.5,
  },
  heading: {
    ...typography.native.title,
    fontFamily: serif,
  },
  body: {
    ...typography.native.body,
  },
  metadata: {
    ...typography.native.metadata,
  },
  fieldLabel: {
    ...typography.native.metadata,
    fontWeight: '600',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  queueRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.md,
  },
  notesInput: {
    minHeight: 112,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...typography.native.body,
  },
  input: {
    minHeight: layout.minimumTouchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...typography.native.body,
  },
  toggleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  toggleChip: {
    minHeight: layout.minimumTouchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipLabel: {
    ...typography.native.metadata,
    fontWeight: '600',
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    alignItems: 'center',
  },
  primaryButton: {
    minHeight: layout.minimumTouchTarget,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  secondaryButton: {
    minHeight: layout.minimumTouchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  buttonLabel: {
    ...typography.native.body,
    fontWeight: '600',
  },
  feedbackBlock: {
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
});
