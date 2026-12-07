BEGIN;
-- Broker ledger: encrypted tenant transport credential, never member signing keys.
CREATE TABLE browser_wallet_enrollments (
 id uuid PRIMARY KEY,member_id uuid NOT NULL,network text NOT NULL CHECK(network IN ('isolated-devnet','pudge-testnet')),
 root_public_key text NOT NULL CHECK(root_public_key ~ '^(02|03)[0-9a-f]{64}$'),
 receipt_key text NOT NULL CHECK(receipt_key ~ '^[A-Za-z0-9_-]{59}$'),admission_digest text UNIQUE NOT NULL,
 admission jsonb NOT NULL,state text NOT NULL CHECK(state IN ('registering','registered')),
 tenant_id text UNIQUE CHECK(tenant_id ~ '^[0-9a-f]{64}$'),invoice_key text,
 credential text,enrollment_receipt jsonb,registered_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(member_id,network),UNIQUE(root_public_key,network),UNIQUE(receipt_key,network),
 CHECK((state='registered')=(tenant_id IS NOT NULL AND invoice_key IS NOT NULL AND credential IS NOT NULL AND enrollment_receipt IS NOT NULL AND registered_at IS NOT NULL))
);
-- Product ledger: public registration receipt only. No member capability is here.
CREATE TABLE browser_member_connections (
 account_id uuid PRIMARY KEY REFERENCES member_payment_accounts,member_id uuid NOT NULL REFERENCES users,
 admission_id uuid UNIQUE NOT NULL,tenant_id text UNIQUE NOT NULL CHECK(tenant_id ~ '^[0-9a-f]{64}$'),
 root_public_key text UNIQUE NOT NULL,receipt_key text UNIQUE NOT NULL,wallet_origin text NOT NULL,lsp_key text NOT NULL,
 network_genesis text NOT NULL,exit_script jsonb NOT NULL,enrollment_receipt jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION bind_browser_member_connection() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'Browser account connection is immutable'; END IF;
 IF NOT EXISTS(SELECT 1 FROM member_payment_accounts WHERE id=NEW.account_id AND member_id=NEW.member_id AND account_kind='hosted_browser' AND control_verified_at IS NOT NULL) THEN RAISE EXCEPTION 'Verified browser member account required'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER browser_member_connection BEFORE INSERT OR UPDATE ON browser_member_connections FOR EACH ROW EXECUTE FUNCTION bind_browser_member_connection();
CREATE FUNCTION freeze_browser_wallet_enrollment() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF OLD.state='registered' OR (to_jsonb(NEW)-ARRAY['state','tenant_id','invoice_key','credential','enrollment_receipt','registered_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['state','tenant_id','invoice_key','credential','enrollment_receipt','registered_at']) THEN RAISE EXCEPTION 'Browser native enrollment binding is immutable'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER browser_wallet_enrollment BEFORE UPDATE ON browser_wallet_enrollments FOR EACH ROW EXECUTE FUNCTION freeze_browser_wallet_enrollment();
COMMIT;
