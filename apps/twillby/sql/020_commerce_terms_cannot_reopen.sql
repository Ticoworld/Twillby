BEGIN;
CREATE OR REPLACE FUNCTION freeze_published_commerce_terms() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.state<>'draft' AND ((to_jsonb(NEW)-'state') IS DISTINCT FROM (to_jsonb(OLD)-'state') OR NEW.state='draft')
 OR (OLD.state='closed' AND NEW.state<>'closed') THEN
  RAISE EXCEPTION 'Published service terms are immutable; publish a new offer version';
 END IF;
 RETURN NEW;
END;
$$;
CREATE FUNCTION freeze_commerce_authorization_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='commerce_agreements' THEN
  IF ROW(NEW.idempotency_key,NEW.created_at) IS DISTINCT FROM ROW(OLD.idempotency_key,OLD.created_at) THEN
   RAISE EXCEPTION 'Commercial authorization identity is immutable';
  END IF;
 ELSE
  IF ROW(NEW.input,NEW.usage_evidence) IS DISTINCT FROM ROW(OLD.input,OLD.usage_evidence) THEN
   RAISE EXCEPTION 'Authorized work and consumption evidence are immutable';
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER commercial_authorization_identity BEFORE UPDATE ON commerce_agreements FOR EACH ROW EXECUTE FUNCTION freeze_commerce_authorization_identity();
CREATE TRIGGER commercial_authorized_work BEFORE UPDATE ON commerce_units FOR EACH ROW EXECUTE FUNCTION freeze_commerce_authorization_identity();
CREATE FUNCTION freeze_active_provider_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW.provider_id,NEW.endpoint,NEW.destination,NEW.network) IS DISTINCT FROM ROW(OLD.provider_id,OLD.endpoint,OLD.destination,OLD.network)
 AND EXISTS(SELECT 1 FROM commerce_offers WHERE profile_id=OLD.id AND state<>'draft') THEN
  RAISE EXCEPTION 'Published provider binding is immutable; approve a new provider profile';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER immutable_active_provider BEFORE UPDATE ON commerce_provider_profiles FOR EACH ROW EXECUTE FUNCTION freeze_active_provider_binding();
COMMIT;
