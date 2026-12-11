ALTER TABLE incentive_cycles DROP CONSTRAINT incentive_cycles_integration_id_key;
ALTER TABLE incentive_cycles ADD COLUMN label text CHECK (length(btrim(label)) BETWEEN 1 AND 120);
ALTER TABLE incentive_cycles ADD COLUMN closed_at timestamptz;
CREATE INDEX incentive_cycles_integration ON incentive_cycles(integration_id, closes_at);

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
      WHERE c.programme_id=programme AND c.closed_at IS NULL AND c.closes_at>clock_timestamp()
        AND i.revoked_at IS NULL AND i.expires_at>clock_timestamp()), 0)
$$;
