ALTER TABLE commerce_sponsorships DROP CONSTRAINT commerce_sponsorships_allowance_id_offer_id_key;
CREATE UNIQUE INDEX commerce_allowance_offer_term_idx
 ON commerce_sponsorships(allowance_id,offer_id,expires_at) WHERE allowance_id IS NOT NULL;

CREATE TABLE customer_allowance_adjustments (
 allowance_id uuid NOT NULL REFERENCES customer_allowances,
 request_key text NOT NULL,
 organizer_id uuid NOT NULL REFERENCES users,
 terms jsonb NOT NULL,
 result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(allowance_id,request_key)
);
