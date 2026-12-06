BEGIN;
ALTER TABLE treasury_dispatch_claims ADD COLUMN authorization_expires_at timestamptz;

CREATE FUNCTION bind_physical_dispatch_expiry() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.source_kind='sponsored_order' THEN
  SELECT p.expires_at INTO NEW.authorization_expires_at FROM orders o JOIN passes p ON p.id=o.pass_id WHERE o.id=NEW.source_id;
 ELSE
  SELECT invoice_expires_at INTO NEW.authorization_expires_at FROM reward_payout_attempts WHERE id=NEW.source_id;
 END IF;
 IF NEW.authorization_expires_at IS NULL THEN RAISE EXCEPTION 'Dispatch authorization expiry unavailable'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER physical_dispatch_expiry BEFORE INSERT ON treasury_dispatch_claims FOR EACH ROW EXECUTE FUNCTION bind_physical_dispatch_expiry();

-- Binding changes cannot move an existing liability out of the canonical sum.
CREATE FUNCTION protect_physical_treasury_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.physical_account_id IS DISTINCT FROM OLD.physical_account_id AND OLD.physical_account_id IS NOT NULL THEN
  RAISE EXCEPTION 'Physical treasury binding is immutable';
 END IF;
 IF NEW.physical_account_id IS DISTINCT FROM OLD.physical_account_id AND EXISTS(SELECT 1 FROM programmes WHERE treasury_id=OLD.id AND reserved+task_reserved>0) THEN
  RAISE EXCEPTION 'Cannot bind a treasury with outstanding liabilities';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER immutable_physical_treasury_binding BEFORE UPDATE ON treasury_accounts FOR EACH ROW EXECUTE FUNCTION protect_physical_treasury_binding();
COMMIT;
