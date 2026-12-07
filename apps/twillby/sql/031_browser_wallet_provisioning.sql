BEGIN;
CREATE TABLE browser_wallet_provisionings (
 enrollment_id uuid PRIMARY KEY REFERENCES browser_wallet_enrollments,
 tenant_id text UNIQUE NOT NULL,lsp_key text NOT NULL,request jsonb NOT NULL,
 state text NOT NULL CHECK(state IN ('opening','acknowledged','ambiguous','funding_approved','funding_claimed')),
 channel_id text UNIQUE,result jsonb,member_exit_ready jsonb,signed_funding_tx jsonb,funding_tx_hash text,
 created_at timestamptz NOT NULL DEFAULT now(),funding_claimed_at timestamptz,
 CHECK(state NOT IN ('acknowledged','funding_approved','funding_claimed') OR channel_id IS NOT NULL AND result IS NOT NULL),
 CHECK(state NOT IN ('funding_approved','funding_claimed') OR member_exit_ready IS NOT NULL AND signed_funding_tx IS NOT NULL AND funding_tx_hash IS NOT NULL AND funding_tx_hash ~ '^0x[0-9a-f]{64}$'),
 CHECK((state='funding_claimed')=(funding_claimed_at IS NOT NULL))
);
CREATE FUNCTION freeze_browser_wallet_provisioning() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.state<>OLD.state AND NOT ((OLD.state='opening' AND NEW.state IN ('acknowledged','ambiguous')) OR (OLD.state='acknowledged' AND NEW.state='funding_approved') OR (OLD.state='funding_approved' AND NEW.state='funding_claimed')) THEN RAISE EXCEPTION 'Browser provisioning state cannot regress'; END IF;
 IF (NEW.enrollment_id,NEW.tenant_id,NEW.lsp_key,NEW.request,NEW.created_at) IS DISTINCT FROM (OLD.enrollment_id,OLD.tenant_id,OLD.lsp_key,OLD.request,OLD.created_at)
 OR OLD.channel_id IS NOT NULL AND NEW.channel_id IS DISTINCT FROM OLD.channel_id
 OR OLD.result IS NOT NULL AND NEW.result IS DISTINCT FROM OLD.result
 OR OLD.member_exit_ready IS NOT NULL AND NEW.member_exit_ready IS DISTINCT FROM OLD.member_exit_ready
 OR OLD.signed_funding_tx IS NOT NULL AND NEW.signed_funding_tx IS DISTINCT FROM OLD.signed_funding_tx
 OR OLD.funding_tx_hash IS NOT NULL AND NEW.funding_tx_hash IS DISTINCT FROM OLD.funding_tx_hash
 OR OLD.funding_claimed_at IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Browser provisioning commitment is immutable'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER browser_wallet_provisioning BEFORE UPDATE ON browser_wallet_provisionings FOR EACH ROW EXECUTE FUNCTION freeze_browser_wallet_provisioning();
COMMIT;
