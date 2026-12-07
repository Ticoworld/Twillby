BEGIN;
-- One recovery of the pinned native durable opening, never a payment/funding retry.
ALTER TABLE browser_wallet_provisionings ADD COLUMN response_recovery_claimed_at timestamptz;
CREATE FUNCTION freeze_browser_opening_response_recovery() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF OLD.response_recovery_claimed_at IS NOT NULL AND NEW.response_recovery_claimed_at IS DISTINCT FROM OLD.response_recovery_claimed_at THEN RAISE EXCEPTION 'Opening response recovery claim is immutable'; END IF;
 IF OLD.response_recovery_claimed_at IS NULL AND NEW.response_recovery_claimed_at IS NOT NULL AND (OLD.state<>'ambiguous' OR OLD.result IS NOT NULL OR OLD.channel_id IS NOT NULL OR OLD.funding_claimed_at IS NOT NULL) THEN RAISE EXCEPTION 'Only an unbound unfunded opening response may be recovered'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER browser_opening_response_recovery BEFORE UPDATE ON browser_wallet_provisionings FOR EACH ROW EXECUTE FUNCTION freeze_browser_opening_response_recovery();
COMMIT;
