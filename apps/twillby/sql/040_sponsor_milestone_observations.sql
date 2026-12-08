CREATE TABLE sponsor_activation_cases (
  id uuid PRIMARY KEY,
  integration_id uuid NOT NULL REFERENCES sponsor_integrations,
  request_hash text NOT NULL,
  invitation_id uuid NOT NULL UNIQUE REFERENCES activation_invitation_policies,
  milestone_id uuid NOT NULL REFERENCES activation_milestones,
  issue text NOT NULL CHECK (length(issue) BETWEEN 1 AND 4000),
  blocker_id uuid UNIQUE REFERENCES activation_blockers,
  reused_allowance_id uuid REFERENCES customer_allowances,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (integration_id, request_hash),
  UNIQUE (id, integration_id)
);

CREATE TABLE sponsor_milestone_observations (
  case_id uuid PRIMARY KEY,
  integration_id uuid NOT NULL,
  event_id text NOT NULL,
  evidence text NOT NULL CHECK (length(evidence) BETWEEN 1 AND 4000),
  observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (case_id, integration_id) REFERENCES sponsor_activation_cases(id, integration_id),
  UNIQUE (integration_id, event_id)
);

-- A repeat case grants access to the same allowance and promises zero additional funds.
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
$$;

-- The retained public runtime connects with restricted privileges.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='twillby_pudge_app') THEN
    GRANT SELECT, INSERT, UPDATE (blocker_id) ON sponsor_activation_cases TO twillby_pudge_app;
    GRANT SELECT, INSERT ON sponsor_milestone_observations TO twillby_pudge_app;
  END IF;
END
$$;
