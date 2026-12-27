/**
 * Deterministic, explainable next-recommendation engine for Order 2 (Handoff V2).
 *
 * Invariants:
 * - Strictly reuses selectAgentMemoryContext() so paused global memory,
 *   per-item disabled/profile scopes, expired items, and deleted items are
 *   never read or cited.
 * - Confirmed user memory overrides unconfirmed inferred items of the same kind.
 * - Never infers competence from bookmarks; only explicit learner signals or
 *   recorded learning evidence affect difficulty/progression.
 * - Always remains usable with memory disabled or empty.
 * - Provides transparent "Why this?" provenance and respects "Too advanced",
 *   "Already know this", and "Less like this" controls.
 */

import {
  selectAgentMemoryContext,
  type AgentMemorySnippet,
  type MemoryListSnapshot,
} from '@polymatik/domain-types/memory';
import type { LearningEvidenceAttempt } from '@polymatik/domain-types/learning-evidence';

export const NEXT_RECOMMENDATION_POLICY = 'memory-next-v1';

export type CandidateDifficulty = 'introductory' | 'intermediate' | 'advanced';

export type RecommendationCandidate = {
  id: string;
  title: string;
  topic: string;
  kind: string;
  description: string;
  href: string;
  publisher?: string;
  difficulty?: CandidateDifficulty;
  tags?: readonly string[];
};

export type RecommendationSignal =
  | 'too_advanced'
  | 'already_know'
  | 'less_like_this'
  | 'helpful';

export type RecommendationFeedback = {
  candidateId: string;
  signal: RecommendationSignal;
  topic?: string;
  difficulty?: CandidateDifficulty;
  tags?: readonly string[];
};

export type RecommendationBasis =
  | 'memory'
  | 'learning-gap'
  | 'interest'
  | 'exploration';

export type MatchedMemoryProvenance = {
  memory_id: string;
  kind: AgentMemorySnippet['kind'];
  value: string;
  origin: AgentMemorySnippet['origin'];
  confirmed: boolean;
};

export type RecommendedNextItem = {
  candidate: RecommendationCandidate;
  score: number;
  basis: RecommendationBasis;
  reason: string;
  whyDetails: readonly string[];
  matchedMemory: MatchedMemoryProvenance | null;
};

export type NextRecommendationResult = {
  policyVersion: typeof NEXT_RECOMMENDATION_POLICY;
  memoryStatus: 'active' | 'paused' | 'none';
  memoryUsed: boolean;
  usedMemoryIds: readonly string[];
  primary: RecommendedNextItem | null;
  alternatives: readonly RecommendedNextItem[];
};

export type NextRecommendationInput = {
  candidates: readonly RecommendationCandidate[];
  memorySnapshot: MemoryListSnapshot | null;
  declaredInterests?: readonly string[];
  evidenceAttempts?: readonly LearningEvidenceAttempt[];
  feedback?: readonly RecommendationFeedback[];
  now?: Date;
};

const STOP_WORDS = new Set([
  'about',
  'after',
  'again',
  'being',
  'could',
  'every',
  'first',
  'from',
  'have',
  'into',
  'just',
  'learn',
  'learning',
  'more',
  'next',
  'only',
  'other',
  'over',
  'should',
  'some',
  'still',
  'that',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'through',
  'want',
  'what',
  'when',
  'where',
  'which',
  'while',
  'with',
  'would',
  'your',
]);

function tokenize(text: string): Set<string> {
  const tokens = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length >= 3 && !STOP_WORDS.has(raw)) {
      tokens.add(raw);
      if (raw.endsWith('s') && raw.length >= 5) {
        tokens.add(raw.slice(0, -1));
      }
    }
  }
  return tokens;
}

function candidateTokens(c: RecommendationCandidate): Set<string> {
  return tokenize(
    [c.title, c.topic, c.kind, c.description, ...(c.tags ?? [])].join(' '),
  );
}

function overlapCount(a: Set<string>, b: Set<string>): number {
  let hits = 0;
  for (const token of a) {
    if (b.has(token)) hits += 1;
  }
  return hits;
}

