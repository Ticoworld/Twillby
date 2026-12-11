ALTER TABLE incentive_cycles ADD COLUMN confirmation_mode text NOT NULL DEFAULT 'integration'
  CHECK (confirmation_mode IN ('integration','merchant'));

CREATE TABLE merchant_incentive_passes (
  id uuid PRIMARY KEY,
  cycle_id uuid NOT NULL REFERENCES incentive_cycles,
  customer_id uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (cycle_id,customer_id)
);

ALTER TABLE incentive_events ADD COLUMN confirmed_by uuid REFERENCES users;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='twillby_pudge_app') THEN
    GRANT SELECT, INSERT ON merchant_incentive_passes TO twillby_pudge_app;
  END IF;
END
$$;
