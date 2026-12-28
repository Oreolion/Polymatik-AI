import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';
import type {
  InterestsV2,
  InterestUpdateV2,
} from '@polymatik/domain-types/account-v2';
import type { EvidenceInput } from '@polymatik/domain-types/evidence';
import type { FeedRequest } from '@polymatik/domain-types/feed';
import type { LearnPathUpdate } from '@polymatik/domain-types/learn-account';
import type {
  MemoryCreateInput,
  MemoryDeleteInput,
  MemoryDeleteResult,
  MemoryItem,
  MemoryListSnapshot,
  MemoryPatchInput,
  MemorySettingsSnapshot,
  MemorySettingsUpdate,
} from '@polymatik/domain-types/memory';
import type {
  AccountExportArchive,
  AccountPurgeResult,
} from '@polymatik/domain-types/privacy';
import type {
  ShelfCreateInput,
  ShelfDeleteInput,
  ShelfDeleteResult,
  ShelfItemAddInput,
  ShelfItemRemoveInput,
  ShelfListSnapshot,
  ShelfRenameInput,
  ShelfSummary,
} from '@polymatik/domain-types/shelves';
import type { NoteUpdate, QueueUpdate } from '@polymatik/domain-types/study';
import type { ThemePreference } from '@polymatik/ui-tokens';
import {
  loadMobileAccountLibrary,
  loadMobileFeedPage,
  loadMobileInterests,
  resetMobileInterests,
  saveMobileInterests,
  searchMobileEvidence,
  setMobileAccountSaved,
  setMobileFeedDismissed,
  type MobileAccountLibraryResult,
  type MobileEvidenceResult,
  type MobileFeedResult,
} from '../account';
import { resolveMobileApiConfig, type MobileApiConfig } from '../api';
import {
  buildMobileAuthStartUrl,
  exchangeMobileAuthCode,
  loadMobileAccountSummary,
  parseMobileAuthCallbackUrl,
  resolveMobileAuthConfig,
  revokeMobileSession,
  type MobileAuthConfig,
} from '../auth';
import {
  isMobileResource,
  previewResources,
  type MobileResource,
} from '../catalog';
import {
  createEmptyLearnState,
  createEmptyNotebook,
  createEmptyProgress,
  editMobileReflection,
  updateMobileStep,
  type MobileLearningNotebook,
  type MobileLessonReflection,
  type MobilePathProgress,
  type MobileStepProgress,
} from '../learn';
import {
  createSecureTokenStore,
  generatePkceMaterial,
  openMobileAuthSession,
} from '../secure-store';
import {
  loadMobileStudyNote,
  loadMobileStudyQueue,
  saveMobileStudyNote,
  saveMobileStudyQueue,
  type MobileStudyNoteResult,
  type MobileStudyQueueResult,
} from '../study';
import {
  loadMobileLearnPath,
  saveMobileLearnPath,
  type MobileLearnPathResult,
} from '../learn-account';
import {
  createMobileMemoryItem,
  deleteMobileMemoryItem,
  loadMobileMemory,
  patchMobileMemoryItem,
  updateMobileMemorySettings,
  type MobileMemoryResult,
} from '../memory';
import {
  deleteMobileAccountData,
  exportMobileAccountData,
  type MobilePrivacyResult,
} from '../privacy';
import {
  addMobileShelfItem,
  createMobileShelf,
  deleteMobileShelf,
  loadMobileShelves,
  removeMobileShelfItem,
  renameMobileShelf,
  type MobileShelvesResult,
} from '../shelves';

const MAX_REMEMBERED_RESOURCES = 256;

export type MobileAuthStatus =
  | 'signed-out'
  | 'loading'
  | 'signed-in'
  | 'unavailable';

export type MobileAuthSession = {
  configured: boolean;
  status: MobileAuthStatus;
  userId: string | null;
  error: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
};

