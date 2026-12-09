CREATE TABLE testnet_funding_grants (
 treasury_id uuid PRIMARY KEY REFERENCES treasury_accounts,
 organizer_id uuid NOT NULL UNIQUE REFERENCES users,
 community_id uuid NOT NULL UNIQUE REFERENCES communities,
 physical_account_id uuid NOT NULL REFERENCES physical_treasury_accounts,
 allocation bigint NOT NULL CHECK (allocation > 0),
 request_key text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE FUNCTION enforce_testnet_funding_programme() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE grant_limit bigint;
BEGIN
 SELECT allocation INTO grant_limit FROM testnet_funding_grants
 WHERE treasury_id=NEW.treasury_id FOR UPDATE;
 IF FOUND AND (NEW.allocation>grant_limit OR EXISTS (
   SELECT 1 FROM programmes WHERE treasury_id=NEW.treasury_id AND id<>NEW.id
 )) THEN
   RAISE EXCEPTION 'Testnet grant programme limit exceeded' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER testnet_funding_programme BEFORE INSERT OR UPDATE OF allocation,treasury_id
 ON programmes FOR EACH ROW EXECUTE FUNCTION enforce_testnet_funding_programme();

DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='twillby_pudge_app') THEN
   GRANT SELECT, INSERT ON testnet_funding_grants TO twillby_pudge_app;
   -- Required to take a row lock in the programme trigger. Grant rows have no
   -- application update path, and this privilege cannot alter the budget.
   GRANT UPDATE (request_key) ON testnet_funding_grants TO twillby_pudge_app;
 END IF;
END
$$;
