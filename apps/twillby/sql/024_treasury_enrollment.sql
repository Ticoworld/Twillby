BEGIN;
-- Enrollment is an explicit delegation from an operator-admitted physical account.
CREATE TABLE treasury_enrollments (
 id uuid PRIMARY KEY, physical_account_id uuid NOT NULL REFERENCES physical_treasury_accounts,
 owner_id uuid NOT NULL REFERENCES users, community_id uuid NOT NULL REFERENCES communities,
 treasury_id uuid NOT NULL UNIQUE REFERENCES treasury_accounts,
 route_id text NOT NULL, custody_description text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(physical_account_id,community_id)
);
COMMIT;
