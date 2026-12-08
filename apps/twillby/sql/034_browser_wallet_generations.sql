BEGIN;
ALTER TABLE browser_wallet_provisionings
 ADD COLUMN generation integer NOT NULL DEFAULT 1 CHECK (generation>0),
 ADD COLUMN verified_close_hash text UNIQUE CHECK (verified_close_hash ~ '^0x[0-9a-f]{64}$'),
 ADD CONSTRAINT verified_close_requires_funding CHECK (verified_close_hash IS NULL OR state='funding_claimed'),
 DROP CONSTRAINT browser_wallet_provisionings_pkey,
 DROP CONSTRAINT browser_wallet_provisionings_tenant_id_key,
 ADD PRIMARY KEY (enrollment_id,generation),
 ADD UNIQUE (tenant_id,generation);

CREATE UNIQUE INDEX browser_wallet_one_unretired_per_tenant
 ON browser_wallet_provisionings (tenant_id) WHERE verified_close_hash IS NULL;

-- Permit a single addition to an already immutable funding claim. Run this
-- before the original freeze trigger and keep all original fields frozen.
CREATE FUNCTION freeze_browser_generation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.generation<>OLD.generation OR
    (OLD.verified_close_hash IS NOT NULL AND NEW IS DISTINCT FROM OLD)
 THEN RAISE EXCEPTION 'Browser channel generation is immutable'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER browser_generation_freeze BEFORE UPDATE ON browser_wallet_provisionings
 FOR EACH ROW EXECUTE FUNCTION freeze_browser_generation();

DO $$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('freeze_browser_wallet_provisioning()'::regprocedure) INTO definition;
 IF position('OLD.funding_claimed_at IS NOT NULL AND NEW IS DISTINCT FROM OLD' in definition)=0
 THEN RAISE EXCEPTION 'Unexpected provisioning freeze definition'; END IF;
 EXECUTE replace(definition,
  'OLD.funding_claimed_at IS NOT NULL AND NEW IS DISTINCT FROM OLD',
  'OLD.funding_claimed_at IS NOT NULL AND (to_jsonb(NEW) - ''verified_close_hash'') IS DISTINCT FROM (to_jsonb(OLD) - ''verified_close_hash'')');
END;
$$;
COMMIT;
