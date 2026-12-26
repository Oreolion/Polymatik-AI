import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { layout, radii, spacing, typography } from '@polymatik/ui-tokens';
import {
  interestBrowseOrder,
  maxInterestSubjects,
  type PersistedSubject,
} from '../../account';
import { MobileAccountMemory } from '../../components/account-memory';
import { MobileAccountPrivacy } from '../../components/account-privacy';
import { DiscoveryIcon } from '../../components/discovery-icon';
import { useDiscoverySession } from '../../components/discovery-session';
import { Page } from '../../components/page';
import { RouteButton } from '../../components/route-button';
import { usePalette } from '../../components/use-palette';

export default function Profile() {
  const { colors, scheme } = usePalette();
  const session = useDiscoverySession();
  const connected = session.apiConfig !== null;
  const signedIn = session.account.signedIn;
  const savedCount = signedIn
    ? session.account.savedIds.length
    : session.saved.length;

  const [draftSubjects, setDraftSubjects] = useState<PersistedSubject[]>([]);
  const [savingInterests, setSavingInterests] = useState(false);
  const [interestMessage, setInterestMessage] = useState<string | null>(null);

  useEffect(() => {
    if (session.account.interests) {
      setDraftSubjects([...session.account.interests.subjects]);
    } else if (!signedIn) {
      setDraftSubjects([]);
      setInterestMessage(null);
    }
  }, [session.account.interests, signedIn]);

  function toggleSubject(subject: PersistedSubject) {
    setInterestMessage(null);
    setDraftSubjects((current) => {
      if (current.includes(subject)) {
        return current.filter((value) => value !== subject);
      }
      if (current.length >= maxInterestSubjects) {
        setInterestMessage(
          `Choose up to ${maxInterestSubjects} subjects at a time.`,
        );
        return current;
      }
      return [...current, subject];
    });
  }

  async function handleSaveInterests() {
    if (savingInterests) return;
    setSavingInterests(true);
    setInterestMessage(null);
    try {
      const update =
        draftSubjects.length > 0
          ? { status: 'selected' as const, subjects: draftSubjects }
          : { status: 'skipped' as const, subjects: [] };
      const outcome = await session.account.saveInterests(update);
      if (outcome === 'saved') {
        const message =
          draftSubjects.length > 0
            ? 'Interests saved.'
            : 'Interests skipped for now.';
        setInterestMessage(message);
        AccessibilityInfo.announceForAccessibility(message);
      } else if (outcome === 'invalid') {
        setInterestMessage(
          `Choose up to ${maxInterestSubjects} supported subjects.`,
        );
      } else if (outcome === 'unavailable') {
        setInterestMessage('Could not save your interests right now.');
      }
    } finally {
      setSavingInterests(false);
    }
  }

  async function handleResetInterests() {
    if (savingInterests) return;
    setSavingInterests(true);
    setInterestMessage(null);
    try {
      const outcome = await session.account.resetInterests();
      if (outcome === 'saved') {
        setDraftSubjects([]);
        setInterestMessage('Interests cleared.');
        AccessibilityInfo.announceForAccessibility('Interests cleared.');
      } else if (outcome === 'unavailable') {
        setInterestMessage('Could not reset your interests right now.');
      }
    } finally {
      setSavingInterests(false);
    }
  }

  return (
    <Page
      section="PROFILE"
      heading="Your learning, on your terms."
      description={
        signedIn
          ? 'Your account session is verified with the server and stored securely on this device.'
          : session.auth.configured
            ? 'Sign in to sync your interests, Library, study notes, learning paths, and personal memory across devices.'
            : 'Your interests, saved resources, and memory belong to you.'
      }
    >
      <View
        style={[
          styles.statusCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.controlBorder,
          },
        ]}
      >
        <View style={styles.row}>
          <Text style={[styles.label, { color: colors.muted }]}>Account</Text>
          <Text selectable style={[styles.value, { color: colors.ink }]}>
            {signedIn
              ? 'Signed in (verified)'
              : session.auth.configured
                ? 'Not signed in'
                : 'Sign-in unavailable'}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={[styles.label, { color: colors.muted }]}>Catalog</Text>
          <Text selectable style={[styles.value, { color: colors.ink }]}>
            {connected ? 'Connected public catalog' : 'Offline sample catalog'}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={[styles.label, { color: colors.muted }]}>
            {signedIn ? 'Account Library' : 'Session Library'}
          </Text>
          <Text
            selectable
            style={[styles.value, styles.tabular, { color: colors.ink }]}
          >
            {savedCount}{' '}
            {savedCount === 1 ? 'saved resource' : 'saved resources'}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={[styles.label, { color: colors.muted }]}>
            Appearance
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Switch to ${scheme === 'dark' ? 'light' : 'dark'} appearance`}
            accessibilityHint="This appearance choice lasts for this app session"
            onPress={() =>
              session.setPreference(scheme === 'dark' ? 'light' : 'dark')
            }
            style={[
              styles.appearanceButton,
              {
                borderColor: colors.controlBorder,
                backgroundColor: colors.canvas,
              },
            ]}
          >
            <DiscoveryIcon
              name={scheme === 'dark' ? 'sun' : 'moon'}
              color={colors.ink}
            />
            <Text style={[styles.appearanceLabel, { color: colors.ink }]}>
              {scheme === 'dark' ? 'Dark' : 'Light'}
            </Text>
          </Pressable>
        </View>
      </View>

      {signedIn && (
        <View
          style={[
            styles.statusCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.controlBorder,
            },
          ]}
        >
          <Text style={[styles.label, { color: colors.teal }]}>
            YOUR SUBJECTS ({draftSubjects.length} OF {maxInterestSubjects})
          </Text>
          <Text selectable style={[styles.metadata, { color: colors.muted }]}>
            Choose up to {maxInterestSubjects} subjects to shape For you.
            Interests guide recommendations and never claim mastery.
          </Text>
          <View style={styles.subjectGrid}>
            {interestBrowseOrder.map((subject) => {
              const selected = draftSubjects.includes(subject);
              return (
                <Pressable
                  key={subject}
                  accessibilityRole="button"
                  accessibilityLabel={`Interest ${subject}`}
                  accessibilityState={{ selected }}
                  onPress={() => toggleSubject(subject)}
                  style={[
                    styles.subjectChip,
                    {
                      backgroundColor: selected ? colors.ink : colors.canvas,
                      borderColor: colors.controlBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.metadata,
                      { color: selected ? colors.canvas : colors.ink },
                    ]}
                  >
                    {subject}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {interestMessage && (
            <Text
              selectable
              accessibilityLiveRegion="polite"
              style={[styles.metadata, { color: colors.teal }]}
            >
              {interestMessage}
            </Text>
          )}
          <View style={styles.interestActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save interests"
              accessibilityState={{
                busy: savingInterests,
                disabled: savingInterests,
              }}
              disabled={savingInterests}
              onPress={() => void handleSaveInterests()}
              style={({ pressed }) => [
                styles.primaryButton,
                { backgroundColor: pressed ? colors.ink : colors.accent },
              ]}
            >
              <Text style={[styles.signOutLabel, { color: colors.onAccent }]}>
                {savingInterests ? 'Saving…' : 'Save interests'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reset interests"
              accessibilityState={{
                busy: savingInterests,
                disabled: savingInterests,
              }}
              disabled={savingInterests}
              onPress={() => void handleResetInterests()}
              style={[
                styles.signOutButton,
                {
                  borderColor: colors.controlBorder,
                  backgroundColor: colors.canvas,
                },
              ]}
            >
              <Text style={[styles.signOutLabel, { color: colors.ink }]}>
                Reset interests
              </Text>
            </Pressable>
          </View>
        </View>
      )}

      {signedIn && <MobileAccountMemory />}

      {signedIn && <MobileAccountPrivacy />}

      {signedIn ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          onPress={() => void session.auth.signOut()}
          style={[
            styles.signOutButton,
            {
              borderColor: colors.accent,
              backgroundColor: colors.surface,
            },
          ]}
        >
          <Text style={[styles.signOutLabel, { color: colors.accent }]}>
            Sign out
          </Text>
        </Pressable>
      ) : (
        <RouteButton href="/sign-in">Sign in</RouteButton>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  statusCard: {
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    padding: spacing.lg,
    gap: spacing.md,
  },
  row: {
    gap: spacing.xs,
  },
  label: {
    ...typography.native.metadata,
    fontWeight: '600',
  },
  value: {
    ...typography.native.body,
  },
  metadata: {
    ...typography.native.metadata,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  subjectGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  subjectChip: {
    minHeight: layout.minimumTouchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    justifyContent: 'center',
  },
  interestActions: {
    gap: spacing.sm,
  },
  primaryButton: {
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  appearanceButton: {
    minHeight: layout.minimumTouchTarget,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  appearanceLabel: {
    ...typography.native.metadata,
    fontWeight: '600',
  },
  signOutButton: {
    minHeight: layout.minimumTouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  signOutLabel: {
    ...typography.native.body,
    fontWeight: '600',
  },
});
