'use client';
import { useEffect, useRef, useState } from 'react';
import {
  FEEDBACK_PILOT_ID,
  MAX_ATTEMPT_LENGTH,
  MAX_CORRECTION_LENGTH,
  appendLearningAttempt,
  applyLearnerCorrection,
  evaluateExplanationAttempt,
  feedbackPilotLesson,
  proposeMemoryFromEvidence,
  type AssistanceLevel,
  type InquiryConfidence,
  type InquiryTaskId,
  type LearningEvidenceAttempt,
} from '@polymatik/domain-types/learning-evidence';
import { AccountLearnError, accountLearnPath } from '../src/account-learn';
import {
  AccountMemoryError,
  createAccountMemoryItem,
} from '../src/account-memory';
import {
  emptyInquiryState,
  fromInquiryAccountRecord,
  inquirySnapshot,
  inquiryStorageKey,
  readInquiryState,
  saveInquiryState,
  toInquiryAccountRecord,
  type InquirySessionState,
} from '../src/learning-inquiry';
import { useManagedClient, type AuthClient } from './use-managed-client';
import SuggestedNext from './suggested-next';

const CONFIDENCE_OPTIONS: readonly {
  value: InquiryConfidence;
  label: string;
}[] = [
  { value: 'unset', label: 'Not selected' },
  { value: 'uncertain', label: 'Still uncertain' },
  { value: 'developing', label: 'Taking shape' },
  { value: 'confident', label: 'Can explain clearly' },
];

const TASK_TABS: readonly { id: InquiryTaskId; label: string }[] = [
  { id: 'oscillation-explanation', label: '1. Explain mechanism' },
  { id: 'delayed-thermostat', label: '2a. Delayed thermostat' },
  { id: 'queue-transfer', label: '2b. Queue transfer' },
];

