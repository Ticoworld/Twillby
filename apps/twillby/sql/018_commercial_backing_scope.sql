BEGIN;
CREATE OR REPLACE FUNCTION enforce_commercial_hold_backing() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE target_programme uuid; held numeric; required numeric;
BEGIN
 IF TG_TABLE_NAME='programmes' THEN target_programme=COALESCE(NEW.id,OLD.id);
 ELSIF TG_TABLE_NAME='reward_payout_attempts' THEN
  SELECT t.programme_id INTO target_programme FROM member_rewards r JOIN tasks t ON t.id=r.task_id WHERE r.id=COALESCE(NEW.reward_id,OLD.reward_id);
 ELSE target_programme=COALESCE(NEW.programme_id,OLD.programme_id); END IF;
 SELECT reserved INTO held FROM programmes WHERE id=target_programme FOR UPDATE;
 IF held IS NULL THEN RETURN NULL; END IF;
 SELECT COALESCE(SUM(reserved_shannons),0) INTO required FROM commerce_agreements WHERE programme_id=target_programme AND funding='sponsored';
 SELECT required+COALESCE(SUM(amount::numeric+max_fee::numeric),0) INTO required FROM orders WHERE programme_id=target_programme AND state NOT IN ('delivered','failed');
 SELECT required+COALESCE(SUM(a.max_fee_shannons),0) INTO required FROM reward_payout_attempts a JOIN member_rewards r ON r.id=a.reward_id JOIN tasks t ON t.id=r.task_id WHERE t.programme_id=target_programme AND a.state IN ('prepared','dispatching','ambiguous');
 IF held<required THEN RAISE EXCEPTION 'Canonical programme holds do not cover commercial liabilities' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END;
$$;
COMMIT;
