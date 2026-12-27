'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MemoryListSnapshot } from '@polymatik/domain-types/memory';
import type { LearningEvidenceAttempt } from '@polymatik/domain-types/learning-evidence';
import {
  selectNextRecommendation,
  type RecommendationCandidate,
  type RecommendationFeedback,
  type RecommendationSignal,
} from '@polymatik/domain-types/next-recommendation';
import { loadSuggestedNextContext } from '../src/suggested-next';

export default function SuggestedNext({
  accountId,
  evidenceAttempts = [],
  sectionLabel = '03 / SUGGESTED NEXT',
}: {
  accountId: string;
  evidenceAttempts?: readonly LearningEvidenceAttempt[];
  sectionLabel?: string;
}) {
  // Keyed on accountId so switching accounts immediately discards prior memory/suggestions.
  return (
    <SuggestedNextForAccount
      key={accountId}
      accountId={accountId}
      evidenceAttempts={evidenceAttempts}
      sectionLabel={sectionLabel}
    />
  );
}

function SuggestedNextForAccount({
  accountId,
  evidenceAttempts,
  sectionLabel,
}: {
  accountId: string;
  evidenceAttempts: readonly LearningEvidenceAttempt[];
  sectionLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [memory, setMemory] = useState<MemoryListSnapshot | null>(null);
  const [interests, setInterests] = useState<readonly string[]>([]);
  const [candidates, setCandidates] = useState<
    readonly RecommendationCandidate[]
  >([]);
  const [feedback, setFeedback] = useState<RecommendationFeedback[]>([]);
  const [helpfulIds, setHelpfulIds] = useState<string[]>([]);
  const [whyOpen, setWhyOpen] = useState(false);
  const [notice, setNotice] = useState(
    'Open Suggested next to get an explainable recommendation shaped by approved Memory, interests, and open exploration.',
  );
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  async function refresh() {
    if (busy || blocked) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setWhyOpen(false);
    setNotice('Checking approved Memory and catalog candidates…');
    try {
      const loaded = await loadSuggestedNextContext(accountId, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (loaded.status === 'account-changed') {
        setBlocked(true);
        setMemory(null);
        setInterests([]);
        setCandidates([]);
        setNotice(
          'Your account session changed. Open Profile and reload before checking suggestions.',
        );
        return;
      }
      if (loaded.status === 'unavailable') {
        setNotice(
          'Suggestions could not be loaded right now. Your Library saves remain unchanged.',
        );
        return;
      }
      setMemory(loaded.memory);
      setInterests(loaded.interests);
      setCandidates(loaded.candidates);
      setOpen(true);
      setNotice(
        loaded.memoryUnavailable
          ? 'Memory is temporarily unavailable; suggestions are using your interests and open exploration.'
          : loaded.memory && !loaded.memory.memory_enabled
            ? 'Memory is paused and excluded. Suggestions use declared interests and open exploration.'
            : 'Suggestions updated using your current approved Memory and interests.',
      );
    } catch {
      if (!controller.signal.aborted) {
        setNotice(
          'Suggestions could not be loaded right now. Your Library saves remain unchanged.',
        );
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const recommendation = useMemo(
    () =>
      open
        ? selectNextRecommendation({
            candidates,
            memorySnapshot: memory,
            declaredInterests: interests,
            evidenceAttempts,
            feedback,
          })
        : null,
    [open, candidates, memory, interests, evidenceAttempts, feedback],
  );

  function recordSignal(
    candidate: RecommendationCandidate,
    signal: RecommendationSignal,
  ) {
    if (signal === 'helpful') {
      setHelpfulIds((current) =>
        current.includes(candidate.id) ? current : [...current, candidate.id],
      );
      setNotice(`Marked “${candidate.title}” as helpful for this session.`);
      return;
    }
    setFeedback((current) => [
      ...current,
      {
        candidateId: candidate.id,
        signal,
        topic: candidate.topic,
        ...(candidate.difficulty ? { difficulty: candidate.difficulty } : {}),
        ...(candidate.tags ? { tags: candidate.tags } : {}),
      },
    ]);
    setWhyOpen(false);
    setNotice(
      signal === 'too_advanced'
        ? 'Noted “Too advanced”. Shifted toward a gentler starting point.'
        : signal === 'already_know'
          ? 'Noted “Already know this”. Moving past introductory material.'
          : 'Noted “Less like this”. Showing a different direction.',
    );
  }

  return (
    <section
      id="suggested-next"
      className="profile-section suggested-next"
      aria-labelledby="suggested-next-title"
      aria-busy={busy || undefined}
    >
      <div className="suggested-next-header">
        <div>
          <p className="eyebrow">{sectionLabel}</p>
          <h2 id="suggested-next-title">Suggested next</h2>
          <p className="suggested-next-lead">
            Explainable suggestions from approved Memory, active learning gaps,
            declared interests, and exploration. Paused or disabled Memory stays
            excluded.
          </p>
        </div>
        {recommendation && (
          <span
            className="suggested-next-badge"
            data-memory-status={recommendation.memoryStatus}
          >
            {recommendation.memoryStatus === 'paused'
              ? 'Memory paused (excluded)'
              : recommendation.memoryUsed
                ? 'Memory active'
                : 'No active memory used'}
          </span>
        )}
      </div>

      {!open ? (
        <div className="video-note-actions">
          <button
            type="button"
            className="detail-save"
            disabled={busy || blocked}
            onClick={() => void refresh()}
          >
            Open suggested next
          </button>
        </div>
      ) : (
        <>
          <div className="video-note-actions">
            <button
              type="button"
              className="detail-save"
              disabled={busy || blocked}
              onClick={() => void refresh()}
            >
              Refresh with latest Memory
            </button>
            {feedback.length > 0 && (
              <button
                type="button"
                className="detail-save"
                onClick={() => {
                  setFeedback([]);
                  setNotice('Cleared session suggestion feedback.');
                }}
              >
                Reset session feedback
              </button>
            )}
            <a className="detail-save" href="/profile">
              Manage Memory &amp; interests →
            </a>
          </div>

          {recommendation?.primary ? (
            <div className="suggested-next-card">
              <p className="eyebrow">
                {recommendation.primary.candidate.topic} ·{' '}
                {recommendation.primary.candidate.kind}
              </p>
              <h3>
                <a href={recommendation.primary.candidate.href}>
                  {recommendation.primary.candidate.title}
                </a>
              </h3>
              <p className="suggested-next-description">
                {recommendation.primary.candidate.description}
              </p>
              <p className="suggested-next-reason">
                {recommendation.primary.reason}
              </p>

              <div className="suggested-next-controls">
                <button
                  type="button"
                  className="detail-save"
                  aria-expanded={whyOpen}
                  onClick={() => setWhyOpen((value) => !value)}
                >
                  {whyOpen ? 'Hide why this' : 'Why this?'}
                </button>
                <button
                  type="button"
                  className="detail-save"
                  onClick={() =>
                    recordSignal(
                      recommendation.primary!.candidate,
                      'too_advanced',
                    )
                  }
                >
                  Too advanced
                </button>
                <button
                  type="button"
                  className="detail-save"
                  onClick={() =>
                    recordSignal(
                      recommendation.primary!.candidate,
                      'already_know',
                    )
                  }
                >
                  Already know this
                </button>
                <button
                  type="button"
                  className="detail-save"
                  onClick={() =>
                    recordSignal(
                      recommendation.primary!.candidate,
                      'less_like_this',
                    )
                  }
                >
                  Less like this
                </button>
                <button
                  type="button"
                  className="detail-save"
                  disabled={helpfulIds.includes(
                    recommendation.primary.candidate.id,
                  )}
                  onClick={() =>
                    recordSignal(recommendation.primary!.candidate, 'helpful')
                  }
                >
                  {helpfulIds.includes(recommendation.primary.candidate.id)
                    ? 'Marked helpful'
                    : 'Helpful'}
                </button>
              </div>

              {whyOpen && (
                <div
                  className="suggested-next-why"
                  aria-label="Why this suggestion was chosen"
                >
                  <p className="eyebrow">
                    EXPLANATION · POLICY {recommendation.policyVersion}
                  </p>
                  <ul>
                    {recommendation.primary.whyDetails.map((detail) => (
                      <li key={detail}>{detail}</li>
                    ))}
                  </ul>
                  {recommendation.primary.matchedMemory && (
                    <p className="learning-caption">
                      Provenance:{' '}
                      {recommendation.primary.matchedMemory.confirmed
                        ? 'Confirmed'
                        : 'Inferred'}{' '}
                      ({recommendation.primary.matchedMemory.kind}) · You can
                      edit, pause, or delete this in{' '}
                      <a href="/profile">Profile → Memory</a>.
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="suggested-next-empty">
              <h3>No further suggestions in this set.</h3>
              <p>
                Reset your session feedback or explore the full catalog in{' '}
                <a href="/#discover">Discover</a>.
              </p>
            </div>
          )}

          {recommendation && recommendation.alternatives.length > 0 && (
            <div className="suggested-next-alts">
              <p className="eyebrow">ALSO CONSIDER</p>
              <ul>
                {recommendation.alternatives.map((alt) => (
                  <li key={alt.candidate.id}>
                    <a href={alt.candidate.href}>{alt.candidate.title}</a>
                    <span>
                      {alt.candidate.topic} · {alt.reason}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <p role="status" aria-live="polite" className="learning-caption">
        {notice}
      </p>
      {blocked && (
        <a className="detail-save" href="/profile">
          Open Profile
        </a>
      )}
    </section>
  );
}
