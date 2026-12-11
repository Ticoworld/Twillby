ALTER TABLE provider_commerce_agreements
  ADD COLUMN settlement_asset_id text NOT NULL DEFAULT 'CKB'
    CHECK (settlement_asset_id = 'CKB' OR settlement_asset_id ~ '^udt:[0-9a-f]{64}$');

