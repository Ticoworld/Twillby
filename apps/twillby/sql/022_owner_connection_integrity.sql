BEGIN;
CREATE FUNCTION protect_owner_connection() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Owner connection history must be retained'; END IF;
 IF (to_jsonb(NEW)-'revoked_at') IS DISTINCT FROM (to_jsonb(OLD)-'revoked_at')
 OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)
 THEN RAISE EXCEPTION 'Owner connection identity is immutable'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER immutable_owner_connection BEFORE UPDATE OR DELETE ON member_wallet_connections FOR EACH ROW EXECUTE FUNCTION protect_owner_connection();
CREATE FUNCTION protect_owner_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Owner grant and financial history are immutable'; END;
$$;
CREATE TRIGGER immutable_owner_grant BEFORE UPDATE OR DELETE ON commerce_owner_grants FOR EACH ROW EXECUTE FUNCTION protect_owner_grant();
COMMIT;
