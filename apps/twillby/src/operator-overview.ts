import type {PoolClient} from 'pg';

export async function operatorOverview(client:PoolClient,trialSecretHash:string|null){
 const {rows:[data]}=await client.query(`
 WITH ledger AS (
  SELECT count(*)::int AS programmes,coalesce(sum(allocation),0)::text AS committed,
   coalesce(sum(reserved::numeric+task_reserved) FILTER (WHERE settlement_asset_id='CKB'),0)::text AS reserved,
   coalesce(sum(spent) FILTER (WHERE settlement_asset_id='CKB'),0)::text AS spent,
   coalesce(sum(greatest(allocation::numeric-reserved-task_reserved-spent,0)),0)::text AS unallocated
  FROM programmes WHERE settlement_asset_id='CKB'
 ), orgs AS (
  SELECT b.id,b.name,p.programmes,CASE WHEN p.live THEN 'live' ELSE 'draft' END AS state,
   p.allocated,p.reserved,p.spent,p.customers,p."incentiveCommitted",p."lastActivityAt",p."byAsset"
  FROM communities b CROSS JOIN LATERAL (
   SELECT count(*)::int AS programmes,bool_or(status='published') AS live,
    coalesce(sum(allocation) FILTER (WHERE settlement_asset_id='CKB'),0)::text AS allocated,coalesce(sum(reserved::numeric+task_reserved) FILTER (WHERE settlement_asset_id='CKB'),0)::text AS reserved,
    coalesce(sum(spent) FILTER (WHERE settlement_asset_id='CKB'),0)::text AS spent,coalesce(sum(task_reserved) FILTER (WHERE settlement_asset_id='CKB'),0)::text AS "incentiveCommitted",
    ARRAY(SELECT json_build_object('settlementAssetId',settlement_asset_id,'allocated',sum(allocation)::text,'reserved',sum(reserved::numeric+task_reserved)::text,
     'spent',sum(spent)::text,'incentiveCommitted',sum(task_reserved)::text) FROM programmes WHERE community_id=b.id GROUP BY settlement_asset_id ORDER BY settlement_asset_id) AS "byAsset",
    (SELECT count(DISTINCT a.member_id)::int FROM customer_allowances a JOIN programmes ap ON ap.id=a.programme_id WHERE ap.community_id=b.id) AS customers,
    (SELECT max(created_at) FROM activity WHERE community_id=b.id) AS "lastActivityAt"
   FROM programmes WHERE community_id=b.id
  ) p ORDER BY p."lastActivityAt" DESC NULLS LAST,b.id LIMIT 25
 ), provider_rows AS (
  SELECT pr.id,p.name,CASE WHEN NOT pr.enabled THEN 'blocked' WHEN acc.state='ready' THEN 'ready'
   WHEN acc.control_verified_at IS NOT NULL THEN 'control_verified' WHEN acc.state IS NOT NULL THEN 'provisioning' ELSE 'none' END AS receiving,
   NULL::boolean AS "liveReady",m.services,m.settled,m.pending,m."lastSettledAt",m."byAsset"
  FROM commerce_provider_profiles pr JOIN providers p ON p.id=pr.provider_id
  LEFT JOIN LATERAL (SELECT state,control_verified_at FROM member_payment_accounts WHERE fiber_public_key=pr.destination AND network=pr.network
   AND superseded_at IS NULL AND state<>'closed' ORDER BY verified_at DESC NULLS LAST LIMIT 1) acc ON true
  CROSS JOIN LATERAL (
   SELECT count(DISTINCT o.id) FILTER (WHERE o.state='published')::int AS services,
    coalesce(sum(u.amount_shannons) FILTER (WHERE u.state='settled' AND a.settlement_asset_id='CKB'),0)::text AS settled,
    coalesce(sum(u.amount_shannons) FILTER (WHERE u.state IN ('bound','dispatching','ambiguous','held') AND a.settlement_asset_id='CKB'),0)::text AS pending,
    max(u.finalized_at) FILTER (WHERE u.state='settled') AS "lastSettledAt",
    ARRAY(SELECT json_build_object('settlementAssetId',x.asset,'settled',x.settled::text,'pending',x.pending::text,'routingFee',x.fee::text)
     FROM (SELECT ag.settlement_asset_id AS asset,coalesce(sum(un.amount_shannons) FILTER (WHERE un.state='settled'),0) AS settled,
       coalesce(sum(un.amount_shannons) FILTER (WHERE un.state IN ('bound','dispatching','ambiguous','held')),0) AS pending,
       coalesce(sum(un.actual_fee_shannons) FILTER (WHERE un.state='settled'),0) AS fee
      FROM commerce_offers oo JOIN commerce_agreements ag ON ag.offer_id=oo.id JOIN commerce_units un ON un.agreement_id=ag.id
      WHERE oo.profile_id=pr.id GROUP BY ag.settlement_asset_id) x ORDER BY x.asset) AS "byAsset"
   FROM commerce_offers o LEFT JOIN commerce_agreements a ON a.offer_id=o.id
   LEFT JOIN commerce_units u ON u.agreement_id=a.id WHERE o.profile_id=pr.id
  ) m ORDER BY m."lastSettledAt" DESC NULLS LAST,pr.id LIMIT 25
 ), cycles AS (
  SELECT c.id AS "cycleId",b.name AS business,coalesce(c.label,c.activity) AS label,c.confirmation_mode AS mode,
   p.settlement_asset_id AS "settlementAssetId",c.awarded,c.max_awards AS "maxAwards",(c.max_awards::numeric*c.award_shannons)::text AS committed,
   coalesce(m.reserved,0)::text AS reserved,coalesce(m.spent,0)::text AS spent,c.redeem_by AS "redeemBy",
   CASE WHEN i.revoked_at IS NOT NULL THEN 'stopped' WHEN c.redeem_by<=now() THEN 'ended'
    WHEN c.closed_at IS NOT NULL OR c.closes_at<=now() THEN 'redeeming' ELSE 'earning' END AS phase
  FROM incentive_cycles c JOIN programmes p ON p.id=c.programme_id JOIN communities b ON b.id=p.community_id
  JOIN sponsor_integrations i ON i.id=c.integration_id
  CROSS JOIN LATERAL (SELECT sum(a.reserved) AS reserved,sum(a.spent) AS spent
   FROM incentive_participants ip JOIN sponsor_activation_cases sc ON sc.id=ip.case_id
   JOIN customer_allowances a ON a.invitation_id=sc.invitation_id WHERE ip.cycle_id=c.id) m
  ORDER BY c.redeem_by DESC,c.id LIMIT 25
 ), attention AS (
  SELECT right(d.payment_hash,8) AS agreement,coalesce(u.state,d.state) AS state,d.amount::text AS amount,pt.asset AS "settlementAssetId",
   coalesce(c.name,'') AS business,coalesce(pv.name,'') AS provider,
   coalesce(d.dispatch_claimed_at,d.created_at) AS "updatedAt",
   'Inspect the original dispatch in reconciliation.' AS note
  FROM treasury_dispatch_claims d JOIN physical_treasury_accounts pt ON pt.id=d.physical_account_id LEFT JOIN commerce_units u ON d.source_kind='commerce_unit' AND u.id=d.source_id
  LEFT JOIN commerce_agreements a ON a.id=u.agreement_id LEFT JOIN programmes p ON p.id=a.programme_id
  LEFT JOIN communities c ON c.id=p.community_id LEFT JOIN commerce_offers o ON o.id=a.offer_id
  LEFT JOIN commerce_provider_profiles pr ON pr.id=o.profile_id LEFT JOIN providers pv ON pv.id=pr.provider_id
  WHERE d.state IN ('prepared','claimed') ORDER BY d.created_at DESC,d.id LIMIT 25
 )
 SELECT row_to_json(ledger) AS ledger,
  ARRAY(SELECT json_build_object('settlementAssetId',settlement_asset_id,
   'programmes',count(*)::int,'committed',sum(allocation)::text,'reserved',sum(reserved::numeric+task_reserved)::text,'spent',sum(spent)::text,
   'unallocated',sum(greatest(allocation::numeric-reserved-task_reserved-spent,0))::text)
   FROM programmes GROUP BY settlement_asset_id ORDER BY settlement_asset_id) AS "ledgerByAsset",
  ARRAY(SELECT json_build_object('settlementAssetId',a.settlement_asset_id,
   'principal',sum(u.amount_shannons)::text,'routingFee',sum(u.actual_fee_shannons)::text)
   FROM commerce_units u JOIN commerce_agreements a ON a.id=u.agreement_id
   WHERE u.state='settled' GROUP BY a.settlement_asset_id ORDER BY a.settlement_asset_id) AS "settlementByAsset",
  (SELECT count(*)::int FROM twillby_schema_migrations) AS migrations,
  (SELECT count(*)::int FROM communities) AS businesses,
  (SELECT count(*)::int FROM commerce_provider_profiles) AS providers,
  (SELECT count(*)::int FROM (SELECT member_id FROM customer_allowances WHERE member_id NOT IN (SELECT member_id FROM sponsored_sessions)
   UNION SELECT customer_id FROM merchant_incentive_passes) customers) AS customers,
  (SELECT count(DISTINCT a.member_id)::int FROM customer_allowances a JOIN sponsored_sessions s ON s.member_id=a.member_id
   WHERE NOT EXISTS (SELECT 1 FROM incentive_participants ip JOIN merchant_incentive_passes pass
     ON ip.cycle_id=pass.cycle_id AND ip.subject_hash=encode(sha256(convert_to(pass.id::text,'UTF8')),'hex')
     WHERE ip.case_id=s.case_id)) AS "scopedCustomers",
  (SELECT json_build_object('settled',count(*) FILTER (WHERE state='settled'),'failed',count(*) FILTER (WHERE state='failed'),
   'inflight',count(*) FILTER (WHERE state IN ('prepared','claimed'))) FROM treasury_dispatch_claims) AS dispatch,
  (SELECT count(*)::int FROM commerce_units WHERE state='ambiguous') AS ambiguous,
  (SELECT count(*)::int FROM commerce_agreements WHERE state NOT IN ('finished','failed')) AS "openAgreements",
  (SELECT coalesce(sum(a.spent),0)::text FROM sponsor_integrations i JOIN sponsor_activation_cases sc ON sc.integration_id=i.id
   JOIN customer_allowances a ON a.invitation_id=sc.invitation_id WHERE i.secret_hash=$1) AS "trialSpent",
  ARRAY(SELECT row_to_json(orgs) FROM orgs) AS "businessRows",
  ARRAY(SELECT row_to_json(provider_rows) FROM provider_rows) AS "providerRows",
  ARRAY(SELECT row_to_json(cycles) FROM cycles) AS "cycleRows",
  ARRAY(SELECT row_to_json(attention) FROM attention) AS attention
 FROM ledger`,[trialSecretHash]);
 return data;
}
