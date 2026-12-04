'use client';

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  readSaves,
  writeSaves,
  resources,
  selectCatalogResources,
  topics,
  legacyTopics,
  setResourceSaved,
} from '../src/discover';
import type { ResourceCatalogState, WebResource } from '../src/catalog';
import { useCatalogPages, useDeviceResources } from './use-catalog-pages';
import ResourceArt from './resource-art';
import { APPEARANCE_KEY } from '../src/appearance';
import {
  collectionLocation,
  type ActiveCollectionView,
  type CollectionView,
} from '../src/resource-navigation';
import {
  emptyCollectionContext,
  readCollectionContext,
  writeCollectionContext,
  MAX_COLLECTION_QUERY,
  resetCollectionFilters,
  restoreLegacySearch,
  readFilterLocation,
  filterLocationHref,
  type CollectionFilters,
} from '../src/collection-context';
import ResourceDetailView from './resource-detail-view';
import ProfileView from './profile-view';
import AccountEntry from './account-entry';
const LearningJourney = lazy(() => import('./learning-journey'));
import LibraryView from './library-view';
import ForYouFeed from './for-you-feed';
import CollectionFilterBar from './collection-filters';
import ResourceStateView, {
  resourceStateTitles,
  type ResourceState,
} from './resource-state-view';

type View = ActiveCollectionView;
type Theme = 'system' | 'light' | 'dark';
type SaveAction = { id: string; shouldSave: boolean; resource?: WebResource };

function Icon({
  name,
}: {
  name:
    | 'atlas'
    | 'search'
    | 'bookmark'
    | 'learn'
    | 'profile'
    | 'arrow'
    | 'close'
    | 'sun'
    | 'moon';
}) {
  const paths = {
    atlas: (
      <>
        <circle cx="12" cy="12" r="9" />
        <ellipse cx="12" cy="12" rx="4" ry="9" />
        <path d="M3 12h18M5 6h14M5 18h14" />
      </>
    ),
    search: (
      <>
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="m16 16 5 5" />
      </>
    ),
    bookmark: <path d="M6 3h12v18l-6-4-6 4z" />,
    learn: (
      <>
        <path d="m2 9 10-5 10 5-10 5zM6 11v7q6 4 12 0v-7M22 9v8" />
      </>
    ),
    profile: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 22v-3a8 8 0 0 1 16 0v3" />
      </>
    ),
    arrow: <path d="M5 19 19 5M5 5h14v14" />,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    sun: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 1v2M12 21v2M1 12h2M21 12h2M4 4l2 2M18 18l2 2M4 20l2-2M18 6l2-2" />
      </>
    ),
    moon: <path d="M20.8 13.2A9 9 0 0 1 10.8 3.2 9 9 0 1 0 20.8 13.2Z" />,
  };
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function ResourceRow({
  resource,
  saved,
  ready,
  onSave,
  onDismiss,
  dismissPending = false,
  accountDismissal = false,
  featured,
  view,
  reason,
  filters,
  feedMode = 'all',
}: {
  resource: WebResource;
  saved: boolean;
  ready: boolean;
  onSave: () => void;
  onDismiss?: (() => void) | undefined;
  dismissPending?: boolean;
  accountDismissal?: boolean;
  featured: boolean;
  view: View;
  reason?: string;
  filters?: CollectionFilters;
  feedMode?: 'all' | 'for-you';
}) {
  const detailParams = new URLSearchParams(
    filters
      ? filterLocationHref(view, filters, feedMode).split('?')[1]?.split('#')[0]
      : '',
  );
  detailParams.set('from', view);
  const detailHref = `/resource/${encodeURIComponent(resource.id)}?${detailParams}`;
  return (
    <article
      className={`resource ${featured ? 'resource-featured' : ''} ${('cover' in resource && resource.cover) || resource.kind === 'Video' ? 'resource-has-art' : ''}`}
      aria-labelledby={`title-${resource.id}`}
    >
      <div className="resource-body">
        <ResourceArt resource={resource} detailHref={detailHref} />
        <div className="resource-source">
          <span>{resource.source}</span>
          <span className="source-dot" aria-hidden="true">
            ·
          </span>
          <span className="resource-format">{resource.kind}</span>
        </div>
        {reason && <p className="resource-reason">{reason}</p>}
        <h3 id={`title-${resource.id}`}>
          <a href={detailHref}>
            {resource.title}
            <span className="title-arrow">
              <Icon name="arrow" />
            </span>
          </a>
        </h3>
        <p className="resource-description">{resource.description}</p>
        <div className="resource-meta">
          <span className="subject-label">
            {[
              resource.topic,
              ...('secondary_subjects' in resource
                ? resource.secondary_subjects
                : []),
            ].join(' · ')}
          </span>
          <span>{resource.note}</span>
        </div>
        <div className="resource-actions">
          <button
            type="button"
            className="save-button"
            disabled={!ready}
            onClick={onSave}
            aria-pressed={saved}
            aria-label={`${saved ? 'Remove' : 'Save'} ${resource.title}${saved ? ' from device Library' : ' to device Library'}`}
          >
            <Icon name="bookmark" />
            {saved ? 'Saved here' : 'Save in browser'}
          </button>
          <a className="original-link" href={resource.url}>
            Open source <Icon name="arrow" />
          </a>
          {onDismiss && (
            <button
              type="button"
              className="dismiss-button"
              onClick={onDismiss}
              disabled={dismissPending}
              aria-label={`${accountDismissal ? 'Set aside' : 'Dismiss'} ${resource.title}${accountDismissal ? ' in your account' : ''}`}
            >
              <Icon name="close" />
              <span>{accountDismissal ? 'Set aside' : 'Not now'}</span>
            </button>
          )}
        </div>
      </div>
      {featured &&
        resource.kind !== 'Video' &&
        !('cover' in resource && resource.cover) && (
          <div className="atlas-index" aria-hidden="true">
            <span className="atlas-index-top">{resource.topic}</span>
            <span className="atlas-letter">
              {resource.topic.charAt(0).toLowerCase()}
              <span>.</span>
            </span>
            <span className="atlas-index-bottom">
              {resource.kind} / IDEAS / CURIOSITY
            </span>
            <div className="index-cross index-cross-one">+</div>
            <div className="index-cross index-cross-two">+</div>
          </div>
        )}
    </article>
  );
}

