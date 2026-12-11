ALTER TABLE commerce_agreements ADD COLUMN session_entered_at timestamptz;

-- Existing agreements can prove entry from an active lease or a recorded unit.
UPDATE commerce_agreements a SET session_entered_at=COALESCE(
 (SELECT min(u.created_at) FROM commerce_units u WHERE u.agreement_id=a.id),
 a.lease_until - interval '5 seconds'
)
FROM commerce_offers o
WHERE o.id=a.offer_id AND o.kind='session'
 AND (a.lease_until IS NOT NULL OR EXISTS (SELECT 1 FROM commerce_units u WHERE u.agreement_id=a.id));
