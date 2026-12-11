CREATE TABLE platform_admin_reads (
 id uuid PRIMARY KEY,
 actor_id uuid NOT NULL,
 section text NOT NULL CHECK (section IN ('overview','businesses','exceptions','health')),
 cursor_id uuid,
 read_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='twillby_pudge_app') THEN
  GRANT INSERT ON platform_admin_reads TO twillby_pudge_app;
 END IF;
END
$$;

