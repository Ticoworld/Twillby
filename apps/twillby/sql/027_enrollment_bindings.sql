BEGIN;
CREATE FUNCTION freeze_enrollment_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Enrollment identity is immutable'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER treasury_enrollment_binding BEFORE UPDATE ON treasury_enrollments FOR EACH ROW EXECUTE FUNCTION freeze_enrollment_binding();
CREATE TRIGGER provider_enrollment_binding BEFORE UPDATE ON commerce_provider_enrollments FOR EACH ROW EXECUTE FUNCTION freeze_enrollment_binding();
COMMIT;
