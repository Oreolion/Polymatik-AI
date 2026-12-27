import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NEXT_RECOMMENDATION_POLICY,
  selectNextRecommendation,
} from '../../packages/domain-types/src/next-recommendation.ts';

const NOW = new Date('2026-12-27T12:00:00.000Z');
const REV = '11111111-1111-4111-8111-111111111111';
const MEM_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MEM_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

/** @type {import('../../packages/domain-types/src/next-recommendation.ts').RecommendationCandidate[]} */
const candidates = [
  {
    id: 'feedback-intro',
    title: 'Introduction to Negative Feedback Loops',
    topic: 'Engineering',
    kind: 'Article',
    description:
      'Introductory overview of sensors, setpoints, and basic error correction.',
    href: '/learn#inquiry-studio',
    difficulty: 'introductory',
    tags: ['feedback', 'thermostat'],
  },
  {
    id: 'queue-control',
    title: 'Queue Control and Delayed Autoscaling',
    topic: 'Computing',
    kind: 'Interactive',
    description:
      'Apply delayed negative feedback and latency oscillations to distributed service queues.',
    href: '/resource/queue-control',
    difficulty: 'intermediate',
    tags: ['queue', 'feedback', 'latency', 'systems'],
  },
  {
    id: 'control-proofs',
    title: 'Formal Lyapunov Stability Proofs for Nonlinear Feedback',
    topic: 'Engineering',
    kind: 'Book',
    description:
      'Advanced rigorous stability analysis of nonlinear dynamical control systems.',
    href: '/resource/control-proofs',
    difficulty: 'advanced',
    tags: ['feedback', 'nonlinear', 'stability'],
  },
  {
    id: 'atoms-motion',
    title: 'Atoms in Motion',
    topic: 'Physics',
    kind: 'Chapter',
    description: 'Feynman lecture on atomic motion, heat, and pressure.',
    href: '/resource/atoms',
    difficulty: 'introductory',
    tags: ['physics', 'heat'],
  },
];

/** @param {Partial<import('../../packages/domain-types/src/memory.ts').MemoryListSnapshot>} [patch] @returns {import('../../packages/domain-types/src/memory.ts').MemoryListSnapshot} */
function snapshot(patch = {}) {
  return {
    memory_enabled: true,
    settings_revision: REV,
    items: [],
    ...patch,
  };
}

test('approved agent_context Memory changes the next suggestion and reports transparent provenance', () => {
  const withoutMemory = selectNextRecommendation({
    candidates,
    memorySnapshot: null,
    declaredInterests: ['Physics'],
    now: NOW,
  });
  assert.equal(withoutMemory.policyVersion, NEXT_RECOMMENDATION_POLICY);
  assert.equal(withoutMemory.memoryUsed, false);
  assert.equal(withoutMemory.primary?.candidate.id, 'atoms-motion');

  const withApprovedMemory = selectNextRecommendation({
    candidates,
    memorySnapshot: snapshot({
      items: [
        {
          memory_id: MEM_1,
          kind: 'goal',
          value:
            'Transfer delayed feedback oscillation to distributed service queues',
          origin: 'user_selected',
          confidence: 1,
          confirmed: true,
          source_ref: 'learn:feedback-oscillation',
          consent_scope: 'agent_context',
          observed_at: '2026-12-27T10:00:00.000Z',
          expires_at: null,
          revision: REV,
        },
      ],
    }),
    declaredInterests: ['Physics'],
    now: NOW,
  });
  assert.equal(withApprovedMemory.memoryUsed, true);
  assert.deepEqual(withApprovedMemory.usedMemoryIds, [MEM_1]);
  assert.equal(withApprovedMemory.primary?.candidate.id, 'queue-control');
  assert.equal(withApprovedMemory.primary?.basis, 'memory');
  assert.equal(withApprovedMemory.primary?.matchedMemory?.memory_id, MEM_1);
  assert.match(withApprovedMemory.primary?.reason ?? '', /confirmed Memory/i);
});

test('paused global memory, per-item disabled/profile scope, and expired items are strictly excluded while keeping a usable fallback', () => {
  const queueGoal = {
    memory_id: MEM_1,
    kind: /** @type {const} */ ('goal'),
    value:
      'Transfer delayed feedback oscillation to distributed service queues',
    origin: /** @type {const} */ ('user_selected'),
    confidence: 1,
    confirmed: true,
    source_ref: 'learn:feedback-oscillation',
    consent_scope: /** @type {const} */ ('agent_context'),
    observed_at: '2026-12-27T10:00:00.000Z',
    expires_at: null,
    revision: REV,
  };

  // 1. Global pause
  const paused = selectNextRecommendation({
    candidates,
    memorySnapshot: snapshot({ memory_enabled: false, items: [queueGoal] }),
    declaredInterests: ['Physics'],
    now: NOW,
  });
  assert.equal(paused.memoryStatus, 'paused');
  assert.equal(paused.memoryUsed, false);
  assert.deepEqual(paused.usedMemoryIds, []);
  assert.equal(paused.primary?.candidate.id, 'atoms-motion');
  assert.ok(
    !JSON.stringify(paused).includes(queueGoal.value),
    'paused memory text must never appear in recommendation output',
  );

  // 2. Per-item disabled scope & profile-only scope
  for (const scope of /** @type {const} */ (['disabled', 'profile'])) {
    const scoped = selectNextRecommendation({
      candidates,
      memorySnapshot: snapshot({
        items: [{ ...queueGoal, consent_scope: scope }],
      }),
      declaredInterests: ['Physics'],
      now: NOW,
    });
    assert.equal(scoped.memoryUsed, false);
    assert.equal(scoped.primary?.candidate.id, 'atoms-motion');
    assert.ok(!JSON.stringify(scoped).includes(queueGoal.value));
  }

  // 3. Expired item
  const expired = selectNextRecommendation({
    candidates,
    memorySnapshot: snapshot({
      items: [{ ...queueGoal, expires_at: '2026-12-26T00:00:00.000Z' }],
    }),
    declaredInterests: ['Physics'],
    now: NOW,
  });
  assert.equal(expired.memoryUsed, false);
  assert.equal(expired.primary?.candidate.id, 'atoms-motion');
});

