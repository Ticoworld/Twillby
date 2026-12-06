CREATE TABLE provider_orders (
  order_id uuid PRIMARY KEY,
  payment_hash text NOT NULL UNIQUE,
  amount bigint NOT NULL CHECK (amount > 0),
  state text NOT NULL CHECK (state IN ('creating','open','paid')),
  invoice text,
  created_at timestamptz NOT NULL DEFAULT now(),
  fulfilled_at timestamptz
);
