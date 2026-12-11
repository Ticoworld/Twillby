BEGIN;
ALTER TABLE treasury_ledger_admissions
  DROP CONSTRAINT treasury_ledger_admissions_asset_check,
  ADD CONSTRAINT treasury_ledger_admissions_asset_check
    CHECK (asset = 'CKB' OR asset ~ '^udt:[0-9a-f]{64}$');
COMMIT;
