BEGIN;
CREATE OR REPLACE FUNCTION enforce_physical_treasury_budget() RETURNS trigger LANGUAGE plpgsql AS $$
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
       AND treasury_ref<>'unconfigured' AND NEW.reserved+NEW.task_reserved+NEW.spent>0 THEN
      RAISE EXCEPTION 'Physical treasury authority is not bound' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  -- All programme aliases serialize on the same physical account row. The
  -- limit includes task/reward liabilities as well as sponsored/session holds.
  SELECT * INTO authority FROM physical_treasury_accounts WHERE id=account_id FOR UPDATE;
  IF NOT authority.enabled AND (CASE WHEN TG_OP='INSERT' THEN NEW.reserved+NEW.task_reserved ELSE NEW.reserved+NEW.task_reserved-OLD.reserved-OLD.task_reserved END)>0 THEN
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

CREATE TABLE treasury_dispatch_claims (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 physical_account_id uuid NOT NULL REFERENCES physical_treasury_accounts(id),
 reference text NOT NULL,
 payment_hash text NOT NULL,
 invoice text NOT NULL,
 destination text NOT NULL,
 amount bigint NOT NULL CHECK(amount>0),
 max_fee bigint NOT NULL CHECK(max_fee>=0),
 source_kind text NOT NULL CHECK(source_kind IN ('sponsored_order','reward')),
 source_id uuid NOT NULL,
 state text NOT NULL DEFAULT 'prepared' CHECK(state IN ('prepared','claimed','settled','failed')),
 dispatch_claimed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(physical_account_id,payment_hash),
 UNIQUE(physical_account_id,reference),
 UNIQUE(source_kind,source_id)
);
CREATE FUNCTION create_sponsored_physical_dispatch() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item record;
BEGIN
 IF NEW.state<>'dispatching' OR OLD.state='dispatching' THEN RETURN NEW; END IF;
 SELECT t.physical_account_id,o.amount,o.max_fee,p.destination INTO item
 FROM orders o JOIN passes p ON p.id=o.pass_id JOIN programmes pr ON pr.id=o.programme_id JOIN treasury_accounts t ON t.id=pr.treasury_id WHERE o.id=NEW.order_id;
 IF item.physical_account_id IS NOT NULL THEN
  INSERT INTO treasury_dispatch_claims(physical_account_id,reference,payment_hash,invoice,destination,amount,max_fee,source_kind,source_id)
  VALUES(item.physical_account_id,NEW.reference,NEW.payment_hash,NEW.invoice,lower(regexp_replace(item.destination,'^0x','')),item.amount,item.max_fee,'sponsored_order',NEW.order_id);
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER sponsored_physical_dispatch AFTER UPDATE ON payment_attempts FOR EACH ROW EXECUTE FUNCTION create_sponsored_physical_dispatch();
CREATE FUNCTION create_reward_physical_dispatch() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE account_id uuid;
BEGIN
 IF NEW.state<>'dispatching' OR OLD.state='dispatching' THEN RETURN NEW; END IF;
 SELECT ta.physical_account_id INTO account_id FROM member_rewards r JOIN tasks t ON t.id=r.task_id JOIN programmes p ON p.id=t.programme_id JOIN treasury_accounts ta ON ta.id=p.treasury_id WHERE r.id=NEW.reward_id;
 IF account_id IS NOT NULL THEN
  INSERT INTO treasury_dispatch_claims(physical_account_id,reference,payment_hash,invoice,destination,amount,max_fee,source_kind,source_id)
  VALUES(account_id,NEW.reference,NEW.payment_hash,NEW.receiver_invoice,NEW.destination,NEW.amount_shannons,NEW.max_fee_shannons,'reward',NEW.id);
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER reward_physical_dispatch AFTER UPDATE ON reward_payout_attempts FOR EACH ROW EXECUTE FUNCTION create_reward_physical_dispatch();

COMMIT;
