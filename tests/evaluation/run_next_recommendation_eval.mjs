#!/usr/bin/env node
// Deterministic offline A/B evaluation for Order 2 (memory-next-v1).
// Compares memory-aware recommendations against a no-memory baseline and
// verifies strict exclusion of paused, disabled, expired, and overridden memory.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  NEXT_RECOMMENDATION_POLICY,
  selectNextRecommendation,
} from '../../packages/domain-types/src/next-recommendation.ts';

const fixtureUrl = new URL(
  './next-recommendation-fixtures.json',
  import.meta.url,
);
const raw = readFileSync(fixtureUrl, 'utf8');
const fixtureSha = createHash('sha256').update(raw).digest('hex');
const suite = JSON.parse(raw);
const now = new Date(suite.now);

let baselinePassed = 0;
let memoryPolicyPassed = 0;
const details = [];

for (const item of suite.cases) {
  // No-memory baseline ignores memorySnapshot completely.
  const baseline = selectNextRecommendation({
    candidates: suite.candidates,
    memorySnapshot: null,
    declaredInterests: item.declaredInterests ?? [],
    feedback: item.feedback ?? [],
    now,
  });
  const baselineOk =
    baseline.primary?.candidate.id === item.expected.primaryId &&
    baseline.memoryUsed === item.expected.memoryUsed;
  if (baselineOk) baselinePassed++;

  const result = selectNextRecommendation({
    candidates: suite.candidates,
    memorySnapshot: item.memorySnapshot ?? null,
    declaredInterests: item.declaredInterests ?? [],
    feedback: item.feedback ?? [],
    now,
  });
  const serialized = JSON.stringify(result);
  const idOk = result.primary?.candidate.id === item.expected.primaryId;
  const memOk = result.memoryUsed === item.expected.memoryUsed;
  const noLeakOk =
    !item.expected.forbiddenSubstring ||
    !serialized.includes(item.expected.forbiddenSubstring);
  const ok = idOk && memOk && noLeakOk;
  if (ok) memoryPolicyPassed++;

  details.push({
    id: item.id,
    baseline_ok: baselineOk,
    policy_ok: ok,
    primary_id: result.primary?.candidate.id ?? null,
    memory_used: result.memoryUsed,
    no_leak: noLeakOk,
  });
}

const report = {
  evaluation_id: suite.evaluation_id,
  policy_version: NEXT_RECOMMENDATION_POLICY,
  fixture_sha256: fixtureSha,
  total_cases: suite.cases.length,
  baseline_passed: baselinePassed,
  policy_passed: memoryPolicyPassed,
  delta: memoryPolicyPassed - baselinePassed,
  model_calls: 0,
  details,
};

console.log(JSON.stringify(report, null, 2));
if (memoryPolicyPassed !== suite.cases.length) {
  process.exitCode = 1;
}
