import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack } from 'expo-router/stack';
import { useLocalSearchParams } from 'expo-router';
import { layout, radii, spacing, typography } from '@polymatik/ui-tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { loadMobileResourceDetail } from '../../api';
import {
  isMobileResourceId,
  isSafeHttpsUrl,
  type MobileResource,
} from '../../catalog';
import { DiscoveryIcon } from '../../components/discovery-icon';
import { useDiscoverySession } from '../../components/discovery-session';
import { ResourceResearch } from '../../components/resource-research';
import { RouteButton } from '../../components/route-button';
import { usePalette } from '../../components/use-palette';
import { VideoStudy } from '../../components/video-study';

const serif = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});

type DetailState =
  | { status: 'loading' }
  | { status: 'ready'; resource: MobileResource }
  | { status: 'not-found' }
  | { status: 'unavailable' };

export default function ResourceDetailScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const { colors } = usePalette();
  const session = useDiscoverySession();
  const insets = useSafeAreaInsets();
  const [reloadTick, setReloadTick] = useState(0);
  const [opening, setOpening] = useState(false);
  const openingRef = useRef(false);
  const [openError, setOpenError] = useState(false);

  const cached =
    rawId && isMobileResourceId(rawId)
      ? session.getKnownResource(rawId)
      : undefined;

  const [state, setState] = useState<DetailState>(() => {
    if (!rawId || !isMobileResourceId(rawId)) return { status: 'not-found' };
    if (cached) return { status: 'ready', resource: cached };
    return session.apiConfig ? { status: 'loading' } : { status: 'not-found' };
  });

  useEffect(() => {
    if (!rawId || !isMobileResourceId(rawId)) {
      setState({ status: 'not-found' });
      return;
    }
    const existing = session.getKnownResource(rawId);
    if (existing) {
      setState({ status: 'ready', resource: existing });
      return;
    }
    if (!session.apiConfig) {
      setState({ status: 'not-found' });
      return;
    }
    const controller = new AbortController();
    setState({ status: 'loading' });
    void loadMobileResourceDetail(
      rawId,
      session.apiConfig,
      controller.signal,
    ).then((result) => {
      if (result.status === 'aborted') return;
      if (result.status === 'ready') {
        session.rememberResources([result.resource]);
        setState({ status: 'ready', resource: result.resource });
      } else if (result.status === 'not-found') {
        setState({ status: 'not-found' });
      } else {
        setState({ status: 'unavailable' });
      }
    });
    return () => controller.abort();
  }, [
    rawId,
    session.apiConfig,
    session.getKnownResource,
    session.rememberResources,
    reloadTick,
  ]);

  const resource = state.status === 'ready' ? state.resource : null;
  const signedIn = session.account.signedIn;
  const saved = resource
    ? signedIn
      ? session.account.savedIds.includes(resource.id)
      : session.saved.includes(resource.id)
    : false;
  const saving =
    resource !== null &&
    signedIn &&
    session.account.savingIds.includes(resource.id);
  const secondarySubjects =
    resource && 'secondary_subjects' in resource
      ? resource.secondary_subjects
      : [];

  async function openOriginal() {
    if (!resource || openingRef.current) return;
    if (!isSafeHttpsUrl(resource.url)) {
      setOpenError(true);
      return;
    }
    openingRef.current = true;
    setOpening(true);
    setOpenError(false);
    try {
      await Linking.openURL(resource.url);
    } catch {
      setOpenError(true);
      AccessibilityInfo.announceForAccessibility(
        'The original source could not be opened. You can retry.',
      );
    } finally {
      openingRef.current = false;
      setOpening(false);
    }
  }

  return (
    <>
      <Stack.Screen
        options={{ title: resource ? resource.topic : 'Resource' }}
      />
      <ScrollView
        testID="resource-detail"
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: colors.canvas }}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: spacing.display + insets.bottom },
        ]}
      >
        <View style={styles.column}>
          {state.status === 'loading' && (
            <View style={styles.centered}>
              <ActivityIndicator color={colors.accent} />
              <Text style={[styles.body, { color: colors.muted }]}>
                Loading resource details…
              </Text>
            </View>
          )}

          {state.status === 'not-found' && (
            <View style={styles.stateBlock}>
              <Text style={[styles.eyebrow, { color: colors.teal }]}>
                RESOURCE
              </Text>
              <Text
                accessibilityRole="header"
                style={[styles.heading, { color: colors.ink }]}
              >
                Resource not found.
              </Text>
              <Text selectable style={[styles.body, { color: colors.muted }]}>
                This entry is not in the current public catalog or has been
                withdrawn.
              </Text>
              <View style={styles.recovery}>
                <RouteButton href="/" replace>
                  Back to Discover
                </RouteButton>
              </View>
            </View>
          )}

          {state.status === 'unavailable' && (
            <View style={styles.stateBlock}>
              <Text style={[styles.eyebrow, { color: colors.teal }]}>
                RESOURCE
              </Text>
              <Text
                accessibilityRole="header"
                style={[styles.heading, { color: colors.ink }]}
              >
                Resource details are unavailable right now.
              </Text>
              <Text selectable style={[styles.body, { color: colors.muted }]}>
                Check your network connection and try loading this entry again.
              </Text>
              <View style={styles.actionRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading resource"
                  onPress={() => setReloadTick((count) => count + 1)}
                  style={[
                    styles.secondaryButton,
                    {
                      borderColor: colors.accent,
                      backgroundColor: colors.surface,
                    },
                  ]}
                >
                  <DiscoveryIcon name="refresh" color={colors.accent} />
                  <Text style={[styles.buttonLabel, { color: colors.accent }]}>
                    Retry
                  </Text>
                </Pressable>
              </View>
              <View style={styles.recovery}>
                <RouteButton href="/" replace>
                  Back to Discover
                </RouteButton>
              </View>
            </View>
          )}

          {resource && (
            <>
              <Text style={[styles.eyebrow, { color: colors.teal }]}>
                DISCOVER · {resource.topic.toUpperCase()} ·{' '}
                {resource.kind.toUpperCase()}
              </Text>
              <Text
                selectable
                accessibilityRole="header"
                style={[styles.heading, { color: colors.ink }]}
              >
                {resource.title}
              </Text>

              <View
                style={[
                  styles.attributionCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.controlBorder,
                  },
                ]}
              >
                <View style={styles.attrRow}>
                  <Text style={[styles.attrLabel, { color: colors.muted }]}>
                    Source
                  </Text>
                  <Text
                    selectable
                    style={[styles.attrValue, { color: colors.ink }]}
                  >
                    {resource.source}
                  </Text>
                </View>
                <View style={styles.attrRow}>
                  <Text style={[styles.attrLabel, { color: colors.muted }]}>
                    Publisher
                  </Text>
                  <Text
                    selectable
                    style={[styles.attrValue, { color: colors.ink }]}
                  >
                    {resource.publisher}
                  </Text>
                </View>
                <View style={styles.attrRow}>
                  <Text style={[styles.attrLabel, { color: colors.muted }]}>
                    Note
                  </Text>
                  <Text
                    selectable
                    style={[styles.attrValue, { color: colors.ink }]}
                  >
                    {resource.note}
                  </Text>
                </View>
                {secondarySubjects.length > 0 && (
                  <View style={styles.attrRow}>
                    <Text style={[styles.attrLabel, { color: colors.muted }]}>
                      Related
                    </Text>
                    <Text
                      selectable
                      style={[styles.attrValue, { color: colors.teal }]}
                    >
                      {secondarySubjects.join(' · ')}
                    </Text>
                  </View>
                )}
              </View>

              <Text selectable style={[styles.body, { color: colors.ink }]}>
                {resource.description}
              </Text>

              {resource.kind === 'Video' && (
                <View
                  style={[
                    styles.infoNote,
                    { borderColor: colors.controlBorder },
                  ]}
                >
                  <Text
                    selectable
                    style={[styles.metadata, { color: colors.muted }]}
                  >
                    This video opens directly at its original source in your
                    browser. Playback is never auto-played or tracked.
                  </Text>
                </View>
              )}

              <View style={styles.actionStack}>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={`Open ${resource.title} at the original source`}
                  accessibilityHint="Opens the original website in your browser"
                  accessibilityState={{ busy: opening, disabled: opening }}
                  disabled={opening}
                  onPress={() => void openOriginal()}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    {
                      backgroundColor: pressed ? colors.ink : colors.accent,
                    },
                  ]}
                >
                  <DiscoveryIcon name="arrow" color={colors.onAccent} />
                  <Text
                    style={[styles.buttonLabel, { color: colors.onAccent }]}
                  >
                    Open original source
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    signedIn
                      ? saved
                        ? `Remove ${resource.title} from account Library`
                        : `Save ${resource.title} to account Library`
                      : saved
                        ? `Remove ${resource.title} from session Library`
                        : `Save ${resource.title} for this session`
                  }
                  accessibilityState={{
                    selected: saved,
                    busy: saving,
                    disabled: saving,
                  }}
                  disabled={saving}
                  onPress={() => {
                    if (signedIn) {
                      void session.account.toggleAccountSave(
                        resource.id,
                        resource,
                      );
                      return;
                    }
                    session.toggleSave(resource.id, resource);
                    AccessibilityInfo.announceForAccessibility(
                      saved
                        ? 'Removed from your session Library.'
                        : 'Saved for this app session.',
                    );
                  }}
                  style={[
                    styles.secondaryButton,
                    {
                      borderColor: colors.accent,
                      backgroundColor: colors.surface,
                    },
                  ]}
                >
                  <DiscoveryIcon
                    name={saved ? 'saved' : 'bookmark'}
                    color={colors.accent}
                  />
                  <Text style={[styles.buttonLabel, { color: colors.accent }]}>
                    {saving
                      ? 'Saving…'
                      : saved
                        ? signedIn
                          ? 'Saved in account Library'
                          : 'Saved in session Library'
                        : signedIn
                          ? 'Save to account'
                          : 'Save for later'}
                  </Text>
                </Pressable>
              </View>

              {openError && (
                <View accessibilityLiveRegion="polite" style={styles.linkError}>
                  <Text
                    selectable
                    style={[styles.metadata, { color: colors.error }]}
                  >
                    The original source could not be opened. You can retry.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Retry opening ${resource.title}`}
                    onPress={() => void openOriginal()}
                    style={styles.retryInline}
                  >
                    <Text
                      style={[styles.buttonLabel, { color: colors.accent }]}
                    >
                      Retry original source
                    </Text>
                  </Pressable>
                </View>
              )}

              <View
                style={[styles.infoNote, { borderColor: colors.controlBorder }]}
              >
                <Text
                  selectable
                  style={[styles.metadata, { color: colors.muted }]}
                >
                  {signedIn
                    ? 'Saves go directly to your private account Library. Saving never claims mastery or understanding.'
                    : 'Saves last for this app session; they reset when the app restarts and do not sync with web. Saving never claims mastery or understanding.'}
                </Text>
              </View>

              {resource.kind === 'Video' && (
                <VideoStudy resourceId={resource.id} />
              )}

              <ResourceResearch resourceId={resource.id} />
            </>
          )}
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    paddingHorizontal: layout.mobileGutter,
    paddingTop: spacing.xl,
  },
  column: {
    width: '100%',
    maxWidth: layout.readingWidth,
    alignSelf: 'center',
    gap: spacing.lg,
  },
  centered: {
    paddingVertical: spacing.section,
    alignItems: 'center',
    gap: spacing.md,
  },
  stateBlock: {
    gap: spacing.lg,
    paddingVertical: spacing.xl,
  },
  recovery: {
    marginTop: spacing.md,
  },
  eyebrow: {
    ...typography.native.metadata,
    letterSpacing: 1.5,
  },
  heading: {
    ...typography.native.display,
    fontFamily: serif,
  },
  body: {
    ...typography.native.body,
  },
  metadata: {
    ...typography.native.metadata,
  },
  attributionCard: {
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    padding: spacing.lg,
    gap: spacing.md,
  },
  attrRow: {
    gap: spacing.xs,
  },
  attrLabel: {
    ...typography.native.metadata,
    fontWeight: '600',
  },
  attrValue: {
    ...typography.native.body,
  },
  infoNote: {
    borderLeftWidth: 2,
    paddingLeft: spacing.md,
  },
  actionStack: {
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  primaryButton: {
    minHeight: 48,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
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
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  buttonLabel: {
    ...typography.native.body,
    fontWeight: '600',
  },
  linkError: {
    gap: spacing.sm,
  },
  retryInline: {
    minHeight: layout.minimumTouchTarget,
    justifyContent: 'center',
  },
});