test('confirmed corrected memory overrides unconfirmed inferred preference of the same kind', () => {
  const result = selectNextRecommendation({
    candidates,
    memorySnapshot: snapshot({
      items: [
        {
          memory_id: MEM_1,
          kind: 'goal',
          value: 'Formal Lyapunov stability proofs for nonlinear systems',
          origin: 'inferred',
          confidence: 0.9,
          confirmed: false,
          source_ref: null,
          consent_scope: 'agent_context',
          observed_at: '2026-12-27T11:00:00.000Z',
          expires_at: null,
          revision: REV,
        },
        {
          memory_id: MEM_2,
          kind: 'goal',
          value: 'Understand atomic motion and heat in physics',
          origin: 'user_corrected',
          confidence: 1,
          confirmed: true,
          source_ref: 'profile:edit',
          consent_scope: 'agent_context',
          observed_at: '2026-12-27T11:05:00.000Z',
          expires_at: null,
          revision: REV,
        },
      ],
    }),
    now: NOW,
  });
  assert.equal(result.primary?.candidate.id, 'atoms-motion');
  assert.equal(result.primary?.matchedMemory?.memory_id, MEM_2);
  assert.ok(!result.usedMemoryIds.includes(MEM_1));
});

test('Too advanced, Already know this, and Less like this controls steer recommendations predictably', () => {
  const tooAdvanced = selectNextRecommendation({
    candidates,
    memorySnapshot: null,
    declaredInterests: ['Engineering'],
    feedback: [
      {
        candidateId: 'control-proofs',
        signal: 'too_advanced',
        topic: 'Engineering',
        difficulty: 'advanced',
      },
    ],
    now: NOW,
  });
  assert.equal(tooAdvanced.primary?.candidate.id, 'feedback-intro');
  assert.match(
    tooAdvanced.primary?.whyDetails.join(' ') ?? '',
    /Too advanced/i,
  );

  const alreadyKnow = selectNextRecommendation({
    candidates,
    memorySnapshot: null,
    declaredInterests: ['Engineering'],
    feedback: [
      {
        candidateId: 'feedback-intro',
        signal: 'already_know',
        topic: 'Engineering',
        difficulty: 'introductory',
      },
    ],
    now: NOW,
  });
  assert.equal(alreadyKnow.primary?.candidate.id, 'control-proofs');

  const lessLike = selectNextRecommendation({
    candidates,
    memorySnapshot: null,
    declaredInterests: ['Engineering'],
    feedback: [
      {
        candidateId: 'feedback-intro',
        signal: 'less_like_this',
        topic: 'Engineering',
        tags: ['feedback'],
      },
    ],
    now: NOW,
  });
  assert.equal(lessLike.primary?.candidate.id, 'atoms-motion');
});

test('returns primary null cleanly when no eligible candidates remain', () => {
  const empty = selectNextRecommendation({
    candidates: candidates.slice(0, 1),
    memorySnapshot: null,
    feedback: [{ candidateId: 'feedback-intro', signal: 'less_like_this' }],
    now: NOW,
  });
  assert.equal(empty.primary, null);
  assert.deepEqual(empty.alternatives, []);
});

test('loadSuggestedNextContext stays usable when memory is unavailable and fails closed on account change', async () => {
  const { loadSuggestedNextContext } = await import(
    '../../apps/web/src/suggested-next.ts'
  );
  const fallback = await loadSuggestedNextContext('alice', {
    fetch: async (input) => {
      const url = String(input);
      if (url.includes('/api/account/v2/memory')) {
        return Response.json({ code: 'MEMORY_UNAVAILABLE' }, { status: 503 });
      }
      if (url.includes('/api/account/v2/interests')) {
        return Response.json({ status: 'selected', subjects: ['Physics'] });
      }
      return Response.json({ status: 'ready', items: [] });
    },
  });
  assert.equal(fallback.status, 'ready');
  if (fallback.status === 'ready') {
    assert.equal(fallback.memory, null);
    assert.equal(fallback.memoryUnavailable, true);
    assert.deepEqual(fallback.interests, ['Physics']);
    assert.ok(fallback.candidates.length >= 2);
  }

  const changed = await loadSuggestedNextContext('alice', {
    fetch: async () =>
      Response.json({ code: 'ACCOUNT_CHANGED' }, { status: 409 }),
  });
  assert.equal(changed.status, 'account-changed');
});
