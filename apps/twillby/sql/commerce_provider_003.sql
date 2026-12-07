CREATE FUNCTION immutable_digital_resource() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Digital resource is immutable; publish a new version'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER immutable_digital_resource BEFORE UPDATE ON provider_digital_resources FOR EACH ROW EXECUTE FUNCTION immutable_digital_resource();
