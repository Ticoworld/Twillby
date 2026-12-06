BEGIN;
CREATE FUNCTION freeze_published_commerce_terms() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.state<>'draft' AND (to_jsonb(NEW)-'state') IS DISTINCT FROM (to_jsonb(OLD)-'state') THEN
  RAISE EXCEPTION 'Published service terms are immutable; publish a new offer version';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER published_commerce_terms BEFORE UPDATE ON commerce_offers FOR EACH ROW EXECUTE FUNCTION freeze_published_commerce_terms();
COMMIT;
