BEGIN;

ALTER TABLE commerce_provider_settlement_assets
 ADD COLUMN review_enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN session_enabled boolean NOT NULL DEFAULT false;

COMMIT;
