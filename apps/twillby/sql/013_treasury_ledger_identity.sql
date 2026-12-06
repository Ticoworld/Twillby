BEGIN;
CREATE TABLE treasury_ledger_identity (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  ledger_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid()
);
INSERT INTO treasury_ledger_identity(singleton) VALUES(true);
COMMIT;
