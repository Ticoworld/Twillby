BEGIN;
CREATE TABLE commerce_provider_enrollments (
 profile_id uuid PRIMARY KEY REFERENCES commerce_provider_profiles,
 owner_id uuid NOT NULL REFERENCES users, account_id uuid NOT NULL REFERENCES member_payment_accounts,
 verification_hash text NOT NULL, verified_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION freeze_commerce_provider_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW.endpoint,NEW.destination,NEW.network,NEW.provider_id) IS DISTINCT FROM ROW(OLD.endpoint,OLD.destination,OLD.network,OLD.provider_id) THEN
  RAISE EXCEPTION 'Provider identity is immutable; enroll a new profile';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER commerce_provider_identity BEFORE UPDATE ON commerce_provider_profiles FOR EACH ROW EXECUTE FUNCTION freeze_commerce_provider_identity();
COMMIT;
