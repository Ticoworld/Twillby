BEGIN;
ALTER TABLE commerce_offers DROP CONSTRAINT commerce_offers_kind_check;
ALTER TABLE commerce_offers ADD CHECK(kind IN ('session','review','resource'));
ALTER TABLE commerce_offers ADD COLUMN resource_id uuid;
ALTER TABLE commerce_offers ADD CHECK((kind='resource')=(resource_id IS NOT NULL));
ALTER TABLE owner_wallet_authorizations DROP CONSTRAINT owner_wallet_authorizations_kind_check;
ALTER TABLE owner_wallet_authorizations ADD CHECK(kind IN ('session','review','resource'));
COMMIT;
