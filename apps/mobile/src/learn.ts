export const MAX_REFLECTION_LENGTH = 2000;

export type MobileLessonStatus =
  | 'planned'
  | 'started'
  | 'completed'
  | 'skipped';

export type MobilePracticeStatus = 'not-tried' | 'correct' | 'retry';

export type MobileConfidence = 'unset' | 'new' | 'uncertain' | 'comfortable';

export type MobileReading = {
  title: string;
  publisher: string;
  section: string;
  url: string;
};

export type MobileLessonStep = {
  id: string;
  index: number;
  title: string;
  subject: 'Mathematics' | 'Physics';
  estimatedMinutes: number;
  objective: string;
  explanation: string;
  activity: string;
  readings: readonly MobileReading[];
  catalogId?: string;
  hasRateWindowLab?: boolean;
  practice: {
    question: string;
    unit: string;
    answer: number;
    tolerance: number;
    explanation: string;
  };
};

export type MobileLearningPath = {
  id: string;
  version: string;
  title: string;
  description: string;
  prerequisites: readonly string[];
  outcomes: readonly string[];
  review: { status: 'draft'; checkedAt: string; humanReviewer: null };
  steps: readonly MobileLessonStep[];
};

export type MobileStepProgress = {
  status: MobileLessonStatus;
  practice: MobilePracticeStatus;
};

export type MobilePathProgress = {
  path: string;
  version: string;
  current: string;
  steps: Record<string, MobileStepProgress>;
};

export type MobileLessonReflection = {
  reflection: string;
  confidence: MobileConfidence;
  revisit: boolean;
};

export type MobileLearningNotebook = {
  path: string;
  version: string;
  steps: Record<string, MobileLessonReflection>;
};

export type MobileLearnState = {
  progress: MobilePathProgress;
  notebook: MobileLearningNotebook;
};

export type MobileReviewItem = {
  id: string;
  index: number;
  title: string;
  reasons: readonly string[];
};

export type MobileNextLesson = {
  id: string;
  index: number;
  title: string;
  kind: 'continue' | 'review';
  reason: string;
};

export const RATE_WINDOW_INTERVALS = [1, 0.5, 0.1, 0.01] as const;

