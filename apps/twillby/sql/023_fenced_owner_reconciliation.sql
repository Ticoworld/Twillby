BEGIN;
-- Fencing forbids new liabilities, not releasing unused authority or recording
-- independently confirmed outcomes. Neither operation enables a native dispatch.
CREATE OR REPLACE FUNCTION check_physical_payment_budget(account_id uuid,increasing boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a physical_treasury_accounts%ROWTYPE; totals record;
BEGIN
 SELECT * INTO a FROM physical_treasury_accounts WHERE id=account_id FOR UPDATE;
 IF NOT FOUND OR (NOT a.enabled AND increasing) THEN RAISE EXCEPTION 'Physical treasury authority is suspended' USING ERRCODE='23514'; END IF;
 SELECT * INTO totals FROM physical_budget_totals(account_id);
 IF totals.held+GREATEST(totals.spent-a.observed_spent,0)>a.observed_available THEN RAISE EXCEPTION 'Physical treasury reservation limit exceeded' USING ERRCODE='23514'; END IF;
 IF increasing AND (a.observed_at<clock_timestamp()-interval '15 seconds' OR a.observed_at>clock_timestamp()+interval '2 seconds') THEN RAISE EXCEPTION 'Physical treasury observation is stale' USING ERRCODE='23514'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION check_physical_payment_budget(uuid,boolean) FROM PUBLIC;
COMMIT;
