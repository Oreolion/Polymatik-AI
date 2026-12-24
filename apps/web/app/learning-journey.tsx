'use client';
import { useEffect, useRef, useState } from 'react';
import { LearningDesk, LearningReflection } from './learning-desk';
import AccountLearn from './account-learn';
import { useLearningNotebook } from './use-learning-notebook';
import LearningReview from './learning-review';
import {
  applyReviewChecks,
  createLearningReview,
  type LearningReviewSession,
} from '../src/learning-review';
import {
  starterPath as path,
  emptyProgress,
  updateStep,
  readPathProgress,
  savePathProgress,
  progressSnapshot,
  pathProgressKey,
  checkPractice,
  rateWindow,
  pathStepId,
} from '../src/learning-path';
import type {
  PathProgress,
  StepProgress,
} from '../../../packages/domain-types/src/learning-path';

function RateDiagram() {
  const [h, setH] = useState(0.5);
  const values = rateWindow(h);
  const sx = (x: number) => 28 + x * 86;
  const sy = (y: number) => 205 - y * 18;
  const curve = Array.from(
    { length: 31 },
    (_, i) => `${i === 0 ? 'M' : 'L'}${sx(i / 10)},${sy((i / 10) ** 2)}`,
  ).join(' ');
  return (
    <figure className="learning-diagram">
      <figcaption>Same curve, smaller window</figcaption>
      <svg
        viewBox="0 0 320 240"
        role="img"
        aria-labelledby="rate-diagram-title rate-diagram-description"
      >
        <title id="rate-diagram-title">A finite interval on f(t) = t²</title>
        <desc id="rate-diagram-description">
          The curve passes through (2, 4). The selected secant ends at t ={' '}
          {values.end} and has slope {values.average}. The limiting slope at t =
          2 is 4.
        </desc>
        <path d="M28 14V205H300" className="learning-axis" fill="none" />
        <path d={curve} className="learning-curve" fill="none" />
        <path
          d={`M${sx(2)},${sy(4)} L${sx(2 + h)},${sy((2 + h) ** 2)}`}
          className="learning-secant"
          fill="none"
        />
        <circle cx={sx(2)} cy={sy(4)} r="4" fill="currentColor" />
        <circle
          cx={sx(2 + h)}
          cy={sy((2 + h) ** 2)}
          r="4"
          fill="currentColor"
        />
        <text x="12" y="15">
          f(t)
        </text>
        <text x="295" y="225">
          t
        </text>
        <text x="172" y="154">
          (2, 4)
        </text>
      </svg>
      <div
        className="learning-window-controls"
        role="group"
        aria-label="Choose interval size"
      >
        {[1, 0.5, 0.1, 0.01].map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={h === value}
            onClick={() => setH(value)}
          >
            h = {value}
          </button>
        ))}
      </div>
      <dl className="learning-rate-values">
        <div>
          <dt>Finite average</dt>
          <dd>{values.average}</dd>
        </div>
        <div>
          <dt>Limiting rate</dt>
          <dd>4</dd>
        </div>
      </dl>
      <p>
        Changing the window changes the secant. No finite interval is the limit
        itself. The numbers above are also a text alternative to the diagram.
      </p>
    </figure>
  );
}
export default function LearningJourney({
  catalogLessonAvailable = false,
  initialStepId,
}: {
  catalogLessonAvailable?: boolean;
  initialStepId?: string;
}) {
  const notebook = useLearningNotebook();
  const [review, setReview] = useState<LearningReviewSession | null>(null);
  const [progress, setProgress] = useState<PathProgress>(() => ({
    ...emptyProgress(),
    ...(pathStepId(initialStepId) ? { current: initialStepId! } : {}),
  }));
  const [ready, setReady] = useState(false);
  const [remember, setRemember] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState(
    'Progress stays in this tab until you choose to keep it.',
  );
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState('');
  const raw = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = path.steps.find((value) => value.id === progress.current)!;
  const position = path.steps.indexOf(step);
  const completed = Object.values(progress.steps).filter(
    (p) => p.status === 'completed',
  ).length;
  const skipped = Object.values(progress.steps).filter(
    (p) => p.status === 'skipped',
  ).length;
  function load() {
    try {
      const stored = readPathProgress(window.localStorage);
      raw.current = stored.raw;
      if (stored.status !== 'ready') {
        setConflict(true);
        setNotice(
          'Stored progress could not be read. Current work is retained; nothing was overwritten.',
        );
        return;
      }
      setProgress({
        ...(stored.value ?? emptyProgress()),
        ...(pathStepId(initialStepId) ? { current: initialStepId! } : {}),
      });
      setRemember(stored.value !== null);
      setDirty(false);
      setConflict(false);
      setNotice(
        stored.value
          ? 'Resumed this version from this browser.'
          : 'Progress stays in this tab until you choose to keep it.',
      );
    } catch {
      setNotice('Browser storage is blocked. You can still use every lesson.');
    }
  }
  useEffect(() => {
    load();
    setReady(true);
  }, []);
  function persist() {
    try {
      const result = savePathProgress(
        window.localStorage,
        progress,
        raw.current,
      );
      if (result !== 'saved') {
        setConflict(result === 'conflict');
        setNotice(
          result === 'conflict'
            ? 'Another tab changed progress. Current work is retained; reload the stored version explicitly to replace it.'
            : 'Could not save progress. Your work is still in this tab. Retry before leaving.',
        );
        return;
      }
      raw.current = progressSnapshot(progress);
      setRemember(true);
      setDirty(false);
      setNotice('Progress saved in this browser.');
    } catch {
      setNotice('Could not save progress. Your work is still in this tab.');
    }
  }
  useEffect(() => {
    if (!remember || !dirty || conflict) return;
    const timer = setTimeout(persist, 500);
    return () => clearTimeout(timer);
  }, [progress, remember, dirty, conflict]);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === pathProgressKey || event.key === null) {
        setConflict(true);
        setNotice(
          'Stored progress changed in another tab. Your current work is retained.',
        );
      }
    };
    const leaving = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('storage', changed);
    window.addEventListener('beforeunload', leaving);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener('beforeunload', leaving);
    };
  }, [dirty]);
  function record(patch: Partial<StepProgress>) {
    setProgress((value) => updateStep(value, step.id, patch));
    setDirty(true);
    setNotice(
      conflict
        ? 'Changes remain in this tab. Resolve the stored-progress conflict before saving.'
        : remember
          ? 'Saving progress…'
          : 'Updated in this tab. Choose browser storage to keep it.',
    );
  }
  function choose(id: string) {
    setReview(null);
    window.history.replaceState(
      window.history.state,
      '',
      `/learn?step=${encodeURIComponent(id)}`,
    );
    setProgress((value) => ({ ...value, current: id }));
    setDirty(true);
    setAnswer('');
    setFeedback('');
    requestAnimationFrame(() => heading.current?.focus());
  }
  return (
    <article className="learning-journey" aria-labelledby="learning-title">
      <header className="learning-hero">
        <div className="learning-intro">
          <p className="eyebrow">LEARN / A FIRST CONNECTION</p>
          <h1 id="learning-title">{path.title}</h1>
          <p className="learning-lead">{path.description}</p>
          <p className="learning-review" role="note">
            Editorial preview · {path.version} · human curriculum review
            pending. This is not a published or approved course.
          </p>
        </div>
        <aside className="learning-hero-card" aria-label="Path overview">
          <div className="learning-hero-meter">
            <span className="eyebrow">PATH PROGRESS</span>
            <strong>
              {completed} of {path.steps.length} steps marked complete
            </strong>
            <progress
              value={completed}
              max={path.steps.length}
              aria-label="Steps marked complete"
            />
            <p className="learning-caption">
              {skipped} skipped · self-reported progress, not subject mastery
            </p>
          </div>
          <details>
            <summary>Before you start</summary>
            <p>
              Move at your own pace. No fixed lesson duration is claimed. You
              can revisit or skip any step.
            </p>
            <ul>
              {path.prerequisites.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p>
              Need more foundations? Begin with the linked Functions reading;
              return whenever ready.
            </p>
          </details>
          <details>
            <summary>What you will explore</summary>
            <ul>
              {path.outcomes.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </details>
        </aside>
      </header>
      <LearningDesk
        progress={progress}
        notebook={notebook}
        choose={choose}
        reviewActive={review !== null}
        onReview={(mode) =>
          setReview(createLearningReview(progress, notebook.value, mode))
        }
      />
      {review ? (
        <LearningReview
          initial={review}
          notebook={notebook.value}
          onLesson={choose}
          onClose={() => {
            setReview(null);
            requestAnimationFrame(() => heading.current?.focus());
          }}
          onKeep={(session) => {
            try {
              const next = applyReviewChecks(progress, session);
              setProgress(next);
              setDirty(true);
              setNotice(
                conflict
                  ? 'Review checks are in this tab. Resolve the stored-progress conflict before saving.'
                  : remember
                    ? 'Saving your example checks…'
                    : 'Review checks kept in this tab. Choose browser storage to retain step progress.',
              );
              return true;
            } catch {
              return false;
            }
          }}
        />
      ) : (
        <div className="learning-layout">
          <nav className="learning-outline" aria-label="Path steps">
            <div className="learning-outline-header">
              <p className="eyebrow">PATH SYLLABUS</p>
              <span>
                {completed}/{path.steps.length} done
              </span>
            </div>
            <ol>
              {path.steps.map((item, index) => {
                const itemProgress = progress.steps[item.id]!;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={!ready}
                      data-status={itemProgress.status}
                      aria-current={step.id === item.id ? 'step' : undefined}
                      onClick={() => choose(item.id)}
                    >
                      <span className="learning-step-number">
                        {itemProgress.status === 'completed'
                          ? '✓'
                          : String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="learning-outline-copy">
                        <strong>{item.title}</strong>
                        <small>
                          {itemProgress.status === 'started'
                            ? 'In progress'
                            : itemProgress.status}
                          {itemProgress.practice === 'correct'
                            ? ' · example checked'
                            : ''}
                        </small>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <p>
              Mathematics → Physics is an application bridge, not a claim that
              every discipline reduces to physics.
            </p>
          </nav>
          <section
            className="learning-lesson"
            aria-labelledby="learning-step-title"
          >
            <div className="learning-lesson-header">
              <div className="learning-lesson-meta">
                <p className="eyebrow">
                  STEP {position + 1} OF {path.steps.length} ·{' '}
                  {step.subject.toUpperCase()}
                </p>
                <span
                  className="learning-status-pill"
                  data-status={progress.steps[step.id]?.status ?? 'planned'}
                >
                  {progress.steps[step.id]?.status === 'started'
                    ? 'In progress'
                    : (progress.steps[step.id]?.status ?? 'planned')}
                </span>
              </div>
              <h2 id="learning-step-title" tabIndex={-1} ref={heading}>
                {step.title}
              </h2>
              <div className="learning-objective-card">
                <span className="eyebrow">LEARNING OBJECTIVE</span>
                <p className="learning-objective">{step.objective}</p>
              </div>
            </div>
            <p className="learning-explanation">{step.explanation}</p>
            <div className="learning-readings">
              <h3>Follow the source</h3>
              {step.readings.map((source) => (
                <a
                  key={source.url}
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  <strong>{source.title} ↗</strong>
                  <span>
                    {source.publisher} · {source.section} · opens in a new tab
                  </span>
                </a>
              ))}
              {step.catalogId &&
                (catalogLessonAvailable ? (
                  <a
                    href={`/resource/${step.catalogId}?from=discover`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open the catalog video and notebook ↗{' '}
                    <span>Opens in a new tab so your path stays here.</span>
                  </a>
                ) : (
                  <p role="status">
                    The catalog video is unavailable right now. The companion
                    reading remains available above.
                  </p>
                ))}
            </div>
            {step.id === 'smaller-windows' && <RateDiagram />}
            <div className="learning-activity">
              <p className="eyebrow">TRY IT YOURSELF</p>
              <p>{step.activity}</p>
            </div>
            <form
              className="learning-practice"
              onSubmit={(event) => {
                event.preventDefault();
                const result = checkPractice(step, answer);
                if (result === 'invalid') {
                  setFeedback(
                    'Enter one finite number, without units or an expression. Negative and decimal answers are allowed.',
                  );
                  return;
                }
                record({ practice: result });
                setFeedback(
                  result === 'correct'
                    ? `This example checks out. ${step.practice.explanation}`
                    : `Try again, or use the worked explanation below. ${step.practice.explanation}`,
                );
              }}
            >
              <h3>A small check, not a score</h3>
              <label htmlFor="practice-answer">{step.practice.question}</label>
              <div className="learning-answer">
                <input
                  id="practice-answer"
                  key={step.id}
                  inputMode="decimal"
                  type="text"
                  maxLength={24}
                  disabled={!ready}
                  value={answer}
                  onChange={(event) => {
                    setAnswer(event.target.value);
                    setFeedback('');
                  }}
                  aria-describedby="practice-unit practice-feedback"
                  autoComplete="off"
                />
                <button className="detail-save" disabled={!ready} type="submit">
                  Check example
                </button>
              </div>
              <p id="practice-unit">
                Answer in {step.practice.unit}. Checking an example does not
                mark a step complete.
              </p>
              <p id="practice-feedback" role="status">
                {feedback}
              </p>
              <details>
                <summary>Show the worked explanation</summary>
                <p>{step.practice.explanation}</p>
              </details>
            </form>
            <LearningReflection id={step.id} notebook={notebook} />
            <div className="learning-step-actions">
              <button
                className="detail-primary"
                type="button"
                disabled={!ready}
                aria-pressed={progress.steps[step.id]?.status === 'completed'}
                onClick={() => record({ status: 'completed' })}
              >
                Mark this step complete
              </button>
              <button
                className="detail-save"
                type="button"
                disabled={!ready}
                aria-pressed={progress.steps[step.id]?.status === 'skipped'}
                onClick={() => record({ status: 'skipped' })}
              >
                Skip for now
              </button>
              <button
                className="detail-save"
                type="button"
                disabled={!ready}
                aria-pressed={progress.steps[step.id]?.status === 'started'}
                onClick={() => record({ status: 'started' })}
              >
                {progress.steps[step.id]?.status === 'planned'
                  ? 'Start this step'
                  : 'Reopen this step'}
              </button>
            </div>
            <div className="learning-pagination">
              <button
                className="detail-save"
                type="button"
                disabled={!ready || position === 0}
                onClick={() => choose(path.steps[position - 1]!.id)}
              >
                ← Previous
              </button>
              {position < path.steps.length - 1 ? (
                <button
                  className="detail-save"
                  type="button"
                  disabled={!ready}
                  onClick={() => choose(path.steps[position + 1]!.id)}
                >
                  Next step →
                </button>
              ) : (
                <a className="detail-save" href="/?subject=Physics#discover">
                  Explore Physics →
                </a>
              )}
            </div>
            {completed === path.steps.length && (
              <div className="learning-finish">
                <h3>You have worked through this route.</h3>
                <p>
                  Revisit an example, explain one connection from memory, or
                  explore Physics. Five completed steps do not establish mastery
                  of either subject.
                </p>
              </div>
            )}
          </section>
        </div>
      )}
      <div className="learning-storage-band" hidden={review !== null}>
        <section className="learning-progress" aria-label="Path progress">
          <div>
            <p className="eyebrow">THIS BROWSER</p>
            <h3>Browser progress storage</h3>
            <p className="video-local-scope">
              Browser-only. Anyone using this browser can read stored progress,
              including after sign-out. Answers are not uploaded or used to rank
              your feed.
            </p>
          </div>
          <div className="video-note-actions">
            <button
              type="button"
              className="detail-save"
              disabled={!ready || conflict}
              onClick={persist}
            >
              {remember
                ? 'Save progress / retry'
                : 'Keep progress in this browser'}
            </button>
            {conflict && (
              <button type="button" className="detail-save" onClick={load}>
                Replace with stored progress
              </button>
            )}
            <button
              type="button"
              className="detail-save"
              disabled={!ready}
              onClick={() => {
                if (
                  !window.confirm(
                    'Reset this draft path’s step progress in this browser? Your reflection notebook, video notes and Library saves stay unchanged.',
                  )
                )
                  return;
                try {
                  const stored = readPathProgress(window.localStorage);
                  if (
                    savePathProgress(window.localStorage, null, stored.raw) !==
                    'saved'
                  )
                    throw new Error();
                  raw.current = null;
                  setProgress(emptyProgress());
                  setRemember(false);
                  setConflict(false);
                  setDirty(false);
                  setAnswer('');
                  setFeedback('');
                  setNotice(
                    'This draft path was reset. Other browser data was retained.',
                  );
                } catch {
                  setNotice(
                    'Could not reset stored progress. Current work is retained.',
                  );
                }
              }}
            >
              Reset step progress
            </button>
          </div>
          <p className="learning-caption" role="status">
            {notice}
          </p>
        </section>
        <AccountLearn
          progress={progress}
          notebook={notebook.value}
          onApply={(nextProgress, nextNotebook) => {
            setReview(null);
            setProgress(nextProgress);
            notebook.replace(nextNotebook);
            window.history.replaceState(
              window.history.state,
              '',
              `/learn?step=${encodeURIComponent(nextProgress.current)}`,
            );
            setAnswer('');
            setFeedback('');
            setDirty(true);
            setNotice('Loaded path progress into this tab.');
          }}
        />
      </div>
      <footer className="detail-privacy">
        Sources checked {path.review.checkedAt}. Original activities and
        explanations are editorial drafts. Linked works remain with their
        publishers; no source text or transcript is ingested. Human review and
        rendered accessibility checks remain pending.
      </footer>
    </article>
  );
}
