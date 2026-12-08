CREATE TABLE activation_invitation_policies (
  invitation_id uuid PRIMARY KEY REFERENCES invitations,
  spending_limit bigint NOT NULL CHECK (spending_limit > 0),
  expires_at timestamptz NOT NULL,
  recipient_id uuid REFERENCES users,
  revoked_at timestamptz
);

CREATE TABLE activation_invitation_offers (
  invitation_id uuid REFERENCES activation_invitation_policies,
  offer_id uuid REFERENCES commerce_offers,
  spending_limit bigint CHECK (spending_limit > 0),
  PRIMARY KEY (invitation_id, offer_id)
);

CREATE TABLE customer_allowances (
  id uuid PRIMARY KEY,
  programme_id uuid NOT NULL REFERENCES programmes,
  member_id uuid NOT NULL REFERENCES users,
  invitation_id uuid NOT NULL UNIQUE REFERENCES activation_invitation_policies,
  spending_limit bigint NOT NULL CHECK (spending_limit > 0),
  reserved bigint NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  spent bigint NOT NULL DEFAULT 0 CHECK (spent >= 0),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (reserved <= spending_limit - spent),
  UNIQUE (programme_id, member_id),
  UNIQUE (id, member_id)
);

ALTER TABLE commerce_sponsorships
  ADD COLUMN allowance_id uuid,
  ADD FOREIGN KEY (allowance_id, member_id) REFERENCES customer_allowances(id, member_id),
  ADD UNIQUE (allowance_id, offer_id);

ALTER TABLE commerce_agreements ADD COLUMN allowance_id uuid REFERENCES customer_allowances;
CREATE INDEX commerce_agreements_allowance_idx ON commerce_agreements(allowance_id)
  WHERE allowance_id IS NOT NULL;
CREATE INDEX invitations_programme_activation_idx ON invitations(programme_id) WHERE used_by IS NULL;

-- Permission headroom stays within the programme allocation. Physical
-- liquidity is still reserved only when an actual agreement is authorized.
CREATE FUNCTION activation_unreserved_permissions(programme uuid) RETURNS numeric
LANGUAGE sql AS $$
  SELECT
    COALESCE((SELECT sum(a.spending_limit - a.spent - a.reserved)
      FROM customer_allowances a WHERE a.programme_id = programme
        AND a.revoked_at IS NULL AND a.expires_at > clock_timestamp()), 0)
    + COALESCE((SELECT sum(s.spending_limit)
      FROM activation_invitation_policies s JOIN invitations i ON i.id = s.invitation_id
      WHERE i.programme_id = programme AND i.used_by IS NULL AND s.revoked_at IS NULL
        AND i.expires_at > clock_timestamp() AND s.expires_at > clock_timestamp()), 0)
$$;

CREATE FUNCTION enforce_activation_permission_budget() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM programmes p WHERE p.id = NEW.id AND
      p.allocation::numeric - p.reserved - p.task_reserved - p.spent <
      activation_unreserved_permissions(p.id)) THEN
    RAISE EXCEPTION 'Programme allocation exceeded';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER programme_activation_permission_budget
  AFTER UPDATE OF allocation, reserved, task_reserved, spent ON programmes
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION enforce_activation_permission_budget();

CREATE TABLE activation_milestones (
  id uuid PRIMARY KEY,
  programme_id uuid NOT NULL REFERENCES programmes,
  definition text NOT NULL CHECK (length(definition) BETWEEN 1 AND 2000),
  created_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (id, programme_id)
);

ALTER TABLE programmes ADD COLUMN activation_milestone_id uuid REFERENCES activation_milestones;

CREATE TABLE activation_blockers (
  id uuid PRIMARY KEY,
  programme_id uuid NOT NULL REFERENCES programmes,
  member_id uuid NOT NULL REFERENCES users,
  milestone_id uuid NOT NULL,
  issue text NOT NULL CHECK (length(issue) BETWEEN 1 AND 4000),
  ticket_reference text CHECK (length(ticket_reference) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (milestone_id, programme_id) REFERENCES activation_milestones(id, programme_id)
);
CREATE INDEX activation_blockers_programme_member_idx ON activation_blockers(programme_id, member_id);

CREATE TABLE activation_blocker_agreements (
  agreement_id uuid PRIMARY KEY REFERENCES commerce_agreements,
  blocker_id uuid NOT NULL REFERENCES activation_blockers
);
CREATE INDEX activation_blocker_agreements_blocker_idx ON activation_blocker_agreements(blocker_id);

CREATE TABLE activation_outcome_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  blocker_id uuid NOT NULL REFERENCES activation_blockers,
  actor_id uuid NOT NULL REFERENCES users,
  kind text NOT NULL CHECK (kind IN ('customer_report','resolution','milestone')),
  status text NOT NULL,
  evidence text NOT NULL CHECK (length(evidence) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((kind IN ('customer_report','resolution') AND status IN ('resolved','unresolved'))
    OR (kind = 'milestone' AND status IN ('achieved','not_achieved')))
);
CREATE INDEX activation_outcome_latest_idx ON activation_outcome_events(blocker_id, kind, id DESC);
