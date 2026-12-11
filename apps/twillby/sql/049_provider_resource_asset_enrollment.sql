DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='twillby_pudge_app') THEN
  GRANT INSERT (profile_id, asset_id) ON commerce_provider_settlement_assets TO twillby_pudge_app;
 END IF;
END
$$;
