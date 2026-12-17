'use client';
import { useEffect, useRef, useState } from 'react';
import { starterPath as path } from '../src/learning-path';
import {
  checkReviewAnswer,
  openReviewSupport,
  moveReview,
  reviewSummary,
  type LearningReviewSession,
} from '../src/learning-review';
import type { LearningNotebook } from '../src/learning-desk';

export default function LearningReview({
  initial,
  notebook,
  onKeep,
  onClose,
  onLesson,
}: {
  initial: LearningReviewSession;
  notebook: LearningNotebook;
  onKeep: (session: LearningReviewSession) => boolean;
  onClose: () => void;
  onLesson: (id: string) => void;
}) {
  const [session, setSession] = useState(initial);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const [explanations, setExplanations] = useState<string[]>([]);
  const [reflections, setReflections] = useState<string[]>([]);
  const [finished, setFinished] = useState(false);
  const [kept, setKept] = useState(false);
  const [notice, setNotice] = useState(
    'Review answers stay in this session. Nothing is recorded until you choose to keep the checks.',
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const item = session.items[session.index]!;
  const step = path.steps.find((s) => s.id === item.id)!;
  const summary = reviewSummary(session);
  const attempted = summary.filter((s) => s.result !== 'not-tried').length;
  const hasWriting = Object.values(answers).some((value) => value.trim());
  useEffect(() => {
    heading.current?.focus();
  }, [session.index, finished]);
  useEffect(() => {
    const leaving = (event: BeforeUnloadEvent) => {
      if (!kept && (attempted > 0 || hasWriting)) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', leaving);
    return () => window.removeEventListener('beforeunload', leaving);
  }, [kept, attempted, hasWriting]);
  function leave(action: () => void) {
    if (
      (attempted || hasWriting) &&
      !kept &&
      !window.confirm(
        'Discard this session’s answers and unkept example checks? Existing lesson progress and notes stay unchanged.',
      )
    )
      return;
    action();
  }
  function select(index: number) {
    setSession((current) => moveReview(current, index));
    setFinished(false);
  }
  const outcome = (result: string) =>
    result === 'correct'
      ? 'Example checks out'
      : result === 'retry'
        ? 'Try this example again'
        : 'Not checked';
  return (
    <section
      className="learning-review-workspace"
      aria-labelledby="review-title"
    >
      <header className="learning-review-header">
        <div>
          <p className="eyebrow">
            REVIEW /{' '}
            {session.mode === 'flagged'
              ? 'YOUR FLAGGED IDEAS'
              : 'THE WHOLE PATH'}
          </p>
          <h2 id="review-title" tabIndex={-1} ref={heading}>
            {finished
              ? 'Make room for the next connection.'
              : 'Recall first. Then check.'}
          </h2>
          <p>
            {finished
              ? 'A record of these examples, not a measure of subject mastery.'
              : 'Try the example before opening your notes or the explanation. Say why the rule and units fit, on paper or aloud.'}
          </p>
        </div>
        <button
          type="button"
          className="detail-save"
          onClick={() => leave(onClose)}
        >
          Return to lesson
        </button>
      </header>
      {finished ? (
        <div className="learning-review-summary">
          <p className="learning-caption">
            {attempted} of {session.items.length} examples checked. Unchecked
            examples and existing completion marks stay unchanged. Input text is
            not saved or included in downloads.
          </p>
          <ol>
            {summary.map((entry) => (
              <li key={entry.id}>
                <div>
                  <h3>{entry.title}</h3>
                  <p>{outcome(entry.result)}</p>
                  {entry.result !== 'not-tried' && (
                    <small>
                      {entry.supportBeforeCheck
                        ? 'Support was opened before the latest check.'
                        : 'Checked before opening support in this session.'}
                    </small>
                  )}
                </div>
                <button
                  className="detail-save"
                  type="button"
                  onClick={() => leave(() => onLesson(entry.id))}
                >
                  Revisit lesson
                </button>
              </li>
            ))}
          </ol>
          <p className="learning-caption">
            Support labels describe button order in this session, not proof of
            unaided recall. Flags, confidence and reflections are yours to edit
            in the lesson.
          </p>
          <div className="video-note-actions">
            <button
              className="detail-primary"
              type="button"
              disabled={!attempted || kept}
              onClick={() => {
                if (onKeep(session)) {
                  setKept(true);
                  setNotice(
                    'Example checks copied to your current step progress. Existing browser-saving choices still apply.',
                  );
                } else
                  setNotice(
                    'Progress changed since this review started. Checks were not copied. Your session is retained; return to the lesson and review the current progress.',
                  );
              }}
            >
              {kept
                ? 'Checks kept in step progress'
                : 'Keep these example checks'}
            </button>
            {!kept && (
              <button
                type="button"
                className="detail-save"
                onClick={() => select(0)}
              >
                Return to these examples
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="learning-review-grid">
          <nav aria-label="Review examples">
            <ol>
              {session.items.map((entry, index) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    aria-current={session.index === index ? 'step' : undefined}
                    onClick={() => select(index)}
                  >
                    <span>{String(index + 1).padStart(2, '0')}</span>
                    <span>
                      <strong>
                        {path.steps.find((s) => s.id === entry.id)!.title}
                      </strong>
                      <small>{outcome(entry.result)}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <p className="learning-caption">
              This list is fixed for this session. You can skip and revisit any
              example.
            </p>
          </nav>
          <div className="learning-review-card">
            <p className="eyebrow">
              EXAMPLE {session.index + 1} OF {session.items.length} ·{' '}
              {step.subject.toUpperCase()}
            </p>
            <h3>{step.title}</h3>
            <p className="learning-caption">{item.reasons.join(' ')}</p>
            <form
              className="learning-practice"
              onSubmit={(event) => {
                event.preventDefault();
                const next = checkReviewAnswer(session, answers[step.id] ?? '');
                setSession(next.session);
                setFeedback((previous) => ({
                  ...previous,
                  [step.id]:
                    next.feedback === 'invalid'
                      ? 'Enter one finite number without units or an expression.'
                      : next.feedback === 'correct'
                        ? 'This value matches the example. Explain why the calculation fits the question.'
                        : 'This value does not match the example. Try again, or open support below.',
                }));
              }}
            >
              <label htmlFor="review-answer">{step.practice.question}</label>
              <div className="learning-answer">
                <input
                  id="review-answer"
                  type="text"
                  inputMode="decimal"
                  maxLength={24}
                  autoComplete="off"
                  value={answers[step.id] ?? ''}
                  onChange={(event) => {
                    setAnswers((previous) => ({
                      ...previous,
                      [step.id]: event.target.value,
                    }));
                    setFeedback((previous) => ({ ...previous, [step.id]: '' }));
                  }}
                  aria-describedby="review-units review-feedback"
                />
                <button type="submit" className="detail-primary">
                  Check this example
                </button>
              </div>
              <p id="review-units">
                Answer in {step.practice.unit}. Checking does not advance or
                complete a lesson.
              </p>
              <p id="review-feedback" role="status">
                {feedback[step.id]}
              </p>
            </form>
            <section
              className="learning-review-support"
              aria-label="Support for this example"
            >
              <h4>A source, a reminder, a second look.</h4>
              <div className="video-note-actions">
                <button
                  type="button"
                  className="detail-save"
                  aria-expanded={explanations.includes(step.id)}
                  onClick={() => {
                    if (!explanations.includes(step.id)) {
                      setSession(openReviewSupport(session));
                      setExplanations((previous) => [...previous, step.id]);
                    } else
                      setExplanations((previous) =>
                        previous.filter((id) => id !== step.id),
                      );
                  }}
                >
                  Worked explanation
                </button>
                {!!notebook.steps[step.id]!.reflection.trim() && (
                  <button
                    type="button"
                    className="detail-save"
                    aria-expanded={reflections.includes(step.id)}
                    onClick={() => {
                      if (!reflections.includes(step.id)) {
                        setSession(openReviewSupport(session));
                        setReflections((previous) => [...previous, step.id]);
                      } else
                        setReflections((previous) =>
                          previous.filter((id) => id !== step.id),
                        );
                    }}
                  >
                    My saved reflection
                  </button>
                )}
              </div>
              {explanations.includes(step.id) && (
                <p className="learning-review-explanation">
                  {step.practice.explanation}
                </p>
              )}
              {reflections.includes(step.id) && (
                <blockquote className="learning-review-reflection">
                  {notebook.steps[step.id]!.reflection}
                </blockquote>
              )}
              <ul>
                {step.readings.map((source) => (
                  <li key={source.url}>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => setSession(openReviewSupport(session))}
                    >
                      {source.title} ↗
                      <small>{source.publisher} · opens in a new tab</small>
                    </a>
                  </li>
                ))}
              </ul>
              <p className="learning-caption">
                Opening support is normal. The summary retains whether it was
                opened before the latest check; it does not label you as having
                mastered the idea.
              </p>
            </section>
            <div className="learning-pagination">
              <button
                type="button"
                className="detail-save"
                disabled={session.index === 0}
                onClick={() => select(session.index - 1)}
              >
                ← Previous example
              </button>
              {session.index + 1 < session.items.length ? (
                <button
                  type="button"
                  className="detail-save"
                  onClick={() => select(session.index + 1)}
                >
                  {item.result === 'not-tried'
                    ? 'Skip for now →'
                    : 'Next example →'}
                </button>
              ) : (
                <button
                  type="button"
                  className="detail-primary"
                  onClick={() => setFinished(true)}
                >
                  Review this session →
                </button>
              )}
            </div>
            <button
              className="detail-save learning-review-finish"
              type="button"
              onClick={() => setFinished(true)}
            >
              Finish here & see summary
            </button>
          </div>
        </div>
      )}
      <p role="status" className="learning-review-notice">
        {notice}
      </p>
    </section>
  );
}
