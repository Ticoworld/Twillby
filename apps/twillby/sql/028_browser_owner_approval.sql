BEGIN;
CREATE TABLE browser_owner_identities (
 physical_account_id uuid PRIMARY KEY REFERENCES physical_treasury_accounts,
 member_id uuid NOT NULL,network_genesis text NOT NULL,
 tenant_id text UNIQUE NOT NULL CHECK(tenant_id ~ '^[0-9a-f]{64}$'),
 root_public_key text NOT NULL CHECK(root_public_key ~ '^(02|03)[0-9a-f]{64}$'),
 receipt_key text UNIQUE NOT NULL CHECK(receipt_key ~ '^[A-Za-z0-9_-]{59}$'),
 enabled boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION freeze_browser_owner_identity() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'enabled') IS DISTINCT FROM (to_jsonb(OLD)-'enabled') THEN RAISE EXCEPTION 'Browser owner identity is immutable'; END IF;
 IF NOT EXISTS(SELECT 1 FROM physical_treasury_accounts WHERE id=NEW.physical_account_id AND network_genesis=NEW.network_genesis) THEN RAISE EXCEPTION 'Browser owner physical network differs'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER browser_owner_identity BEFORE INSERT OR UPDATE ON browser_owner_identities FOR EACH ROW EXECUTE FUNCTION freeze_browser_owner_identity();
CREATE FUNCTION bind_browser_owner_authorization() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM browser_owner_identities WHERE physical_account_id=NEW.physical_account_id AND (member_id<>NEW.member_id OR NOT enabled)) THEN RAISE EXCEPTION 'Authorization is not for this browser owner'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER browser_owner_authorization BEFORE INSERT ON owner_wallet_authorizations FOR EACH ROW EXECUTE FUNCTION bind_browser_owner_authorization();
CREATE FUNCTION guard_browser_owner_unit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE permitted boolean;
BEGIN
 SELECT b.enabled INTO permitted FROM owner_wallet_authorizations a JOIN browser_owner_identities b ON b.physical_account_id=a.physical_account_id WHERE a.id=NEW.authorization_id FOR UPDATE OF b;
 IF FOUND AND NOT permitted THEN RAISE EXCEPTION 'Browser owner revoked future commitments'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER browser_owner_unit BEFORE INSERT ON owner_wallet_units FOR EACH ROW EXECUTE FUNCTION guard_browser_owner_unit();
CREATE TABLE browser_owner_messages (
 id uuid PRIMARY KEY,physical_account_id uuid NOT NULL REFERENCES browser_owner_identities,
 authorization_id uuid NOT NULL REFERENCES owner_wallet_authorizations,
 kind text NOT NULL CHECK(kind IN ('grant','receipt','status')),
 payload text NOT NULL CHECK(length(payload)<=24000),digest text NOT NULL CHECK(digest ~ '^[0-9a-f]{64}$'),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','signed','expired','refused')),
 signature text CHECK(signature ~ '^[A-Za-z0-9_-]{86}$'),
 created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL,resolved_at timestamptz,
 CHECK((state='signed')=(signature IS NOT NULL))
);
CREATE UNIQUE INDEX one_pending_browser_message ON browser_owner_messages(physical_account_id,digest) WHERE state='pending';
CREATE FUNCTION bind_browser_owner_message() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM owner_wallet_authorizations a JOIN browser_owner_identities b ON b.physical_account_id=a.physical_account_id WHERE a.id=NEW.authorization_id AND a.physical_account_id=NEW.physical_account_id AND a.member_id=b.member_id) THEN RAISE EXCEPTION 'Browser message account substitution'; END IF;
 IF TG_OP='UPDATE' AND ((to_jsonb(NEW)-ARRAY['state','signature','resolved_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['state','signature','resolved_at']) OR OLD.state<>'pending' AND to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD)) THEN RAISE EXCEPTION 'Browser signing request is immutable'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER browser_owner_message BEFORE INSERT OR UPDATE ON browser_owner_messages FOR EACH ROW EXECUTE FUNCTION bind_browser_owner_message();
COMMIT;
