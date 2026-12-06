BEGIN;

-- A receiver identity must not be simultaneously represented as two members.
CREATE UNIQUE INDEX member_payment_account_owner_identity
  ON member_payment_accounts(network,lower(fiber_public_key));

ALTER TABLE reward_payout_attempts
  ADD COLUMN idempotency_key text,
  ADD COLUMN destination text,
  ADD COLUMN invoice_expires_at timestamptz,
  ADD COLUMN max_fee_shannons bigint NOT NULL DEFAULT 0 CHECK(max_fee_shannons >= 0);

-- Preserve any historical attempt identifiers when applying this additive migration.
UPDATE reward_payout_attempts
SET idempotency_key=reference
WHERE idempotency_key IS NULL;

ALTER TABLE reward_payout_attempts
  ALTER COLUMN idempotency_key SET NOT NULL;

ALTER TABLE reward_payout_attempts
  ADD CONSTRAINT reward_payout_idempotency_key_length
    CHECK(length(idempotency_key) BETWEEN 1 AND 128),
  ADD CONSTRAINT reward_payout_destination_format
    CHECK(destination IS NULL OR destination ~ '^(02|03)[0-9a-f]{64}$');

CREATE UNIQUE INDEX reward_payout_idempotency
  ON reward_payout_attempts(reward_id,idempotency_key);
CREATE UNIQUE INDEX one_active_reward_payout
  ON reward_payout_attempts(reward_id)
  WHERE state IN ('prepared','dispatching','ambiguous');

COMMIT;
