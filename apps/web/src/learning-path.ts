import type {
  LearningPath,
  PathStep,
  PathProgress,
  StepProgress,
} from '../../../packages/domain-types/src/learning-path.ts';
export const starterPath: LearningPath = {
  id: 'functions-to-motion',
  version: 'draft-1',
  title: 'From a rule to a moving world',
  description:
    'A first route through functions, change and accumulation, ending with a connection to motion. Five small investigations, not a complete mathematics course.',
  prerequisites: [
    'Add, subtract, multiply and divide small numbers.',
    'Read a simple equation and label horizontal and vertical axes.',
  ],
  outcomes: [
    'Read a function as an input–output rule.',
    'Distinguish an interval average from a limiting rate.',
    'Connect a rate to an accumulated amount.',
    'Interpret signed motion along a chosen axis.',
  ],
  review: { status: 'draft', checkedAt: '2026-12-04', humanReviewer: null },
  steps: [
    {
      id: 'functions',
      title: 'Give quantities a relationship',
      subject: 'Mathematics',
      objective: 'Identify an input, an output and a rule relating them.',
      explanation:
        'A function assigns one output to each allowed input. A table, graph and formula can describe the same rule.',
      activity:
        'Make a table for f(t) = 2t + 1 at t = 0, 1, 2, 3. Plot the pairs. Explain what stays the same between consecutive outputs.',
      readings: [
        {
          title: 'Functions and Function Notation',
          publisher: 'OpenStax',
          section: 'Precalculus 2e · 1.1',
          url: 'https://openstax.org/books/precalculus-2e/pages/1-1-functions-and-function-notation',
        },
      ],
      practice: {
        question: 'For f(t) = 2t + 1, what is f(3)?',
        unit: 'number',
        answer: 7,
        tolerance: 0.000001,
        explanation:
          'Multiply 3 by 2, then add 1: 6 + 1 = 7. One example checks this calculation, not your overall understanding.',
      },
    },
    {
      id: 'average-change',
      title: 'Compare change over an interval',
      subject: 'Mathematics',
      objective: 'Calculate change in output per unit of input.',
      explanation:
        'An average rate divides the output change by the input change. State the interval and units; an average does not tell you every value inside it.',
      activity:
        'A quantity rises from 1 to 9 while the input moves from 0 to 4. Draw the line between these two points and label its rise and run.',
      readings: [
        {
          title: 'Rates of Change and Behavior of Graphs',
          publisher: 'OpenStax',
          section: 'Precalculus 2e · 1.3',
          url: 'https://openstax.org/books/precalculus-2e/pages/1-3-rates-of-change-and-behavior-of-graphs',
        },
      ],
      practice: {
        question: 'What is the average rate from (0, 1) to (4, 9)?',
        unit: 'output units per input unit',
        answer: 2,
        tolerance: 0.000001,
        explanation:
          '(9 − 1) / (4 − 0) = 8 / 4 = 2. Many different curves can share these endpoints.',
      },
    },
    {
      id: 'smaller-windows',
      title: 'Look through a smaller window',
      subject: 'Mathematics',
      objective: 'Compare finite averages with the rate they approach.',
      explanation:
        'For f(t) = t², compare f(2 + h) with f(2). The average is 4 + h. It approaches 4 as positive h approaches zero; no calculation divides by zero.',
      activity:
        'Try the four interval sizes below. Say why the finite average at h = 0.1 differs from the limiting value.',
      readings: [
        {
          title: 'The paradox of the derivative',
          publisher: '3Blue1Brown',
          section: 'Essence of Calculus · chapter 2 · text and video',
          url: 'https://www.3blue1brown.com/lessons/derivatives/',
        },
      ],
      practice: {
        question:
          'For f(t) = t², what is the average rate from t = 2 to t = 2.1?',
        unit: 'output units per input unit',
        answer: 4.1,
        tolerance: 0.00001,
        explanation:
          '(4.41 − 4) / 0.1 = 4.1. This finite-window average is not the limiting rate 4.',
      },
    },
    {
      id: 'accumulation',
      title: 'Build a total from a rate',
      subject: 'Mathematics',
      objective: 'Relate a constant rate to an accumulated amount.',
      explanation:
        'At a constant rate, equal input intervals contribute equal amounts. For changing rates, adding small contributions motivates integration.',
      activity:
        'Sketch a rate of 3 units per second for 4 seconds. Split the area under the rate graph into four one-second rectangles, then add their contributions.',
      readings: [
        {
          title: 'The Essence of Calculus',
          publisher: '3Blue1Brown',
          section:
            'Chapter 1 · area, small pieces and accumulation · companion text',
          url: 'https://www.3blue1brown.com/lessons/essence-of-calculus/',
        },
      ],
      catalogId: 'math-calculus',
      practice: {
        question:
          'At a constant 3 units per second, how many units accumulate in 4 seconds?',
        unit: 'units',
        answer: 12,
        tolerance: 0.000001,
        explanation:
          '3 × 4 = 12 units. Multiplying one sampled rate by total time is not generally valid when the rate changes.',
      },
    },
    {
      id: 'motion',
      title: 'Let the mathematics describe motion',
      subject: 'Physics',
      objective: 'Interpret an average velocity and its sign in one dimension.',
      explanation:
        'Application bridge: let the input be time and the output be position along a chosen axis. Position change per time is average velocity. A negative value indicates direction relative to that axis, not negative speed.',
      activity:
        'A traveller is at x = 9 metres at t = 2 seconds and x = 1 metre at t = 6 seconds. Mark a positive axis. Explain what these endpoints do and do not tell you about the journey.',
      readings: [
        {
          title: 'Instantaneous Velocity and Speed',
          publisher: 'OpenStax',
          section:
            'University Physics Volume 1 · 3.2 · averages, limits and speed',
          url: 'https://openstax.org/books/university-physics-volume-1/pages/3-2-instantaneous-velocity-and-speed',
        },
      ],
      practice: {
        question:
          'What is the average velocity between those two observations?',
        unit: 'metres per second',
        answer: -2,
        tolerance: 0.000001,
        explanation:
          '(1 − 9) / (6 − 2) = −2 m/s. Endpoints alone do not determine distance travelled or average speed. The relation applies to a specified one-dimensional axis, not every aspect of motion.',
      },
    },
  ],
};
export const learningPreviewEnabled = (config: object) =>
  Reflect.get(config, 'LEARNING_PATH_PREVIEW') === 'draft-v1';
