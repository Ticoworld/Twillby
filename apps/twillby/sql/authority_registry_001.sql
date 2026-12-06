-- Dedicated registry database, owned by the migration/operator role.
-- Runtime readers receive SELECT only. No automatic authority expiration.
CREATE TABLE treasury_ledger_admissions (
  network_genesis text NOT NULL,
  node_public_key text NOT NULL,
  asset text NOT NULL CHECK(asset='CKB'),
  ledger_id uuid NOT NULL,
  database_fingerprint text NOT NULL CHECK(database_fingerprint ~ '^[0-9a-f]{64}$'),
  state text NOT NULL CHECK(state IN ('active','fenced')),
  admitted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(network_genesis,node_public_key,asset)
);
CREATE TABLE treasury_authority_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  event_type text NOT NULL,
  evidence jsonb NOT NULL
);