function isIntroductory(c: RecommendationCandidate): boolean {
  if (c.difficulty === 'introductory') return true;
  if (c.difficulty === 'intermediate' || c.difficulty === 'advanced')
    return false;
  return /\b(intro\w*|beginner|foundation\w*|primer|first|basics|overview)\b/i.test(
    `${c.title} ${c.description}`,
  );
}

function isAdvanced(c: RecommendationCandidate): boolean {
  if (c.difficulty === 'advanced') return true;
  if (c.difficulty === 'introductory') return false;
  return /\b(advanced|rigorous|graduate|deep dive|formal|proof|asymptotic)\b/i.test(
    `${c.title} ${c.description}`,
  );
}

function effectiveDifficulty(c: RecommendationCandidate): CandidateDifficulty {
  if (c.difficulty) return c.difficulty;
  if (isAdvanced(c)) return 'advanced';
  if (isIntroductory(c)) return 'introductory';
  return 'intermediate';
}

function desiredDepthFromMemory(
  snippets: readonly AgentMemorySnippet[],
): CandidateDifficulty | null {
  for (const snippet of snippets) {
    if (snippet.kind !== 'depth') continue;
    const lower = snippet.value.toLowerCase();
    if (
      /\b(intro|gentle|beginner|accessible|simple|foundational)\b/.test(lower)
    )
      return 'introductory';
    if (/\b(advanced|deep|rigorous|formal|research|technical)\b/.test(lower))
      return 'advanced';
    if (/\b(intermediate|applied|practical|balanced)\b/.test(lower))
      return 'intermediate';
  }
  return null;
}

function desiredFormatFromMemory(
  snippets: readonly AgentMemorySnippet[],
): string | null {
  for (const snippet of snippets) {
    if (snippet.kind !== 'format') continue;
    const lower = snippet.value.toLowerCase();
    for (const kind of [
      'video',
      'interactive',
      'book',
      'article',
      'course',
      'chapter',
    ]) {
      if (lower.includes(kind)) return kind;
    }
  }
  return null;
}

