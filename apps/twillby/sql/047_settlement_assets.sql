BEGIN;

CREATE TABLE settlement_assets (
  id text PRIMARY KEY,
  symbol text NOT NULL CHECK (length(symbol) BETWEEN 1 AND 16),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  decimals smallint NOT NULL CHECK (decimals BETWEEN 0 AND 38),
  kind text NOT NULL CHECK (kind IN ('native', 'udt')),
  network_genesis text,
  type_script jsonb,
  enabled boolean NOT NULL DEFAULT false,
  CHECK (
    (id = 'CKB' AND kind = 'native' AND decimals = 8 AND network_genesis IS NULL AND type_script IS NULL)
    OR
    (id ~ '^udt:[0-9a-f]{64}$' AND kind = 'udt' AND network_genesis IS NOT NULL
      AND network_genesis ~ '^0x[0-9a-f]{64}$' AND type_script IS NOT NULL
      AND jsonb_typeof(type_script) = 'object')
  ),
  UNIQUE (network_genesis, type_script)
);

INSERT INTO settlement_assets (id, symbol, name, decimals, kind, enabled)
VALUES ('CKB', 'CKB', 'Nervos CKB', 8, 'native', true);

CREATE FUNCTION protect_settlement_asset_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.id, NEW.kind, NEW.decimals, NEW.network_genesis, NEW.type_script)
     IS DISTINCT FROM ROW(OLD.id, OLD.kind, OLD.decimals, OLD.network_genesis, OLD.type_script) THEN
    RAISE EXCEPTION 'Settlement asset identity is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER settlement_asset_identity_guard BEFORE UPDATE ON settlement_assets
FOR EACH ROW EXECUTE FUNCTION protect_settlement_asset_identity();

ALTER TABLE treasury_accounts
  ADD COLUMN settlement_asset_id text NOT NULL DEFAULT 'CKB' REFERENCES settlement_assets(id),
  ADD CONSTRAINT treasury_settlement_asset_identity UNIQUE (id, settlement_asset_id);

ALTER TABLE physical_treasury_accounts
  DROP CONSTRAINT physical_treasury_accounts_asset_check,
  ADD CONSTRAINT physical_treasury_settlement_asset_fk FOREIGN KEY (asset) REFERENCES settlement_assets(id),
  ADD CONSTRAINT physical_treasury_settlement_asset_identity UNIQUE (id, asset);

ALTER TABLE treasury_accounts
  ADD CONSTRAINT treasury_physical_asset_fk FOREIGN KEY (physical_account_id, settlement_asset_id)
    REFERENCES physical_treasury_accounts (id, asset);

ALTER TABLE programmes
  ADD COLUMN settlement_asset_id text NOT NULL DEFAULT 'CKB' REFERENCES settlement_assets(id),
  ADD CONSTRAINT programme_treasury_asset_fk FOREIGN KEY (treasury_id, settlement_asset_id)
    REFERENCES treasury_accounts (id, settlement_asset_id);

ALTER TABLE programmes ADD CONSTRAINT programme_settlement_asset_identity UNIQUE (id, settlement_asset_id);

ALTER TABLE commerce_agreements
  ADD COLUMN settlement_asset_id text NOT NULL DEFAULT 'CKB',
  ADD CONSTRAINT commerce_agreement_programme_asset_fk FOREIGN KEY (programme_id, settlement_asset_id)
    REFERENCES programmes (id, settlement_asset_id),
  ADD CONSTRAINT commerce_agreement_physical_asset_fk FOREIGN KEY (physical_account_id, settlement_asset_id)
    REFERENCES physical_treasury_accounts (id, asset);

CREATE FUNCTION protect_programme_settlement_asset() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.settlement_asset_id IS DISTINCT FROM OLD.settlement_asset_id THEN
    RAISE EXCEPTION 'Programme settlement asset is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER programme_settlement_asset_guard BEFORE UPDATE OF settlement_asset_id ON programmes
FOR EACH ROW EXECUTE FUNCTION protect_programme_settlement_asset();

CREATE TABLE commerce_provider_settlement_assets (
  profile_id uuid NOT NULL REFERENCES commerce_provider_profiles(id),
  asset_id text NOT NULL REFERENCES settlement_assets(id),
  PRIMARY KEY (profile_id, asset_id)
);

COMMIT;

