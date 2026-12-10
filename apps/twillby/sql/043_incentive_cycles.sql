CREATE TABLE incentive_cycles (
  id uuid PRIMARY KEY,
  integration_id uuid NOT NULL UNIQUE REFERENCES sponsor_integrations,
  programme_id uuid NOT NULL REFERENCES programmes,
  activity text NOT NULL,
  threshold integer NOT NULL CHECK (threshold BETWEEN 1 AND 1000),
  max_awards integer NOT NULL CHECK (max_awards BETWEEN 1 AND 100000),
  awarded integer NOT NULL DEFAULT 0 CHECK (awarded BETWEEN 0 AND max_awards),
  award_shannons bigint NOT NULL CHECK (award_shannons > 0),
  closes_at timestamptz NOT NULL,
  redeem_by timestamptz NOT NULL CHECK (redeem_by >= closes_at)
);
CREATE INDEX incentive_cycles_programme ON incentive_cycles(programme_id);

CREATE TABLE incentive_participants (
  cycle_id uuid NOT NULL REFERENCES incentive_cycles,
  subject_hash text NOT NULL,
  progress integer NOT NULL DEFAULT 0 CHECK (progress >= 0),
  case_id uuid UNIQUE REFERENCES sponsor_activation_cases,
  request_key uuid,
  CHECK ((case_id IS NULL) = (request_key IS NULL)),
  PRIMARY KEY (cycle_id,subject_hash)
);

CREATE TABLE incentive_events (
  cycle_id uuid NOT NULL,
  event_hash text NOT NULL,
  subject_hash text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (cycle_id,event_hash),
  FOREIGN KEY (cycle_id,subject_hash) REFERENCES incentive_participants
);

CREATE OR REPLACE FUNCTION activation_unreserved_permissions(programme uuid) RETURNS numeric
LANGUAGE sql AS $$
  SELECT
    COALESCE((SELECT sum(a.spending_limit - a.spent - a.reserved)
      FROM customer_allowances a WHERE a.programme_id = programme
        AND a.revoked_at IS NULL AND a.expires_at > clock_timestamp()), 0)
    + COALESCE((SELECT sum(s.spending_limit)
      FROM activation_invitation_policies s JOIN invitations i ON i.id = s.invitation_id
      WHERE i.programme_id = programme AND i.used_by IS NULL AND s.revoked_at IS NULL
        AND i.expires_at > clock_timestamp() AND s.expires_at > clock_timestamp()
        AND NOT EXISTS (SELECT 1 FROM sponsor_activation_cases c
          WHERE c.invitation_id=i.id AND c.reused_allowance_id IS NOT NULL)), 0)
    + COALESCE((SELECT sum((c.max_awards-c.awarded)::numeric*c.award_shannons)
      FROM incentive_cycles c JOIN sponsor_integrations i ON i.id=c.integration_id
      WHERE c.programme_id=programme AND c.closes_at>clock_timestamp()
        AND i.revoked_at IS NULL AND i.expires_at>clock_timestamp()), 0)
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='twillby_pudge_app') THEN
    GRANT SELECT, INSERT, UPDATE ON incentive_cycles, incentive_participants TO twillby_pudge_app;
    GRANT SELECT, INSERT ON incentive_events TO twillby_pudge_app;
  END IF;
END
$$;
