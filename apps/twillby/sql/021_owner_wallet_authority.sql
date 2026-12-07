BEGIN;
-- An account's history survives closure and reconnection. Only the current
-- selection is unique; no signer identity or financial row is overwritten.
ALTER TABLE member_payment_accounts ADD COLUMN superseded_at timestamptz;
ALTER TABLE member_payment_accounts DROP CONSTRAINT member_payment_accounts_member_id_network_key;
CREATE UNIQUE INDEX current_member_network_account ON member_payment_accounts(member_id,network) WHERE superseded_at IS NULL;
CREATE TABLE member_wallet_challenges (
 id uuid PRIMARY KEY,member_id uuid NOT NULL REFERENCES users,network text NOT NULL,
 destination text NOT NULL,receipt_key text NOT NULL,endpoint text NOT NULL,
 description text NOT NULL UNIQUE,expires_at timestamptz NOT NULL,consumed_at timestamptz
);
CREATE TABLE member_wallet_connections (
 id uuid PRIMARY KEY,account_id uuid UNIQUE NOT NULL REFERENCES member_payment_accounts,
 endpoint text NOT NULL,receipt_key text NOT NULL,challenge_id uuid UNIQUE NOT NULL REFERENCES member_wallet_challenges,
 created_at timestamptz NOT NULL DEFAULT now(),revoked_at timestamptz
);
CREATE TABLE commerce_owner_grants (
 agreement_id uuid PRIMARY KEY REFERENCES commerce_agreements,connection_id uuid NOT NULL REFERENCES member_wallet_connections,
 signed_grant jsonb NOT NULL,dispatch_token text NOT NULL,observation_token text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
-- Installed in the owner's distinct admitted ledger as well. The native signer
-- and master authorization stay with that owner, never the product service.
CREATE TABLE owner_wallet_authorizations (
 id uuid PRIMARY KEY,physical_account_id uuid NOT NULL REFERENCES physical_treasury_accounts,
 origin text NOT NULL,member_id uuid NOT NULL,provider_key text NOT NULL,kind text NOT NULL CHECK(kind IN ('session','review')),
 rate_shannons bigint NOT NULL CHECK(rate_shannons>0),max_fee_shannons bigint NOT NULL CHECK(max_fee_shannons>=0),
 cap_shannons bigint NOT NULL CHECK(cap_shannons>0),max_units integer NOT NULL CHECK(max_units BETWEEN 1 AND 240),
 unit_seconds integer NOT NULL CHECK(unit_seconds BETWEEN 5 AND 300),expires_at timestamptz NOT NULL,
 lease_until timestamptz NOT NULL,state text NOT NULL DEFAULT 'authorized' CHECK(state IN ('authorized','active','stopped')),
 authorized_units integer NOT NULL DEFAULT 0, reserved_shannons bigint NOT NULL,spent_shannons bigint NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),stopped_at timestamptz,
 CHECK(reserved_shannons>=0 AND spent_shannons>=0 AND reserved_shannons+spent_shannons<=cap_shannons),
 CHECK(authorized_units BETWEEN 0 AND max_units)
);
CREATE TABLE owner_wallet_units (
 id uuid PRIMARY KEY,authorization_id uuid NOT NULL REFERENCES owner_wallet_authorizations,
 sequence integer NOT NULL,invoice text NOT NULL,payment_hash text UNIQUE NOT NULL,
 amount_shannons bigint NOT NULL,max_fee_shannons bigint NOT NULL,invoice_expires_at timestamptz NOT NULL,
 dispatch_before timestamptz NOT NULL,state text NOT NULL DEFAULT 'dispatching' CHECK(state IN ('dispatching','ambiguous','settled','failed')),
 fee_shannons bigint, evidence jsonb,finalized_at timestamptz,
 UNIQUE(authorization_id,sequence)
);
ALTER TABLE treasury_dispatch_claims ADD COLUMN settled_fee bigint CHECK(settled_fee>=0 AND settled_fee<=max_fee);
CREATE FUNCTION physical_unfinalized_settlements(account_id uuid) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT COALESCE(SUM(c.amount::numeric+c.settled_fee),0) FROM treasury_dispatch_claims c
 LEFT JOIN orders o ON c.source_kind='sponsored_order' AND o.id=c.source_id
 LEFT JOIN reward_payout_attempts r ON c.source_kind='reward' AND r.id=c.source_id
 LEFT JOIN commerce_units u ON c.source_kind='commerce_unit' AND u.id=c.source_id
 LEFT JOIN owner_wallet_units w ON c.source_kind='owner_unit' AND w.id=c.source_id
 WHERE c.physical_account_id=account_id AND c.state='settled' AND c.settled_fee IS NOT NULL
 AND (o.state NOT IN ('delivered','failed') OR r.state NOT IN ('settled','failed') OR u.state NOT IN ('settled','failed') OR w.state NOT IN ('settled','failed'));
