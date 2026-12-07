BEGIN;
-- Infrastructure acceptance/reconciliation retains the same opening and capital
-- reservation. This never makes a funding/payment dispatch claim reusable.
ALTER TABLE browser_wallet_provisionings ADD COLUMN acceptance_claimed_at timestamptz;
ALTER TABLE browser_wallet_provisionings ADD COLUMN acceptance_temporary_id text;
ALTER TABLE browser_wallet_provisionings ADD COLUMN acceptance_result jsonb;
ALTER TABLE browser_wallet_provisionings ADD CONSTRAINT browser_acceptance_claim CHECK((acceptance_claimed_at IS NULL)=(acceptance_temporary_id IS NULL));
CREATE OR REPLACE FUNCTION freeze_browser_wallet_provisioning() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NEW.state<>OLD.state AND NOT ((OLD.state='opening' AND NEW.state IN ('acknowledged','ambiguous')) OR (OLD.state='ambiguous' AND NEW.state='acknowledged' AND OLD.result IS NULL AND OLD.channel_id IS NULL AND OLD.funding_claimed_at IS NULL) OR (OLD.state='acknowledged' AND NEW.state='funding_approved') OR (OLD.state='funding_approved' AND NEW.state='funding_claimed')) THEN RAISE EXCEPTION 'Browser provisioning state cannot regress'; END IF;
 IF (NEW.enrollment_id,NEW.tenant_id,NEW.lsp_key,NEW.request,NEW.created_at) IS DISTINCT FROM (OLD.enrollment_id,OLD.tenant_id,OLD.lsp_key,OLD.request,OLD.created_at)
 OR OLD.channel_id IS NOT NULL AND NEW.channel_id IS DISTINCT FROM OLD.channel_id
 OR OLD.result IS NOT NULL AND NEW.result IS DISTINCT FROM OLD.result
 OR OLD.member_exit_ready IS NOT NULL AND NEW.member_exit_ready IS DISTINCT FROM OLD.member_exit_ready
 OR OLD.signed_funding_tx IS NOT NULL AND NEW.signed_funding_tx IS DISTINCT FROM OLD.signed_funding_tx
 OR OLD.funding_tx_hash IS NOT NULL AND NEW.funding_tx_hash IS DISTINCT FROM OLD.funding_tx_hash
 OR OLD.acceptance_claimed_at IS NOT NULL AND (NEW.acceptance_claimed_at,NEW.acceptance_temporary_id) IS DISTINCT FROM (OLD.acceptance_claimed_at,OLD.acceptance_temporary_id)
 OR OLD.acceptance_result IS NOT NULL AND NEW.acceptance_result IS DISTINCT FROM OLD.acceptance_result
 OR OLD.funding_claimed_at IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Browser provisioning commitment is immutable'; END IF;
 RETURN NEW;
END;
$$;
COMMIT;