export default function DiscoverClient({
  resource,
  resourceState,
  catalog = { status: 'unavailable' },
  returnTo = 'discover',
  profilePage = false,
  accountLibraryPage = false,
  expandedCatalog = false,
  learningPage = false,
  learningPreview = false,
  learningVideoAvailable = false,
  learningStep,
  initialFeedMode = 'all',
  initialFilters = { topic: 'All subjects', query: '' },
}: {
  resource?: WebResource;
  resourceState?: ResourceState;
  catalog?: ResourceCatalogState;
  returnTo?: CollectionView;
  profilePage?: boolean;
  accountLibraryPage?: boolean;
  expandedCatalog?: boolean;
  learningPage?: boolean;
  learningPreview?: boolean;
  learningVideoAvailable?: boolean;
  learningStep?: string;
  initialFeedMode?: 'all' | 'for-you';
  initialFilters?: CollectionFilters;
}) {
  const isResourcePage = Boolean(resource || resourceState);
  const isStandalonePage =
    isResourcePage || profilePage || accountLibraryPage || learningPage;
  const pageTitle = learningPage
    ? 'Learn'
    : accountLibraryPage
      ? 'Library'
      : profilePage
        ? 'Profile'
        : resourceState
          ? resourceStateTitles[resourceState.status]
          : resource?.title;
  const [view, setView] = useState<View>(
    returnTo === 'library' ? 'library' : 'discover',
  );
  const [searchRequested, setSearchRequested] = useState(false);
  const [feedMode, setFeedMode] = useState<'all' | 'for-you'>(initialFeedMode);
  const personalized =
    expandedCatalog &&
    !isStandalonePage &&
    view === 'discover' &&
    feedMode === 'for-you';
  function switchFeed(next: 'all' | 'for-you') {
    setFeedMode(next);
    const url = new URL(window.location.href);
    if (next === 'for-you') url.searchParams.set('feed', 'for-you');
    else url.searchParams.delete('feed');
    window.history.replaceState(window.history.state, '', url);
  }
  const [context, setContext] = useState(() => ({
    ...emptyCollectionContext(),
    discover: initialFilters,
  }));
  const [contextLoaded, setContextLoaded] = useState(false);
  const { topic, query, kind } = context[view];
  const [saved, setSaved] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [undo, setUndo] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [theme, setTheme] = useState<Theme>('system');
  const [systemDark, setSystemDark] = useState(false);
  const [notice, setNotice] = useState('');
  const [storageError, setStorageError] = useState('');
  const [retrySave, setRetrySave] = useState<SaveAction | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const previousView = useRef<View>('discover');
  const pages = useCatalogPages(
    catalog,
    expandedCatalog &&
      !isStandalonePage &&
      contextLoaded &&
      view !== 'library' &&
      !personalized,
    topic,
    query,
    kind,
    initialFilters,
  );
  const device = useDeviceResources(
    saved,
    expandedCatalog && !isStandalonePage && view === 'library' && ready,
  );
  const activeCatalog: ResourceCatalogState = expandedCatalog
    ? view === 'library'
      ? { status: 'ready', items: device.items }
      : pages.state
    : catalog;
  const availableTopics = expandedCatalog ? topics : legacyTopics;

  function clearFilters() {
    setContext((current) => resetCollectionFilters(current, view));
    setNotice('Filters cleared for this view.');
    headingRef.current?.focus();
  }
  function restoreDismissed() {
    setDismissed([]);
    setUndo(null);
    setNotice('Set-aside resources restored for this session.');
    headingRef.current?.focus();
  }

  function loadSaves(preserveError = false) {
    try {
      setSaved(readSaves(window.localStorage));
      setReady(true);
      if (!preserveError) setStorageError('');
    } catch {
      setReady(false);
      setStorageError(
        'Device saves could not be read. Existing data has been left unchanged.',
      );
    }
  }
  useEffect(() => {
    loadSaves();
    if (!isStandalonePage) {
      try {
        const restored = readCollectionContext(window.sessionStorage);
        const location = collectionLocation(window.location.hash);
        const explicit = readFilterLocation(
          new URL(window.location.href).searchParams,
        );
        setContext(
          explicit
            ? { ...restored, [location?.view ?? 'discover']: explicit }
            : restored,
        );
      } catch {
        // Browser policy can block access to the storage property itself.
      }
      setContextLoaded(true);
    }
    const scheme = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(scheme.matches);
    const onScheme = () => setSystemDark(scheme.matches);
    scheme.addEventListener('change', onScheme);
    try {
      const stored = localStorage.getItem(APPEARANCE_KEY);
      if (stored === 'dark' || stored === 'light') {
        setTheme(stored);
        document.documentElement.dataset.theme = stored;
      }
    } catch {
      /* System appearance remains available without storage. */
    }
    const onHash = () => {
      if (isStandalonePage) return;
      const location = collectionLocation(window.location.hash);
      if (!location) return;
      if (location.legacySearch) {
        setContext(restoreLegacySearch);
        setFeedMode('all');
        setSearchRequested(true);
        const url = new URL(window.location.href);
        url.searchParams.delete('feed');
        url.hash = 'discover';
        window.history.replaceState(window.history.state, '', url);
      } else {
        const explicit = readFilterLocation(
          new URL(window.location.href).searchParams,
        );
        if (explicit)
          setContext((current) => ({ ...current, [location.view]: explicit }));
        setFeedMode(
          new URL(window.location.href).searchParams.get('feed') === 'for-you'
            ? 'for-you'
            : 'all',
        );
      }
      setView(location.view);
    };
    onHash();
    // Read again if another tab changed saves; never overwrite unreadable data.
    const onStorage = () => loadSaves(true);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    window.addEventListener('storage', onStorage);
    return () => {
      scheme.removeEventListener('change', onScheme);
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (!contextLoaded || isStandalonePage) return;
    try {
      writeCollectionContext(window.sessionStorage, context);
    } catch {
      // Browsing still works when optional session storage is unavailable.
    }
  }, [context, contextLoaded, isStandalonePage]);

  useEffect(() => {
    if (!contextLoaded || isStandalonePage) return;
    const next = filterLocationHref(view, context[view], feedMode);
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (current !== next)
      window.history.replaceState(window.history.state, '', next);
  }, [context, contextLoaded, isStandalonePage, view, feedMode]);

  useEffect(() => {
    document.title = `${pageTitle ?? (view === 'library' ? 'Library' : 'Discover')} — Polymatik AI`;
    if (isStandalonePage) return;
    if (view !== previousView.current) titleRef.current?.focus();
    previousView.current = view;
  }, [view, pageTitle, isStandalonePage]);

  useEffect(() => {
    if (
      !searchRequested ||
      isStandalonePage ||
      personalized ||
      view !== 'discover' ||
      !contextLoaded
    )
      return;
    if (searchRef.current && !searchRef.current.disabled) {
      searchRef.current.focus();
      setSearchRequested(false);
    }
  }, [
    searchRequested,
    isStandalonePage,
    personalized,
    view,
    contextLoaded,
    catalog.status,
  ]);

  function applySave(action: SaveAction) {
    try {
      const next = setResourceSaved(
        window.localStorage,
        action.id,
        action.shouldSave,
        action.resource ??
          (resource?.id === action.id
            ? resource
            : activeCatalog.status === 'ready'
              ? activeCatalog.items.find((item) => item.id === action.id)
              : undefined),
      );
      setSaved(next);
      setReady(true);
      if (view === 'library' && !action.shouldSave) headingRef.current?.focus();
      setStorageError('');
      setRetrySave(null);
      setNotice(
        action.shouldSave
          ? 'Saved to your device Library.'
          : 'Removed from your device Library.',
      );
    } catch {
      setStorageError(
        'This change could not be saved on your device. Your previous saves are unchanged.',
      );
      setRetrySave(action);
    }
  }
  function navigate(next: View) {
    if (isStandalonePage) return;
    setView(next);
    setNotice('');
  }
  function changeTheme(next: Theme) {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      if (next === 'system') localStorage.removeItem(APPEARANCE_KEY);
      else localStorage.setItem(APPEARANCE_KEY, next);
    } catch {
      setNotice(
        'Appearance changed for this session. Your browser could not remember the preference.',
      );
    }
  }
  const visible = selectCatalogResources(
    view === 'library' && !expandedCatalog
      ? { status: 'ready', items: resources }
      : activeCatalog,
    {
      topic,
      ...(kind ? { kind } : {}),
      query: expandedCatalog && view !== 'library' ? '' : query,
      savedOnly: view === 'library',
      saved:
        expandedCatalog && view === 'library'
          ? device.items.map((item) => item.id)
          : saved,
      dismissed,
    },
  );
  const collectionPending =
    view !== 'library' && activeCatalog.status !== 'ready';
  const hasFilters = topic !== 'All subjects' || !!kind || query.length > 0;
  const emptyCatalog =
    view !== 'library' &&
    activeCatalog.status === 'ready' &&
    activeCatalog.items.length === 0 &&
    !hasFilters &&
    (!expandedCatalog || pages.page === 1);
  function removeUnresolved(id: string | readonly string[]) {
    const ids = typeof id === 'string' ? [id] : id;
    try {
      const current = readSaves(window.localStorage);
      const next = current.filter((value) => !ids.includes(value));
      writeSaves(window.localStorage, next);
      setSaved(next);
      setNotice('Removed from your device Library.');
    } catch {
      setStorageError(
        'This saved ID could not be removed. Your previous saves are unchanged.',
      );
    }
  }
  const isDark = theme === 'dark' || (theme === 'system' && systemDark);
  const collectionHref = (next: View) =>
    filterLocationHref(
      next,
      context[next],
      next === 'discover' ? feedMode : 'all',
    );
  const storageFeedback = (
    <>
      {storageError && (
        <div className="storage-error" role="alert">
          <p>{storageError}</p>
          <button
            type="button"
            onClick={() => (retrySave ? applySave(retrySave) : loadSaves())}
          >
            Retry {retrySave ? 'save' : 'device storage'}
          </button>
        </div>
      )}
      <div className="save-notice" role="status">
        {notice}
      </div>
    </>
  );
  const nav = (
    <>
      <a
        href={collectionHref('discover')}
        onClick={() => navigate('discover')}
        aria-current={
          !isStandalonePage && view === 'discover' ? 'page' : undefined
        }
      >
        <Icon name="atlas" />
        <span>Discover</span>
      </a>
      <a
        href={expandedCatalog ? '/library' : collectionHref('library')}
        onClick={() => {
          if (!expandedCatalog) navigate('library');
        }}
        aria-current={
          accountLibraryPage || (!isStandalonePage && view === 'library')
            ? 'page'
            : undefined
        }
      >
        <Icon name="bookmark" />
        <span>Library</span>
        {!expandedCatalog && (
          <span className="nav-count">{ready ? saved.length : '—'}</span>
        )}
      </a>
      {learningPreview ? (
        <a href="/learn" aria-current={learningPage ? 'page' : undefined}>
          <Icon name="learn" />
          <span>Learn</span>
          <small>Preview</small>
        </a>
      ) : (
        <span className="nav-unavailable" aria-disabled="true">
          <Icon name="learn" />
          <span>Learn</span>
          <small>Coming later</small>
        </span>
      )}
      <a href="/profile" aria-current={profilePage ? 'page' : undefined}>
        <Icon name="profile" />
        <span>Profile</span>
      </a>
    </>
  );

  return (
    <div className="atlas-app">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <noscript>
        <p className="preview-note">
          Enable JavaScript to use search, filters, device saves, navigation,
          and appearance controls. Original resource links remain available
          below.
        </p>
      </noscript>
      <aside className="sidebar">
        <a
          className="brand"
          href={collectionHref('discover')}
          onClick={() => navigate('discover')}
          aria-label="Polymatik AI — Discover"
        >
          <span className="brand-mark" aria-hidden="true">
            p<span>·</span>
          </span>
          <span>
            Polymatik AI<span className="brand-subtitle">A LIVING ATLAS</span>
          </span>
        </a>
        <nav className="primary-nav" aria-label="Primary">
          {nav}
        </nav>
        <div className="sidebar-bottom">
          <p>
            A little curiosity.
            <br />A wider world.
          </p>
          <button
            className="appearance-toggle"
            type="button"
            aria-label={`Switch to ${isDark ? 'light' : 'dark'} appearance`}
            title={`Switch to ${isDark ? 'light' : 'dark'} appearance`}
            onClick={() => changeTheme(isDark ? 'light' : 'dark')}
          >
            <Icon name={isDark ? 'sun' : 'moon'} />
          </button>
          <span className="preview-badge">EARLY PREVIEW</span>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <a href="/">Your atlas</a> <span aria-hidden="true">/</span>{' '}
            <a
              aria-current="page"
              href={
                learningPage
                  ? '/learn'
                  : accountLibraryPage
                    ? '/library'
                    : profilePage
                      ? '/profile'
                      : isResourcePage
                        ? resourceState
                          ? '#resource-state-title'
                          : '#resource-detail-title'
                        : `/#${view}`
              }
            >
              {learningPage
                ? 'Learn'
                : accountLibraryPage
                  ? 'Library'
                  : profilePage
                    ? 'Profile'
                    : isResourcePage
                      ? 'Resource'
                      : view === 'library'
                        ? 'Library'
                        : 'Discover'}
            </a>
          </nav>
          <div className="topbar-actions">
            <span className="topbar-note">
              <span className="status-dot" />
              Room for a new idea
            </span>
            <AccountEntry />
          </div>
        </header>
        <main
          id="main-content"
          className="discover-main"
          tabIndex={-1}
          aria-busy={
            resourceState?.status === 'loading' ||
            (!isStandalonePage &&
              view !== 'library' &&
              catalog.status === 'loading') ||
            undefined
          }
        >
          {learningPage ? (
            <Suspense
              fallback={<p role="status">Preparing the learning path…</p>}
            >
              <LearningJourney
                catalogLessonAvailable={learningVideoAvailable}
                {...(learningStep ? { initialStepId: learningStep } : {})}
              />
            </Suspense>
          ) : accountLibraryPage ? (
            <LibraryView
              deviceIds={saved}
              storageReady={ready}
              expanded={expandedCatalog}
            />
          ) : profilePage ? (
            <>
              <ProfileView
                theme={theme}
                onThemeChange={changeTheme}
                savedCount={saved.length}
                savedIds={saved}
                storageReady={ready}
                expandedCatalog={expandedCatalog}
              />
              {storageFeedback}
            </>
          ) : resourceState ? (
            <>
              <ResourceStateView
                state={resourceState}
                returnTo={returnTo}
                returnHref={
                  returnTo === 'account-library'
                    ? '/library'
                    : filterLocationHref(
                        returnTo,
                        initialFilters,
                        initialFeedMode,
                      )
                }
              />
              {storageFeedback}
            </>
          ) : resource ? (
            <ResourceDetailView
              resource={resource}
              returnTo={returnTo}
              returnHref={
                returnTo === 'account-library'
                  ? '/library'
                  : filterLocationHref(
                      returnTo,
                      initialFilters,
                      initialFeedMode,
                    )
              }
              saved={saved.includes(resource.id)}
              ready={ready}
              accountSaving={expandedCatalog}
              onSave={() =>
                applySave({
                  id: resource.id,
                  shouldSave: !saved.includes(resource.id),
                })
              }
              feedback={storageFeedback}
            />
          ) : (
            <>
              <div className="page-intro">
                <p className="eyebrow">
                  {view === 'library'
                    ? 'YOUR PERSONAL SHELF'
                    : 'THE ART OF PAYING ATTENTION'}
                </p>
                <h1 ref={titleRef} tabIndex={-1}>
                  {view === 'library' ? (
                    <>
                      Keep a thought
                      <br />
                      <em>for later.</em>
                    </>
                  ) : (
                    <>
                      Let curiosity
                      <br />
                      <em>take the lead.</em>
                    </>
                  )}
                </h1>
                <p className="intro-description">
                  {view === 'library'
                    ? 'The ideas you chose to keep, ready when you are.'
                    : 'Ideas worth pausing for. Perspectives worth exploring. A starting point for your next rabbit hole.'}
                </p>
              </div>
              <div className="preview-note">
                <span className="note-symbol" aria-hidden="true">
                  i
                </span>
                <p>
                  <strong>A small window into Polymatik AI.</strong>{' '}
                  {view === 'library'
                    ? 'Saves stay in this browser, visible to anyone using this browser profile. They are not synced to an account.'
                    : expandedCatalog
                      ? 'Explore a handpicked collection, or choose For you to start from your saved interests. Card saves stay in this browser. Open a resource to save it to your account.'
                      : 'A handpicked collection, not personalized. Saves stay in this browser only.'}
                </p>
              </div>
              <div className="discovery-layout">
                <div
                  className="feed"
                  aria-busy={
                    (!personalized && collectionPending) ||
                    (expandedCatalog && view === 'library' && device.loading) ||
                    undefined
                  }
                >
                  <div className="feed-toolbar">
                    <h2 ref={headingRef} tabIndex={-1}>
                      {view === 'library'
                        ? 'Your saved ideas'
                        : 'Open a new thread'}
                    </h2>
                    <span className="collection-label">
                      {view === 'library'
                        ? 'DEVICE LIBRARY'
                        : personalized
                          ? 'YOUR SELECTION'
                          : 'THE PREVIEW COLLECTION'}
                    </span>
                  </div>
                  {expandedCatalog && view === 'discover' && (
                    <div
                      className="feed-switch"
                      role="group"
                      aria-label="Discovery view"
                    >
                      <button
                        aria-pressed={personalized}
                        onClick={() => switchFeed('for-you')}
                      >
                        For you
                      </button>
                      <button
                        aria-pressed={!personalized}
                        onClick={() => switchFeed('all')}
                      >
                        Explore all
                      </button>
                    </div>
                  )}
                  <CollectionFilterBar
                    filters={context[view]}
                    subjects={availableTopics}
                    onChange={(filters) =>
                      setContext((current) => ({ ...current, [view]: filters }))
                    }
                    onClear={clearFilters}
                    searchRef={searchRef}
                    disabled={!expandedCatalog && collectionPending}
                    maxQuery={expandedCatalog ? 100 : MAX_COLLECTION_QUERY}
                    scope={
                      view === 'library'
                        ? 'browser'
                        : personalized
                          ? 'selection'
                          : 'collection'
                    }
                  />
                  {personalized ? (
                    <ForYouFeed
                      filters={context[view]}
                      onExploreAll={() => switchFeed('all')}
                      feedback={storageFeedback}
                      renderItem={(item, index, controls) => (
                        <ResourceRow
                          key={item.resource.id}
                          resource={item.resource}
                          reason={
                            item.reason.kind === 'interest'
                              ? `Because you selected ${item.reason.subject}`
                              : 'A different perspective to explore'
                          }
                          saved={saved.includes(item.resource.id)}
                          ready={ready}
                          featured={index === 0}
                          view="discover"
                          filters={context.discover}
                          feedMode="for-you"
                          onSave={() =>
                            applySave({
                              id: item.resource.id,
                              shouldSave: !saved.includes(item.resource.id),
                              resource: item.resource,
                            })
                          }
                          onDismiss={controls.dismiss}
                          dismissPending={controls.pending}
                          accountDismissal
                        />
                      )}
                    />
                  ) : (
                    <>
                      <div className="collection-summary">
                        <p
                          className="results-count"
                          role="status"
                          aria-live="polite"
                          aria-atomic="true"
                        >
                          {collectionPending
                            ? activeCatalog.status === 'loading'
                              ? 'Loading collection…'
                              : 'Collection unavailable'
                            : `${visible.length} ${visible.length === 1 ? 'resource' : 'resources'}${expandedCatalog && view !== 'library' ? ' on this page' : ''}${query.trim() ? ` matching “${query.trim()}”` : ''}`}
                        </p>
                        {!collectionPending && (
                          <div
                            className="collection-controls"
                            aria-label="Collection controls"
                            role="group"
                          >
                            {view !== 'library' && dismissed.length > 0 && (
                              <button type="button" onClick={restoreDismissed}>
                                Show {dismissed.length} set aside
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      {storageFeedback}
                      {undo && (
                        <div className="undo-notice">
                          <p>Set aside for this session.</p>
                          <button
                            type="button"
                            onClick={() => {
                              setDismissed((values) =>
                                values.filter((id) => id !== undo),
                              );
                              setUndo(null);
                              setNotice('Resource restored.');
                              headingRef.current?.focus();
                            }}
                          >
                            Undo dismissal
                          </button>
                        </div>
                      )}
                      {collectionPending ? (
                        <div
                          className="empty-state catalog-state"
                          role={
                            activeCatalog.status === 'loading'
                              ? 'status'
                              : 'alert'
                          }
                        >
                          <Icon name="atlas" />
                          <h3>
                            {activeCatalog.status === 'loading'
                              ? 'Opening the collection…'
                              : 'The collection could not be loaded.'}
                          </h3>
                          <p>
                            Your device Library has not changed. You can open
                            your saved preview resources while the collection is
                            unavailable.
                          </p>
                          <nav
                            className="detail-actions"
                            aria-label="Collection recovery"
                          >
                            {activeCatalog.status !== 'loading' &&
                              (expandedCatalog ? (
                                <button
                                  className="detail-primary"
                                  onClick={pages.retry}
                                >
                                  Retry collection
                                </button>
                              ) : (
                                <a
                                  className="detail-primary"
                                  href={`/#${view}`}
                                >
                                  Retry collection
                                </a>
                              ))}
                            <a
                              className="detail-save"
                              href="#library"
                              onClick={() => navigate('library')}
                            >
                              Open device Library
                            </a>
                          </nav>
                        </div>
                      ) : view === 'library' &&
                        (!ready || (expandedCatalog && device.loading)) ? (
                        <div className="empty-state">
                          <Icon name="bookmark" />
                          <h3>
                            {storageError
                              ? 'Your device Library is unavailable.'
                              : 'Opening your device Library…'}
                          </h3>
                          <p>
                            {storageError
                              ? 'Use Retry above to try reading your saves again.'
                              : 'Reading saved resources from this browser.'}
                          </p>
                        </div>
                      ) : expandedCatalog &&
                        view === 'library' &&
                        !hasFilters &&
                        device.items.length === 0 &&
                        device.unresolved.length > 0 ? (
                        <p className="catalog-help">
                          Your saved IDs are kept below. Resource details are
                          not currently available.
                        </p>
                      ) : visible.length ? (
                        visible.map((resource, index) => (
                          <ResourceRow
                            key={resource.id}
                            resource={resource}
                            view={view}
                            filters={context[view]}
                            saved={
                              view === 'library' || saved.includes(resource.id)
                            }
                            ready={ready}
                            onSave={() =>
                              expandedCatalog && view === 'library'
                                ? removeUnresolved(
                                    device.savedAs[resource.id] ?? [
                                      resource.id,
                                    ],
                                  )
                                : applySave({
                                    id: resource.id,
                                    shouldSave: !saved.includes(resource.id),
                                  })
                            }
                            onDismiss={
                              view === 'library'
                                ? undefined
                                : () => {
                                    setDismissed((values) => [
                                      ...values,
                                      resource.id,
                                    ]);
                                    setUndo(resource.id);
                                    setNotice('');
                                    headingRef.current?.focus();
                                  }
                            }
                            featured={
                              view === 'discover' &&
                              resource.id === 'atoms' &&
                              index === 0
                            }
                          />
                        ))
                      ) : (
                        <div className="empty-state">
                          <Icon
                            name={view === 'library' ? 'bookmark' : 'search'}
                          />
                          <h3>
                            {emptyCatalog
                              ? 'The collection is empty right now.'
                              : view === 'library' && saved.length === 0
                                ? 'Make room for a good idea.'
                                : !hasFilters &&
                                    view !== 'library' &&
                                    dismissed.length > 0
                                  ? 'A pause in your atlas.'
                                  : 'A different path, perhaps?'}
                          </h3>
                          <p>
                            {emptyCatalog
                              ? 'There are no resources to explore yet. Your saved preview resources remain in Library.'
                              : view === 'library' && saved.length === 0
                                ? 'Save a resource in Discover and it will be waiting here.'
                                : !hasFilters &&
                                    view !== 'library' &&
                                    dismissed.length > 0
                                  ? 'You have set these resources aside for this session. Bring them back whenever you are ready.'
                                  : 'No resources match these filters. Clear them to see more of your collection.'}
                          </p>
                          {emptyCatalog ? (
                            <a className="catalog-retry" href={`/#${view}`}>
                              Reload collection
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                if (view === 'library' && !saved.length) {
                                  window.location.hash = 'discover';
                                  navigate('discover');
                                } else if (hasFilters) clearFilters();
                                else restoreDismissed();
                              }}
                            >
                              {view === 'library' && !saved.length
                                ? 'Explore Discover'
                                : hasFilters
                                  ? 'Clear filters'
                                  : 'Show set-aside resources'}
                            </button>
                          )}
                        </div>
                      )}
                      {expandedCatalog &&
                        view === 'library' &&
                        ready &&
                        !device.loading &&
                        device.unresolved.length > 0 && (
                          <section
                            className="unresolved-saves"
                            aria-labelledby="unresolved-saves-title"
                          >
                            <h3 id="unresolved-saves-title">
                              Some saved resources need another look.
                            </h3>
                            <p>
                              Their saved IDs are still in this browser. A
                              missing or unavailable resource is never removed
                              automatically.
                            </p>
                            <ul>
                              {device.unresolved.map((item) => (
                                <li key={item.id}>
                                  <div>
                                    <a
                                      href={`/resource/${encodeURIComponent(item.id)}?from=library`}
                                    >
                                      {item.id}
                                    </a>
                                    <p>
                                      {item.status === 'not-found'
                                        ? 'Not currently available in the public collection.'
                                        : 'Could not be checked. Try again when the connection returns.'}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => removeUnresolved(item.id)}
                                  >
                                    Remove saved ID
                                  </button>
                                </li>
                              ))}
                            </ul>
                            <button
                              type="button"
                              className="catalog-retry"
                              onClick={device.retry}
                            >
                              Check saved resources again
                            </button>
                          </section>
                        )}
                      {expandedCatalog && view !== 'library' && (
                        <nav
                          className="catalog-pagination"
                          aria-label="Collection pages"
                        >
                          <button
                            type="button"
                            disabled={
                              !pages.previous ||
                              activeCatalog.status === 'loading'
                            }
                            onClick={() => {
                              pages.goPrevious();
                              headingRef.current?.focus();
                            }}
                          >
                            Previous page
                          </button>
                          <span>Page {pages.page}</span>
                          <button
                            type="button"
                            disabled={!pages.next || collectionPending}
                            onClick={() => {
                              pages.goNext();
                              headingRef.current?.focus();
                            }}
                          >
                            Next page <span aria-hidden="true">→</span>
                          </button>
                        </nav>
                      )}
                      {!collectionPending &&
                        (view !== 'library' || ready) &&
                        (!expandedCatalog ||
                          (view === 'library'
                            ? !device.loading
                            : !pages.next)) && (
                          <footer className="feed-end">
                            <span aria-hidden="true">✳</span>
                            <p>You’ve reached the edge of this little atlas.</p>
                            <small>
                              Good ideas deserve a moment. Come back when you’re
                              curious.
                            </small>
                          </footer>
                        )}
                    </>
                  )}
                </div>
                <aside
                  className="context-shelf"
                  aria-label="Collection context"
                >
                  <div className="shelf-heading">
                    <span className="eyebrow">A FIELD NOTE</span>
                    <span aria-hidden="true">↗</span>
                  </div>
                  <h2>
                    Knowledge grows
                    <br />
                    at the edges.
                  </h2>
                  <p>
                    Between one subject and another. Between a question and a
                    better question.
                  </p>
                  <p>
                    Start with foundations, then explore matter, life, mind, and
                    society.
                  </p>
                  <div className="subject-index">
                    <span className="eyebrow">IN THIS COLLECTION</span>
                    {availableTopics.slice(1).map((value, index) => (
                      <button
                        key={value}
                        type="button"
                        disabled={!expandedCatalog && collectionPending}
                        onClick={() => {
                          switchFeed('all');
                          setContext((current) => ({
                            ...current,
                            [view]: {
                              ...current[view],
                              topic: value,
                              query: '',
                            },
                          }));
                          headingRef.current?.focus();
                        }}
                      >
                        <span className="index-number">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span>{value}</span>
                        <span aria-hidden="true">↗</span>
                      </button>
                    ))}
                  </div>
                  <div className="shelf-footnote">
                    <Icon name="bookmark" />
                    <p>
                      Keep what resonates.
                      <br />
                      Your device Library is yours to shape.
                    </p>
                  </div>
                </aside>
              </div>
            </>
          )}
        </main>
        <footer className="workspace-footer">
          <span>Polymatik AI</span>
          <span>Stay curious. Think deeply.</span>
        </footer>
      </div>
      <nav className="mobile-nav" aria-label="Mobile primary">
        {nav}
      </nav>
    </div>
  );
}
