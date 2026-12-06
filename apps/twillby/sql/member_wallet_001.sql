CREATE TABLE external_wallet_payments (
  payment_hash text PRIMARY KEY,
  invoice text NOT NULL,
  amount_shannons bigint NOT NULL CHECK(amount_shannons>0),
  state text NOT NULL CHECK(state IN ('dispatching','ambiguous','settled','failed')),
  fee_shannons bigint,
  created_at timestamptz NOT NULL DEFAULT now()
);
