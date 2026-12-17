-- Additive, explicit development rollout only. Preserves all 0001-0010 migrations and existing feed batches.
ALTER TABLE polymatik.feed_batches
  DROP CONSTRAINT IF EXISTS feed_batches_policy_check;

ALTER TABLE polymatik.feed_batches
  ADD CONSTRAINT feed_batches_policy_check
  CHECK (policy IN ('subjects-v1', 'interest-pool-v2'));