export default function LearningInquiry() {
  const [state, setState] = useState<InquirySessionState>(emptyInquiryState);
  const [draft, setDraft] = useState('');
  const [confidence, setConfidence] = useState<InquiryConfidence>('unset');
  const [hintsOpen, setHintsOpen] = useState(false);
  const [assistance, setAssistance] = useState<AssistanceLevel>('independent');
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState(
    'Attempts stay in this tab until you save to this browser or your signed-in account.',
  );

  // Learner correction / disagreement state for the latest attempt
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [disagreed, setDisagreed] = useState(true);
  const [correctionNote, setCorrectionNote] = useState('');

  // Opt-in browser storage
  const [ready, setReady] = useState(false);
  const [remember, setRemember] = useState(false);
  const [storageDirty, setStorageDirty] = useState(false);
  const [storageConflict, setStorageConflict] = useState(false);
  const rawRef = useRef<string | null>(null);

  // Optional memory proposal editor & explicit account tools drawer
  const [memoryDraft, setMemoryDraft] = useState('');
  const [memoryEdited, setMemoryEdited] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountOpenedOnce, setAccountOpenedOnce] = useState(false);

  const task = feedbackPilotLesson.tasks[state.activeTask];
  const latest = state.attempts.at(-1) ?? null;
  const proposal = proposeMemoryFromEvidence(state.attempts);

  useEffect(() => {
    if (proposal && !memoryEdited) {
      setMemoryDraft(proposal.value);
    }
  }, [proposal?.value, memoryEdited]);

  function loadBrowser() {
    try {
      const stored = readInquiryState(window.localStorage);
      rawRef.current = stored.raw;
      if (stored.status !== 'ready') {
        setStorageConflict(true);
        setStatusNotice(
          'Stored browser inquiry could not be read. Current session work is retained.',
        );
        return;
      }
      if (stored.value) {
        setState(stored.value);
        setRemember(true);
        setStorageDirty(false);
        setStorageConflict(false);
        setStatusNotice('Resumed inquiry session from this browser.');
      }
    } catch {
      setStatusNotice(
        'Browser storage is unavailable. You can still complete the inquiry here.',
      );
    }
  }

  useEffect(() => {
    loadBrowser();
    setReady(true);
  }, []);

  function persistBrowser(nextState: InquirySessionState) {
    const result = saveInquiryState(
      window.localStorage,
      nextState,
      rawRef.current,
    );
    if (result === 'saved') {
      rawRef.current = inquirySnapshot(nextState);
      setRemember(true);
      setStorageDirty(false);
      setStorageConflict(false);
      setStatusNotice('Inquiry session saved in this browser.');
    } else {
      setStorageConflict(result === 'conflict');
      setStatusNotice(
        result === 'conflict'
          ? 'Another tab changed stored inquiry notes. Current work is retained.'
          : 'Could not save inquiry to this browser. Current work is retained.',
      );
    }
  }

  useEffect(() => {
    if (!remember || !storageDirty || storageConflict) return;
    const timer = setTimeout(() => persistBrowser(state), 400);
    return () => clearTimeout(timer);
  }, [state, remember, storageDirty, storageConflict]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === inquiryStorageKey || event.key === null) {
        setStorageConflict(true);
        setStatusNotice(
          'Stored browser inquiry changed in another tab. Current work is retained.',
        );
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function updateState(
    updater: (current: InquirySessionState) => InquirySessionState,
  ) {
    setState(updater);
    setStorageDirty(true);
  }

  function selectTask(nextTask: InquiryTaskId) {
    updateState((current) => ({ ...current, activeTask: nextTask }));
    setDraft('');
    setHintsOpen(false);
    setAssistance('independent');
    setError('');
    setCorrectionOpen(false);
  }

  function openHints() {
    setHintsOpen(true);
    setAssistance('hinted');
  }

  function startFreshIndependentRetry() {
    setDraft('');
    setHintsOpen(false);
    setAssistance('independent');
    setError('');
    setCorrectionOpen(false);
    setStatusNotice(
      'Started a fresh independent attempt with hints closed. Earlier attempts remain preserved below.',
    );
  }

  function submitAttempt() {
    setError('');
    try {
      const evaluated = evaluateExplanationAttempt({
        taskId: state.activeTask,
        attempt: draft,
        assistance,
        confidence,
      });
      updateState((current) => ({
        ...current,
        attempts: appendLearningAttempt(current.attempts, evaluated),
        memoryDecision:
          current.memoryDecision === 'declined' ? 'declined' : 'pending',
      }));
      setMemoryEdited(false);
      setCorrectionOpen(false);
      setCorrectionNote('');
      setStatusNotice(
        `Attempt ${state.attempts.length + 1} recorded (${evaluated.assistance === 'independent' ? 'independent' : 'assisted'}).`,
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Write a brief explanation before checking.',
      );
    }
  }

  function saveCorrection() {
    if (!latest) return;
    setError('');
    try {
      const updatedAttempt = applyLearnerCorrection(latest, {
        disagreed,
        note: correctionNote,
      });
      updateState((current) => ({
        ...current,
        attempts: [
          ...current.attempts.slice(0, -1),
          updatedAttempt,
        ] as LearningEvidenceAttempt[],
      }));
      setCorrectionOpen(false);
      setCorrectionNote('');
      setStatusNotice(
        'Correction saved. Your original attempt remains preserved verbatim.',
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Add a short note explaining your correction.',
      );
    }
  }

  function followSuggestion() {
    if (!latest) return;
    if (latest.next_action === 'delayed-thermostat-exercise') {
      selectTask('delayed-thermostat');
    } else if (latest.next_action === 'queue-transfer-exercise') {
      selectTask('queue-transfer');
    } else {
      startFreshIndependentRetry();
    }
  }

  const suggestedTaskId: InquiryTaskId | null =
    latest?.next_action === 'delayed-thermostat-exercise'
      ? 'delayed-thermostat'
      : latest?.next_action === 'queue-transfer-exercise'
        ? 'queue-transfer'
        : null;

  return (
    <section
      id="inquiry-studio"
      className="inquiry-studio"
      aria-labelledby="inquiry-studio-title"
    >
      <header className="inquiry-header">
        <div>
          <p className="eyebrow">
            INQUIRY STUDIO · EXPLANATION &amp; APPLICATION
          </p>
          <h2 id="inquiry-studio-title">{feedbackPilotLesson.question}</h2>
          <p className="inquiry-intro">{feedbackPilotLesson.introduction}</p>
        </div>
        <div className="inquiry-meta-pill">
          <span>Rubric {feedbackPilotLesson.rubricVersion}</span>
          <span>Self-reported confidence stays separate</span>
        </div>
      </header>

      <div className="inquiry-prior">
        <label htmlFor="inquiry-prior-knowledge">
          <strong>Connect to prior knowledge (optional):</strong>{' '}
          {feedbackPilotLesson.priorKnowledgePrompt}
        </label>
        <input
          id="inquiry-prior-knowledge"
          type="text"
          maxLength={1000}
          value={state.priorKnowledge}
          placeholder="For example: a thermostat turns the heater off once the room warms up…"
          onChange={(e) => {
            const value = e.target.value;
            updateState((current) => ({ ...current, priorKnowledge: value }));
          }}
        />
      </div>

      <div
        className="inquiry-tabs"
        role="tablist"
        aria-label="Inquiry exercises"
      >
        {TASK_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={state.activeTask === tab.id}
            className={
              state.activeTask === tab.id ? 'inquiry-tab-active' : 'inquiry-tab'
            }
            onClick={() => selectTask(tab.id)}
          >
            <span>{tab.label}</span>
            {suggestedTaskId === tab.id && (
              <span className="inquiry-suggested-tag">Suggested next</span>
            )}
          </button>
        ))}
      </div>

      <div className="inquiry-workspace">
        <div className="inquiry-task-header">
          <div>
            <p className="eyebrow">
              {task.stage === 'explain' ? 'EXPLAIN' : 'APPLY & TRANSFER'}
            </p>
            <h3>{task.title}</h3>
          </div>
          <span
            className={
              assistance === 'independent'
                ? 'inquiry-assist-badge independent'
                : 'inquiry-assist-badge hinted'
            }
          >
            {assistance === 'independent'
              ? 'Independent (no hints opened)'
              : 'Assisted (hints opened)'}
          </span>
        </div>

        <p className="inquiry-prompt">{task.prompt}</p>

        <div className="inquiry-hints-row">
          {!hintsOpen ? (
            <button type="button" className="detail-save" onClick={openHints}>
              Show hints (records attempt as assisted)
            </button>
          ) : (
            <button
              type="button"
              className="detail-save"
              onClick={() => setHintsOpen(false)}
            >
              Hide hints
            </button>
          )}
          {state.attempts.length > 0 && (
            <button
              type="button"
              className="detail-save"
              onClick={startFreshIndependentRetry}
            >
              Start fresh independent retry
            </button>
          )}
        </div>

        {hintsOpen && (
          <aside className="inquiry-hints-box" aria-label="Exercise hints">
            <p className="eyebrow">HINTS OPENED · RECORDED AS ASSISTED</p>
            <ul>
              {task.hints.map((hint) => (
                <li key={hint}>{hint}</li>
              ))}
            </ul>
          </aside>
        )}

        <label htmlFor="inquiry-attempt" className="inquiry-field-label">
          Your explanation
        </label>
        <textarea
          id="inquiry-attempt"
          rows={5}
          maxLength={MAX_ATTEMPT_LENGTH}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Write your own reasoning here…"
        />

        <fieldset className="inquiry-confidence">
          <legend>Self-reported confidence (separate from rubric)</legend>
          <div className="inquiry-confidence-row">
            {CONFIDENCE_OPTIONS.map((option) => (
              <label key={option.value}>
                <input
                  type="radio"
                  name="inquiry-confidence"
                  value={option.value}
                  checked={confidence === option.value}
                  onChange={() => setConfidence(option.value)}
                />{' '}
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>

        {error && (
          <p role="alert" className="inquiry-error">
            {error}
          </p>
        )}

        <div className="video-note-actions">
          <button
            type="button"
            className="detail-primary"
            onClick={submitAttempt}
          >
            Check attempt
          </button>
        </div>
      </div>

      {latest && (
        <div
          className="inquiry-feedback"
          aria-live="polite"
          aria-label="Latest rubric feedback"
        >
          <div className="inquiry-feedback-head">
            <div>
              <p className="eyebrow">
                CRITERION FEEDBACK · ATTEMPT {state.attempts.length}
              </p>
              <h3>{latest.summary}</h3>
            </div>
            <span
              className={
                latest.assistance === 'independent'
                  ? 'inquiry-assist-badge independent'
                  : 'inquiry-assist-badge hinted'
              }
            >
              {latest.assistance === 'independent' ? 'Independent' : 'Assisted'}
            </span>
          </div>

          <ul className="inquiry-criteria-list">
            {latest.criteria.map((criterion) => (
              <li
                key={criterion.id}
                className={`criterion-${criterion.status}`}
              >
                <div className="inquiry-criterion-top">
                  <strong>{criterion.label}</strong>
                  <span className={`criterion-pill ${criterion.status}`}>
                    {criterion.status === 'met'
                      ? 'Met'
                      : criterion.status === 'partial'
                        ? 'Partial'
                        : 'Missing'}
                  </span>
                </div>
                <p>{criterion.feedback}</p>
              </li>
            ))}
          </ul>

          <div className="inquiry-next-box">
            <p className="eyebrow">WHY THIS FOLLOW-UP WAS SELECTED</p>
            <p>{latest.next_reason}</p>
            <div className="video-note-actions">
              {latest.next_action === 'delayed-thermostat-exercise' && (
                <button
                  type="button"
                  className="detail-primary"
                  onClick={followSuggestion}
                >
                  Open delayed thermostat exercise →
                </button>
              )}
              {latest.next_action === 'queue-transfer-exercise' && (
                <button
                  type="button"
                  className="detail-primary"
                  onClick={followSuggestion}
                >
                  Open queue transfer exercise →
                </button>
              )}
              {latest.next_action === 'revisit-feedback-loop' && (
                <button
                  type="button"
                  className="detail-save"
                  onClick={followSuggestion}
                >
                  Try again with hints closed
                </button>
              )}
              <button
                type="button"
                className="detail-save"
                aria-expanded={correctionOpen}
                onClick={() => setCorrectionOpen((open) => !open)}
              >
                {correctionOpen
                  ? 'Cancel correction'
                  : 'Disagree or add a correction'}
              </button>
            </div>
          </div>

          {correctionOpen && (
            <div className="inquiry-correction-form">
              <label>
                <input
                  type="checkbox"
                  checked={disagreed}
                  onChange={(e) => setDisagreed(e.target.checked)}
                />{' '}
                I disagree with one or more rubric ratings on this attempt
              </label>
              <label htmlFor="inquiry-correction-note">
                Your correction or reasoning (original attempt stays intact)
              </label>
              <textarea
                id="inquiry-correction-note"
                rows={3}
                maxLength={MAX_CORRECTION_LENGTH}
                value={correctionNote}
                onChange={(e) => setCorrectionNote(e.target.value)}
                placeholder="Explain what the rubric missed or how you want to annotate this attempt…"
              />
              <button
                type="button"
                className="detail-primary"
                onClick={saveCorrection}
              >
                Save correction
              </button>
            </div>
          )}

          {latest.correction && (
            <div className="inquiry-correction-saved">
              <strong>
                {latest.correction.disagreed
                  ? 'Learner disagreement recorded:'
                  : 'Learner note recorded:'}
              </strong>{' '}
              {latest.correction.note}
            </div>
          )}
        </div>
      )}

      {proposal && (
        <div className="inquiry-memory-box" aria-label="Memory update review">
          <p className="eyebrow">OPTIONAL MEMORY UPDATE</p>
          <h3>Review what would be remembered</h3>
          <p className="inquiry-memory-rationale">{proposal.rationale}</p>
          {state.memoryDecision === 'declined' ? (
            <p role="status">
              Memory update declined. Session follow-ups and your inquiry
              workspace remain fully usable.{' '}
              <button
                type="button"
                className="detail-save"
                onClick={() =>
                  updateState((c) => ({ ...c, memoryDecision: 'pending' }))
                }
              >
                Review again
              </button>
            </p>
          ) : state.memoryDecision === 'saved' ? (
            <p role="status">
              Saved to your account Memory. You can edit, pause, or delete it
              anytime in <a href="/profile">Profile → Memory</a>.
            </p>
          ) : (
            <>
              <label htmlFor="inquiry-memory-value">
                Proposed memory ({proposal.kind})
              </label>
              <textarea
                id="inquiry-memory-value"
                rows={2}
                maxLength={240}
                value={memoryDraft}
                onChange={(e) => {
                  setMemoryDraft(e.target.value);
                  setMemoryEdited(true);
                }}
              />
              <div className="video-note-actions">
                <button
                  type="button"
                  className="detail-save"
                  onClick={() => {
                    updateState((c) => ({ ...c, memoryDecision: 'declined' }));
                    setStatusNotice(
                      'Memory update declined. Session follow-ups stay available.',
                    );
                  }}
                >
                  Decline memory update
                </button>
                <button
                  type="button"
                  className="detail-save"
                  aria-expanded={accountOpen}
                  onClick={() => {
                    setAccountOpenedOnce(true);
                    setAccountOpen(true);
                  }}
                >
                  Save to account Memory / sync…
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {state.attempts.length > 0 && (
        <details className="inquiry-history" open>
          <summary>
            Preserved attempt history ({state.attempts.length}{' '}
            {state.attempts.length === 1 ? 'attempt' : 'attempts'})
          </summary>
          <ol className="inquiry-history-list">
            {state.attempts.map((entry, idx) => (
              <li key={entry.id}>
                <div className="inquiry-history-meta">
                  <strong>
                    Attempt {idx + 1} · {entry.task_id}
                  </strong>
                  <span>
                    {entry.assistance === 'independent'
                      ? 'Independent'
                      : 'Assisted'}{' '}
                    · Confidence: {entry.confidence}
                  </span>
                </div>
                <p className="inquiry-history-text">{entry.attempt}</p>
                {entry.correction && (
                  <p className="inquiry-history-correction">
                    <em>
                      {entry.correction.disagreed ? 'Disagreement: ' : 'Note: '}
                    </em>
                    {entry.correction.note}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}

      <div className="inquiry-storage-band">
        <div className="video-note-actions">
          <button
            type="button"
            className="detail-save"
            disabled={!ready || storageConflict}
            onClick={() => persistBrowser(state)}
          >
            {remember ? 'Save inquiry now' : 'Keep inquiry in this browser'}
          </button>
          <button
            type="button"
            className="detail-save"
            aria-expanded={accountOpen}
            onClick={() => {
              setAccountOpenedOnce(true);
              setAccountOpen((v) => !v);
            }}
          >
            {accountOpen
              ? 'Hide account inquiry sync'
              : 'Open account inquiry sync'}
          </button>
          {(remember || state.attempts.length > 0) && (
            <button
              type="button"
              className="detail-save"
              disabled={!ready}
              onClick={() => {
                if (
                  !window.confirm(
                    'Reset this inquiry session in this browser? Account records stay unchanged.',
                  )
                )
                  return;
                const stored = readInquiryState(window.localStorage);
                saveInquiryState(window.localStorage, null, stored.raw);
                rawRef.current = null;
                setState(emptyInquiryState());
                setDraft('');
                setHintsOpen(false);
                setAssistance('independent');
                setRemember(false);
                setStorageDirty(false);
                setStorageConflict(false);
                setStatusNotice('Browser inquiry session reset.');
              }}
            >
              Reset browser inquiry
            </button>
          )}
        </div>
        <p role="status" className="learning-caption">
          {statusNotice}
        </p>
        <div hidden={!accountOpen}>
          {accountOpenedOnce && (
            <ManagedInquirySync
              state={state}
              memoryProposal={
                proposal && state.memoryDecision === 'pending'
                  ? {
                      kind: proposal.kind,
                      value: memoryDraft.trim() || proposal.value,
                      source_ref: proposal.source_ref,
                    }
                  : null
              }
              onMemorySaved={() =>
                updateState((c) => ({ ...c, memoryDecision: 'saved' }))
              }
              onApply={(next) => {
                setState(next);
                setStorageDirty(true);
                setStatusNotice('Loaded inquiry session from your account.');
              }}
              onAccountSwitch={() => {
                setState(emptyInquiryState());
                setDraft('');
                setHintsOpen(false);
                setAssistance('independent');
                setCorrectionOpen(false);
                setMemoryEdited(false);
                setAccountOpen(false);
                setStatusNotice(
                  'Account changed. Cleared previous account inquiry view.',
                );
              }}
            />
          )}
        </div>
      </div>
    </section>
  );
}

function ManagedInquirySync(props: {
  state: InquirySessionState;
  memoryProposal: {
    kind: 'goal' | 'semantic';
    value: string;
    source_ref: string;
  } | null;
  onMemorySaved: () => void;
  onApply: (state: InquirySessionState) => void;
  onAccountSwitch: () => void;
}) {
  const { client, loadFailed } = useManagedClient();
  if (loadFailed) {
    return (
      <p role="alert">
        Account tools could not load. Your browser inquiry work is unchanged.
      </p>
    );
  }
  return client ? (
    <SessionInquirySync {...props} client={client} />
  ) : (
    <p role="status">Checking account…</p>
  );
}

function SessionInquirySync({
  client,
  onAccountSwitch,
  ...props
}: {
  client: AuthClient;
  state: InquirySessionState;
  memoryProposal: {
    kind: 'goal' | 'semantic';
    value: string;
    source_ref: string;
  } | null;
  onMemorySaved: () => void;
  onApply: (state: InquirySessionState) => void;
  onAccountSwitch: () => void;
}) {
  const { data, isPending, error } = client.useSession();
  const seenAccount = useRef<string | null>(null);
  const currentId = data?.user?.id ?? null;
  useEffect(() => {
    if (seenAccount.current && seenAccount.current !== currentId) {
      onAccountSwitch();
    }
    if (currentId) seenAccount.current = currentId;
    else if (!isPending) seenAccount.current = null;
  }, [currentId, isPending]);
  if (isPending && !data?.user) return <p role="status">Checking account…</p>;
  if (!data?.user) {
    return (
      <p>
        <a href="/sign-in">Sign in</a> to sync inquiry attempts across devices
        or save approved Memory updates. Everything above works without sign-in.
      </p>
    );
  }
  return (
    <AccountInquirySyncPanel
      key={data.user.id}
      {...props}
      accountId={data.user.id}
      sessionReady={!isPending && !error}
    />
  );
}

function AccountInquirySyncPanel({
  state,
  memoryProposal,
  onMemorySaved,
  onApply,
  accountId,
  sessionReady,
}: {
  state: InquirySessionState;
  memoryProposal: {
    kind: 'goal' | 'semantic';
    value: string;
    source_ref: string;
  } | null;
  onMemorySaved: () => void;
  onApply: (state: InquirySessionState) => void;
  accountId: string;
  sessionReady: boolean;
}) {
  const [revision, setRevision] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState(
    'Account inquiry sync runs only when you choose an action below.',
  );
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  function nextSignal() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    return controller.signal;
  }

  async function handleLoad() {
    if (busy || !sessionReady) return;
    const signal = nextSignal();
    setBusy(true);
    setConflict(false);
    setMessage('Loading inquiry from account…');
    try {
      const snapshot = await accountLearnPath(FEEDBACK_PILOT_ID, undefined, {
        accountId,
        signal,
      });
      if (signal.aborted) return;
      setRevision(snapshot.revision);
      if (snapshot.record) {
        onApply(fromInquiryAccountRecord(snapshot.record));
        setMessage('Account inquiry loaded.');
      } else {
        setMessage(
          'No saved account inquiry yet. Save your current work below.',
        );
      }
    } catch (failure) {
      if (!signal.aborted) {
        setMessage(
          failure instanceof AccountLearnError &&
            ['UNAUTHORIZED', 'ACCOUNT_CHANGED'].includes(failure.code)
            ? 'Your account session changed. Reload Profile before syncing.'
            : 'Could not load account inquiry. Local work is unchanged.',
        );
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleSave() {
    if (busy || !sessionReady || conflict) return;
    const signal = nextSignal();
    setBusy(true);
    setMessage('Saving inquiry to account…');
    try {
      const snapshot = await accountLearnPath(
        FEEDBACK_PILOT_ID,
        {
          expected_revision: revision,
          record: toInquiryAccountRecord(state),
        },
        { accountId, signal },
      );
      if (signal.aborted) return;
      setRevision(snapshot.revision);
      setMessage('Inquiry attempts saved privately to your account.');
    } catch (failure) {
      if (!signal.aborted) {
        if (
          failure instanceof AccountLearnError &&
          failure.code === 'LEARN_CONFLICT'
        ) {
          setConflict(true);
          setMessage(
            'Another device updated this inquiry. Your local work is preserved—reload the account copy before saving again.',
          );
        } else {
          setMessage(
            'Could not save inquiry to account. Local work is unchanged.',
          );
        }
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function handleSaveMemory() {
    if (busy || !sessionReady || !memoryProposal) return;
    const signal = nextSignal();
    setBusy(true);
    setMessage('Saving approved memory item…');
    try {
      await createAccountMemoryItem(
        {
          kind: memoryProposal.kind,
          value: memoryProposal.value.trim().slice(0, 240),
          origin: 'inferred',
          confidence: 0.85,
          source_ref: memoryProposal.source_ref,
          consent_scope: 'agent_context',
        },
        { accountId, signal },
      );
      if (signal.aborted) return;
      onMemorySaved();
      setMessage('Approved memory saved to your account.');
    } catch (failure) {
      if (!signal.aborted) {
        setMessage(
          failure instanceof AccountMemoryError &&
            failure.code === 'MEMORY_LIMIT'
            ? 'Memory limit reached (100 items). Remove an item in Profile → Memory first.'
            : 'Could not save memory item right now. Your inquiry work is unchanged.',
        );
      }
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  return (
    <div className="inquiry-account-panel" aria-busy={busy}>
      <div className="video-note-actions">
        <button
          type="button"
          className="detail-save"
          disabled={busy || !sessionReady}
          onClick={() => void handleLoad()}
        >
          {conflict ? 'Reload account inquiry' : 'Load inquiry from account'}
        </button>
        <button
          type="button"
          className="detail-primary"
          disabled={busy || !sessionReady || conflict}
          onClick={() => void handleSave()}
        >
          Save inquiry to account
        </button>
        {memoryProposal && (
          <button
            type="button"
            className="detail-save"
            disabled={busy || !sessionReady}
            onClick={() => void handleSaveMemory()}
          >
            Approve &amp; save to Memory
          </button>
        )}
      </div>
      <p role="status" className="learning-caption">
        {message}
      </p>
      <SuggestedNext
        accountId={accountId}
        evidenceAttempts={state.attempts}
        sectionLabel="NEXT EXPLORATION"
      />
    </div>
  );
}
