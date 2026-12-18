import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { layout, radii, spacing, typography } from '@polymatik/ui-tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isSafeHttpsUrl } from '../catalog';
import {
  MAX_REFLECTION_LENGTH,
  RATE_WINDOW_INTERVALS,
  checkMobilePractice,
  computeCompletionSummary,
  computeLearningReview,
  computeNextLesson,
  createEmptyLearnState,
  mobileStarterPath,
  rateWindowSample,
  type MobileConfidence,
  type MobileLessonStatus,
} from '../learn';
import { mergeLearnPathRecord, toLearnPathRecord } from '../learn-account';
import { MAX_WATCH_QUEUE_SIZE, moveQueueId } from '../study';
import { DiscoveryIcon } from './discovery-icon';
import { useDiscoverySession } from './discovery-session';
import { RouteButton } from './route-button';
import { usePalette } from './use-palette';

const serif = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});

type WorkspaceTab = 'lesson' | 'curriculum' | 'review';

const STATUS_OPTIONS: readonly {
  value: MobileLessonStatus;
  label: string;
  a11y: string;
}[] = [
  { value: 'planned', label: 'Planned', a11y: 'Mark lesson planned' },
  { value: 'started', label: 'In progress', a11y: 'Mark lesson in progress' },
  { value: 'completed', label: 'Completed', a11y: 'Mark lesson completed' },
  { value: 'skipped', label: 'Skipped', a11y: 'Mark lesson skipped' },
];

const CONFIDENCE_OPTIONS: readonly {
  value: Exclude<MobileConfidence, 'unset'>;
  label: string;
}[] = [
  { value: 'new', label: 'New to me' },
  { value: 'uncertain', label: 'Still uncertain' },
  { value: 'comfortable', label: 'Comfortable' },
];