export function selectNextRecommendation(
  input: NextRecommendationInput,
): NextRecommendationResult {
  const memoryStatus: 'active' | 'paused' | 'none' =
    input.memorySnapshot === null
      ? 'none'
      : !input.memorySnapshot.memory_enabled
        ? 'paused'
        : 'active';

  // Single source of truth: disabled global memory, non-agent scopes, expired
  // items, and overridden unconfirmed items are stripped before scoring.
  const activeMemory =
    input.memorySnapshot && input.memorySnapshot.memory_enabled
      ? selectAgentMemoryContext(input.memorySnapshot, {
          ...(input.now ? { now: input.now } : {}),
        })
      : [];

  const feedback = input.feedback ?? [];
  const excludedIds = new Set(
    feedback.filter((f) => f.signal !== 'helpful').map((f) => f.candidateId),
  );
  const tooAdvancedTopics = new Set(
    feedback
      .filter((f) => f.signal === 'too_advanced' && f.topic)
      .map((f) => f.topic!.toLowerCase()),
  );
  const alreadyKnowTopics = new Set(
    feedback
      .filter((f) => f.signal === 'already_know' && f.topic)
      .map((f) => f.topic!.toLowerCase()),
  );
  const lessLikeTopics = new Set(
    feedback
      .filter((f) => f.signal === 'less_like_this' && f.topic)
      .map((f) => f.topic!.toLowerCase()),
  );
  const lessLikeTags = new Set(
    feedback
      .filter((f) => f.signal === 'less_like_this')
      .flatMap((f) => (f.tags ?? []).map((t) => t.toLowerCase())),
  );

  const declaredInterests = new Set(
    (input.declaredInterests ?? []).map((s) => s.toLowerCase()),
  );

  // Inspect latest learning evidence (Order 1) for active learning gaps or completed intro concepts.
  const attempts = input.evidenceAttempts ?? [];
  const latestAttempt = attempts.at(-1) ?? null;
  const gapKeywords = new Set<string>();
  if (latestAttempt) {
    if (latestAttempt.next_action === 'delayed-thermostat-exercise') {
      gapKeywords.add('delay');
      gapKeywords.add('thermostat');
      gapKeywords.add('feedback');
      gapKeywords.add('oscillation');
    } else if (latestAttempt.next_action === 'queue-transfer-exercise') {
      gapKeywords.add('queue');
      gapKeywords.add('transfer');
      gapKeywords.add('load');
      gapKeywords.add('system');
      gapKeywords.add('feedback');
    } else if (latestAttempt.next_action === 'revisit-feedback-loop') {
      gapKeywords.add('feedback');
      gapKeywords.add('loop');
      gapKeywords.add('intro');
    }
  }

  const desiredDepth = desiredDepthFromMemory(activeMemory);
  const desiredFormat = desiredFormatFromMemory(activeMemory);
  const memoryTokensList = activeMemory.map((snippet) => ({
    snippet,
    tokens: tokenize(snippet.value),
  }));

  const eligible = input.candidates.filter((c) => !excludedIds.has(c.id));
  if (eligible.length === 0) {
    return {
      policyVersion: NEXT_RECOMMENDATION_POLICY,
      memoryStatus,
      memoryUsed: false,
      usedMemoryIds: [],
      primary: null,
      alternatives: [],
    };
  }

  const scored: RecommendedNextItem[] = eligible.map((candidate) => {
    const tokens = candidateTokens(candidate);
    const topicLower = candidate.topic.toLowerCase();
    const difficulty = effectiveDifficulty(candidate);

    let score = 1; // deterministic baseline exploration floor
    let basis: RecommendationBasis = 'exploration';
    let matchedMemory: MatchedMemoryProvenance | null = null;
    let bestMemoryScore = 0;
    const whyDetails: string[] = [];

    // 1. Approved / active agent_context Memory signals
    for (const { snippet, tokens: memTokens } of memoryTokensList) {
      const hits = overlapCount(memTokens, tokens);
      const topicHit = snippet.value.toLowerCase().includes(topicLower);
      if (hits === 0 && !topicHit) continue;

      const confirmedBoost = snippet.confirmed ? 1.5 : 1;
      if (snippet.kind === 'semantic') {
        // Semantic memory notes what the learner already explained: avoid repeating introductory versions
        // and prefer deeper/transfer candidates on the same concept.
        if (difficulty === 'introductory') {
          score -= 4 * confirmedBoost;
          whyDetails.push(
            `Deprioritized introductory material because approved memory (${snippet.confirmed ? 'confirmed' : 'inferred'}) already covers this concept.`,
          );
        } else {
          const delta = (4 + hits * 2) * confirmedBoost;
          score += delta;
          if (delta > bestMemoryScore) {
            bestMemoryScore = delta;
            matchedMemory = {
              memory_id: snippet.memory_id,
              kind: snippet.kind,
              value: snippet.value,
              origin: snippet.origin,
              confirmed: snippet.confirmed,
            };
          }
        }
      } else {
        const kindWeight =
          snippet.kind === 'goal'
            ? 6
            : snippet.kind === 'interest' || snippet.kind === 'work'
              ? 4.5
              : 3.5;
        const delta =
          (kindWeight + hits * 2.5 + (topicHit ? 2 : 0)) * confirmedBoost;
        score += delta;
        if (delta > bestMemoryScore) {
          bestMemoryScore = delta;
          matchedMemory = {
            memory_id: snippet.memory_id,
            kind: snippet.kind,
            value: snippet.value,
            origin: snippet.origin,
            confirmed: snippet.confirmed,
          };
        }
      }
    }

    if (desiredDepth) {
      const depthSnippet = activeMemory.find((s) => s.kind === 'depth')!;
      if (difficulty === desiredDepth) {
        const delta = depthSnippet.confirmed ? 4 : 2.5;
        score += delta;
        whyDetails.push(
          `Matches your ${depthSnippet.confirmed ? 'confirmed' : 'inferred'} depth preference (${desiredDepth}).`,
        );
        if (!matchedMemory) {
          matchedMemory = {
            memory_id: depthSnippet.memory_id,
            kind: depthSnippet.kind,
            value: depthSnippet.value,
            origin: depthSnippet.origin,
            confirmed: depthSnippet.confirmed,
          };
        }
      } else if (desiredDepth === 'introductory' && difficulty === 'advanced') {
        score -= 3;
      }
    }

    if (desiredFormat && candidate.kind.toLowerCase() === desiredFormat) {
      const formatSnippet = activeMemory.find((s) => s.kind === 'format')!;
      score += formatSnippet.confirmed ? 3 : 2;
      whyDetails.push(`Matches your preferred format (${candidate.kind}).`);
      if (!matchedMemory) {
        matchedMemory = {
          memory_id: formatSnippet.memory_id,
          kind: formatSnippet.kind,
          value: formatSnippet.value,
          origin: formatSnippet.origin,
          confirmed: formatSnippet.confirmed,
        };
      }
    }

    if (matchedMemory) {
      basis = 'memory';
      whyDetails.unshift(
        `Informed by ${matchedMemory.confirmed ? 'confirmed' : 'inferred'} Memory (${matchedMemory.kind}): “${matchedMemory.value}”.`,
      );
    }

    // 2. Learning-gap / active inquiry signal (works even when Memory is paused/declined)
    if (gapKeywords.size > 0) {
      const gapHits = overlapCount(gapKeywords, tokens);
      if (gapHits > 0) {
        score += 4 + gapHits * 2;
        if (basis === 'exploration') basis = 'learning-gap';
        whyDetails.push(
          `Follows your active learning step (${latestAttempt?.next_action.replaceAll('-', ' ')}).`,
        );
      }
    }

    // 3. Declared interests from Profile
    if (declaredInterests.has(topicLower)) {
      score += 3;
      if (basis === 'exploration') basis = 'interest';
      whyDetails.push(`Matches your declared interest in ${candidate.topic}.`);
    }

    // 4. Explicit learner steering signals ("Too advanced", "Already know this", "Less like this")
    if (tooAdvancedTopics.has(topicLower)) {
      if (difficulty === 'introductory') {
        score += 4;
        whyDetails.push(
          'Shifted toward a gentler starting point after you marked an item “Too advanced”.',
        );
      } else if (difficulty === 'advanced') {
        score -= 6;
      }
    }
    if (alreadyKnowTopics.has(topicLower)) {
      if (difficulty === 'introductory') {
        score -= 5;
      } else {
        score += 3;
        whyDetails.push(
          'Advanced past introductory material after you marked an earlier item “Already know this”.',
        );
      }
    }
    if (
      lessLikeTopics.has(topicLower) ||
      (candidate.tags ?? []).some((t) => lessLikeTags.has(t.toLowerCase()))
    ) {
      score -= 8;
    }

    if (whyDetails.length === 0) {
      whyDetails.push(
        memoryStatus === 'paused'
          ? 'Memory is paused; offered as balanced open exploration.'
          : 'Offered as balanced open exploration outside your recent topics.',
      );
    }
    if (memoryStatus === 'paused') {
      whyDetails.push(
        'Saved Memory is currently paused and was excluded from this suggestion.',
      );
    }

    const reason =
      basis === 'memory' && matchedMemory
        ? `Because your ${matchedMemory.confirmed ? 'confirmed' : 'inferred'} Memory notes: “${matchedMemory.value}”`
        : basis === 'learning-gap'
          ? `Next step from your recent inquiry work (${candidate.topic})`
          : basis === 'interest'
            ? `Matches your declared interest in ${candidate.topic}`
            : memoryStatus === 'paused'
              ? `Open exploration in ${candidate.topic} (Memory paused)`
              : `Open exploration in ${candidate.topic}`;

    return {
      candidate,
      score,
      basis,
      reason,
      whyDetails,
      matchedMemory,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.candidate.id.localeCompare(b.candidate.id);
  });

  const primary = scored[0] ?? null;
  const alternatives = scored.slice(1, 3);
  const usedMemoryIds = [
    ...new Set(
      [primary, ...alternatives]
        .map((item) => item?.matchedMemory?.memory_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  return {
    policyVersion: NEXT_RECOMMENDATION_POLICY,
    memoryStatus,
    memoryUsed: usedMemoryIds.length > 0,
    usedMemoryIds,
    primary,
    alternatives,
  };
}
