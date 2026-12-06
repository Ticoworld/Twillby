BEGIN;

-- One database owns the financial ledger for a physical node/asset identity.
-- Runtime admission against the separate authority registry is also required.
CREATE TABLE physical_treasury_accounts (
  id uuid PRIMARY KEY,
  network_genesis text NOT NULL,
  node_public_key text NOT NULL,
  asset text NOT NULL CHECK(asset='CKB'),
  observed_available bigint NOT NULL CHECK(observed_available>=0),
  observed_spent numeric NOT NULL DEFAULT 0 CHECK(observed_spent>=0),
  observed_at timestamptz NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  UNIQUE(network_genesis,node_public_key,asset)
);
ALTER TABLE treasury_accounts ADD COLUMN physical_account_id uuid REFERENCES physical_treasury_accounts(id);
CREATE TABLE treasury_authority_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enforce_binding boolean NOT NULL DEFAULT false
);
INSERT INTO treasury_authority_policy(singleton,enforce_binding) VALUES(true,false);

CREATE FUNCTION enforce_physical_treasury_budget() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  account_id uuid;
  treasury_ref text;
  authority physical_treasury_accounts%ROWTYPE;
  total_held numeric;
  total_spent numeric;
BEGIN
  SELECT physical_account_id,adapter_reference INTO account_id,treasury_ref
    FROM treasury_accounts WHERE id=NEW.treasury_id;
  IF account_id IS NULL THEN
    IF (SELECT enforce_binding FROM treasury_authority_policy WHERE singleton)
       AND treasury_ref<>'unconfigured' THEN
      RAISE EXCEPTION 'Physical treasury authority is not bound' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  -- All programme aliases serialize on the same physical account row. The
  -- limit includes task/reward liabilities as well as sponsored/session holds.
  SELECT * INTO authority FROM physical_treasury_accounts WHERE id=account_id FOR UPDATE;
  IF NOT authority.enabled THEN
    RAISE EXCEPTION 'Physical treasury authority is suspended' USING ERRCODE='23514';
  END IF;
  IF TG_OP='UPDATE' AND (NEW.treasury_id<>OLD.treasury_id OR NEW.spent<OLD.spent) THEN
    RAISE EXCEPTION 'Physical treasury accounting cannot be reassigned or reversed' USING ERRCODE='23514';
  END IF;
  SELECT COALESCE(SUM(p.reserved::numeric+p.task_reserved::numeric),0),COALESCE(SUM(p.spent::numeric),0)
    INTO total_held,total_spent FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id
    WHERE t.physical_account_id=account_id;
  IF total_held+GREATEST(total_spent-authority.observed_spent,0)>authority.observed_available THEN
    RAISE EXCEPTION 'Physical treasury reservation limit exceeded' USING ERRCODE='23514';
  END IF;
  IF (TG_OP='INSERT' OR NEW.reserved+NEW.task_reserved>OLD.reserved+OLD.task_reserved)
      AND (authority.observed_at<clock_timestamp()-interval '15 seconds'
           OR authority.observed_at>clock_timestamp()+interval '2 seconds') THEN
    RAISE EXCEPTION 'Physical treasury observation is stale' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER programme_physical_treasury_budget AFTER INSERT OR UPDATE
  ON programmes FOR EACH ROW EXECUTE FUNCTION enforce_physical_treasury_budget();

COMMIT;
