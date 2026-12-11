import {createHash,randomBytes} from 'node:crypto';
import type {Pool} from 'pg';
import {activationTransaction,redeemActivationInviteForMember} from './customer-activation.js';

export const sponsoredToken = /^[A-Za-z0-9_-]{43}$/;
export const tokenHash = (token:string) => createHash('sha256').update(token).digest('hex');

export function exchangeSponsoredCode(pool:Pool,code:string) {
 return activationTransaction(pool,async client=>{
  const row=(await client.query(`SELECT s.case_id,s.member_id,c.invitation_id
    FROM sponsored_sessions s JOIN sponsor_activation_cases c ON c.id=s.case_id
    JOIN sponsor_integrations i ON i.id=c.integration_id
    WHERE s.code_hash=$1 AND s.code_expires_at>clock_timestamp() AND s.revoked_at IS NULL
      AND i.revoked_at IS NULL AND i.expires_at>clock_timestamp() FOR UPDATE OF i,s`,[tokenHash(code)])).rows[0];
  if(!row)throw Error('Sponsored handoff unavailable');
  const redeemed=await redeemActivationInviteForMember(client,row.member_id,{id:row.invitation_id});
  if(!redeemed.allowanceId)throw Error('Sponsored handoff unavailable');
  const token=randomBytes(32).toString('base64url');
  const session=(await client.query(`UPDATE sponsored_sessions s SET code_hash=NULL,code_expires_at=NULL,
    session_hash=$2, session_expires_at=LEAST(clock_timestamp()+interval '8 hours',a.expires_at,i.expires_at)
    FROM sponsor_activation_cases c JOIN sponsor_integrations i ON i.id=c.integration_id
    JOIN invitations inv ON inv.id=c.invitation_id
    JOIN customer_allowances a ON a.invitation_id=inv.id
    JOIN programmes p ON p.id=inv.programme_id
    WHERE s.case_id=$1 AND c.id=s.case_id AND a.member_id=s.member_id AND a.revoked_at IS NULL
      AND a.expires_at>clock_timestamp() AND p.status='published' AND i.expires_at>clock_timestamp()
    RETURNING s.session_expires_at`,[row.case_id,tokenHash(token)])).rows[0];
  if(!session)throw Error('Sponsored handoff unavailable');
  return {caseId:row.case_id,token,expiresAt:session.session_expires_at as Date};
 });
}

export type SponsoredAccess = {
 caseId:string; userId:string; programmeId:string; blockerId:string; allowanceId:string;
 sponsorName:string; programmeName:string; returnUrl:string|null; expiresAt:Date;
};

export async function getSponsoredAccess(pool:Pool,token:string):Promise<SponsoredAccess|undefined> {
 return (await pool.query(`SELECT s.case_id AS "caseId",s.member_id AS "userId",
    i.programme_id AS "programmeId",c.blocker_id AS "blockerId",a.id AS "allowanceId",
    sponsor.name AS "sponsorName",p.name AS "programmeName",i.return_url AS "returnUrl",
    s.session_expires_at AS "expiresAt"
  FROM sponsored_sessions s JOIN sponsor_activation_cases c ON c.id=s.case_id
  JOIN sponsor_integrations i ON i.id=c.integration_id
  JOIN customer_allowances a ON a.invitation_id=c.invitation_id AND a.member_id=s.member_id
  JOIN programmes p ON p.id=i.programme_id JOIN communities sponsor ON sponsor.id=p.community_id
  WHERE s.session_hash=$1 AND s.session_expires_at>clock_timestamp() AND s.revoked_at IS NULL
   AND i.revoked_at IS NULL AND i.expires_at>clock_timestamp()
   AND a.revoked_at IS NULL AND a.expires_at>clock_timestamp() AND p.status='published'
   AND EXISTS (SELECT 1 FROM memberships m WHERE m.community_id=p.community_id
     AND m.user_id=i.organizer_id AND m.role='organizer')`,[tokenHash(token)])).rows[0];
}

export async function activeSponsoredAgreement(db:Pick<Pool,'query'>,caseId:string){
 return (await db.query(`SELECT g.id,g.state,o.kind,g.lease_until AS "consentUntil",g.session_entered_at AS "sessionEnteredAt"
  FROM sponsor_activation_cases c JOIN sponsored_sessions s ON s.case_id=c.id
  JOIN customer_allowances a ON a.invitation_id=c.invitation_id AND a.member_id=s.member_id
  JOIN activation_blocker_agreements l ON l.blocker_id=c.blocker_id
  JOIN commerce_agreements g ON g.id=l.agreement_id AND g.allowance_id=a.id AND g.member_id=s.member_id
  JOIN commerce_offers o ON o.id=g.offer_id
  WHERE c.id=$1 AND s.revoked_at IS NULL AND a.revoked_at IS NULL AND a.expires_at>clock_timestamp()
    AND g.state IN ('authorized','active','stopping')
  ORDER BY (o.kind='session') DESC,g.created_at DESC,g.id LIMIT 1`,[caseId])).rows[0]??null;
}

export function logoutSponsoredSession(pool:Pool,token:string) {
 return pool.query('UPDATE sponsored_sessions SET session_hash=NULL,session_expires_at=NULL WHERE session_hash=$1',[tokenHash(token)]);
}
