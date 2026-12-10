CREATE TABLE sponsored_sessions (
  case_id uuid PRIMARY KEY REFERENCES sponsor_activation_cases,
  subject_hash text NOT NULL,
  member_id uuid NOT NULL UNIQUE REFERENCES users,
  code_hash text UNIQUE,
  code_expires_at timestamptz,
  session_hash text UNIQUE,
  session_expires_at timestamptz,
  revoked_at timestamptz
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='twillby_pudge_app') THEN
    GRANT SELECT, INSERT, UPDATE ON sponsored_sessions TO twillby_pudge_app;
  END IF;
END
$$;
