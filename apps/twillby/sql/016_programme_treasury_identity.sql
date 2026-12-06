BEGIN;
CREATE FUNCTION prevent_programme_treasury_reassignment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.treasury_id IS DISTINCT FROM OLD.treasury_id THEN
  RAISE EXCEPTION 'Programme treasury identity is immutable';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER immutable_programme_treasury BEFORE UPDATE ON programmes FOR EACH ROW EXECUTE FUNCTION prevent_programme_treasury_reassignment();
COMMIT;
