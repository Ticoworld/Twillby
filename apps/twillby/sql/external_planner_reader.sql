-- Apply in the provider test ledger after creating the dedicated login.
BEGIN;
CREATE OR REPLACE VIEW external_planner_receipts AS
SELECT unit.id, unit.payment_hash, unit.amount_shannons::text AS amount,
       agreement.resource_id, unit.delivery
  FROM provider_commerce_units AS unit
  JOIN provider_commerce_agreements AS agreement ON agreement.id = unit.agreement_id
 WHERE unit.state = 'paid'
   AND agreement.kind = 'resource'
   AND agreement.resource_id = 'e5b845a9-97f8-473c-b04b-e2d72a5a2909';

GRANT CONNECT ON DATABASE twillby_pudge_provider_test TO twillby_planner_reader;
GRANT USAGE ON SCHEMA public TO twillby_planner_reader;
GRANT SELECT ON external_planner_receipts TO twillby_planner_reader;
COMMIT;
