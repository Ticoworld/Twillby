BEGIN;
ALTER TABLE commerce_offers DROP CONSTRAINT commerce_offers_outcome_authority_check;
ALTER TABLE commerce_offers ADD CONSTRAINT commerce_offers_outcome_authority_check
  CHECK (outcome_authority IN ('requester', 'organizer', 'provider_checker', 'product_verifier'));
CREATE TABLE product_verified_reviews (
  case_id uuid PRIMARY KEY REFERENCES sponsor_activation_cases,
  agreement_id uuid NOT NULL UNIQUE REFERENCES commerce_agreements
);
COMMIT;
