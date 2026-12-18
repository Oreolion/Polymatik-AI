'use client';
import type { PathProgress } from '../../../packages/domain-types/src/learning-path';
import { starterPath as path } from '../src/learning-path';
import {
  exportLearningRecord,
  learningNext,
  learningReview,
} from '../src/learning-desk';
import type { useLearningNotebook } from './use-learning-notebook';

type Notebook = ReturnType<typeof useLearningNotebook>;
export function LearningDesk({
  progress,
  notebook,
  choose,
  onReview,
  reviewActive,
}: {
  progress: PathProgress;
  notebook: Notebook;
  choose: (id: string) => void;
  onReview: (mode: 'flagged' | 'all') => void;
  reviewActive: boolean;
}) {
  const next = learningNext(progress, notebook.value);
  const review = learningReview(progress, notebook.value);
  const written = Object.values(notebook.value.steps).filter((s) =>
    s.reflection.trim(),
  ).length;
  function download() {
    const url = URL.createObjectURL(
      new Blob([exportLearningRecord(progress, notebook.value)], {
        type: 'application/json',
      }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = `polymatik-${path.id}-learning-record.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="learning-desk" aria-labelledby="learning-desk-title">
      <div className="learning-desk-heading">
        <div>
          <p className="eyebrow">YOUR LEARNING DESK</p>
          <h2 id="learning-desk-title">
            Small investigations. Lasting connections.
          </h2>
        </div>
        <span className="learning-desk-label">Mathematics → Physics</span>
      </div>
      <div className="learning-desk-grid">
        <div className="learning-next">
          <p className="eyebrow">
            {next.kind === 'review'
              ? 'RETURN TO AN IDEA'
              : 'A PLACE TO CONTINUE'}
          </p>
          <h3>{next.title}</h3>
          <p>{next.reason}</p>
          <button
            className="detail-primary"
            type="button"
            disabled={!notebook.ready || reviewActive}
            onClick={() => choose(next.id)}
          >
            {next.kind === 'review'
              ? 'Revisit this connection'
              : 'Continue this path'}{' '}
            →
          </button>
          <p className="learning-caption">
            Suggested from your step marks. Every step stays open.
          </p>
        </div>
        <div className="learning-review-list">
          <h3>
            Ideas to revisit <span>{review.length}</span>
          </h3>
          {review.length ? (
            <ul>
              {review.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => choose(item.id)}
                    disabled={!notebook.ready || reviewActive}
                  >
                    <strong>{item.title}</strong>
                    <span>{item.reasons.join(' ')}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              No ideas on your review list yet. Flag a step or mark it as
              uncertain to make it easy to find again. An example that needs
              another try appears here too.
            </p>
          )}
          <p className="learning-caption">
            Your choices and example checks only; no inferred ability or review
            schedule.
          </p>
          <div className="video-note-actions learning-review-launch">
            <button
              type="button"
              className="detail-save"
              disabled={!notebook.ready || reviewActive || !review.length}
              onClick={() => onReview('flagged')}
            >
              Review flagged ideas
            </button>
            <button
              type="button"
              className="detail-save"
              disabled={!notebook.ready || reviewActive}
              onClick={() => onReview('all')}
            >
              Review whole path
            </button>
          </div>
        </div>
      </div>
      <nav
        className="learning-connections"
        aria-label="Connected ideas in this path"
      >
        {path.steps.map((step, i) => {
          const status = progress.steps[step.id]!.status;
          return (
            <button
              type="button"
              key={step.id}
              data-status={status}
              disabled={!notebook.ready || reviewActive}
              aria-current={progress.current === step.id ? 'step' : undefined}
              onClick={() => choose(step.id)}
            >
              <span>
                {String(i + 1).padStart(2, '0')} · {step.subject}
              </span>
              <strong>
                {['Rules', 'Change', 'Limits', 'Accumulation', 'Motion'][i]}
              </strong>
              <small>
                {status === 'completed'
                  ? '✓ Completed'
                  : status === 'started'
                    ? 'In progress'
                    : status}
              </small>
            </button>
          );
        })}
      </nav>
      <details className="learning-record-tools">
        <summary>
          Your notebook & learning record · {written} reflections
        </summary>
        <p>
          Write in your own words as you learn. Notebook storage is separate
          from step progress. Both are browser-only, visible to anyone using
          this browser after sign-out, and never uploaded. Downloads include
          your current reflections and step marks.
        </p>
        <div className="video-note-actions">
          <button
            type="button"
            className="detail-save"
            disabled={!notebook.ready || notebook.conflict}
            onClick={notebook.save}
          >
            {notebook.remember
              ? 'Save notebook / retry'
              : 'Keep notebook in this browser'}
          </button>
          <button
            type="button"
            className="detail-save"
            disabled={!notebook.ready}
            onClick={download}
          >
            Download learning record
          </button>
          {notebook.conflict && (
            <button
              type="button"
              className="detail-save"
              onClick={() => {
                if (
                  window.confirm(
                    'Replace this tab’s notebook with the stored version? Download current writing first if needed.',
                  )
                )
                  notebook.load();
              }}
            >
              Load saved notebook
            </button>
          )}
          <button
            type="button"
            className="detail-save"
            disabled={!notebook.ready}
            onClick={notebook.reset}
          >
            Clear notebook
          </button>
        </div>
        <p role="status">{notebook.notice}</p>
      </details>
    </section>
  );
}

export function LearningReflection({
  id,
  notebook,
}: {
  id: string;
  notebook: Notebook;
}) {
  const entry = notebook.value.steps[id]!;
  return (
    <section className="learning-reflection" aria-labelledby="reflection-title">
      <p className="eyebrow">CONNECT IT IN YOUR OWN WORDS</p>
      <h3 id="reflection-title">What changed in your thinking?</h3>
      <p>
        Explain the idea, connect it to something you know, or leave a question
        for your next visit.
      </p>
      <label htmlFor="learning-reflection">Your reflection or question</label>
      <textarea
        id="learning-reflection"
        value={entry.reflection}
        maxLength={2000}
        rows={5}
        disabled={!notebook.ready}
        onChange={(e) => notebook.edit(id, { reflection: e.target.value })}
        aria-describedby="reflection-scope"
        placeholder="One connection I can explain… One thing I’m still wondering…"
      />
      <p className="learning-caption" id="reflection-scope">
        {entry.reflection.length}/2000 ·{' '}
        {notebook.remember
          ? 'Saved to this browser after editing.'
          : 'In this tab only until you keep, download, or sync the notebook.'}
      </p>
      <fieldset disabled={!notebook.ready}>
        <legend>How does this idea feel right now?</legend>
        <div className="learning-confidence">
          {(
            [
              ['unset', 'Not selected'],
              ['new', 'New to me'],
              ['uncertain', 'Still uncertain'],
              ['comfortable', 'Can explain it'],
            ] as const
          ).map(([value, label]) => (
            <label key={value}>
              <input
                type="radio"
                name="learning-confidence"
                value={value}
                checked={entry.confidence === value}
                onChange={() => notebook.edit(id, { confidence: value })}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="learning-revisit">
        <input
          type="checkbox"
          checked={entry.revisit}
          disabled={!notebook.ready}
          onChange={(e) => notebook.edit(id, { revisit: e.target.checked })}
        />
        Keep this idea on my review list
      </label>
      <p className="learning-caption">
        These are your own impressions. They do not change completion, assess
        mastery or rank your feed.
      </p>
      <p role="status">{notebook.notice}</p>
      <div className="video-note-actions">
        <button
          type="button"
          className="detail-save"
          disabled={!notebook.ready || notebook.conflict}
          onClick={notebook.save}
        >
          {notebook.remember
            ? 'Save notebook / retry'
            : 'Keep notebook in this browser'}
        </button>
      </div>
    </section>
  );
}