$$;
CREATE FUNCTION physical_budget_totals(account_id uuid) RETURNS TABLE(held numeric,spent numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT COALESCE((SELECT SUM(p.reserved::numeric+p.task_reserved) FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE t.physical_account_id=account_id),0)
      +COALESCE((SELECT SUM(reserved_shannons::numeric) FROM owner_wallet_authorizations WHERE physical_account_id=account_id),0),
        COALESCE((SELECT SUM(p.spent::numeric) FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE t.physical_account_id=account_id),0)
      +COALESCE((SELECT SUM(spent_shannons::numeric) FROM owner_wallet_authorizations WHERE physical_account_id=account_id),0);
$$;
CREATE FUNCTION check_physical_payment_budget(account_id uuid,increasing boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a physical_treasury_accounts%ROWTYPE; totals record;
BEGIN
 SELECT * INTO a FROM physical_treasury_accounts WHERE id=account_id FOR UPDATE;
 IF NOT FOUND OR NOT a.enabled THEN RAISE EXCEPTION 'Physical treasury authority is suspended' USING ERRCODE='23514'; END IF;
 SELECT * INTO totals FROM physical_budget_totals(account_id);
 IF totals.held+GREATEST(totals.spent-a.observed_spent,0)>a.observed_available THEN RAISE EXCEPTION 'Physical treasury reservation limit exceeded' USING ERRCODE='23514'; END IF;
 IF increasing AND (a.observed_at<clock_timestamp()-interval '15 seconds' OR a.observed_at>clock_timestamp()+interval '2 seconds') THEN RAISE EXCEPTION 'Physical treasury observation is stale' USING ERRCODE='23514'; END IF;
END;
$$;
CREATE OR REPLACE FUNCTION enforce_physical_treasury_budget() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE account_id uuid; treasury_ref text;
BEGIN
 SELECT physical_account_id,adapter_reference INTO account_id,treasury_ref FROM treasury_accounts WHERE id=NEW.treasury_id;
 IF account_id IS NULL THEN
  IF (SELECT enforce_binding FROM treasury_authority_policy WHERE singleton) AND treasury_ref<>'unconfigured' THEN RAISE EXCEPTION 'Physical treasury authority is not bound' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND (NEW.treasury_id<>OLD.treasury_id OR NEW.spent<OLD.spent) THEN RAISE EXCEPTION 'Physical treasury accounting cannot be reassigned or reversed' USING ERRCODE='23514'; END IF;
 PERFORM check_physical_payment_budget(account_id,TG_OP='INSERT' OR NEW.reserved+NEW.task_reserved>OLD.reserved+OLD.task_reserved);
 RETURN NEW;
END;
$$;
CREATE FUNCTION enforce_owner_wallet_budget() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF TG_OP='UPDATE' AND ((to_jsonb(NEW)-ARRAY['lease_until','state','authorized_units','reserved_shannons','spent_shannons','stopped_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['lease_until','state','authorized_units','reserved_shannons','spent_shannons','stopped_at']) OR NEW.spent_shannons<OLD.spent_shannons OR NEW.authorized_units<OLD.authorized_units OR (OLD.state='stopped' AND NEW.state<>'stopped')) THEN RAISE EXCEPTION 'Owner authorization terms are immutable'; END IF;
 PERFORM check_physical_payment_budget(NEW.physical_account_id,TG_OP='INSERT' OR NEW.reserved_shannons>OLD.reserved_shannons);
 RETURN NEW;
END;
$$;
CREATE TRIGGER owner_wallet_budget AFTER INSERT OR UPDATE ON owner_wallet_authorizations FOR EACH ROW EXECUTE FUNCTION enforce_owner_wallet_budget();
ALTER TABLE treasury_dispatch_claims DROP CONSTRAINT treasury_dispatch_claims_source_kind_check;
ALTER TABLE treasury_dispatch_claims ADD CONSTRAINT treasury_dispatch_claims_source_kind_check CHECK(source_kind IN ('sponsored_order','reward','commerce_unit','owner_unit'));
CREATE OR REPLACE FUNCTION bind_physical_dispatch_expiry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 CASE NEW.source_kind
 WHEN 'sponsored_order' THEN SELECT p.expires_at INTO NEW.authorization_expires_at FROM orders o JOIN passes p ON p.id=o.pass_id WHERE o.id=NEW.source_id;
 WHEN 'reward' THEN SELECT invoice_expires_at INTO NEW.authorization_expires_at FROM reward_payout_attempts WHERE id=NEW.source_id;
 WHEN 'commerce_unit' THEN SELECT invoice_expires_at,dispatch_before INTO NEW.authorization_expires_at,NEW.dispatch_before FROM commerce_units WHERE id=NEW.source_id;
 WHEN 'owner_unit' THEN SELECT invoice_expires_at,dispatch_before INTO NEW.authorization_expires_at,NEW.dispatch_before FROM owner_wallet_units WHERE id=NEW.source_id;
 END CASE;
 IF NEW.authorization_expires_at IS NULL THEN RAISE EXCEPTION 'Dispatch authorization expiry unavailable'; END IF;
 RETURN NEW;
END;
$$;
CREATE FUNCTION claim_owner_wallet_unit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a owner_wallet_authorizations%ROWTYPE;
BEGIN
 SELECT * INTO a FROM owner_wallet_authorizations WHERE id=NEW.authorization_id FOR UPDATE;
 IF a.state<>'active' OR a.lease_until<=clock_timestamp() OR a.expires_at<=clock_timestamp() OR NEW.sequence<>a.authorized_units+1 OR NEW.sequence>a.max_units OR NEW.amount_shannons<>a.rate_shannons OR NEW.max_fee_shannons<>a.max_fee_shannons OR NEW.amount_shannons+NEW.max_fee_shannons>a.reserved_shannons THEN RAISE EXCEPTION 'Owner payment exceeds active authorization' USING ERRCODE='23514'; END IF;
 INSERT INTO treasury_dispatch_claims(physical_account_id,reference,payment_hash,invoice,destination,amount,max_fee,source_kind,source_id) VALUES(a.physical_account_id,NEW.id::text,NEW.payment_hash,NEW.invoice,a.provider_key,NEW.amount_shannons,NEW.max_fee_shannons,'owner_unit',NEW.id);
 UPDATE owner_wallet_authorizations SET authorized_units=NEW.sequence WHERE id=a.id;
 RETURN NEW;
END;
$$;
CREATE TRIGGER owner_wallet_unit_claim AFTER INSERT ON owner_wallet_units FOR EACH ROW EXECUTE FUNCTION claim_owner_wallet_unit();
CREATE FUNCTION protect_owner_unit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (to_jsonb(NEW)-ARRAY['state','fee_shannons','evidence','finalized_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['state','fee_shannons','evidence','finalized_at']) OR (OLD.state IN ('settled','failed') AND NEW IS DISTINCT FROM OLD) THEN RAISE EXCEPTION 'Owner payment identity or terminal outcome is immutable'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER immutable_owner_unit BEFORE UPDATE ON owner_wallet_units FOR EACH ROW EXECUTE FUNCTION protect_owner_unit();
CREATE FUNCTION enforce_owner_hold_backing() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE owner_id uuid; held numeric; required numeric;
BEGIN
 IF TG_TABLE_NAME='owner_wallet_authorizations' THEN owner_id=COALESCE(NEW.id,OLD.id); ELSE owner_id=COALESCE(NEW.authorization_id,OLD.authorization_id); END IF;
 SELECT reserved_shannons INTO held FROM owner_wallet_authorizations WHERE id=owner_id FOR UPDATE;
 SELECT COALESCE(SUM(amount_shannons::numeric+max_fee_shannons),0) INTO required FROM owner_wallet_units WHERE authorization_id=owner_id AND state NOT IN ('settled','failed');
 IF held<required THEN RAISE EXCEPTION 'Owner holds do not cover in-flight payments' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER owner_authorization_backing AFTER INSERT OR UPDATE ON owner_wallet_authorizations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_owner_hold_backing();
CREATE CONSTRAINT TRIGGER owner_unit_backing AFTER INSERT OR UPDATE OR DELETE ON owner_wallet_units DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_owner_hold_backing();
REVOKE ALL ON FUNCTION check_physical_payment_budget(uuid,boolean),enforce_owner_wallet_budget(),claim_owner_wallet_unit(),bind_physical_dispatch_expiry(),enforce_physical_treasury_budget() FROM PUBLIC;
COMMIT;