export type MobileAccountSession = {
  signedIn: boolean;
  savedIds: readonly string[];
  savingIds: readonly string[];
  saveError: string | null;
  interests: InterestsV2 | null;
  interestsStatus: 'idle' | 'loading' | 'ready' | 'unavailable';
  loadLibraryPage: (
    cursor?: string,
    signal?: AbortSignal,
  ) => Promise<MobileAccountLibraryResult>;
  toggleAccountSave: (
    id: string,
    resource?: MobileResource,
  ) => Promise<boolean>;
  saveInterests: (
    update: InterestUpdateV2,
  ) => Promise<'saved' | 'invalid' | 'unauthenticated' | 'unavailable'>;
  resetInterests: () => Promise<'saved' | 'unauthenticated' | 'unavailable'>;
  loadFeedPage: (
    input?: FeedRequest,
    signal?: AbortSignal,
  ) => Promise<MobileFeedResult>;
  setFeedDismissed: (id: string, dismissed: boolean) => Promise<boolean>;
  searchEvidence: (
    input: EvidenceInput,
    signal?: AbortSignal,
  ) => Promise<MobileEvidenceResult>;
  loadStudyNote: (
    id: string,
    signal?: AbortSignal,
  ) => Promise<MobileStudyNoteResult>;
  saveStudyNote: (
    id: string,
    update: NoteUpdate,
    signal?: AbortSignal,
  ) => Promise<MobileStudyNoteResult>;
  loadStudyQueue: (signal?: AbortSignal) => Promise<MobileStudyQueueResult>;
  saveStudyQueue: (
    update: QueueUpdate,
    signal?: AbortSignal,
  ) => Promise<MobileStudyQueueResult>;
  loadLearnPath: (
    pathId: string,
    signal?: AbortSignal,
  ) => Promise<MobileLearnPathResult>;
  saveLearnPath: (
    pathId: string,
    update: LearnPathUpdate,
    signal?: AbortSignal,
  ) => Promise<MobileLearnPathResult>;
  loadMemory: (
    signal?: AbortSignal,
  ) => Promise<MobileMemoryResult<MemoryListSnapshot>>;
  updateMemorySettings: (
    update: MemorySettingsUpdate,
    signal?: AbortSignal,
  ) => Promise<MobileMemoryResult<MemorySettingsSnapshot>>;
  createMemoryItem: (
    input: MemoryCreateInput,
    signal?: AbortSignal,
  ) => Promise<MobileMemoryResult<MemoryItem>>;
  patchMemoryItem: (
    id: string,
    input: MemoryPatchInput,
    signal?: AbortSignal,
  ) => Promise<MobileMemoryResult<MemoryItem>>;
  deleteMemoryItem: (
    id: string,
    input: MemoryDeleteInput,
    signal?: AbortSignal,
  ) => Promise<MobileMemoryResult<MemoryDeleteResult>>;
  exportAccountData: (
    signal?: AbortSignal,
  ) => Promise<MobilePrivacyResult<AccountExportArchive>>;
  deleteAccountData: (
    confirm: string,
    signal?: AbortSignal,
  ) => Promise<MobilePrivacyResult<AccountPurgeResult>>;
  loadShelves: (
    signal?: AbortSignal,
  ) => Promise<MobileShelvesResult<ShelfListSnapshot>>;
  createShelf: (
    input: ShelfCreateInput,
    signal?: AbortSignal,
  ) => Promise<MobileShelvesResult<ShelfSummary>>;
  renameShelf: (
    id: string,
    input: ShelfRenameInput,
    signal?: AbortSignal,
  ) => Promise<MobileShelvesResult<ShelfSummary>>;
  deleteShelf: (
    id: string,
    input: ShelfDeleteInput,
    signal?: AbortSignal,
  ) => Promise<MobileShelvesResult<ShelfDeleteResult>>;
  addShelfItem: (
    id: string,
    input: ShelfItemAddInput,
    signal?: AbortSignal,
  ) => Promise<MobileShelvesResult<ShelfSummary>>;
  removeShelfItem: (
    id: string,
    contentId: string,
    input: ShelfItemRemoveInput,
    signal?: AbortSignal,
  ) => Promise<MobileShelvesResult<ShelfSummary>>;
};

export type MobileLearnSession = {
  progress: MobilePathProgress;
  notebook: MobileLearningNotebook;
  setActiveLesson: (id: string) => void;
  updateStep: (id: string, patch: Partial<MobileStepProgress>) => void;
  editReflection: (id: string, patch: Partial<MobileLessonReflection>) => void;
  replaceState: (
    progress: MobilePathProgress,
    notebook: MobileLearningNotebook,
  ) => void;
  resetProgress: () => void;
  clearNotebook: () => void;
};