export const pathStepId = (value: unknown): string | undefined =>
  typeof value === 'string' &&
  starterPath.steps.some((step) => step.id === value)
    ? value
    : undefined;
export function checkPractice(
  step: PathStep,
  input: string,
): 'correct' | 'retry' | 'invalid' {
  const value = input.trim();
  if (value.length > 24 || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value))
    return 'invalid';
  const number = Number(value);
  if (!Number.isFinite(number) || Math.abs(number) > 1000000) return 'invalid';
  return Math.abs(number - step.practice.answer) <= step.practice.tolerance
    ? 'correct'
    : 'retry';
}
export function rateWindow(h: number) {
  if (![1, 0.5, 0.1, 0.01].includes(h))
    throw new RangeError('Unsupported interval.');
  return { h, end: 2 + h, average: 4 + h, limiting: 4 };
}
export function emptyProgress(): PathProgress {
  return {
    path: starterPath.id,
    version: starterPath.version,
    current: starterPath.steps[0]!.id,
    steps: Object.fromEntries(
      starterPath.steps.map((step) => [
        step.id,
        { status: 'planned', practice: 'not-tried' },
      ]),
    ),
  };
}
function validProgress(value: unknown): value is PathProgress {
  if (!value || typeof value !== 'object') return false;
  const v = value as PathProgress;
  return (
    Object.keys(v).length === 4 &&
    v.path === starterPath.id &&
    v.version === starterPath.version &&
    starterPath.steps.some((s) => s.id === v.current) &&
    v.steps !== null &&
    typeof v.steps === 'object' &&
    Object.keys(v.steps).length === starterPath.steps.length &&
    starterPath.steps.every((step) => {
      const p = v.steps[step.id];
      return (
        p &&
        Object.keys(p).length === 2 &&
        ['planned', 'started', 'completed', 'skipped'].includes(p.status) &&
        ['not-tried', 'correct', 'retry'].includes(p.practice)
      );
    })
  );
}
export function updateStep(
  progress: PathProgress,
  id: string,
  patch: Partial<StepProgress>,
): PathProgress {
  if (!validProgress(progress) || !starterPath.steps.some((s) => s.id === id))
    throw new TypeError('Invalid path step.');
  const next = {
    ...progress,
    steps: { ...progress.steps, [id]: { ...progress.steps[id], ...patch } },
  };
  if (!validProgress(next)) throw new TypeError('Invalid progress.');
  return next;
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export const pathProgressKey = `polymatik.path.${starterPath.id}.${starterPath.version}`;
export const progressSnapshot = (value: PathProgress) => JSON.stringify(value);
export function readPathProgress(store: Store): {
  status: 'ready' | 'invalid' | 'unavailable';
  raw: string | null;
  value: PathProgress | null;
} {
  let raw: string | null = null;
  try {
    raw = store.getItem(pathProgressKey);
    if (raw === null) return { status: 'ready', raw, value: null };
    if (raw.length > 16000) return { status: 'invalid', raw, value: null };
    const value: unknown = JSON.parse(raw);
    return validProgress(value)
      ? { status: 'ready', raw, value }
      : { status: 'invalid', raw, value: null };
  } catch {
    return {
      status: raw === null ? 'unavailable' : 'invalid',
      raw,
      value: null,
    };
  }
}
export function savePathProgress(
  store: Store,
  value: PathProgress | null,
  expected: string | null,
) {
  if (value !== null && !validProgress(value)) return 'invalid';
  try {
    if (store.getItem(pathProgressKey) !== expected) return 'conflict';
    if (value === null) store.removeItem(pathProgressKey);
    else store.setItem(pathProgressKey, progressSnapshot(value));
    return 'saved';
  } catch {
    return 'unavailable';
  }
}
