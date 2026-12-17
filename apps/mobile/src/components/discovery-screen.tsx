import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  FlatList,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack } from 'expo-router/stack';
import { Link } from 'expo-router';
import { layout, radii, spacing, typography } from '@polymatik/ui-tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatFeedReason } from '../account';
import { loadMobileCatalogPage } from '../api';
import {
  isSafeHttpsUrl,
  mobileKindFilters,
  mobileSubjectFilters,
  previewResources,
  selectMobileResources,
  type MobileKindFilter,
  type MobileResource,
  type MobileSubjectFilter,
} from '../catalog';
import { useDiscoverySession } from './discovery-session';
import { usePalette } from './use-palette';
import { DiscoveryIcon } from './discovery-icon';

const serif = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'serif',
});
type Mode = 'discover' | 'search' | 'library';
type DiscoverScope = 'explore' | 'for-you';

type LiveCatalogState = {
  status: 'loading' | 'ready' | 'unavailable' | 'changed';
  items: readonly MobileResource[];
  reasons: Readonly<Record<string, string>>;
  nextCursor: string | null;
  loadingMore: boolean;
  loadMoreError: boolean;
};

function ResourceRow({
  resource,
  reasonLabel,
  onDismiss,
}: {
  resource: MobileResource;
  reasonLabel?: string | undefined;
  onDismiss?: (() => void) | undefined;
}) {
  const { colors } = usePalette();
  const session = useDiscoverySession();
  const signedIn = session.account.signedIn;
  const saved = signedIn
    ? session.account.savedIds.includes(resource.id)
    : session.saved.includes(resource.id);
  const saving = signedIn && session.account.savingIds.includes(resource.id);
  const [opening, setOpening] = useState(false);
  const openingRef = useRef(false);
  const [openError, setOpenError] = useState(false);

  const secondarySubjects =
    'secondary_subjects' in resource ? resource.secondary_subjects : [];

  async function openOriginal() {
    if (openingRef.current) return;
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
    <View style={[styles.resource, { borderColor: colors.controlBorder }]}>
      {reasonLabel && (
        <Text selectable style={[styles.reasonLabel, { color: colors.teal }]}>
          {reasonLabel}
        </Text>
      )}
      <View style={styles.sourceRow}>
        <Text selectable style={[styles.source, { color: colors.ink }]}>
          {resource.source}
        </Text>
        {resource.publisher !== resource.source && (
          <Text selectable style={[styles.metadata, { color: colors.muted }]}>
            {resource.publisher}
          </Text>
        )}
        <Text style={[styles.metadata, { color: colors.muted }]}>
          {resource.kind}
        </Text>
      </View>
      <Link
        href={{ pathname: '/resources/[id]', params: { id: resource.id } }}
        asChild
      >
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`View details for ${resource.title}`}
          accessibilityHint="Opens full resource attribution and metadata"
          style={styles.titleLink}
        >
          <Text style={[styles.title, { color: colors.ink, flex: 1 }]}>
            {resource.title}
          </Text>
          <DiscoveryIcon name="chevron" color={colors.accent} />
        </Pressable>
      </Link>
      <Text selectable style={[styles.body, { color: colors.muted }]}>
        {resource.description}
      </Text>
      <View style={styles.metaRow}>
        <Text style={[styles.subject, { color: colors.teal }]}>
          {resource.topic}
        </Text>
        {secondarySubjects.map((subject) => (
          <Text
            key={subject}
            style={[styles.metadata, { color: colors.muted }]}
          >
            · {subject}
          </Text>
        ))}
        <Text selectable style={[styles.metadata, { color: colors.muted }]}>
          {resource.note}
        </Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open ${resource.title} at the original source`}
          accessibilityHint="Opens the original website in your browser"
          accessibilityState={{ busy: opening, disabled: opening }}
          disabled={opening}
          onPress={() => void openOriginal()}
          style={styles.action}
        >
          <DiscoveryIcon name="arrow" color={colors.accent} />
          <Text style={[styles.actionLabel, { color: colors.accent }]}>
            Open source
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
              void session.account.toggleAccountSave(resource.id, resource);
              return;
            }
            session.toggleSave(resource.id, resource);
            AccessibilityInfo.announceForAccessibility(
              saved
                ? 'Removed from your session Library.'
                : 'Saved for this app session.',
            );
          }}
          style={styles.action}
        >
          <DiscoveryIcon
            name={saved ? 'saved' : 'bookmark'}
            color={colors.accent}
          />
          <Text style={[styles.actionLabel, { color: colors.accent }]}>
            {saving ? 'Saving…' : saved ? 'Saved' : 'Save for later'}
          </Text>
        </Pressable>
        {onDismiss && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Dismiss ${resource.title}`}
            onPress={onDismiss}
            style={styles.action}
          >
            <DiscoveryIcon name="close" color={colors.muted} />
            <Text style={[styles.actionLabel, { color: colors.muted }]}>
              Not now
            </Text>
          </Pressable>
        )}
      </View>
      {openError && (
        <View accessibilityLiveRegion="polite" style={styles.linkError}>
          <Text selectable style={[styles.metadata, { color: colors.error }]}>
            The original source could not be opened. You can retry.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Retry opening ${resource.title}`}
            onPress={() => void openOriginal()}
            style={styles.action}
          >
            <Text style={[styles.actionLabel, { color: colors.accent }]}>
              Retry original source
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

export function DiscoveryScreen({ mode }: { mode: Mode }) {
  const { colors, scheme } = usePalette();
  const session = useDiscoverySession();
  const insets = useSafeAreaInsets();
  const connected = session.apiConfig !== null;
  const signedIn = session.account.signedIn;

  const [scope, setScope] = useState<DiscoverScope>('explore');
  const activeScope: DiscoverScope =
    mode === 'discover' && signedIn ? scope : 'explore';
  const isAccountLibrary = mode === 'library' && signedIn;
  const isForYou = mode === 'discover' && signedIn && activeScope === 'for-you';
  const isLiveMode =
    isAccountLibrary || isForYou || (connected && mode !== 'library');

  const [topic, setTopic] = useState<MobileSubjectFilter>('All subjects');
  const [kind, setKind] = useState<MobileKindFilter>('All types');
  const [query, setQuery] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [forYouUndoId, setForYouUndoId] = useState<string | null>(null);
  const [forYouDismissed, setForYouDismissed] = useState<string[]>([]);
  const [live, setLive] = useState<LiveCatalogState>({
    status: isLiveMode ? 'loading' : 'ready',
    items: [],
    reasons: {},
    nextCursor: null,
    loadingMore: false,
    loadMoreError: false,
  });

  const heading = useRef<ComponentRef<typeof Text>>(null);
  const search = useRef<ComponentRef<typeof TextInput>>(null);
  const loadMoreController = useRef<AbortController | null>(null);

  const subjectChoices = useMemo(
    () => mobileSubjectFilters(connected),
    [connected],
  );
  const kindChoices = useMemo(() => mobileKindFilters(connected), [connected]);

  // Reset For you local undo state on sign-out.
  useEffect(() => {
    if (!signedIn) {
      setScope('explore');
      setForYouUndoId(null);
      setForYouDismissed([]);
    }
  }, [signedIn]);

  useEffect(() => {
    if (!isLiveMode || !session.apiConfig) return;
    loadMoreController.current?.abort();
    const controller = new AbortController();
    setLive({
      status: 'loading',
      items: [],
      reasons: {},
      nextCursor: null,
      loadingMore: false,
      loadMoreError: false,
    });

    if (isAccountLibrary) {
      void session.account
        .loadLibraryPage(undefined, controller.signal)
        .then((result) => {
          if (result.status === 'aborted') return;
          if (result.status === 'ready') {
            const items = result.items
              .map((entry) => entry.resource)
              .filter(
                (entry): entry is NonNullable<typeof entry> => entry !== null,
              );
            setLive({
              status: 'ready',
              items,
              reasons: {},
              nextCursor: result.nextCursor,
              loadingMore: false,
              loadMoreError: false,
            });
          } else {
            setLive({
              status: 'unavailable',
              items: [],
              reasons: {},
              nextCursor: null,
              loadingMore: false,
              loadMoreError: false,
            });
          }
        });
      return () => controller.abort();
    }

    const trimmedQuery = query.trim();
    if (isForYou) {
      const feedInput = {
        ...(topic !== 'All subjects' ? { subject: topic } : {}),
        ...(kind !== 'All types' ? { kind } : {}),
        ...(trimmedQuery.length ? { q: trimmedQuery } : {}),
      };
      void session.account
        .loadFeedPage(feedInput, controller.signal)
        .then((result) => {
          if (result.status === 'aborted') return;
          if (result.status === 'ready') {
            const reasons: Record<string, string> = {};
            for (const entry of result.page.items) {
              reasons[entry.resource.id] = formatFeedReason(entry.reason);
            }
            setLive({
              status: 'ready',
              items: result.page.items.map((entry) => entry.resource),
              reasons,
              nextCursor: result.page.next_cursor,
              loadingMore: false,
              loadMoreError: false,
            });
          } else if (result.status === 'changed') {
            setLive({
              status: 'changed',
              items: [],
              reasons: {},
              nextCursor: null,
              loadingMore: false,
              loadMoreError: false,
            });
          } else {
            setLive({
              status: 'unavailable',
              items: [],
              reasons: {},
              nextCursor: null,
              loadingMore: false,
              loadMoreError: false,
            });
          }
        });
      return () => controller.abort();
    }

    const apiConfig = session.apiConfig;
    const pageInput = {
      ...(topic !== 'All subjects' ? { subject: topic } : {}),
      ...(kind !== 'All types' ? { kind } : {}),
      ...(trimmedQuery.length ? { q: trimmedQuery } : {}),
    };
    void loadMobileCatalogPage(apiConfig, pageInput, controller.signal).then(
      (result) => {
        if (result.status === 'aborted') return;
        if (result.status === 'ready') {
          session.rememberResources(result.items);
          setLive({
            status: 'ready',
            items: result.items,
            reasons: {},
            nextCursor: result.nextCursor,
            loadingMore: false,
            loadMoreError: false,
          });
        } else {
          setLive({
            status: 'unavailable',
            items: [],
            reasons: {},
            nextCursor: null,
            loadingMore: false,
            loadMoreError: false,
          });
        }
      },
    );

    return () => {
      controller.abort();
    };
  }, [
    isLiveMode,
    isAccountLibrary,
    isForYou,
    session.apiConfig,
    session.rememberResources,
    session.account.loadLibraryPage,
    session.account.loadFeedPage,
    topic,
    kind,
    query,
    reloadTick,
  ]);

  async function loadMore() {
    if (
      !isLiveMode ||
      !session.apiConfig ||
      live.loadingMore ||
      !live.nextCursor
    ) {
      return;
    }
    loadMoreController.current?.abort();
    const controller = new AbortController();
    loadMoreController.current = controller;
    setLive((current) => ({
      ...current,
      loadingMore: true,
      loadMoreError: false,
    }));

    if (isAccountLibrary) {
      const result = await session.account.loadLibraryPage(
        live.nextCursor,
        controller.signal,
      );
      if (result.status === 'aborted') return;
      if (result.status === 'ready') {
        const nextItems = result.items
          .map((entry) => entry.resource)
          .filter(
            (entry): entry is NonNullable<typeof entry> => entry !== null,
          );
        setLive((current) => {
          const seen = new Set(current.items.map((item) => item.id));
          return {
            status: 'ready',
            items: [
              ...current.items,
              ...nextItems.filter((item) => !seen.has(item.id)),
            ],
            reasons: current.reasons,
            nextCursor: result.nextCursor,
            loadingMore: false,
            loadMoreError: false,
          };
        });
      } else {
        setLive((current) => ({
          ...current,
          loadingMore: false,
          loadMoreError: true,
        }));
      }
      return;
    }

    const trimmedQuery = query.trim();
    if (isForYou) {
      const result = await session.account.loadFeedPage(
        {
          ...(topic !== 'All subjects' ? { subject: topic } : {}),
          ...(kind !== 'All types' ? { kind } : {}),
          ...(trimmedQuery.length ? { q: trimmedQuery } : {}),
          cursor: live.nextCursor,
        },
        controller.signal,
      );
      if (result.status === 'aborted') return;
      if (result.status === 'ready') {
        setLive((current) => {
          const seen = new Set(current.items.map((item) => item.id));
          const reasons = { ...current.reasons };
          const additions: MobileResource[] = [];
          for (const entry of result.page.items) {
            reasons[entry.resource.id] = formatFeedReason(entry.reason);
            if (!seen.has(entry.resource.id)) additions.push(entry.resource);
          }
          return {
            status: 'ready',
            items: [...current.items, ...additions],
            reasons,
            nextCursor: result.page.next_cursor,
            loadingMore: false,
            loadMoreError: false,
          };
        });
      } else if (result.status === 'changed') {
        setLive({
          status: 'changed',
          items: [],
          reasons: {},
          nextCursor: null,
          loadingMore: false,
          loadMoreError: false,
        });
      } else {
        setLive((current) => ({
          ...current,
          loadingMore: false,
          loadMoreError: true,
        }));
      }
      return;
    }

    const pageInput = {
      ...(topic !== 'All subjects' ? { subject: topic } : {}),
      ...(kind !== 'All types' ? { kind } : {}),
      ...(trimmedQuery.length ? { q: trimmedQuery } : {}),
      cursor: live.nextCursor,
    };
    const result = await loadMobileCatalogPage(
      session.apiConfig,
      pageInput,
      controller.signal,
    );
    if (result.status === 'aborted') return;
    if (result.status === 'ready') {
      session.rememberResources(result.items);
      setLive((current) => {
        const seen = new Set(current.items.map((item) => item.id));
        const merged = [
          ...current.items,
          ...result.items.filter((item) => !seen.has(item.id)),
        ];
        return {
          status: 'ready',
          items: merged,
          reasons: current.reasons,
          nextCursor: result.nextCursor,
          loadingMore: false,
          loadMoreError: false,
        };
      });
    } else {
      setLive((current) => ({
        ...current,
        loadingMore: false,
        loadMoreError: true,
      }));
    }
  }

  const librarySource = useMemo(() => {
    if (mode !== 'library') return previewResources;
    const resolved: MobileResource[] = [];
    for (const id of session.saved) {
      const found = session.getKnownResource(id);
      if (found) resolved.push(found);
    }
    return resolved;
  }, [mode, session.saved, session.getKnownResource]);

  const visible = useMemo(() => {
    if (isAccountLibrary) {
      if (live.status !== 'ready') return [];
      const byId = new Map<string, MobileResource>();
      for (const item of live.items) {
        if (session.account.savedIds.includes(item.id)) {
          byId.set(item.id, item);
        }
      }
      for (const id of session.account.savedIds) {
        if (!byId.has(id)) {
          const known = session.getKnownResource(id);
          if (known) byId.set(id, known);
        }
      }
      return selectMobileResources([...byId.values()], {
        topic,
        kind,
        query,
      });
    }
    if (isForYou) {
      return live.status === 'ready'
        ? live.items.filter((item) => !forYouDismissed.includes(item.id))
        : [];
    }
    if (isLiveMode) {
      return live.status === 'ready'
        ? live.items.filter((item) => !session.dismissed.includes(item.id))
        : [];
    }
    return selectMobileResources(
      mode === 'library' ? librarySource : previewResources,
      {
        topic,
        kind,
        query,
        savedOnly: mode === 'library',
        saved: session.saved,
        dismissed: session.dismissed,
      },
    );
  }, [
    isAccountLibrary,
    isForYou,
    isLiveMode,
    live.status,
    live.items,
    forYouDismissed,
    mode,
    librarySource,
    topic,
    kind,
    query,
    session.saved,
    session.account.savedIds,
    session.dismissed,
  ]);

  const title =
    mode === 'discover' ? 'Discover' : mode === 'search' ? 'Search' : 'Library';

  const noActiveFilters =
    topic === 'All subjects' && kind === 'All types' && !query.trim();

  const allSetAside =
    mode !== 'library' &&
    noActiveFilters &&
    (isLiveMode
      ? live.status === 'ready' &&
        live.items.length > 0 &&
        !live.nextCursor &&
        visible.length === 0
      : session.dismissed.length === previewResources.length);

  function focusHeading() {
    requestAnimationFrame(() => {
      if (heading.current)
        AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
    });
  }

  const appearanceButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Switch to ${scheme === 'dark' ? 'light' : 'dark'} appearance`}
      accessibilityHint="This appearance choice lasts for this app session"
      onPress={() =>
        session.setPreference(scheme === 'dark' ? 'light' : 'dark')
      }
      style={styles.appearance}
    >
      <DiscoveryIcon
        name={scheme === 'dark' ? 'sun' : 'moon'}
        color={colors.ink}
      />
    </Pressable>
  );

  const activeUndoId = isForYou ? forYouUndoId : session.undoId;

  const listHeader = (
    <View style={styles.header}>
      <View style={styles.wordmarkRow}>
        <Text selectable style={[styles.wordmark, { color: colors.ink }]}>
          Polymatik AI
        </Text>
        {appearanceButton}
      </View>
      <Text style={[styles.eyebrow, { color: colors.teal }]}>
        {mode === 'library'
          ? signedIn
            ? 'PRIVATE ACCOUNT LIBRARY'
            : 'YOUR PERSONAL SHELF'
          : mode === 'search'
            ? 'FOLLOW A QUESTION'
            : isForYou
              ? 'SELECTED FOR YOUR INTERESTS'
              : 'THE ART OF PAYING ATTENTION'}
      </Text>
      <Text
        ref={heading}
        accessible
        accessibilityRole="header"
        style={[styles.heading, { color: colors.ink }]}
      >
        {mode === 'library'
          ? 'Keep a thought for later.'
          : mode === 'search'
            ? 'What are you curious about?'
            : 'Let curiosity take the lead.'}
      </Text>
      <Text selectable style={[styles.body, { color: colors.muted }]}>
        {mode === 'library'
          ? 'The ideas you chose to keep, ready when you are.'
          : 'Ideas worth pausing for. Perspectives worth exploring. A starting point for your next rabbit hole.'}
      </Text>
      <View style={[styles.previewNote, { borderColor: colors.controlBorder }]}>
        <Text selectable style={[styles.metadata, { color: colors.muted }]}>
          {isAccountLibrary
            ? 'Private account Library. Syncs with your Polymatik AI account. Saving never claims mastery.'
            : isForYou
              ? 'Deterministic selection shaped by your chosen subjects, with open exploration. Set-aside choices stay private to your account.'
              : connected
                ? signedIn
                  ? 'Reviewed public catalog. Saves go directly to your private account Library.'
                  : 'Reviewed public catalog. Not personalized yet. Saves last for this app session; they reset when the app restarts and do not sync with web.'
                : 'Four handpicked resources. Not personalized. Saves last for this app session; they reset when the app restarts and do not sync with web.'}
        </Text>
      </View>
      {mode === 'discover' && signedIn && (
        <View style={styles.scopeRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Explore all"
            accessibilityState={{ selected: activeScope === 'explore' }}
            onPress={() => setScope('explore')}
            style={[
              styles.scopeButton,
              {
                backgroundColor:
                  activeScope === 'explore' ? colors.ink : colors.surface,
                borderColor: colors.controlBorder,
              },
            ]}
          >
            <Text
              style={[
                styles.metadata,
                {
                  color: activeScope === 'explore' ? colors.canvas : colors.ink,
                },
              ]}
            >
              Explore all
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="For you"
            accessibilityState={{ selected: activeScope === 'for-you' }}
            onPress={() => setScope('for-you')}
            style={[
              styles.scopeButton,
              {
                backgroundColor:
                  activeScope === 'for-you' ? colors.ink : colors.surface,
                borderColor: colors.controlBorder,
              },
            ]}
          >
            <Text
              style={[
                styles.metadata,
                {
                  color: activeScope === 'for-you' ? colors.canvas : colors.ink,
                },
              ]}
            >
              For you
            </Text>
          </Pressable>
        </View>
      )}
      {session.account.saveError && (
        <Text
          selectable
          accessibilityLiveRegion="polite"
          style={[styles.metadata, { color: colors.error }]}
        >
          {session.account.saveError}
        </Text>
      )}
      <TextInput
        ref={search}
        accessibilityLabel={
          connected
            ? 'Search the reviewed catalog'
            : 'Search the preview collection'
        }
        placeholder="Search ideas, subjects, sources…"
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={setQuery}
        maxLength={100}
        returnKeyType="search"
        autoCorrect={false}
        style={[
          styles.search,
          {
            color: colors.ink,
            borderColor: colors.controlBorder,
            backgroundColor: colors.surface,
          },
        ]}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRail}
      >
        {subjectChoices.map((value) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityLabel={value}
            accessibilityState={{ selected: topic === value }}
            onPress={() => setTopic(value)}
            style={[
              styles.filter,
              {
                backgroundColor: topic === value ? colors.ink : colors.canvas,
                borderColor: colors.controlBorder,
              },
            ]}
          >
            <Text
              style={[
                styles.metadata,
                { color: topic === value ? colors.canvas : colors.ink },
              ]}
            >
              {value}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRail}
      >
        {kindChoices.map((value) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityLabel={value}
            accessibilityState={{ selected: kind === value }}
            onPress={() => setKind(value)}
            style={[
              styles.filter,
              {
                backgroundColor: kind === value ? colors.teal : colors.surface,
                borderColor:
                  kind === value ? colors.teal : colors.controlBorder,
              },
            ]}
          >
            <Text
              style={[
                styles.metadata,
                { color: kind === value ? colors.onAccent : colors.ink },
              ]}
            >
              {value}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <Text
        accessibilityLiveRegion="polite"
        style={[styles.resultCount, { color: colors.muted }]}
      >
        {isLiveMode && live.status === 'loading'
          ? 'Loading catalog…'
          : `${visible.length} ${visible.length === 1 ? 'resource' : 'resources'}${isLiveMode && live.nextCursor ? ' shown' : ''}`}
      </Text>
      {activeUndoId && mode !== 'library' && (
        <View style={[styles.undo, { borderColor: colors.controlBorder }]}>
          <Text style={[styles.metadata, { color: colors.muted }]}>
            {isForYou
              ? 'Set aside in your account.'
              : 'Set aside for this session.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Undo dismissal"
            onPress={() => {
              if (isForYou && forYouUndoId) {
                const target = forYouUndoId;
                setForYouDismissed((current) =>
                  current.filter((id) => id !== target),
                );
                setForYouUndoId(null);
                void session.account.setFeedDismissed(target, false);
              } else {
                session.undoDismiss();
              }
              AccessibilityInfo.announceForAccessibility('Resource restored.');
              focusHeading();
            }}
            style={styles.action}
          >
            <Text style={[styles.actionLabel, { color: colors.accent }]}>
              Undo dismissal
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );

  const emptyLibrary =
    mode === 'library' &&
    (signedIn ? session.account.savedIds.length === 0 : !session.saved.length);

  const listEmpty =
    isLiveMode && live.status === 'loading' ? (
      <View style={styles.empty}>
        <ActivityIndicator color={colors.accent} />
        <Text style={[styles.body, { color: colors.muted }]}>
          Fetching reviewed resources…
        </Text>
      </View>
    ) : isLiveMode && live.status === 'changed' ? (
      <View style={styles.empty}>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.ink }]}
        >
          Your selection changed.
        </Text>
        <Text selectable style={[styles.body, { color: colors.muted }]}>
          Your interests or the catalog updated. Refresh to load your latest
          personalized selection.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh selection"
          onPress={() => setReloadTick((count) => count + 1)}
          style={styles.action}
        >
          <DiscoveryIcon name="refresh" color={colors.accent} />
          <Text style={[styles.actionLabel, { color: colors.accent }]}>
            Refresh selection
          </Text>
        </Pressable>
      </View>
    ) : isLiveMode && live.status === 'unavailable' ? (
      <View style={styles.empty}>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.ink }]}
        >
          The catalog could not be reached right now.
        </Text>
        <Text selectable style={[styles.body, { color: colors.muted }]}>
          Check your connection or try again. Your saved items stay in this
          session Library.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry catalog"
          onPress={() => setReloadTick((count) => count + 1)}
          style={styles.action}
        >
          <DiscoveryIcon name="refresh" color={colors.accent} />
          <Text style={[styles.actionLabel, { color: colors.accent }]}>
            Retry catalog
          </Text>
        </Pressable>
      </View>
    ) : (
      <View style={styles.empty}>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.ink }]}
        >
          {emptyLibrary
            ? 'Make room for a good idea.'
            : allSetAside
              ? 'A little room to reflect.'
              : 'A different path, perhaps?'}
        </Text>
        <Text selectable style={[styles.body, { color: colors.muted }]}>
          {emptyLibrary
            ? signedIn
              ? 'Save something in Discover. It will stay in your private account Library.'
              : 'Save something in Discover. It will be waiting here until this app session ends.'
            : allSetAside
              ? 'You have set this collection aside. Undo your last dismissal above to bring an idea back.'
              : 'No resources match these filters. Try another subject, content type, or broader search.'}
        </Text>
        {emptyLibrary ? (
          <Link href="/" asChild>
            <Pressable accessibilityRole="link" style={styles.action}>
              <Text style={[styles.actionLabel, { color: colors.accent }]}>
                Explore Discover
              </Text>
            </Pressable>
          </Link>
        ) : allSetAside ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset filters"
            onPress={() => {
              setTopic('All subjects');
              setKind('All types');
              setQuery('');
              search.current?.blur();
            }}
            style={styles.action}
          >
            <Text style={[styles.actionLabel, { color: colors.accent }]}>
              Reset filters
            </Text>
          </Pressable>
        )}
      </View>
    );

  const listFooter = (
    <View style={styles.footer}>
      {isLiveMode && live.status === 'ready' && live.nextCursor && (
        <View style={styles.pagination}>
          {live.loadMoreError && (
            <Text selectable style={[styles.metadata, { color: colors.error }]}>
              Could not load the next page. You can retry.
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Load more resources"
            accessibilityState={{
              busy: live.loadingMore,
              disabled: live.loadingMore,
            }}
            disabled={live.loadingMore}
            onPress={() => void loadMore()}
            style={[
              styles.loadMoreButton,
              {
                borderColor: colors.accent,
                backgroundColor: colors.surface,
              },
            ]}
          >
            {live.loadingMore ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Text style={[styles.actionLabel, { color: colors.accent }]}>
                Load more resources
              </Text>
            )}
          </Pressable>
        </View>
      )}
      <View style={styles.end}>
        <Text style={[styles.endTitle, { color: colors.teal }]}>
          Stay curious. Think deeply.
        </Text>
        <Text selectable style={[styles.metadata, { color: colors.muted }]}>
          {connected
            ? 'You’ve reached the end of the loaded atlas.'
            : 'You’ve reached the edge of this little atlas.'}
        </Text>
      </View>
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title }} />
      <FlatList
        testID={`discovery-${mode}`}
        data={visible}
        keyExtractor={(item) => item.id}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={{ backgroundColor: colors.canvas }}
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: process.env.EXPO_OS === 'android' ? insets.top : 0,
            paddingBottom: spacing.display + insets.bottom,
          },
        ]}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={listFooter}
        renderItem={({ item }) => (
          <View style={styles.column}>
            <ResourceRow
              resource={item}
              reasonLabel={isForYou ? live.reasons[item.id] : undefined}
              onDismiss={
                mode === 'library'
                  ? undefined
                  : () => {
                      if (isForYou) {
                        setForYouDismissed((current) => [
                          ...new Set([...current, item.id]),
                        ]);
                        setForYouUndoId(item.id);
                        void session.account.setFeedDismissed(item.id, true);
                      } else {
                        session.dismiss(item.id);
                      }
                      AccessibilityInfo.announceForAccessibility(
                        'Resource set aside. Undo dismissal is available before the resource list.',
                      );
                      focusHeading();
                    }
              }
            />
          </View>
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    paddingHorizontal: layout.mobileGutter,
    paddingBottom: spacing.display,
  },
  header: {
    width: '100%',
    maxWidth: layout.readingWidth,
    alignSelf: 'center',
    gap: spacing.lg,
  },
  column: {
    width: '100%',
    maxWidth: layout.readingWidth,
    alignSelf: 'center',
  },
  footer: {
    width: '100%',
    maxWidth: layout.readingWidth,
    alignSelf: 'center',
    gap: spacing.lg,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.lg,
    paddingTop: spacing.lg,
  },
  wordmark: { fontFamily: serif, fontSize: 24, lineHeight: 32, flexShrink: 1 },
  appearance: {
    minWidth: layout.minimumTouchTarget,
    minHeight: layout.minimumTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    ...typography.native.metadata,
    letterSpacing: 1.5,
    marginTop: spacing.xl,
  },
  heading: { ...typography.native.display, fontFamily: serif },
  body: { ...typography.native.body },
  metadata: { ...typography.native.metadata },
  reasonLabel: {
    ...typography.native.metadata,
    fontWeight: '600',
  },
  previewNote: {
    borderLeftWidth: 2,
    paddingLeft: spacing.md,
    marginVertical: spacing.md,
  },
  scopeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  scopeButton: {
    flex: 1,
    minHeight: layout.minimumTouchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  search: {
    ...typography.native.body,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    padding: spacing.md,
    minHeight: layout.minimumTouchTarget,
  },
  filterRail: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  filter: {
    minHeight: layout.minimumTouchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    justifyContent: 'center',
    flexShrink: 0,
  },
  resultCount: {
    ...typography.native.metadata,
    fontVariant: ['tabular-nums'],
    marginVertical: spacing.xs,
  },
  resource: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.xl,
    gap: spacing.md,
  },
  sourceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: spacing.sm,
  },
  source: { ...typography.native.metadata, fontWeight: '600', flexShrink: 1 },
  titleLink: {
    minHeight: layout.minimumTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: { ...typography.native.title, fontFamily: serif },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: spacing.md,
  },
  subject: { ...typography.native.metadata, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  action: {
    minHeight: layout.minimumTouchTarget,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    flexShrink: 1,
  },
  actionLabel: { ...typography.native.metadata, fontWeight: '600' },
  linkError: { gap: spacing.sm },
  undo: {
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    padding: spacing.md,
    gap: spacing.xs,
  },
  empty: {
    width: '100%',
    maxWidth: layout.readingWidth,
    alignSelf: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.xl,
  },
  pagination: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.md,
  },
  loadMoreButton: {
    minHeight: layout.minimumTouchTarget,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderRadius: radii.control,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  end: { gap: spacing.md, alignItems: 'center', paddingVertical: spacing.xl },
  endTitle: {
    fontFamily: serif,
    fontStyle: 'italic',
    ...typography.native.body,
  },
});
