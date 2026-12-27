import type { MemoryListSnapshot } from '@polymatik/domain-types/memory';
import type { RecommendationCandidate } from '@polymatik/domain-types/next-recommendation';
import { AccountMemoryError, loadAccountMemory } from './account-memory.ts';
import { accountInterests } from './account-interests.ts';
import { readBrowserCatalog } from './catalog-browser.ts';
import type { WebResource } from './catalog.ts';

export const LEARNING_CANDIDATES: readonly RecommendationCandidate[] = [
  {
    id: 'learn-feedback-oscillation',
    title: 'Why can a system that corrects errors still oscillate?',
    topic: 'Engineering',
    kind: 'Interactive',
    description:
      'Explain negative feedback without hints, test delayed thermostat readings, and transfer the mechanism to service queues.',
    href: '/learn#inquiry-studio',
    publisher: 'Polymatik Inquiry Studio',
    difficulty: 'intermediate',
    tags: [
      'feedback',
      'oscillation',
      'thermostat',
      'delay',
      'queue',
      'systems',
    ],
  },
  {
    id: 'learn-functions-to-motion',
    title: 'From a rule to a moving world',
    topic: 'Mathematics',
    kind: 'Course',
    description:
      'Five guided investigations connecting functions, average rates, shrinking windows, accumulation, and signed motion.',
    href: '/learn',
    publisher: 'Polymatik Learning Path',
    difficulty: 'introductory',
    tags: ['functions', 'calculus', 'rate', 'motion', 'physics'],
  },
];

export function buildCatalogCandidates(
  resources: readonly WebResource[],
): RecommendationCandidate[] {
  const fromCatalog: RecommendationCandidate[] = resources.map((resource) => ({
    id: resource.id,
    title: resource.title,
    topic: resource.topic,
    kind: resource.kind,
    description: resource.description,
    href: `/resource/${encodeURIComponent(resource.id)}?from=account-library`,
    publisher: resource.publisher,
    tags: [
      resource.topic,
      resource.kind,
      ...('secondary_subjects' in resource ? resource.secondary_subjects : []),
    ],
  }));
  const seen = new Set(fromCatalog.map((c) => c.id));
  const combined = [...fromCatalog];
  for (const item of LEARNING_CANDIDATES) {
    if (!seen.has(item.id)) combined.push(item);
  }
  return combined;
}

export type SuggestedNextLoadResult =
  | {
      status: 'ready';
      memory: MemoryListSnapshot | null;
      interests: readonly string[];
      candidates: RecommendationCandidate[];
      memoryUnavailable: boolean;
    }
  | { status: 'account-changed' }
  | { status: 'unavailable' };

export async function loadSuggestedNextContext(
  accountId: string,
  options: {
    signal?: AbortSignal;
    fetch?: typeof fetch;
    includeLearningCandidates?: boolean;
  } = {},
): Promise<SuggestedNextLoadResult> {
  const transport = options.fetch ?? fetch;
  const signal = options.signal;

  let memory: MemoryListSnapshot | null = null;
  let memoryUnavailable = false;
  let interests: readonly string[] = [];

  try {
    memory = await loadAccountMemory({
      accountId,
      ...(signal ? { signal } : {}),
      fetch: transport,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (
      error instanceof AccountMemoryError &&
      ['UNAUTHORIZED', 'ACCOUNT_CHANGED'].includes(error.code)
    ) {
      return { status: 'account-changed' };
    }
    memoryUnavailable = true;
  }

  try {
    const prefs = await accountInterests('GET', undefined, {
      accountId,
      expanded: true,
      ...(signal ? { signal } : {}),
      fetch: transport,
    });
    if (prefs.status === 'selected') {
      interests = prefs.subjects;
    }
  } catch (error) {
    if (signal?.aborted) throw error;
    if (
      error &&
      typeof error === 'object' &&
      'status' in error &&
      [401, 409].includes(Number((error as { status: unknown }).status))
    ) {
      return { status: 'account-changed' };
    }
  }

  const catalog = await readBrowserCatalog({ limit: 10 }, signal, transport);
  if (signal?.aborted) return { status: 'unavailable' };

  const catalogResources = catalog.status === 'ready' ? catalog.items : [];
  const candidates =
    options.includeLearningCandidates === false
      ? catalogResources.map((resource) => ({
          id: resource.id,
          title: resource.title,
          topic: resource.topic,
          kind: resource.kind,
          description: resource.description,
          href: `/resource/${encodeURIComponent(resource.id)}?from=account-library`,
          publisher: resource.publisher,
          tags: [
            resource.topic,
            resource.kind,
            ...('secondary_subjects' in resource
              ? resource.secondary_subjects
              : []),
          ],
        }))
      : buildCatalogCandidates(catalogResources);

  if (candidates.length === 0) return { status: 'unavailable' };

  return {
    status: 'ready',
    memory,
    interests,
    candidates,
    memoryUnavailable,
  };
}
