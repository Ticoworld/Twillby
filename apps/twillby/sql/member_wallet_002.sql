CREATE TABLE external_wallet_closures (
  channel_id text PRIMARY KEY,
  requested_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL CHECK(state IN ('claimed','acknowledged','ambiguous'))
);
