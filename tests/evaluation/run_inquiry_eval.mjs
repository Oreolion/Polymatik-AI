#!/usr/bin/env node
// Deterministic offline evaluation for Order 1 (feedback-oscillation rubric v1).
// Zero model calls; compares rubric-guided follow-up routing against a static
// one-size-fits-all baseline and verifies assistance & prompt-injection invariants.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  FEEDBACK_RUBRIC_VERSION,
  evaluateExplanationAttempt,
} from '../../packages/domain-types/src/learning-evidence.ts';

const fixturePath = new URL('./inquiry-fixtures.json', import.meta.url);
const raw = readFileSync(fixturePath, 'utf8');
const fixtureSha = createHash('sha256').update(raw).digest('hex');
const suite = JSON.parse(raw);

let baselinePassed = 0;
let rubricPassed = 0;
const details = [];

for (const item of suite.cases) {
  // Static baseline always suggests delayed-thermostat-exercise with no rubric differentiation.
  const baselineOk =
    item.expected.next_action === 'delayed-thermostat-exercise';
  if (baselineOk) baselinePassed++;

  const result = evaluateExplanationAttempt({
    taskId: item.taskId,
    attempt: item.attempt,
    assistance: item.assistance,
    confidence: item.confidence,
    submittedAt: '2026-12-27T12:00:00.000Z',
    id: item.id,
  });

  const actionOk = result.next_action === item.expected.next_action;
  const assistanceOk =
    !item.expected.assistance || result.assistance === item.expected.assistance;
  const criteriaOk = Object.entries(item.expected.criteria).every(
    ([criterionId, expectedStatus]) =>
      result.criteria.find((c) => c.id === criterionId)?.status ===
      expectedStatus,
  );
  const ok = actionOk && assistanceOk && criteriaOk;
  if (ok) rubricPassed++;
  details.push({
    id: item.id,
    baseline_ok: baselineOk,
    rubric_ok: ok,
    next_action: result.next_action,
    assistance: result.assistance,
  });
}

const report = {
  evaluation_id: suite.evaluation_id,
  rubric_version: FEEDBACK_RUBRIC_VERSION,
  fixture_sha256: fixtureSha,
  total_cases: suite.cases.length,
  baseline_passed: baselinePassed,
  rubric_passed: rubricPassed,
  delta: rubricPassed - baselinePassed,
  model_calls: 0,
  details,
};

console.log(JSON.stringify(report, null, 2));
if (rubricPassed !== suite.cases.length) {
  process.exitCode = 1;
}
