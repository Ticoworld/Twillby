BEGIN;
ALTER TABLE browser_wallet_provisionings
 ADD COLUMN abandoned_at timestamptz,
 ADD CONSTRAINT abandoned_browser_opening_is_unsigned CHECK (
  abandoned_at IS NULL OR (state='acknowledged' AND signed_funding_tx IS NULL
   AND funding_tx_hash IS NULL AND funding_claimed_at IS NULL AND verified_close_hash IS NULL)
 );
DROP INDEX browser_wallet_one_unretired_per_tenant;
CREATE UNIQUE INDEX browser_wallet_one_unretired_per_tenant
 ON browser_wallet_provisionings (tenant_id) WHERE verified_close_hash IS NULL AND abandoned_at IS NULL;

CREATE FUNCTION freeze_abandoned_browser_opening() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.abandoned_at IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN
  RAISE EXCEPTION 'Abandoned browser opening is immutable';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER browser_abandoned_opening_freeze BEFORE UPDATE ON browser_wallet_provisionings
 FOR EACH ROW EXECUTE FUNCTION freeze_abandoned_browser_opening();
COMMIT;
