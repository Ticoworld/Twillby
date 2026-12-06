BEGIN;

ALTER TABLE member_payment_accounts
  ADD COLUMN control_verified_at timestamptz,
  ADD COLUMN account_kind text NOT NULL DEFAULT 'hosted_browser'
    CHECK(account_kind IN ('hosted_browser','external_fiber'));

CREATE TABLE member_account_challenges (
  id uuid PRIMARY KEY,
  member_id uuid NOT NULL REFERENCES users(id),
  network text NOT NULL CHECK(network IN ('isolated-devnet','pudge-testnet')),
  destination text NOT NULL CHECK(destination ~ '^(02|03)[0-9a-f]{64}$'),
  description text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  proof_payment_hash text UNIQUE
);
CREATE INDEX member_account_challenges_member ON member_account_challenges(member_id,created_at);

COMMIT;