/** Udemy / DeepLearning.AI-inspired focused mobile Learn & Study workspace. */
export function LearnWorkspace() {
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  const session = useDiscoverySession();
  const {
    progress,
    notebook,
    setActiveLesson,
    updateStep,
    editReflection,
    replaceState,
    resetProgress,
    clearNotebook,
  } = session.learn;

  const [tab, setTab] = useState<WorkspaceTab>('lesson');
  const [showOverview, setShowOverview] = useState(false);
  const [practiceInputs, setPracticeInputs] = useState<Record<string, string>>(
    {},
  );
  const [practiceErrors, setPracticeErrors] = useState<Record<string, boolean>>(
    {},
  );
  const [rateInterval, setRateInterval] =
    useState<(typeof RATE_WINDOW_INTERVALS)[number]>(0.1);
  const [openingUrl, setOpeningUrl] = useState<string | null>(null);
  const [linkErrorUrl, setLinkErrorUrl] = useState<string | null>(null);
  const [confirmClearNotes, setConfirmClearNotes] = useState(false);

  // Signed-in Watch later study queue state (bridged inside Curriculum tab).
  const signedIn = session.account.signedIn;
  const loadStudyQueue = session.account.loadStudyQueue;
  const saveStudyQueue = session.account.saveStudyQueue;
  const [queueStatus, setQueueStatus] = useState<
    'idle' | 'loading' | 'ready' | 'unavailable'
  >('idle');
  const [queueRevision, setQueueRevision] = useState<string | null>(null);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [queueBusy, setQueueBusy] = useState(false);
  const [queueFeedback, setQueueFeedback] = useState<string | null>(null);
  const [queueReloadTick, setQueueReloadTick] = useState(0);

  // Explicit signed-in Account Learn sync state (zero background writes).
  const loadLearnPath = session.account.loadLearnPath;
  const saveLearnPath = session.account.saveLearnPath;
  const [learnRevision, setLearnRevision] = useState<string | null>(null);
  const [hasAccountRecord, setHasAccountRecord] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{
    tone: 'neutral' | 'error' | 'conflict';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!signedIn) {
      setLearnRevision(null);
      setHasAccountRecord(false);
      setSyncBusy(false);
      setSyncFeedback(null);
    }
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn) {
      setQueueStatus('idle');
      setQueueRevision(null);
      setQueueIds([]);
      setQueueFeedback(null);
      return;
    }
    const controller = new AbortController();
    setQueueStatus('loading');
    setQueueFeedback(null);
    void loadStudyQueue(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.status === 'ready') {
        setQueueRevision(result.snapshot.revision);
        setQueueIds([...result.snapshot.ids]);
        setQueueStatus('ready');
      } else if (
        result.status !== 'aborted' &&
        result.status !== 'unauthenticated'
      ) {
        setQueueStatus('unavailable');
      }
    });
    return () => controller.abort();
  }, [signedIn, loadStudyQueue, queueReloadTick]);

  const activeStep =
    mobileStarterPath.steps.find((step) => step.id === progress.current) ??
    mobileStarterPath.steps[0]!;
  const activeProgress = progress.steps[activeStep.id] ?? {
    status: 'planned' as const,
    practice: 'not-tried' as const,
  };
  const activeReflection = notebook.steps[activeStep.id] ?? {
    reflection: '',
    confidence: 'unset' as const,
    revisit: false,
  };

  const summary = computeCompletionSummary(progress);
  const reviewItems = computeLearningReview(progress, notebook);
  const nextLesson = computeNextLesson(progress, notebook);
  const activeInput = practiceInputs[activeStep.id] ?? '';
  const activeInvalid = practiceErrors[activeStep.id] ?? false;
  const rateSample = rateWindowSample(rateInterval);

  const prevStep = mobileStarterPath.steps[activeStep.index - 2];
  const nextStep = mobileStarterPath.steps[activeStep.index];
  const writtenReflections = mobileStarterPath.steps.filter(
    (step) => (notebook.steps[step.id]?.reflection.trim().length ?? 0) > 0,
  );

  function openLesson(id: string) {
    setActiveLesson(id);
    setTab('lesson');
  }

  async function handleLoadAccountPath() {
    if (!signedIn || syncBusy) return;
    setSyncBusy(true);
    setSyncFeedback(null);
    const result = await loadLearnPath(mobileStarterPath.id);
    setSyncBusy(false);
    if (result.status === 'ready') {
      setLearnRevision(result.snapshot.revision);
      if (result.snapshot.record) {
        const merged = mergeLearnPathRecord(
          createEmptyLearnState(),
          result.snapshot.record,
        );
        replaceState(merged.progress, merged.notebook);
        setHasAccountRecord(true);
        setSyncFeedback({
          tone: 'neutral',
          message: 'Loaded your saved learning path from your account.',
        });
        AccessibilityInfo.announceForAccessibility(
          'Loaded saved learning path from your account.',
        );
      } else {
        setHasAccountRecord(false);
        setSyncFeedback({
          tone: 'neutral',
          message:
            'No saved learning path record is stored on your account yet.',
        });
      }
    } else if (
      result.status !== 'aborted' &&
      result.status !== 'unauthenticated'
    ) {
      setSyncFeedback({
        tone: 'error',
        message: 'Could not load your account learning path right now.',
      });
    }
  }

  async function handleSaveAccountPath() {
    if (!signedIn || syncBusy) return;
    setSyncBusy(true);
    setSyncFeedback(null);
    const result = await saveLearnPath(mobileStarterPath.id, {
      expected_revision: learnRevision,
      record: toLearnPathRecord({ progress, notebook }),
    });
    setSyncBusy(false);
    if (result.status === 'ready') {
      setLearnRevision(result.snapshot.revision);
      setHasAccountRecord(result.snapshot.record !== null);
      setSyncFeedback({
        tone: 'neutral',
        message: 'Saved path progress and reflections to your account.',
      });
      AccessibilityInfo.announceForAccessibility(
        'Saved learning path to your account.',
      );
    } else if (result.status === 'conflict') {
      setSyncFeedback({
        tone: 'conflict',
        message:
          'Your account copy changed elsewhere. Your local edits are kept; reload the account copy before saving again.',
      });
    } else if (result.status === 'limit') {
      setSyncFeedback({
        tone: 'error',
        message: 'Account learning records support up to 50 learning paths.',
      });
    } else if (
      result.status !== 'aborted' &&
      result.status !== 'unauthenticated'
    ) {
      setSyncFeedback({
        tone: 'error',
        message: 'Could not save your learning path right now.',
      });
    }
  }

  async function handleClearAccountPath() {
    if (!signedIn || syncBusy || !hasAccountRecord) return;
    setSyncBusy(true);
    setSyncFeedback(null);
    const result = await saveLearnPath(mobileStarterPath.id, {
      expected_revision: learnRevision,
      record: null,
    });
    setSyncBusy(false);
    if (result.status === 'ready') {
      setLearnRevision(result.snapshot.revision);
      setHasAccountRecord(false);
      setSyncFeedback({
        tone: 'neutral',
        message:
          'Cleared the saved path record from your account. Local session progress stays here until reset.',
      });
    } else if (result.status === 'conflict') {
      setSyncFeedback({
        tone: 'conflict',
        message:
          'Your account copy changed elsewhere. Reload the account copy before clearing.',
      });
    } else if (
      result.status !== 'aborted' &&
      result.status !== 'unauthenticated'
    ) {
      setSyncFeedback({
        tone: 'error',
        message: 'Could not clear the saved account learning path right now.',
      });
    }
  }

  function handleCheckPractice() {
    const outcome = checkMobilePractice(activeStep, activeInput);
    if (outcome === 'invalid') {
      setPracticeErrors((current) => ({ ...current, [activeStep.id]: true }));
      AccessibilityInfo.announceForAccessibility(
        'Enter a finite number before checking.',
      );
      return;
    }
    setPracticeErrors((current) => ({ ...current, [activeStep.id]: false }));
    updateStep(activeStep.id, {
      practice: outcome,
      ...(activeProgress.status === 'planned' ? { status: 'started' } : {}),
    });
    AccessibilityInfo.announceForAccessibility(
      outcome === 'correct'
        ? 'Correct calculation.'
        : 'Not quite yet. Review the explanation and try again.',
    );
  }

  async function openReading(url: string) {
    if (openingUrl !== null) return;
    if (!isSafeHttpsUrl(url)) {
      setLinkErrorUrl(url);
      return;
    }
    setOpeningUrl(url);
    setLinkErrorUrl(null);
    try {
      await Linking.openURL(url);
    } catch {
      setLinkErrorUrl(url);
      AccessibilityInfo.announceForAccessibility(
        'The primary reading could not be opened. You can retry.',
      );
    } finally {
      setOpeningUrl(null);
    }
  }

  async function commitQueue(nextIds: string[]) {
    if (queueBusy) return;
    setQueueBusy(true);
    setQueueFeedback(null);
    try {
      const result = await saveStudyQueue({
        expected_revision: queueRevision,
        ids: nextIds,
      });
      if (result.status === 'ready') {
        setQueueRevision(result.snapshot.revision);
        setQueueIds([...result.snapshot.ids]);
        return;
      }
      if (result.status === 'conflict') {
        setQueueFeedback(
          'Watch later changed on another device. Reloading latest order…',
        );
        setQueueReloadTick((count) => count + 1);
        return;
      }
      if (result.status !== 'unauthenticated') {
        setQueueFeedback('Could not update Watch later right now.');
      }
    } finally {
      setQueueBusy(false);
    }
  }

  return (
    <ScrollView
      testID="page-learn"
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={[
        styles.scroll,
        { paddingBottom: spacing.display + insets.bottom },
      ]}
    >
      <View style={styles.column}>
        {/* Top Course Hero & Progress Summary (Udemy / DeepLearning.AI style) */}
        <View style={styles.heroHeader}>
          <View style={styles.eyebrowRow}>
            <Text style={[styles.eyebrow, { color: colors.teal }]}>
              LEARN · GUIDED PATH
            </Text>
            <View
              style={[
                styles.draftBadge,
                {
                  borderColor: colors.controlBorder,
                  backgroundColor: colors.surface,
                },
              ]}
            >
              <Text style={[styles.badgeText, { color: colors.muted }]}>
                Draft preview
              </Text>
            </View>
          </View>

          <Text
            accessibilityRole="header"
            style={[styles.displayHeading, { color: colors.ink }]}
          >
            Make room for understanding.
          </Text>
        </View>

        <View
          style={[
            styles.courseCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.controlBorder,
            },
          ]}
        >
          <View style={styles.courseTitleBlock}>
            <Text style={[styles.courseTitle, { color: colors.ink }]}>
              {mobileStarterPath.title}
            </Text>
            <Text style={[styles.metadata, { color: colors.muted }]}>
              5 lessons · ~27 min · Mathematics → Physics
            </Text>
          </View>

          {/* Visual progress track */}
          <View style={styles.progressSection}>
            <View style={styles.progressHeader}>
              <Text style={[styles.progressLabel, { color: colors.ink }]}>
                {summary.completed} of {summary.total} lessons completed
              </Text>
              <Text style={[styles.metadata, { color: colors.teal }]}>
                {summary.percent}%
              </Text>
            </View>
            <View
              accessibilityRole="progressbar"
              accessibilityValue={{
                min: 0,
                max: summary.total,
                now: summary.completed,
              }}
              style={[
                styles.progressTrack,
                { backgroundColor: colors.controlBorder },
              ]}
            >
              <View
                style={[
                  styles.progressFill,
                  {
                    backgroundColor: colors.accent,
                    width: `${summary.percent}%`,
                  },
                ]}
              />
            </View>
          </View>

          {/* Smart Continue / Resume CTA */}
          <View style={styles.continueBlock}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${nextLesson.kind === 'continue' ? 'Continue' : 'Review'} Lesson ${nextLesson.index}: ${nextLesson.title}`}
              onPress={() => openLesson(nextLesson.id)}
              style={({ pressed }) => [
                styles.primaryButton,
                { backgroundColor: pressed ? colors.ink : colors.accent },
              ]}
            >
              <Text style={[styles.buttonLabel, { color: colors.onAccent }]}>
                {nextLesson.kind === 'continue' ? 'Continue' : 'Review'}: Lesson{' '}
                {nextLesson.index}
              </Text>
              <DiscoveryIcon name="chevron" color={colors.onAccent} />
            </Pressable>
            <Text style={[styles.metadata, { color: colors.muted }]}>
              {nextLesson.title} — {nextLesson.reason}
            </Text>
          </View>

          {/* Collapsible Prerequisites & Outcomes */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              showOverview ? 'Hide path overview' : 'Show path overview'
            }
            accessibilityState={{ expanded: showOverview }}
            onPress={() => setShowOverview((current) => !current)}
            style={styles.overviewToggle}
          >
            <Text style={[styles.overviewToggleLabel, { color: colors.teal }]}>
              {showOverview
                ? 'Hide prerequisites & learning outcomes'
                : 'Prerequisites & learning outcomes'}
            </Text>
          </Pressable>

          {showOverview && (
            <View
              style={[
                styles.overviewBody,
                { borderTopColor: colors.controlBorder },
              ]}
            >
              <Text selectable style={[styles.body, { color: colors.muted }]}>
                {mobileStarterPath.description}
              </Text>
              <Text style={[styles.sectionSubhead, { color: colors.ink }]}>
                Before you start
              </Text>
              {mobileStarterPath.prerequisites.map((item) => (
                <Text
                  key={item}
                  selectable
                  style={[styles.metadata, { color: colors.muted }]}
                >
                  • {item}
                </Text>
              ))}
              <Text style={[styles.sectionSubhead, { color: colors.ink }]}>
                What you will practice
              </Text>
              {mobileStarterPath.outcomes.map((item) => (
                <Text
                  key={item}
                  selectable
                  style={[styles.metadata, { color: colors.muted }]}
                >
                  • {item}
                </Text>
              ))}
            </View>
          )}
        </View>

        {/* Conventional Mobile Segmented Tabs: Lesson | Curriculum | Notes & Review */}
        <View
          accessibilityRole="tablist"
          style={[
            styles.tabBar,
            {
              backgroundColor: colors.surface,
              borderColor: colors.controlBorder,
            },
          ]}
        >
          {(
            [
              { id: 'lesson', label: 'Lesson' },
              { id: 'curriculum', label: 'Curriculum' },
              {
                id: 'review',
                label:
                  reviewItems.length > 0
                    ? `Notes & Review (${reviewItems.length})`
                    : 'Notes & Review',
                a11y: 'Notes & Review',
              },
            ] as const
          ).map((item) => {
            const selected = tab === item.id;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="tab"
                accessibilityLabel={'a11y' in item ? item.a11y : item.label}
                accessibilityState={{ selected }}
                onPress={() => setTab(item.id)}
                style={[
                  styles.tabButton,
                  selected && {
                    backgroundColor: colors.accent,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.tabLabel,
                    { color: selected ? colors.onAccent : colors.ink },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* TAB 1: FOCUSED ACTIVE LESSON VIEW */}
        {tab === 'lesson' && (
          <View style={styles.tabContent}>
            <View style={styles.lessonMetaRow}>
              <Text style={[styles.eyebrow, { color: colors.teal }]}>
                LESSON {activeStep.index} OF {mobileStarterPath.steps.length} ·{' '}
                {activeStep.subject.toUpperCase()} · ~
                {activeStep.estimatedMinutes} MIN
              </Text>
              <View style={styles.lessonNavRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Previous lesson"
                  accessibilityState={{ disabled: !prevStep }}
                  disabled={!prevStep}
                  onPress={() => prevStep && setActiveLesson(prevStep.id)}
                  style={[
                    styles.miniButton,
                    {
                      borderColor: colors.controlBorder,
                      backgroundColor: colors.surface,
                      opacity: prevStep ? 1 : 0.45,
                    },
                  ]}
                >
                  <Text style={[styles.metadata, { color: colors.ink }]}>
                    Prev
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Next lesson"
                  accessibilityState={{ disabled: !nextStep }}
                  disabled={!nextStep}
                  onPress={() => nextStep && setActiveLesson(nextStep.id)}
                  style={[
                    styles.miniButton,
                    {
                      borderColor: colors.controlBorder,
                      backgroundColor: colors.surface,
                      opacity: nextStep ? 1 : 0.45,
                    },
                  ]}
                >
                  <Text style={[styles.metadata, { color: colors.ink }]}>
                    Next
                  </Text>
                </Pressable>
              </View>
            </View>

            <Text
              selectable
              accessibilityRole="header"
              style={[styles.lessonTitle, { color: colors.ink }]}
            >
              {activeStep.title}
            </Text>

            {/* Objective Callout */}
            <View
              style={[
                styles.objectiveBox,
                {
                  borderLeftColor: colors.accent,
                  backgroundColor: colors.surface,
                },
              ]}
            >
              <Text style={[styles.sectionSubhead, { color: colors.teal }]}>
                LEARNING OBJECTIVE
              </Text>
              <Text selectable style={[styles.body, { color: colors.ink }]}>
                {activeStep.objective}
              </Text>
            </View>

            {/* Core Explanation */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.controlBorder,
                },
              ]}
            >
              <Text style={[styles.sectionSubhead, { color: colors.ink }]}>
                Core idea
              </Text>
              <Text selectable style={[styles.body, { color: colors.ink }]}>
                {activeStep.explanation}
              </Text>
            </View>

            {/* Interactive Rate-Window Micro-Lab on Lesson 3 */}
            {activeStep.hasRateWindowLab && (
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.accent,
                  },
                ]}
              >
                <Text style={[styles.eyebrow, { color: colors.teal }]}>
                  INTERACTIVE MICRO-LAB · f(t) = t²
                </Text>
                <Text style={[styles.metadata, { color: colors.muted }]}>
                  Shrink the window h to see the finite average rate approach 4
                  without dividing by zero.
                </Text>
                <View style={styles.chipRow}>
                  {RATE_WINDOW_INTERVALS.map((interval) => {
                    const selected = rateInterval === interval;
                    return (
                      <Pressable
                        key={interval}
                        accessibilityRole="button"
                        accessibilityLabel={`Interval h = ${interval}`}
                        accessibilityState={{ selected }}
                        onPress={() => setRateInterval(interval)}
                        style={[
                          styles.chip,
                          {
                            borderColor: selected
                              ? colors.accent
                              : colors.controlBorder,
                            backgroundColor: selected
                              ? colors.accent
                              : colors.canvas,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipLabel,
                            {
                              color: selected ? colors.onAccent : colors.ink,
                            },
                          ]}
                        >
                          h = {interval}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={styles.labReadout}>
                  <Text
                    selectable
                    style={[
                      styles.body,
                      { color: colors.ink, fontWeight: '600' },
                    ]}
                  >
                    Average rate: {rateSample.average} (from t = 2 to t ={' '}
                    {rateSample.end})
                  </Text>
                  <Text style={[styles.metadata, { color: colors.muted }]}>
                    Limiting rate: {rateSample.limiting} · Difference from
                    limit: +{rateSample.h}
                  </Text>
                  <View
                    style={[
                      styles.progressTrack,
                      { backgroundColor: colors.controlBorder },
                    ]}
                  >
                    <View
                      style={[
                        styles.progressFill,
                        {
                          backgroundColor: colors.teal,
                          width: `${Math.round((4 / rateSample.average) * 100)}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
              </View>
            )}

            {/* Hands-On Exercise */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.controlBorder,
                },
              ]}
            >
              <Text style={[styles.sectionSubhead, { color: colors.ink }]}>
                Try it yourself
              </Text>
              <Text selectable style={[styles.body, { color: colors.ink }]}>
                {activeStep.activity}
              </Text>
            </View>

            {/* Primary Source Readings */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.controlBorder,
                },
              ]}
            >
              <Text style={[styles.sectionSubhead, { color: colors.ink }]}>
                Primary source reading
              </Text>
              {activeStep.readings.map((reading) => (
                <View key={reading.url} style={styles.readingRow}>
                  <Text
                    style={[
                      styles.body,
                      { color: colors.ink, fontWeight: '600' },
                    ]}
                  >
                    {reading.title}
                  </Text>
                  <Text style={[styles.metadata, { color: colors.muted }]}>
                    {reading.publisher} · {reading.section}
                  </Text>
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={`Open reading: ${reading.title}`}
                    accessibilityState={{
                      busy: openingUrl === reading.url,
                      disabled: openingUrl !== null,
                    }}
                    disabled={openingUrl !== null}
                    onPress={() => void openReading(reading.url)}
                    style={[
                      styles.secondaryButton,
                      {
                        borderColor: colors.accent,
                        backgroundColor: colors.canvas,
                      },
                    ]}
                  >
                    <DiscoveryIcon name="arrow" color={colors.accent} />
                    <Text
                      style={[styles.buttonLabel, { color: colors.accent }]}
                    >
                      Open primary reading
                    </Text>
                  </Pressable>
                  {linkErrorUrl === reading.url && (
                    <Text style={[styles.metadata, { color: colors.error }]}>
                      Could not open this source link. You can retry.
                    </Text>
                  )}
                </View>
              ))}
              {activeStep.catalogId && (
                <RouteButton href={`/resources/${activeStep.catalogId}`}>
                  Open companion resource in Polymatik
                </RouteButton>
              )}
            </View>

            {/* Concept Check (Inline Practice Quiz) */}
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
                CONCEPT CHECK
              </Text>
              <Text selectable style={[styles.body, { color: colors.ink }]}>
                {activeStep.practice.question}
              </Text>
              <Text style={[styles.metadata, { color: colors.muted }]}>
                Enter a number ({activeStep.practice.unit}).
              </Text>
              <TextInput
                accessibilityLabel="Practice answer"
                placeholder="Type your numerical answer…"
                placeholderTextColor={colors.muted}
                value={activeInput}
                onChangeText={(value) => {
                  setPracticeInputs((current) => ({
                    ...current,
                    [activeStep.id]: value,
                  }));
                  setPracticeErrors((current) => ({
                    ...current,
                    [activeStep.id]: false,
                  }));
                }}
                keyboardType="numbers-and-punctuation"
                maxLength={24}
                onSubmitEditing={handleCheckPractice}
                style={[
                  styles.input,
                  {
                    color: colors.ink,
                    borderColor: colors.controlBorder,
                    backgroundColor: colors.canvas,
                  },
                ]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Check answer"
                onPress={handleCheckPractice}
                style={({ pressed }) => [
                  styles.primaryButton,
                  { backgroundColor: pressed ? colors.ink : colors.accent },
                ]}
              >
                <Text style={[styles.buttonLabel, { color: colors.onAccent }]}>
                  Check answer
                </Text>
              </Pressable>

              {activeInvalid && (
                <Text
                  accessibilityLiveRegion="polite"
                  style={[styles.metadata, { color: colors.error }]}
                >
                  Enter a finite number (for example 7, 4.1, or -2).
                </Text>
              )}

              {activeProgress.practice === 'correct' && (
                <View
                  accessibilityLiveRegion="polite"
                  style={[
                    styles.feedbackBanner,
                    { borderLeftColor: colors.teal },
                  ]}
                >
                  <Text
                    style={[
                      styles.metadata,
                      { color: colors.teal, fontWeight: '600' },
                    ]}
                  >
                    Correct calculation
                  </Text>
                  <Text
                    selectable
                    style={[styles.metadata, { color: colors.ink }]}
                  >
                    {activeStep.practice.explanation}
                  </Text>
                </View>
              )}

              {activeProgress.practice === 'retry' && (
                <View
                  accessibilityLiveRegion="polite"
                  style={[
                    styles.feedbackBanner,
                    { borderLeftColor: colors.error },
                  ]}
                >
                  <Text
                    style={[
                      styles.metadata,
                      { color: colors.error, fontWeight: '600' },
                    ]}
                  >
                    Not quite yet — try another calculation
                  </Text>
                  <Text
                    selectable
                    style={[styles.metadata, { color: colors.ink }]}
                  >
                    {activeStep.practice.explanation}
                  </Text>
                </View>
              )}
            </View>

            {/* Reversible Progress Status, Confidence & Reflection Notes */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.controlBorder,
                },
              ]}
            >
              <Text style={[styles.sectionSubhead, { color: colors.ink }]}>
                Lesson status (reversible)
              </Text>
              <View style={styles.chipRow}>
                {STATUS_OPTIONS.map((option) => {
                  const selected = activeProgress.status === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      accessibilityRole="button"
                      accessibilityLabel={option.a11y}
                      accessibilityState={{ selected }}
                      onPress={() =>
                        updateStep(activeStep.id, { status: option.value })
                      }
                      style={[
                        styles.chip,
                        {
                          borderColor: selected
                            ? colors.accent
                            : colors.controlBorder,
                          backgroundColor: selected
                            ? colors.accent
                            : colors.canvas,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipLabel,
                          { color: selected ? colors.onAccent : colors.ink },
                        ]}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.sectionSubhead, { color: colors.ink }]}>
                How does this idea feel?
              </Text>
              <View style={styles.chipRow}>
                {CONFIDENCE_OPTIONS.map((option) => {
                  const selected = activeReflection.confidence === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      accessibilityRole="button"
                      accessibilityLabel={`Confidence: ${option.label}`}
                      accessibilityState={{ selected }}
                      onPress={() =>
                        editReflection(activeStep.id, {
                          confidence: selected ? 'unset' : option.value,
                        })
                      }
                      style={[
                        styles.chip,
                        {
                          borderColor: selected
                            ? colors.teal
                            : colors.controlBorder,
                          backgroundColor: selected
                            ? colors.teal
                            : colors.canvas,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipLabel,
                          { color: selected ? colors.onAccent : colors.ink },
                        ]}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Flag lesson to revisit"
                  accessibilityState={{ selected: activeReflection.revisit }}
                  onPress={() =>
                    editReflection(activeStep.id, {
                      revisit: !activeReflection.revisit,
                    })
                  }
                  style={[
                    styles.chip,
                    {
                      borderColor: activeReflection.revisit
                        ? colors.accent
                        : colors.controlBorder,
                      backgroundColor: activeReflection.revisit
                        ? colors.accent
                        : colors.canvas,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipLabel,
                      {
                        color: activeReflection.revisit
                          ? colors.onAccent
                          : colors.ink,
                      },
                    ]}
                  >
                    {activeReflection.revisit
                      ? 'Flagged to revisit ✓'
                      : 'Flag to revisit'}
                  </Text>
                </Pressable>
              </View>

              <Text style={[styles.sectionSubhead, { color: colors.ink }]}>
                Lesson reflection notes
              </Text>
              <TextInput
                accessibilityLabel="Lesson reflection notes"
                placeholder="Write a question, connection, or summary in your own words…"
                placeholderTextColor={colors.muted}
                value={activeReflection.reflection}
                onChangeText={(value) =>
                  editReflection(activeStep.id, {
                    reflection: value.slice(0, MAX_REFLECTION_LENGTH),
                  })
                }
                maxLength={MAX_REFLECTION_LENGTH}
                multiline
                textAlignVertical="top"
                style={[
                  styles.notesInput,
                  {
                    color: colors.ink,
                    borderColor: colors.controlBorder,
                    backgroundColor: colors.canvas,
                  },
                ]}
              />
              <Text style={[styles.metadata, { color: colors.muted }]}>
                {activeReflection.reflection.length} / {MAX_REFLECTION_LENGTH}{' '}
                characters · Confidence and notes never alter discovery ranking
                or claim mastery.
              </Text>
            </View>
          </View>
        )}

        {/* TAB 2: CURRICULUM SYLLABUS & SIGNED-IN WATCH LATER STUDY QUEUE */}
        {tab === 'curriculum' && (
          <View style={styles.tabContent}>
            <Text style={[styles.sectionTitle, { color: colors.ink }]}>
              Path curriculum
            </Text>
            {mobileStarterPath.steps.map((step) => {
              const stepProgress = progress.steps[step.id];
              const stepNotes = notebook.steps[step.id];
              const isCurrent = step.id === activeStep.id;
              const isCompleted = stepProgress?.status === 'completed';

              return (
                <Pressable
                  key={step.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Lesson ${step.index}: ${step.title}`}
                  accessibilityState={{ selected: isCurrent }}
                  onPress={() => openLesson(step.id)}
                  style={[
                    styles.syllabusCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: isCurrent
                        ? colors.accent
                        : colors.controlBorder,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.stepNumber,
                      {
                        backgroundColor: isCompleted
                          ? colors.accent
                          : colors.canvas,
                        borderColor:
                          isCurrent || isCompleted
                            ? colors.accent
                            : colors.controlBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.stepNumberLabel,
                        { color: isCompleted ? colors.onAccent : colors.ink },
                      ]}
                    >
                      {isCompleted ? '✓' : step.index}
                    </Text>
                  </View>

                  <View style={styles.syllabusBody}>
                    <Text
                      style={[
                        styles.body,
                        { color: colors.ink, fontWeight: '600' },
                      ]}
                    >
                      {step.title}
                    </Text>
                    <Text style={[styles.metadata, { color: colors.muted }]}>
                      {step.subject} · ~{step.estimatedMinutes} min ·{' '}
                      {stepProgress?.status === 'completed'
                        ? 'Completed'
                        : stepProgress?.status === 'started'
                          ? 'In progress'
                          : stepProgress?.status === 'skipped'
                            ? 'Skipped'
                            : 'Not started'}
                      {stepProgress?.practice === 'correct'
                        ? ' · Check ✓'
                        : stepProgress?.practice === 'retry'
                          ? ' · Needs retry'
                          : ''}
                      {stepNotes?.revisit ? ' · Revisit' : ''}
                    </Text>
                  </View>
                  <DiscoveryIcon name="chevron" color={colors.muted} />
                </Pressable>
              );
            })}

            {/* Signed-in Watch later video study queue */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.controlBorder,
                },
              ]}
            >
              <View style={styles.queueHeader}>
                <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                  Watch later queue
                </Text>
                {signedIn && queueStatus === 'ready' && (
                  <Text style={[styles.metadata, { color: colors.muted }]}>
                    {queueIds.length} / {MAX_WATCH_QUEUE_SIZE}
                  </Text>
                )}
              </View>

              {!signedIn && (
                <Text style={[styles.metadata, { color: colors.muted }]}>
                  Sign in to manage your private 20-video Watch later queue and
                  video study notes alongside this path.
                </Text>
              )}

              {signedIn && queueStatus === 'loading' && (
                <View style={styles.loadingRow}>
                  <ActivityIndicator color={colors.accent} />
                  <Text style={[styles.metadata, { color: colors.muted }]}>
                    Loading Watch later queue…
                  </Text>
                </View>
              )}

              {signedIn && queueStatus === 'unavailable' && (
                <Text style={[styles.metadata, { color: colors.error }]}>
                  Watch later queue is unavailable right now.
                </Text>
              )}

              {signedIn && queueStatus === 'ready' && queueIds.length === 0 && (
                <Text style={[styles.metadata, { color: colors.muted }]}>
                  No videos queued yet. Open any Video resource and tap Add to
                  Watch later to build your study list.
                </Text>
              )}

              {signedIn &&
                queueStatus === 'ready' &&
                queueIds.map((id, index) => {
                  const title = session.getKnownResource(id)?.title ?? id;
                  return (
                    <View
                      key={id}
                      style={[
                        styles.queueItem,
                        {
                          borderColor: colors.controlBorder,
                          backgroundColor: colors.canvas,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.body,
                          { color: colors.ink, fontWeight: '600' },
                        ]}
                      >
                        {index + 1}. {title}
                      </Text>
                      <View style={styles.queueControls}>
                        <RouteButton href={`/resources/${id}`}>
                          Open video
                        </RouteButton>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Move ${title} up in Watch later`}
                          disabled={queueBusy || index === 0}
                          onPress={() =>
                            void commitQueue(moveQueueId(queueIds, id, 'up'))
                          }
                          style={[
                            styles.miniButton,
                            {
                              borderColor: colors.controlBorder,
                              opacity: queueBusy || index === 0 ? 0.45 : 1,
                            },
                          ]}
                        >
                          <Text
                            style={[styles.metadata, { color: colors.ink }]}
                          >
                            Up
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Move ${title} down in Watch later`}
                          disabled={queueBusy || index === queueIds.length - 1}
                          onPress={() =>
                            void commitQueue(moveQueueId(queueIds, id, 'down'))
                          }
                          style={[
                            styles.miniButton,
                            {
                              borderColor: colors.controlBorder,
                              opacity:
                                queueBusy || index === queueIds.length - 1
                                  ? 0.45
                                  : 1,
                            },
                          ]}
                        >
                          <Text
                            style={[styles.metadata, { color: colors.ink }]}
                          >
                            Down
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${title} from Watch later`}
                          disabled={queueBusy}
                          onPress={() =>
                            void commitQueue(
                              queueIds.filter((entry) => entry !== id),
                            )
                          }
                          style={[
                            styles.miniButton,
                            { borderColor: colors.controlBorder },
                          ]}
                        >
                          <Text
                            style={[styles.metadata, { color: colors.error }]}
                          >
                            Remove
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}

              {queueFeedback && (
                <Text style={[styles.metadata, { color: colors.error }]}>
                  {queueFeedback}
                </Text>
              )}
            </View>
          </View>
        )}

        {/* TAB 3: NOTES & REVIEW */}
        {tab === 'review' && (
          <View style={styles.tabContent}>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.controlBorder,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                Account sync
              </Text>
              {!signedIn ? (
                <Text style={[styles.metadata, { color: colors.muted }]}>
                  Sign in on Profile to explicitly save or load your learning
                  path progress and reflections across devices. Progress stays
                  session-only while signed out.
                </Text>
              ) : (
                <>
                  <Text style={[styles.metadata, { color: colors.muted }]}>
                    Explicitly save or reload this learning path on your
                    account. Nothing syncs in the background, and progress never
                    scores mastery.
                  </Text>
                  <View style={styles.chipRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Save path to account"
                      disabled={syncBusy}
                      onPress={() => void handleSaveAccountPath()}
                      style={[
                        styles.secondaryButton,
                        {
                          borderColor: colors.accent,
                          backgroundColor: colors.accent,
                          opacity: syncBusy ? 0.6 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.buttonLabel, { color: colors.onAccent }]}
                      >
                        {syncBusy ? 'Working…' : 'Save to account'}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Load path from account"
                      disabled={syncBusy}
                      onPress={() => void handleLoadAccountPath()}
                      style={[
                        styles.secondaryButton,
                        {
                          borderColor: colors.controlBorder,
                          backgroundColor: colors.canvas,
                          opacity: syncBusy ? 0.6 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.buttonLabel, { color: colors.ink }]}>
                        Load from account
                      </Text>
                    </Pressable>
                    {hasAccountRecord && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Clear account path record"
                        disabled={syncBusy}
                        onPress={() => void handleClearAccountPath()}
                        style={[
                          styles.secondaryButton,
                          {
                            borderColor: colors.error,
                            backgroundColor: colors.canvas,
                            opacity: syncBusy ? 0.6 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.buttonLabel, { color: colors.error }]}
                        >
                          Clear account record
                        </Text>
                      </Pressable>
                    )}
                  </View>
                  {syncFeedback && (
                    <Text
                      style={[
                        styles.metadata,
                        {
                          color:
                            syncFeedback.tone === 'neutral'
                              ? colors.teal
                              : colors.error,
                        },
                      ]}
                    >
                      {syncFeedback.message}
                    </Text>
                  )}
                  {syncFeedback?.tone === 'conflict' && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Reload account path copy"
                      disabled={syncBusy}
                      onPress={() => void handleLoadAccountPath()}
                      style={[
                        styles.secondaryButton,
                        {
                          borderColor: colors.accent,
                          backgroundColor: colors.surface,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.buttonLabel, { color: colors.accent }]}
                      >
                        Reload account copy
                      </Text>
                    </Pressable>
                  )}
                </>
              )}
            </View>

            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.controlBorder,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                Ideas to revisit
              </Text>
              {reviewItems.length === 0 ? (
                <Text style={[styles.metadata, { color: colors.muted }]}>
                  Nothing is queued for review right now. Flag a lesson, mark it
                  uncertain, or retry a concept check to build your list.
                </Text>
              ) : (
                reviewItems.map((item) => (
                  <View
                    key={item.id}
                    style={[
                      styles.reviewCard,
                      {
                        borderColor: colors.controlBorder,
                        backgroundColor: colors.canvas,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.body,
                        { color: colors.ink, fontWeight: '600' },
                      ]}
                    >
                      Lesson {item.index}: {item.title}
                    </Text>
                    {item.reasons.map((reason) => (
                      <Text
                        key={reason}
                        style={[styles.metadata, { color: colors.muted }]}
                      >
                        • {reason}
                      </Text>
                    ))}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Open review lesson ${item.index}: ${item.title}`}
                      onPress={() => openLesson(item.id)}
                      style={[
                        styles.secondaryButton,
                        {
                          borderColor: colors.accent,
                          backgroundColor: colors.surface,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.buttonLabel, { color: colors.accent }]}
                      >
                        Open lesson
                      </Text>
                    </Pressable>
                  </View>
                ))
              )}
            </View>

            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.controlBorder,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                Your lesson notes
              </Text>
              {writtenReflections.length === 0 ? (
                <Text style={[styles.metadata, { color: colors.muted }]}>
                  No lesson reflections yet. Capture notes directly inside any
                  lesson.
                </Text>
              ) : (
                writtenReflections.map((step) => (
                  <View
                    key={step.id}
                    style={[
                      styles.reviewCard,
                      {
                        borderColor: colors.controlBorder,
                        backgroundColor: colors.canvas,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.metadata,
                        { color: colors.teal, fontWeight: '600' },
                      ]}
                    >
                      Lesson {step.index}: {step.title}
                    </Text>
                    <Text
                      selectable
                      style={[styles.body, { color: colors.ink }]}
                    >
                      {notebook.steps[step.id]?.reflection}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Edit notes for Lesson ${step.index}`}
                      onPress={() => openLesson(step.id)}
                      style={styles.miniLink}
                    >
                      <Text
                        style={[
                          styles.metadata,
                          { color: colors.accent, fontWeight: '600' },
                        ]}
                      >
                        Edit in lesson
                      </Text>
                    </Pressable>
                  </View>
                ))
              )}
            </View>

            {/* Scoped Session Reset Controls */}
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.controlBorder,
                },
              ]}
            >
              <Text style={[styles.sectionSubhead, { color: colors.ink }]}>
                Session controls
              </Text>
              <View style={styles.chipRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Reset path progress"
                  onPress={() => {
                    resetProgress();
                    setPracticeInputs({});
                    setPracticeErrors({});
                    AccessibilityInfo.announceForAccessibility(
                      'Path progress reset.',
                    );
                  }}
                  style={[
                    styles.secondaryButton,
                    {
                      borderColor: colors.controlBorder,
                      backgroundColor: colors.canvas,
                    },
                  ]}
                >
                  <Text style={[styles.buttonLabel, { color: colors.ink }]}>
                    Reset path progress
                  </Text>
                </Pressable>

                {!confirmClearNotes ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Clear notebook"
                    onPress={() => setConfirmClearNotes(true)}
                    style={[
                      styles.secondaryButton,
                      {
                        borderColor: colors.controlBorder,
                        backgroundColor: colors.canvas,
                      },
                    ]}
                  >
                    <Text style={[styles.buttonLabel, { color: colors.error }]}>
                      Clear notebook
                    </Text>
                  </Pressable>
                ) : (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Confirm clear notebook"
                      onPress={() => {
                        clearNotebook();
                        setConfirmClearNotes(false);
                        AccessibilityInfo.announceForAccessibility(
                          'Notebook cleared.',
                        );
                      }}
                      style={[
                        styles.secondaryButton,
                        {
                          borderColor: colors.error,
                          backgroundColor: colors.canvas,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.buttonLabel, { color: colors.error }]}
                      >
                        Confirm clear
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Cancel clear notebook"
                      onPress={() => setConfirmClearNotes(false)}
                      style={[
                        styles.secondaryButton,
                        {
                          borderColor: colors.controlBorder,
                          backgroundColor: colors.canvas,
                        },
                      ]}
                    >
                      <Text style={[styles.buttonLabel, { color: colors.ink }]}>
                        Cancel
                      </Text>
                    </Pressable>
                  </>
                )}
              </View>
              <Text
                selectable
                style={[styles.metadata, { color: colors.muted }]}
              >
                Path progress and reflection notes stay in this app session and
                never count as assessed mastery or alter discovery ranking.
              </Text>
            </View>
          </View>
        )}
      </View>
    </ScrollView>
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
  heroHeader: {
    gap: spacing.sm,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  eyebrow: {
    ...typography.native.metadata,
    letterSpacing: 1.5,
  },
  draftBadge: {
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  badgeText: {
    ...typography.native.metadata,
  },
  displayHeading: {
    ...typography.native.display,
    fontFamily: serif,
  },
  courseCard: {
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    padding: spacing.lg,
    gap: spacing.md,
  },
  courseTitleBlock: {
    gap: spacing.xs,
  },
  courseTitle: {
    ...typography.native.title,
    fontFamily: serif,
  },
  progressSection: {
    gap: spacing.xs,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressLabel: {
    ...typography.native.metadata,
    fontWeight: '600',
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  continueBlock: {
    gap: spacing.xs,
  },
  overviewToggle: {
    minHeight: layout.minimumTouchTarget,
    justifyContent: 'center',
  },
  overviewToggleLabel: {
    ...typography.native.metadata,
    fontWeight: '600',
  },
  overviewBody: {
    borderTopWidth: 1,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  tabBar: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    padding: 4,
    gap: 4,
  },
  tabButton: {
    flex: 1,
    minHeight: layout.minimumTouchTarget,
    borderRadius: radii.control,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  tabLabel: {
    ...typography.native.metadata,
    fontWeight: '600',
  },
  tabContent: {
    gap: spacing.md,
  },
  lessonMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  lessonNavRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  lessonTitle: {
    ...typography.native.title,
    fontFamily: serif,
  },
  objectiveBox: {
    borderLeftWidth: 3,
    borderRadius: radii.control,
    padding: spacing.md,
    gap: spacing.xs,
  },
  card: {
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    padding: spacing.lg,
    gap: spacing.md,
  },
  sectionTitle: {
    ...typography.native.title,
    fontFamily: serif,
  },
  sectionSubhead: {
    ...typography.native.metadata,
    fontWeight: '600',
  },
  body: {
    ...typography.native.body,
  },
  metadata: {
    ...typography.native.metadata,
  },
  labReadout: {
    gap: spacing.xs,
  },
  readingRow: {
    gap: spacing.xs,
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
  notesInput: {
    minHeight: 112,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...typography.native.body,
  },
  feedbackBanner: {
    borderLeftWidth: 3,
    paddingLeft: spacing.md,
    gap: spacing.xs,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    minHeight: layout.minimumTouchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipLabel: {
    ...typography.native.metadata,
    fontWeight: '600',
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
  miniButton: {
    minHeight: layout.minimumTouchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  miniLink: {
    minHeight: layout.minimumTouchTarget,
    justifyContent: 'center',
  },
  buttonLabel: {
    ...typography.native.body,
    fontWeight: '600',
  },
  syllabusCard: {
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  stepNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberLabel: {
    ...typography.native.metadata,
    fontWeight: '700',
  },
  syllabusBody: {
    flex: 1,
    gap: 2,
  },
  queueHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  queueItem: {
    borderWidth: 1,
    borderRadius: radii.control,
    padding: spacing.md,
    gap: spacing.sm,
  },
  queueControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    alignItems: 'center',
  },
  reviewCard: {
    borderWidth: 1,
    borderRadius: radii.control,
    padding: spacing.md,
    gap: spacing.sm,
  },
});