type Session = {
  apiConfig: MobileApiConfig | null;
  authConfig: MobileAuthConfig | null;
  auth: MobileAuthSession;
  account: MobileAccountSession;
  learn: MobileLearnSession;
  saved: string[];
  dismissed: string[];
  undoId: string | null;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  toggleSave: (id: string, resource?: MobileResource) => void;
  dismiss: (id: string) => void;
  undoDismiss: () => void;
  rememberResources: (items: readonly MobileResource[]) => void;
  getKnownResource: (id: string) => MobileResource | undefined;
};
const SessionContext = createContext<Session | null>(null);

function initialKnownResources(
  apiConfig: MobileApiConfig | null,
): Record<string, MobileResource> {
  if (apiConfig) return {};
  return Object.fromEntries(previewResources.map((item) => [item.id, item]));
}

/** Root app session provider: session-only preview saves + verified account APIs when signed in. */
export function DiscoverySession({ children }: { children: ReactNode }) {
  const apiConfig = useMemo(() => resolveMobileApiConfig(), []);
  const authConfig = useMemo(() => resolveMobileAuthConfig(), []);
  const authConfigured = apiConfig !== null && authConfig !== null;
  const tokenStore = useMemo(() => createSecureTokenStore(), []);

  const [saved, setSaved] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [undoId, setUndoId] = useState<string | null>(null);
  const [preference, setPreference] = useState<ThemePreference>('system');
  const [learnProgress, setLearnProgress] = useState<MobilePathProgress>(
    () => createEmptyLearnState().progress,
  );
  const [learnNotebook, setLearnNotebook] = useState<MobileLearningNotebook>(
    () => createEmptyLearnState().notebook,
  );
  const [knownResources, setKnownResources] = useState<
    Record<string, MobileResource>
  >(() => initialKnownResources(apiConfig));

  const [authStatus, setAuthStatus] = useState<MobileAuthStatus>(
    authConfigured ? 'loading' : 'signed-out',
  );
  const [userId, setUserId] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [accountSavedIds, setAccountSavedIds] = useState<string[]>([]);
  const [savingIds, setSavingIds] = useState<string[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [interests, setInterests] = useState<InterestsV2 | null>(null);
  const [interestsStatus, setInterestsStatus] = useState<
    'idle' | 'loading' | 'ready' | 'unavailable'
  >('idle');

  const tokenRef = useRef<string | null>(null);
  const authBusyRef = useRef(false);
  const savingIdsRef = useRef<Set<string>>(new Set());
  const savedSetRef = useRef<Set<string>>(new Set());
  savedSetRef.current = new Set([...saved, ...accountSavedIds]);

  const clearAccountState = useCallback(() => {
    setAccountSavedIds([]);
    setSavingIds([]);
    savingIdsRef.current.clear();
    setSaveError(null);
    setInterests(null);
    setInterestsStatus('idle');
  }, []);

  const handleSessionExpired = useCallback(async () => {
    tokenRef.current = null;
    await tokenStore.clearToken();
    setUserId(null);
    setAuthStatus('signed-out');
    clearAccountState();
  }, [tokenStore, clearAccountState]);

  const rememberResources = useCallback((items: readonly MobileResource[]) => {
    const valid = items.filter(isMobileResource);
    if (!valid.length) return;
    setKnownResources((current) => {
      const next: Record<string, MobileResource> = { ...current };
      for (const item of valid) {
        next[item.id] = item;
      }
      const keys = Object.keys(next);
      if (keys.length <= MAX_REMEMBERED_RESOURCES) return next;
      const savedSet = savedSetRef.current;
      const trimmed: Record<string, MobileResource> = {};
      for (const key of keys) {
        const entry = next[key];
        if (savedSet.has(key) && entry) trimmed[key] = entry;
      }
      for (const key of keys.slice(-MAX_REMEMBERED_RESOURCES)) {
        if (Object.keys(trimmed).length >= MAX_REMEMBERED_RESOURCES) break;
        const entry = next[key];
        if (entry) trimmed[key] = entry;
      }
      return trimmed;
    });
  }, []);

  // Restore & live-verify any existing SecureStore session token on mount.
  useEffect(() => {
    if (!authConfigured || !apiConfig) return;
    const controller = new AbortController();
    void tokenStore.getToken().then(async (stored) => {
      if (controller.signal.aborted) return;
      if (!stored) {
        tokenRef.current = null;
        setUserId(null);
        setAuthStatus('signed-out');
        return;
      }
      const summary = await loadMobileAccountSummary(
        apiConfig,
        stored,
        controller.signal,
      );
      if (summary.status === 'aborted') return;
      if (summary.status === 'authenticated') {
        tokenRef.current = stored;
        setUserId(summary.userId);
        setAuthError(null);
        setAuthStatus('signed-in');
      } else if (summary.status === 'unauthenticated') {
        await handleSessionExpired();
      } else {
        tokenRef.current = null;
        setUserId(null);
        setAuthError('Account verification is unavailable right now.');
        setAuthStatus('unavailable');
      }
    });
    return () => controller.abort();
  }, [authConfigured, apiConfig, tokenStore, handleSessionExpired]);

  // Hydrate account Interests and first Library page IDs whenever signed in.
  const signedIn = authStatus === 'signed-in' && userId !== null;
  useEffect(() => {
    if (!signedIn || !apiConfig || !tokenRef.current) return;
    const token = tokenRef.current;
    const controller = new AbortController();
    setInterestsStatus('loading');

    void Promise.all([
      loadMobileInterests(apiConfig, token, controller.signal),
      loadMobileAccountLibrary(apiConfig, token, {}, controller.signal),
    ]).then(([interestsResult, libraryResult]) => {
      if (controller.signal.aborted) return;
      if (
        interestsResult.status === 'unauthenticated' ||
        libraryResult.status === 'unauthenticated'
      ) {
        void handleSessionExpired();
        return;
      }
      if (interestsResult.status === 'ready') {
        setInterests(interestsResult.interests);
        setInterestsStatus('ready');
      } else if (interestsResult.status !== 'aborted') {
        setInterestsStatus('unavailable');
      }
      if (libraryResult.status === 'ready') {
        setAccountSavedIds(libraryResult.items.map((item) => item.id));
        rememberResources(
          libraryResult.items
            .map((item) => item.resource)
            .filter(
              (entry): entry is NonNullable<typeof entry> => entry !== null,
            ),
        );
      }
    });

    return () => controller.abort();
  }, [signedIn, apiConfig, handleSessionExpired, rememberResources]);

  const signInWithGoogle = useCallback(async () => {
    if (!authConfigured || !apiConfig || !authConfig || authBusyRef.current) {
      return;
    }
    authBusyRef.current = true;
    setAuthStatus('loading');
    setAuthError(null);
    try {
      const { state, verifier, challenge } = await generatePkceMaterial();
      const startUrl = buildMobileAuthStartUrl(authConfig, state, challenge);
      const browser = await openMobileAuthSession(startUrl);
      if (browser.type === 'cancel') {
        setAuthStatus('signed-out');
        return;
      }
      if (browser.type !== 'success') {
        setAuthError('Sign-in could not be completed. Please try again.');
        setAuthStatus('signed-out');
        return;
      }
      const callback = parseMobileAuthCallbackUrl(browser.url, state);
      if (!callback.ok) {
        setAuthError('Sign-in verification failed. Please try again.');
        setAuthStatus('signed-out');
        return;
      }
      const exchanged = await exchangeMobileAuthCode(
        authConfig,
        callback.code,
        verifier,
      );
      if (exchanged.status !== 'ready') {
        setAuthError('Sign-in could not be verified. Please try again.');
        setAuthStatus('signed-out');
        return;
      }
      const verified = await loadMobileAccountSummary(
        apiConfig,
        exchanged.token,
      );
      if (verified.status !== 'authenticated') {
        setAuthError(
          'Account session could not be verified. Please try again.',
        );
        setAuthStatus('signed-out');
        return;
      }
      await tokenStore.setToken(exchanged.token);
      tokenRef.current = exchanged.token;
      setUserId(verified.userId);
      setAuthError(null);
      setAuthStatus('signed-in');
      AccessibilityInfo.announceForAccessibility('Signed in.');
    } catch {
      setAuthError('Sign-in could not be completed. Please try again.');
      setAuthStatus('signed-out');
    } finally {
      authBusyRef.current = false;
    }
  }, [authConfigured, apiConfig, authConfig, tokenStore]);

  const signOut = useCallback(async () => {
    if (authBusyRef.current) return;
    authBusyRef.current = true;
    const current = tokenRef.current;
    tokenRef.current = null;
    try {
      if (authConfig && current) {
        await revokeMobileSession(authConfig, current);
      }
    } finally {
      await tokenStore.clearToken();
      setUserId(null);
      setAuthError(null);
      setAuthStatus('signed-out');
      clearAccountState();
      authBusyRef.current = false;
      AccessibilityInfo.announceForAccessibility('Signed out.');
    }
  }, [authConfig, tokenStore, clearAccountState]);

  const loadLibraryPage = useCallback(
    async (
      cursor?: string,
      signal?: AbortSignal,
    ): Promise<MobileAccountLibraryResult> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await loadMobileAccountLibrary(
        apiConfig,
        tokenRef.current,
        cursor ? { cursor } : {},
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      } else if (result.status === 'ready') {
        rememberResources(
          result.items
            .map((item) => item.resource)
            .filter(
              (entry): entry is NonNullable<typeof entry> => entry !== null,
            ),
        );
        setAccountSavedIds((current) => [
          ...new Set([...current, ...result.items.map((item) => item.id)]),
        ]);
      }
      return result;
    },
    [apiConfig, handleSessionExpired, rememberResources],
  );

  const toggleAccountSave = useCallback(
    async (id: string, resource?: MobileResource): Promise<boolean> => {
      if (!apiConfig || !tokenRef.current || savingIdsRef.current.has(id)) {
        return false;
      }
      const currentlySaved = accountSavedIds.includes(id);
      const nextSaved = !currentlySaved;
      savingIdsRef.current.add(id);
      setSavingIds([...savingIdsRef.current]);
      setSaveError(null);
      try {
        const result = await setMobileAccountSaved(
          apiConfig,
          tokenRef.current,
          id,
          nextSaved,
        );
        if (result.status === 'unauthenticated') {
          await handleSessionExpired();
          return false;
        }
        if (result.status === 'ready') {
          if (resource && isMobileResource(resource)) {
            rememberResources([resource]);
          }
          setAccountSavedIds((current) =>
            result.saved
              ? [...new Set([...current, result.id])]
              : current.filter((value) => value !== result.id),
          );
          AccessibilityInfo.announceForAccessibility(
            result.saved
              ? 'Saved to your account Library.'
              : 'Removed from your account Library.',
          );
          return true;
        }
        setSaveError('Could not update your account Library right now.');
        return false;
      } finally {
        savingIdsRef.current.delete(id);
        setSavingIds([...savingIdsRef.current]);
      }
    },
    [apiConfig, accountSavedIds, handleSessionExpired, rememberResources],
  );

  const saveInterests = useCallback(
    async (
      update: InterestUpdateV2,
    ): Promise<'saved' | 'invalid' | 'unauthenticated' | 'unavailable'> => {
      if (!apiConfig || !tokenRef.current) return 'unauthenticated';
      const result = await saveMobileInterests(
        apiConfig,
        tokenRef.current,
        update,
      );
      if (result.status === 'unauthenticated') {
        await handleSessionExpired();
        return 'unauthenticated';
      }
      if (result.status === 'invalid') return 'invalid';
      if (result.status === 'ready') {
        setInterests(result.interests);
        setInterestsStatus('ready');
        return 'saved';
      }
      return 'unavailable';
    },
    [apiConfig, handleSessionExpired],
  );

  const resetInterests = useCallback(async (): Promise<
    'saved' | 'unauthenticated' | 'unavailable'
  > => {
    if (!apiConfig || !tokenRef.current) return 'unauthenticated';
    const result = await resetMobileInterests(apiConfig, tokenRef.current);
    if (result.status === 'unauthenticated') {
      await handleSessionExpired();
      return 'unauthenticated';
    }
    if (result.status === 'ready') {
      setInterests(result.interests);
      setInterestsStatus('ready');
      return 'saved';
    }
    return 'unavailable';
  }, [apiConfig, handleSessionExpired]);

  const loadFeedPage = useCallback(
    async (
      input: FeedRequest = {},
      signal?: AbortSignal,
    ): Promise<MobileFeedResult> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await loadMobileFeedPage(
        apiConfig,
        tokenRef.current,
        input,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      } else if (result.status === 'ready') {
        rememberResources(result.page.items.map((item) => item.resource));
      }
      return result;
    },
    [apiConfig, handleSessionExpired, rememberResources],
  );

  const setFeedDismissed = useCallback(
    async (id: string, dismissedValue: boolean): Promise<boolean> => {
      if (!apiConfig || !tokenRef.current) return false;
      const result = await setMobileFeedDismissed(
        apiConfig,
        tokenRef.current,
        id,
        dismissedValue,
      );
      if (result.status === 'unauthenticated') {
        await handleSessionExpired();
        return false;
      }
      return result.status === 'ready';
    },
    [apiConfig, handleSessionExpired],
  );

  const searchEvidence = useCallback(
    async (
      input: EvidenceInput,
      signal?: AbortSignal,
    ): Promise<MobileEvidenceResult> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await searchMobileEvidence(
        apiConfig,
        tokenRef.current,
        input,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      }
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const loadStudyNote = useCallback(
    async (
      id: string,
      signal?: AbortSignal,
    ): Promise<MobileStudyNoteResult> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await loadMobileStudyNote(
        apiConfig,
        tokenRef.current,
        id,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      }
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const saveStudyNote = useCallback(
    async (
      id: string,
      update: NoteUpdate,
      signal?: AbortSignal,
    ): Promise<MobileStudyNoteResult> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await saveMobileStudyNote(
        apiConfig,
        tokenRef.current,
        id,
        update,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      }
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const loadStudyQueue = useCallback(
    async (signal?: AbortSignal): Promise<MobileStudyQueueResult> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await loadMobileStudyQueue(
        apiConfig,
        tokenRef.current,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      }
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const saveStudyQueue = useCallback(
    async (
      update: QueueUpdate,
      signal?: AbortSignal,
    ): Promise<MobileStudyQueueResult> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await saveMobileStudyQueue(
        apiConfig,
        tokenRef.current,
        update,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      }
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const loadLearnPath = useCallback(
    async (
      pathId: string,
      signal?: AbortSignal,
    ): Promise<MobileLearnPathResult> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await loadMobileLearnPath(
        apiConfig,
        tokenRef.current,
        pathId,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      }
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const saveLearnPath = useCallback(
    async (
      pathId: string,
      update: LearnPathUpdate,
      signal?: AbortSignal,
    ): Promise<MobileLearnPathResult> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await saveMobileLearnPath(
        apiConfig,
        tokenRef.current,
        pathId,
        update,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      }
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const loadMemory = useCallback(
    async (
      signal?: AbortSignal,
    ): Promise<MobileMemoryResult<MemoryListSnapshot>> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await loadMobileMemory(
        apiConfig,
        tokenRef.current,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      }
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const updateMemorySettings = useCallback(
    async (
      update: MemorySettingsUpdate,
      signal?: AbortSignal,
    ): Promise<MobileMemoryResult<MemorySettingsSnapshot>> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await updateMobileMemorySettings(
        apiConfig,
        tokenRef.current,
        update,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      }
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const createMemoryItem = useCallback(
    async (
      input: MemoryCreateInput,
      signal?: AbortSignal,
    ): Promise<MobileMemoryResult<MemoryItem>> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await createMobileMemoryItem(
        apiConfig,
        tokenRef.current,
        input,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      }
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const patchMemoryItem = useCallback(
    async (
      id: string,
      input: MemoryPatchInput,
      signal?: AbortSignal,
    ): Promise<MobileMemoryResult<MemoryItem>> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await patchMobileMemoryItem(
        apiConfig,
        tokenRef.current,
        id,
        input,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      }
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const deleteMemoryItem = useCallback(
    async (
      id: string,
      input: MemoryDeleteInput,
      signal?: AbortSignal,
    ): Promise<MobileMemoryResult<MemoryDeleteResult>> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await deleteMobileMemoryItem(
        apiConfig,
        tokenRef.current,
        id,
        input,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      }
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const exportAccountData = useCallback(
    async (
      signal?: AbortSignal,
    ): Promise<MobilePrivacyResult<AccountExportArchive>> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await exportMobileAccountData(
        apiConfig,
        tokenRef.current,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      }
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const deleteAccountData = useCallback(
    async (
      confirm: string,
      signal?: AbortSignal,
    ): Promise<MobilePrivacyResult<AccountPurgeResult>> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const currentToken = tokenRef.current;
      const result = await deleteMobileAccountData(
        apiConfig,
        currentToken,
        confirm,
        signal,
      );
      if (result.status === 'unauthenticated') {
        void handleSessionExpired();
      } else if (result.status === 'ready') {
        if (authConfig) {
          await revokeMobileSession(authConfig, currentToken).catch(() => {});
        }
        await handleSessionExpired();
      }
      return result;
    },
    [apiConfig, authConfig, handleSessionExpired],
  );

  const loadShelves = useCallback(
    async (
      signal?: AbortSignal,
    ): Promise<MobileShelvesResult<ShelfListSnapshot>> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await loadMobileShelves(
        apiConfig,
        tokenRef.current,
        signal,
      );
      if (result.status === 'unauthenticated') void handleSessionExpired();
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const createShelf = useCallback(
    async (
      input: ShelfCreateInput,
      signal?: AbortSignal,
    ): Promise<MobileShelvesResult<ShelfSummary>> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await createMobileShelf(
        apiConfig,
        tokenRef.current,
        input,
        signal,
      );
      if (result.status === 'unauthenticated') void handleSessionExpired();
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const renameShelf = useCallback(
    async (
      id: string,
      input: ShelfRenameInput,
      signal?: AbortSignal,
    ): Promise<MobileShelvesResult<ShelfSummary>> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await renameMobileShelf(
        apiConfig,
        tokenRef.current,
        id,
        input,
        signal,
      );
      if (result.status === 'unauthenticated') void handleSessionExpired();
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const deleteShelf = useCallback(
    async (
      id: string,
      input: ShelfDeleteInput,
      signal?: AbortSignal,
    ): Promise<MobileShelvesResult<ShelfDeleteResult>> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await deleteMobileShelf(
        apiConfig,
        tokenRef.current,
        id,
        input,
        signal,
      );
      if (result.status === 'unauthenticated') void handleSessionExpired();
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const addShelfItem = useCallback(
    async (
      id: string,
      input: ShelfItemAddInput,
      signal?: AbortSignal,
    ): Promise<MobileShelvesResult<ShelfSummary>> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await addMobileShelfItem(
        apiConfig,
        tokenRef.current,
        id,
        input,
        signal,
      );
      if (result.status === 'unauthenticated') void handleSessionExpired();
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const removeShelfItem = useCallback(
    async (
      id: string,
      contentId: string,
      input: ShelfItemRemoveInput,
      signal?: AbortSignal,
    ): Promise<MobileShelvesResult<ShelfSummary>> => {
      if (!apiConfig || !tokenRef.current) return { status: 'unauthenticated' };
      const result = await removeMobileShelfItem(
        apiConfig,
        tokenRef.current,
        id,
        contentId,
        input,
        signal,
      );
      if (result.status === 'unauthenticated') void handleSessionExpired();
      return result;
    },
    [apiConfig, handleSessionExpired],
  );

  const toggleSave = useCallback((id: string, resource?: MobileResource) => {
    if (resource && isMobileResource(resource)) {
      setKnownResources((current) => ({ ...current, [resource.id]: resource }));
    }
    setSaved((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );
  }, []);

  const dismiss = useCallback((id: string) => {
    setDismissed((current) => [...new Set([...current, id])]);
    setUndoId(id);
  }, []);

  const undoDismiss = useCallback(() => {
    setDismissed((current) => current.filter((id) => id !== undoId));
    setUndoId(null);
  }, [undoId]);

  const getKnownResource = useCallback(
    (id: string) => {
      if (knownResources[id]) return knownResources[id];
      if (!apiConfig) {
        return previewResources.find((item) => item.id === id);
      }
      return undefined;
    },
    [apiConfig, knownResources],
  );

  const auth = useMemo<MobileAuthSession>(
    () => ({
      configured: authConfigured,
      status: authStatus,
      userId,
      error: authError,
      signInWithGoogle,
      signOut,
    }),
    [authConfigured, authStatus, userId, authError, signInWithGoogle, signOut],
  );

  const account = useMemo<MobileAccountSession>(
    () => ({
      signedIn,
      savedIds: accountSavedIds,
      savingIds,
      saveError,
      interests,
      interestsStatus,
      loadLibraryPage,
      toggleAccountSave,
      saveInterests,
      resetInterests,
      loadFeedPage,
      setFeedDismissed,
      searchEvidence,
      loadStudyNote,
      saveStudyNote,
      loadStudyQueue,
      saveStudyQueue,
      loadLearnPath,
      saveLearnPath,
      loadMemory,
      updateMemorySettings,
      createMemoryItem,
      patchMemoryItem,
      deleteMemoryItem,
      exportAccountData,
      deleteAccountData,
      loadShelves,
      createShelf,
      renameShelf,
      deleteShelf,
      addShelfItem,
      removeShelfItem,
    }),
    [
      signedIn,
      accountSavedIds,
      savingIds,
      saveError,
      interests,
      interestsStatus,
      loadLibraryPage,
      toggleAccountSave,
      saveInterests,
      resetInterests,
      loadFeedPage,
      setFeedDismissed,
      searchEvidence,
      loadStudyNote,
      saveStudyNote,
      loadStudyQueue,
      saveStudyQueue,
      loadLearnPath,
      saveLearnPath,
      loadMemory,
      updateMemorySettings,
      createMemoryItem,
      patchMemoryItem,
      deleteMemoryItem,
      exportAccountData,
      deleteAccountData,
      loadShelves,
      createShelf,
      renameShelf,
      deleteShelf,
      addShelfItem,
      removeShelfItem,
    ],
  );

  const setActiveLesson = useCallback((id: string) => {
    setLearnProgress((current) =>
      current.steps[id] ? { ...current, current: id } : current,
    );
  }, []);

  const updateLearnStep = useCallback(
    (id: string, patch: Partial<MobileStepProgress>) => {
      setLearnProgress((current) => updateMobileStep(current, id, patch));
    },
    [],
  );

  const editLearnReflection = useCallback(
    (id: string, patch: Partial<MobileLessonReflection>) => {
      setLearnNotebook((current) => editMobileReflection(current, id, patch));
    },
    [],
  );

  const replaceLearnState = useCallback(
    (progress: MobilePathProgress, notebook: MobileLearningNotebook) => {
      setLearnProgress(progress);
      setLearnNotebook(notebook);
    },
    [],
  );

  const resetLearnProgress = useCallback(() => {
    setLearnProgress(createEmptyProgress());
  }, []);

  const clearLearnNotebook = useCallback(() => {
    setLearnNotebook(createEmptyNotebook());
  }, []);

  const learn = useMemo<MobileLearnSession>(
    () => ({
      progress: learnProgress,
      notebook: learnNotebook,
      setActiveLesson,
      updateStep: updateLearnStep,
      editReflection: editLearnReflection,
      replaceState: replaceLearnState,
      resetProgress: resetLearnProgress,
      clearNotebook: clearLearnNotebook,
    }),
    [
      learnProgress,
      learnNotebook,
      setActiveLesson,
      updateLearnStep,
      editLearnReflection,
      replaceLearnState,
      resetLearnProgress,
      clearLearnNotebook,
    ],
  );

  return (
    <SessionContext
      value={{
        apiConfig,
        authConfig,
        auth,
        account,
        learn,
        saved,
        dismissed,
        undoId,
        preference,
        setPreference,
        toggleSave,
        dismiss,
        undoDismiss,
        rememberResources,
        getKnownResource,
      }}
    >
      {children}
    </SessionContext>
  );
}

export function useDiscoverySession() {
  const session = use(SessionContext);
  if (!session) throw new Error('DiscoverySession provider is required');
  return session;
}
