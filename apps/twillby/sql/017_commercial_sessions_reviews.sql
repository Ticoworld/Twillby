BEGIN;
CREATE TABLE commerce_provider_profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider_id uuid NOT NULL REFERENCES providers,
 endpoint text NOT NULL UNIQUE, destination text NOT NULL CHECK(destination ~ '^(02|03)[0-9a-f]{64}$'),
 network text NOT NULL CHECK(network IN ('isolated-devnet','pudge-testnet')), enabled boolean NOT NULL DEFAULT false
);
CREATE TABLE commerce_offers (
 id uuid PRIMARY KEY, programme_id uuid NOT NULL REFERENCES programmes,
 profile_id uuid NOT NULL REFERENCES commerce_provider_profiles,
 host_id uuid NOT NULL REFERENCES users, host_account_id uuid NOT NULL REFERENCES member_payment_accounts,
 kind text NOT NULL CHECK(kind IN ('session','review')), title text NOT NULL CHECK(length(title) BETWEEN 3 AND 120),
 brief text NOT NULL CHECK(length(brief) BETWEEN 20 AND 12000),
 rate_shannons bigint NOT NULL CHECK(rate_shannons>0), unit_seconds integer NOT NULL CHECK(unit_seconds BETWEEN 5 AND 300),
 max_units integer NOT NULL CHECK(max_units BETWEEN 1 AND 240),
 review_seconds integer NOT NULL DEFAULT 90 CHECK(review_seconds BETWEEN 15 AND 300),
 outcome_authority text NOT NULL CHECK(outcome_authority IN ('requester','organizer','provider_checker')),
 requirements jsonb NOT NULL DEFAULT '[]', state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','published','closed')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE commerce_agreements (
 id uuid PRIMARY KEY, offer_id uuid NOT NULL REFERENCES commerce_offers,
 programme_id uuid NOT NULL REFERENCES programmes, member_id uuid NOT NULL REFERENCES users,
 funding text NOT NULL CHECK(funding IN ('sponsored','personal')), member_account_id uuid REFERENCES member_payment_accounts,
 physical_account_id uuid REFERENCES physical_treasury_accounts,
 idempotency_key text NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 128),
 cap_shannons bigint NOT NULL CHECK(cap_shannons>0), max_fee_shannons bigint NOT NULL CHECK(max_fee_shannons>=0),
 rate_shannons bigint NOT NULL CHECK(rate_shannons>0), unit_seconds integer NOT NULL CHECK(unit_seconds>0),
 max_units integer NOT NULL CHECK(max_units>0), authorized_units integer NOT NULL DEFAULT 0 CHECK(authorized_units>=0),
 reserved_shannons bigint NOT NULL CHECK(reserved_shannons>=0), spent_shannons bigint NOT NULL DEFAULT 0 CHECK(spent_shannons>=0),
 state text NOT NULL DEFAULT 'authorized' CHECK(state IN ('authorized','active','stopping','finished','failed')),
 lease_until timestamptz, stopped_at timestamptz, stop_reason text, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(authorized_units<=max_units), CHECK(spent_shannons+reserved_shannons<=cap_shannons),
 CHECK((funding='sponsored' AND physical_account_id IS NOT NULL) OR (funding='personal' AND member_account_id IS NOT NULL AND physical_account_id IS NULL)),
 UNIQUE(member_id,idempotency_key)
);
CREATE TABLE commerce_sponsorships (
 id uuid PRIMARY KEY,offer_id uuid NOT NULL REFERENCES commerce_offers,member_id uuid NOT NULL REFERENCES users,
 spending_limit bigint NOT NULL CHECK(spending_limit>0),reserved bigint NOT NULL DEFAULT 0 CHECK(reserved>=0),spent bigint NOT NULL DEFAULT 0 CHECK(spent>=0),
 expires_at timestamptz NOT NULL,revoked_at timestamptz,CHECK(reserved+spent<=spending_limit)
);
ALTER TABLE commerce_agreements ADD COLUMN sponsorship_id uuid REFERENCES commerce_sponsorships;
CREATE TABLE commerce_units (
 id uuid PRIMARY KEY, agreement_id uuid NOT NULL REFERENCES commerce_agreements,
 sequence integer NOT NULL CHECK(sequence>0), usage_id text NOT NULL, usage_evidence jsonb NOT NULL,
 input jsonb NOT NULL DEFAULT '{}', amount_shannons bigint NOT NULL CHECK(amount_shannons>0),
 max_fee_shannons bigint NOT NULL CHECK(max_fee_shannons>=0),
 state text NOT NULL DEFAULT 'creating' CHECK(state IN ('creating','bound','dispatching','ambiguous','held','settled','failed')),
 invoice text, payment_hash text UNIQUE, invoice_expires_at timestamptz, dispatch_before timestamptz NOT NULL,
 received_at timestamptz, outcome_deadline timestamptz,
 decision text CHECK(decision IN ('settle','cancel')), decision_by uuid REFERENCES users, decision_at timestamptz,
 delivery jsonb, provider_receipt jsonb, actual_fee_shannons bigint CHECK(actual_fee_shannons>=0),
 created_at timestamptz NOT NULL DEFAULT now(), finalized_at timestamptz,
 UNIQUE(agreement_id,sequence), UNIQUE(agreement_id,usage_id)
);
CREATE TABLE commerce_media_events (
 event_id text PRIMARY KEY, event_type text NOT NULL, room_name text,
 payload_digest text NOT NULL, event_at timestamptz, received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX commerce_pending_agreements ON commerce_agreements(state) WHERE state IN ('authorized','active','stopping');
CREATE INDEX commerce_pending_units ON commerce_units(state) WHERE state NOT IN ('settled','failed');

ALTER TABLE treasury_dispatch_claims DROP CONSTRAINT treasury_dispatch_claims_source_kind_check;
ALTER TABLE treasury_dispatch_claims ADD CONSTRAINT treasury_dispatch_claims_source_kind_check CHECK(source_kind IN ('sponsored_order','reward','commerce_unit'));
ALTER TABLE treasury_dispatch_claims ADD COLUMN dispatch_before timestamptz;
CREATE OR REPLACE FUNCTION bind_physical_dispatch_expiry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 CASE NEW.source_kind
 WHEN 'sponsored_order' THEN
  SELECT p.expires_at INTO NEW.authorization_expires_at FROM orders o JOIN passes p ON p.id=o.pass_id WHERE o.id=NEW.source_id;
 WHEN 'reward' THEN
  SELECT invoice_expires_at INTO NEW.authorization_expires_at FROM reward_payout_attempts WHERE id=NEW.source_id;
 WHEN 'commerce_unit' THEN
  SELECT invoice_expires_at,dispatch_before INTO NEW.authorization_expires_at,NEW.dispatch_before FROM commerce_units WHERE id=NEW.source_id;
 END CASE;
 IF NEW.authorization_expires_at IS NULL THEN RAISE EXCEPTION 'Dispatch authorization expiry unavailable'; END IF;
 RETURN NEW;
END;
$$;
CREATE FUNCTION create_commerce_physical_dispatch() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE item record;
BEGIN
 IF NEW.state<>'dispatching' OR OLD.state='dispatching' THEN RETURN NEW; END IF;
 SELECT a.physical_account_id,pr.destination INTO item FROM commerce_agreements a
 JOIN commerce_offers o ON o.id=a.offer_id JOIN commerce_provider_profiles pr ON pr.id=o.profile_id WHERE a.id=NEW.agreement_id;
 IF item.physical_account_id IS NOT NULL THEN
  INSERT INTO treasury_dispatch_claims(physical_account_id,reference,payment_hash,invoice,destination,amount,max_fee,source_kind,source_id)
  VALUES(item.physical_account_id,NEW.id::text,NEW.payment_hash,NEW.invoice,item.destination,NEW.amount_shannons,NEW.max_fee_shannons,'commerce_unit',NEW.id);
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER commerce_physical_dispatch AFTER UPDATE ON commerce_units FOR EACH ROW EXECUTE FUNCTION create_commerce_physical_dispatch();
REVOKE ALL ON FUNCTION create_commerce_physical_dispatch() FROM PUBLIC;

CREATE FUNCTION enforce_commercial_unit_authorization() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE agreement commerce_agreements%ROWTYPE;
BEGIN
 SELECT * INTO agreement FROM commerce_agreements WHERE id=NEW.agreement_id FOR UPDATE;
 IF agreement.state<>'active' OR agreement.lease_until<=clock_timestamp()
 OR NEW.sequence<>agreement.authorized_units+1 OR NEW.sequence>agreement.max_units
 OR NEW.amount_shannons<>agreement.rate_shannons OR NEW.max_fee_shannons<>agreement.max_fee_shannons
 OR NEW.amount_shannons+NEW.max_fee_shannons>agreement.reserved_shannons THEN
  RAISE EXCEPTION 'Commercial unit exceeds its active authorization' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER commercial_unit_authorization BEFORE INSERT ON commerce_units FOR EACH ROW EXECUTE FUNCTION enforce_commercial_unit_authorization();
REVOKE ALL ON FUNCTION enforce_commercial_unit_authorization() FROM PUBLIC;

-- Deferred validation checks the complete transaction, including finalization
-- updates on both the programme counter and individual liabilities.
CREATE FUNCTION enforce_commercial_hold_backing() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE programme_id uuid; held numeric; required numeric;
BEGIN
 IF TG_TABLE_NAME='programmes' THEN programme_id=COALESCE(NEW.id,OLD.id);
 ELSIF TG_TABLE_NAME='reward_payout_attempts' THEN
  SELECT t.programme_id INTO programme_id FROM member_rewards r JOIN tasks t ON t.id=r.task_id WHERE r.id=COALESCE(NEW.reward_id,OLD.reward_id);
 ELSE programme_id=COALESCE(NEW.programme_id,OLD.programme_id); END IF;
 SELECT reserved INTO held FROM programmes WHERE id=programme_id FOR UPDATE;
 IF held IS NULL THEN RETURN NULL; END IF;
 SELECT COALESCE(SUM(reserved_shannons),0) INTO required FROM commerce_agreements WHERE commerce_agreements.programme_id=enforce_commercial_hold_backing.programme_id AND funding='sponsored';
 SELECT required+COALESCE(SUM(amount::numeric+max_fee::numeric),0) INTO required FROM orders WHERE orders.programme_id=enforce_commercial_hold_backing.programme_id AND state NOT IN ('delivered','failed');
 SELECT required+COALESCE(SUM(a.max_fee_shannons),0) INTO required FROM reward_payout_attempts a JOIN member_rewards r ON r.id=a.reward_id JOIN tasks t ON t.id=r.task_id WHERE t.programme_id=enforce_commercial_hold_backing.programme_id AND a.state IN ('prepared','dispatching','ambiguous');
 IF held<required THEN RAISE EXCEPTION 'Canonical programme holds do not cover commercial liabilities' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER commercial_backing_programme AFTER INSERT OR UPDATE ON programmes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_commercial_hold_backing();
CREATE CONSTRAINT TRIGGER commercial_backing_agreement AFTER INSERT OR UPDATE OR DELETE ON commerce_agreements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_commercial_hold_backing();
CREATE CONSTRAINT TRIGGER commercial_backing_order AFTER INSERT OR UPDATE OR DELETE ON orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_commercial_hold_backing();
CREATE CONSTRAINT TRIGGER commercial_backing_reward AFTER INSERT OR UPDATE OR DELETE ON reward_payout_attempts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION enforce_commercial_hold_backing();
REVOKE ALL ON FUNCTION enforce_commercial_hold_backing() FROM PUBLIC;

CREATE FUNCTION protect_commercial_terms() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='commerce_agreements' THEN
  IF ROW(NEW.offer_id,NEW.programme_id,NEW.member_id,NEW.funding,NEW.member_account_id,NEW.physical_account_id,NEW.sponsorship_id,NEW.cap_shannons,NEW.max_fee_shannons,NEW.rate_shannons,NEW.unit_seconds,NEW.max_units)
    IS DISTINCT FROM ROW(OLD.offer_id,OLD.programme_id,OLD.member_id,OLD.funding,OLD.member_account_id,OLD.physical_account_id,OLD.sponsorship_id,OLD.cap_shannons,OLD.max_fee_shannons,OLD.rate_shannons,OLD.unit_seconds,OLD.max_units)
    OR NEW.spent_shannons<OLD.spent_shannons OR NEW.authorized_units<OLD.authorized_units THEN
   RAISE EXCEPTION 'Commercial agreement terms are immutable';
  END IF;
 ELSE
  IF ROW(NEW.agreement_id,NEW.sequence,NEW.usage_id,NEW.amount_shannons,NEW.max_fee_shannons,NEW.dispatch_before)
    IS DISTINCT FROM ROW(OLD.agreement_id,OLD.sequence,OLD.usage_id,OLD.amount_shannons,OLD.max_fee_shannons,OLD.dispatch_before)
    OR (OLD.invoice IS NOT NULL AND ROW(NEW.invoice,NEW.payment_hash,NEW.invoice_expires_at) IS DISTINCT FROM ROW(OLD.invoice,OLD.payment_hash,OLD.invoice_expires_at))
    OR (OLD.decision IS NOT NULL AND ROW(NEW.decision,NEW.decision_by,NEW.decision_at) IS DISTINCT FROM ROW(OLD.decision,OLD.decision_by,OLD.decision_at))
    OR (OLD.state IN ('settled','failed') AND NEW IS DISTINCT FROM OLD) THEN
   RAISE EXCEPTION 'Commercial unit authorization or outcome is immutable';
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER commercial_agreement_terms BEFORE UPDATE ON commerce_agreements FOR EACH ROW EXECUTE FUNCTION protect_commercial_terms();
CREATE TRIGGER commercial_unit_terms BEFORE UPDATE ON commerce_units FOR EACH ROW EXECUTE FUNCTION protect_commercial_terms();
COMMIT;
