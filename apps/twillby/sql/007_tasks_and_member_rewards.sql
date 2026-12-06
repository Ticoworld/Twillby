BEGIN;

ALTER TABLE programmes
  ADD COLUMN task_reserved bigint NOT NULL DEFAULT 0 CHECK(task_reserved >= 0),
  ADD CONSTRAINT programmes_total_allocation_check
    CHECK(reserved + spent + task_reserved <= allocation);

CREATE TABLE tasks (
  id uuid PRIMARY KEY,
  programme_id uuid NOT NULL REFERENCES programmes(id),
  created_by uuid NOT NULL REFERENCES users(id),
  title text NOT NULL CHECK(length(title) BETWEEN 1 AND 120),
  description text NOT NULL CHECK(length(description) BETWEEN 1 AND 10000),
  reward_each bigint NOT NULL CHECK(reward_each > 0),
  max_awards integer NOT NULL CHECK(max_awards BETWEEN 1 AND 1000),
  reward_budget bigint NOT NULL CHECK(reward_budget = reward_each * max_awards),
  reserved_shannons bigint NOT NULL DEFAULT 0 CHECK(reserved_shannons >= 0),
  approved_awards integer NOT NULL DEFAULT 0 CHECK(approved_awards >= 0 AND approved_awards <= max_awards),
  released_shannons bigint NOT NULL DEFAULT 0 CHECK(released_shannons >= 0),
  state text NOT NULL CHECK(state IN ('draft','published','closed')),
  closes_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK(reserved_shannons + released_shannons <= reward_budget)
);
CREATE INDEX tasks_programme_state_idx ON tasks(programme_id,state,created_at DESC);

CREATE TABLE task_submissions (
  id uuid PRIMARY KEY,
  task_id uuid NOT NULL REFERENCES tasks(id),
  member_id uuid NOT NULL REFERENCES users(id),
  idempotency_key text NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 128),
  contribution text NOT NULL CHECK(length(contribution) BETWEEN 20 AND 10000),
  state text NOT NULL CHECK(state IN ('submitted','approved','rejected')),
  reviewed_by uuid REFERENCES users(id),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  UNIQUE(task_id,member_id),
  UNIQUE(member_id,idempotency_key)
);
CREATE INDEX task_submissions_review_idx ON task_submissions(task_id,state,submitted_at);

CREATE TABLE member_payment_accounts (
  id uuid PRIMARY KEY,
  member_id uuid NOT NULL REFERENCES users(id),
  network text NOT NULL CHECK(network IN ('pudge-testnet','isolated-devnet','mainnet')),
  fiber_public_key text NOT NULL CHECK(fiber_public_key ~ '^(02|03)[0-9a-fA-F]{64}$'),
  state text NOT NULL CHECK(state IN ('provisioning','ready','suspended','closed')),
  inbound_capacity_shannons bigint NOT NULL DEFAULT 0 CHECK(inbound_capacity_shannons >= 0),
  verification_evidence jsonb NOT NULL DEFAULT '{}',
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(member_id,network),
  CHECK(state <> 'ready' OR (inbound_capacity_shannons > 0 AND verified_at IS NOT NULL))
);

CREATE TABLE member_rewards (
  id uuid PRIMARY KEY,
  task_id uuid NOT NULL REFERENCES tasks(id),
  submission_id uuid NOT NULL UNIQUE REFERENCES task_submissions(id),
  member_id uuid NOT NULL REFERENCES users(id),
  member_account_id uuid REFERENCES member_payment_accounts(id),
  amount_shannons bigint NOT NULL CHECK(amount_shannons > 0),
  state text NOT NULL CHECK(state IN ('approved_unpaid','payout_pending','ambiguous','paid','cancelled')),
  approved_by uuid NOT NULL REFERENCES users(id),
  approved_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(state <> 'paid' OR paid_at IS NOT NULL)
);
CREATE INDEX member_rewards_member_idx ON member_rewards(member_id,created_at DESC);

CREATE TABLE reward_payout_attempts (
  id uuid PRIMARY KEY,
  reward_id uuid NOT NULL REFERENCES member_rewards(id),
  attempt_number integer NOT NULL CHECK(attempt_number >= 1),
  reference text NOT NULL UNIQUE,
  receiver_invoice text,
  payment_hash text UNIQUE,
  amount_shannons bigint NOT NULL CHECK(amount_shannons > 0),
  fee_shannons bigint CHECK(fee_shannons >= 0),
  state text NOT NULL CHECK(state IN ('prepared','dispatching','ambiguous','settled','failed')),
  evidence jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(reward_id,attempt_number)
);

COMMIT;
