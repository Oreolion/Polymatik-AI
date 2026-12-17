import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHECKSUM_0010,
  CHECKSUM_0011,
  applyStudyAndFeedPolicy,
  devStudyFeedPlan,
  loadElevenMigrations,
  verifyFeedPolicyConstraint,
} from '../../scripts/dev-study-feed-rollout.mjs';

test('devStudyFeedPlan pins exact 0010/0011 checksums and forbids production', async () => {
  const plan = await devStudyFeedPlan();
  assert.equal(plan.child_branch_id, 'br-muddy-bar-zayn69jl');
  assert.equal(plan.development_branch_id, 'br-noisy-poetry-zaka8dav');
  assert.deepEqual(plan.migrations, [
    { version: '0010', checksum: CHECKSUM_0010 },
    { version: '0011', checksum: CHECKSUM_0011 },
  ]);
  assert.equal(plan.production_allowed, false);
  assert.equal(plan.database_inspected, false);
});

test('applyStudyAndFeedPolicy applies pending 0010+0011 atomically, skips already-applied migrations, and verifies constraint', async () => {
  const migrations = await loadElevenMigrations();

  /** @param {number} appliedCount */
  const makeClient = (appliedCount) => {
    /** @type {string[]} */
    const sqls = [];
    return {
      sqls,
      /** @param {string} sql */
      async query(sql) {
        sqls.push(sql);
        if (sql.includes('rollout:identity')) {
          return { rows: [{ database: 'neondb', role: 'neondb_owner' }] };
        }
        if (sql.includes('rollout:ledger')) {
          return {
            rows: migrations
              .slice(0, appliedCount)
              .map(({ version, checksum }) => ({ version, checksum })),
          };
        }
        if (sql.includes('pg_get_constraintdef')) {
          return {
            rows: [
              {
                def: "CHECK ((policy = ANY (ARRAY['subjects-v1'::text, 'interest-pool-v2'::text])))",
              },
            ],
          };
        }
        return { rows: [] };
      },
    };
  };

  // Fresh development branch (0001..0009): applies both 0010 and 0011.
  const devClient = makeClient(9);
  const devResult = await applyStudyAndFeedPolicy(devClient, {
    inspect: async () => ({ data: { ok: true }, roles: [] }),
    schema: async () => {},
  });
  assert.deepEqual(devResult, {
    commit_state: 'committed',
    applied: ['0010', '0011'],
  });

  // Child branch (0001..0010 already applied): applies only 0011.
  const childClient = makeClient(10);
  const childResult = await applyStudyAndFeedPolicy(childClient, {
    inspect: async () => ({ data: { ok: true }, roles: [] }),
    schema: async () => {},
  });
  assert.deepEqual(childResult, {
    commit_state: 'committed',
    applied: ['0011'],
  });

  // Constraint verifier accepts widened check and rejects v1-only check.
  const okDef = await verifyFeedPolicyConstraint(childClient);
  assert.match(okDef, /interest-pool-v2/);
  await assert.rejects(
    verifyFeedPolicyConstraint({
      async query() {
        return { rows: [{ def: "CHECK ((policy = 'subjects-v1'::text))" }] };
      },
    }),
    /FEED_POLICY_CONSTRAINT_MISSING/,
  );
});
