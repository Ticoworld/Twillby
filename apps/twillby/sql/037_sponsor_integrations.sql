CREATE TABLE sponsor_integrations (
  id uuid PRIMARY KEY,
  programme_id uuid NOT NULL REFERENCES programmes,
  organizer_id uuid NOT NULL REFERENCES users,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  secret_hash text NOT NULL UNIQUE,
  spending_limit bigint NOT NULL CHECK (spending_limit > 0),
  offer_terms jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX sponsor_integrations_programme_idx ON sponsor_integrations(programme_id);