/** Verified five-step draft editorial path matching web M3-02a/M3-02b. */
export const mobileStarterPath: MobileLearningPath = {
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
      index: 1,
      title: 'Give quantities a relationship',
      subject: 'Mathematics',
      estimatedMinutes: 5,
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
      index: 2,
      title: 'Compare change over an interval',
      subject: 'Mathematics',
      estimatedMinutes: 5,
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
      index: 3,
      title: 'Look through a smaller window',
      subject: 'Mathematics',
      estimatedMinutes: 6,
      objective: 'Compare finite averages with the rate they approach.',
      explanation:
        'For f(t) = t², compare f(2 + h) with f(2). The average is 4 + h. It approaches 4 as positive h approaches zero; no calculation divides by zero.',
      activity:
        'Try the four interval sizes below. Say why the finite average at h = 0.1 differs from the limiting value.',
      hasRateWindowLab: true,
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
      index: 4,
      title: 'Build a total from a rate',
      subject: 'Mathematics',
      estimatedMinutes: 5,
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
      index: 5,
      title: 'Let the mathematics describe motion',
      subject: 'Physics',
      estimatedMinutes: 6,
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

export function checkMobilePractice(
  step: MobileLessonStep,
  input: string,
): 'correct' | 'retry' | 'invalid' {
  const value = input.trim();
  if (value.length > 24 || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) {
    return 'invalid';
  }
  const number = Number(value);
  if (!Number.isFinite(number) || Math.abs(number) > 1000000) return 'invalid';
  return Math.abs(number - step.practice.answer) <= step.practice.tolerance
    ? 'correct'
    : 'retry';
}

export function rateWindowSample(h: number) {
  if (
    !RATE_WINDOW_INTERVALS.includes(h as (typeof RATE_WINDOW_INTERVALS)[number])
  ) {
    throw new RangeError('Unsupported interval.');
  }
  return {
    h,
    end: Number((2 + h).toFixed(4)),
    average: Number((4 + h).toFixed(4)),
    limiting: 4,
  };
}

export function createEmptyProgress(): MobilePathProgress {
  return {
    path: mobileStarterPath.id,
    version: mobileStarterPath.version,
    current: mobileStarterPath.steps[0]!.id,
    steps: Object.fromEntries(
      mobileStarterPath.steps.map((step) => [
        step.id,
        { status: 'planned', practice: 'not-tried' },
      ]),
    ),
  };
}

export function createEmptyNotebook(): MobileLearningNotebook {
  return {
    path: mobileStarterPath.id,
    version: mobileStarterPath.version,
    steps: Object.fromEntries(
      mobileStarterPath.steps.map((step) => [
        step.id,
        { reflection: '', confidence: 'unset', revisit: false },
      ]),
    ),
  };
}

export function createEmptyLearnState(): MobileLearnState {
  return {
    progress: createEmptyProgress(),
    notebook: createEmptyNotebook(),
  };
}

export function updateMobileStep(
  progress: MobilePathProgress,
  id: string,
  patch: Partial<MobileStepProgress>,
): MobilePathProgress {
  const existing = progress.steps[id];
  if (!existing || !mobileStarterPath.steps.some((step) => step.id === id)) {
    throw new TypeError('Invalid path step.');
  }
  const nextStep: MobileStepProgress = { ...existing, ...patch };
  if (
    !['planned', 'started', 'completed', 'skipped'].includes(nextStep.status) ||
    !['not-tried', 'correct', 'retry'].includes(nextStep.practice)
  ) {
    throw new TypeError('Invalid step progress.');
  }
  return {
    ...progress,
    steps: {
      ...progress.steps,
      [id]: nextStep,
    },
  };
}

export function editMobileReflection(
  notebook: MobileLearningNotebook,
  id: string,
  patch: Partial<MobileLessonReflection>,
): MobileLearningNotebook {
  const existing = notebook.steps[id];
  if (!existing || !mobileStarterPath.steps.some((step) => step.id === id)) {
    throw new TypeError('Invalid learning record.');
  }
  const nextEntry: MobileLessonReflection = { ...existing, ...patch };
  if (
    typeof nextEntry.reflection !== 'string' ||
    nextEntry.reflection.length > MAX_REFLECTION_LENGTH ||
    nextEntry.reflection.includes('\0') ||
    typeof nextEntry.revisit !== 'boolean' ||
    !['unset', 'new', 'uncertain', 'comfortable'].includes(nextEntry.confidence)
  ) {
    throw new TypeError('Invalid learning record.');
  }
  return {
    ...notebook,
    steps: {
      ...notebook.steps,
      [id]: nextEntry,
    },
  };
}

export function computeCompletionSummary(progress: MobilePathProgress) {
  const total = mobileStarterPath.steps.length;
  const completed = mobileStarterPath.steps.filter(
    (step) => progress.steps[step.id]?.status === 'completed',
  ).length;
  return {
    completed,
    total,
    percent: Math.round((completed / total) * 100),
  };
}

export function computeLearningReview(
  progress: MobilePathProgress,
  notebook: MobileLearningNotebook,
): MobileReviewItem[] {
  return mobileStarterPath.steps.flatMap((step) => {
    const notes = notebook.steps[step.id];
    const prog = progress.steps[step.id];
    if (!notes || !prog) return [];
    const reasons = [
      ...(notes.revisit ? ['You chose to revisit this.'] : []),
      ...(prog.practice === 'retry'
        ? ['The last example needs another try.']
        : []),
      ...(notes.confidence === 'uncertain'
        ? ['You marked this as still uncertain.']
        : []),
    ];
    return reasons.length
      ? [{ id: step.id, index: step.index, title: step.title, reasons }]
      : [];
  });
}

export function computeNextLesson(
  progress: MobilePathProgress,
  notebook: MobileLearningNotebook,
): MobileNextLesson {
  const started = mobileStarterPath.steps.find(
    (step) => progress.steps[step.id]?.status === 'started',
  );
  const planned = mobileStarterPath.steps.find(
    (step) => progress.steps[step.id]?.status === 'planned',
  );
  const skipped = mobileStarterPath.steps.find(
    (step) => progress.steps[step.id]?.status === 'skipped',
  );
  const target = started ?? planned ?? skipped;
  if (target) {
    return {
      id: target.id,
      index: target.index,
      title: target.title,
      kind: 'continue',
      reason: started
        ? 'Pick up a lesson you started.'
        : planned
          ? 'The next unstarted investigation in this path.'
          : 'All remaining lessons were skipped. Return when you feel ready.',
    };
  }
  const review = computeLearningReview(progress, notebook);
  const firstReview = review[0];
  if (firstReview) {
    return {
      id: firstReview.id,
      index: firstReview.index,
      title: firstReview.title,
      kind: 'review',
      reason: 'Return to an idea on your review list.',
    };
  }
  const first = mobileStarterPath.steps[0]!;
  return {
    id: first.id,
    index: first.index,
    title: first.title,
    kind: 'review',
    reason:
      'All lessons are marked complete. Revisit a connection or explore the primary readings.',
  };
}
