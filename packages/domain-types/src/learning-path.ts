/** Editorial path contracts; no account authority or mastery is implied. */
export type PathStep = {
  id: string;
  title: string;
  subject: 'Mathematics' | 'Physics';
  objective: string;
  explanation: string;
  activity: string;
  readings: readonly {
    title: string;
    publisher: string;
    section: string;
    url: string;
  }[];
  catalogId?: string;
  practice: {
    question: string;
    unit: string;
    answer: number;
    tolerance: number;
    explanation: string;
  };
};
export type LearningPath = {
  id: string;
  version: string;
  title: string;
  description: string;
  prerequisites: readonly string[];
  outcomes: readonly string[];
  review: { status: 'draft'; checkedAt: string; humanReviewer: null };
  steps: readonly PathStep[];
};
export type StepProgress = {
  status: 'planned' | 'started' | 'completed' | 'skipped';
  practice: 'not-tried' | 'correct' | 'retry';
};
export type PathProgress = {
  path: string;
  version: string;
  current: string;
  steps: Record<string, StepProgress>;
};
