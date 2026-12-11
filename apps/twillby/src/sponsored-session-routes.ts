import {Router,type Request,type Response} from 'express';
import type {Pool} from 'pg';
import {activationAccess} from './customer-activation.js';
import {programmeBlockers} from './activation-outcomes.js';
import {activeSponsoredAgreement,exchangeSponsoredCode,getSponsoredAccess,logoutSponsoredSession,sponsoredCustomerReceipt,sponsoredToken,type SponsoredAccess} from './sponsored-session-store.js';

type ScopedRequest=Request&{userId?:string;sponsored?:SponsoredAccess};
const uuid='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const agreementRead=new RegExp('^/agreements/('+uuid+')$');
const agreementAction=new RegExp('^/agreements/('+uuid+')/(?:start|consent|stop|media-token|planner-return)$');
const reviewDecision=new RegExp('^/units/('+uuid+')/decision$');
const cookieOptions={httpOnly:true,sameSite:'lax' as const,path:'/api/sponsored'};
function browserToken(req:Request,name:string){
 const value=req.get('cookie')?.split(';').map(item=>item.trim()).find(item=>item.startsWith(name+'='))?.slice(name.length+1);
 return value&&sponsoredToken.test(value)?value:undefined;
}

export function sponsoredSessionRoutes(pool:Pool,commerce:Router,offers:(user:string,programme:string,allowed:ReadonlySet<string>)=>Promise<unknown>,maxFeeShannons='0',qualificationFee?:(programme:string)=>Promise<string>){
 const router=Router();
 const secure=process.env.TWILLBY_ORIGIN?.startsWith('https://')===true;
 const cookie=secure?'__Secure-twillby-sponsored':'twillby-sponsored';
 router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 router.post('/exchange',async(req,res)=>{
  const code=req.body?.code;
  if(typeof code!=='string'||!sponsoredToken.test(code))return res.status(404).json({error:'Sponsored handoff unavailable'});
  try{
   const session=await exchangeSponsoredCode(pool,code);
   res.cookie(cookie,session.token,{...cookieOptions,secure,expires:session.expiresAt});
   return res.json({caseId:session.caseId});
  }catch(error){
   if(error instanceof Error&&['Sponsored handoff unavailable','Invitation invalid or used','Activation offers unavailable'].includes(error.message))
    return res.status(404).json({error:'Sponsored handoff unavailable'});
   throw error;
  }
 });
 router.post('/logout',async(req,res)=>{
  const token=browserToken(req,cookie);
  if(token)await logoutSponsoredSession(pool,token);
  res.clearCookie(cookie,{...cookieOptions,secure}).sendStatus(204);
 });
 router.use(async(req:ScopedRequest,res,next)=>{
  const token=browserToken(req,cookie);
  const scope=token?await getSponsoredAccess(pool,token):undefined;
  if(!scope)return res.status(401).json({error:'Sponsored session required'});
  req.sponsored=scope;
  req.userId=scope.userId;
  next();
 });
 router.get('/receipt',async(req:ScopedRequest,res)=>{
  const receipt=await sponsoredCustomerReceipt(pool,req.sponsored!);
  return receipt?res.json(receipt):unavailable(res);
 });
 router.get('/case',async(req:ScopedRequest,res)=>{
  const {userId,allowanceId,blockerId,...context}=req.sponsored!;
  const [activation,blockers,incentive,programme,activeAgreement]=await Promise.all([
   activationAccess(pool,userId,context.programmeId),
   programmeBlockers(pool,userId,context.programmeId),
   pool.query(`SELECT c.id AS "cycleId",i.name,c.activity,COALESCE(c.label,regexp_replace(c.activity,'[._:-]+',' ','g')) AS label,
     p.progress,c.threshold,c.confirmation_mode AS "confirmationMode",c.redeem_by AS "redeemBy",c.award_shannons::text AS "awardShannons"
     FROM incentive_participants p JOIN incentive_cycles c ON c.id=p.cycle_id
     JOIN sponsor_integrations i ON i.id=c.integration_id WHERE p.case_id=$1`,[context.caseId]),
   pool.query('SELECT settlement_asset_id FROM programmes WHERE id=$1',[context.programmeId]),
   activeSponsoredAgreement(pool,context.caseId),
  ]);
  const allowance=activation.allowances.find(a=>a.id===allowanceId);
  const blocker=blockers.find(b=>b.id===blockerId);
  if(!allowance||!blocker)return unavailable(res);
  const eligible=new Set<string>(allowance.offers.filter((offer:{eligible:boolean})=>offer.eligible)
   .map((offer:{offer_id:string})=>offer.offer_id));
  return res.json({...context,settlementAssetId:programme.rows[0]?.settlement_asset_id,blocker,allowance,activeAgreement,offers:await offers(userId,context.programmeId,eligible),
   verifiedAt:blocker.verified_milestone?.observed_at??null,maxFeeUnits:programme.rows[0]?.settlement_asset_id==='CKB'?maxFeeShannons:await qualificationFee?.(context.programmeId)??'0',...(programme.rows[0]?.settlement_asset_id==='CKB'?{maxFeeShannons}:{}),incentive:incentive.rows[0]??null});
 });
 router.use('/commerce',async(req:ScopedRequest,res,next)=>{
  const scope=req.sponsored!;
  const {method,path,body}=req;
  if(method==='POST'&&(path==='/agreements'||path==='/external-checkout/context')){
   if(path==='/agreements'&&(body?.funding!=='sponsored'||body?.blockerId!==scope.blockerId))
    return unavailable(res);
   const id=body?.offerId;
   if(typeof id!=='string'||!new RegExp('^'+uuid+'$').test(id))return unavailable(res);
   const allowed=await pool.query(`SELECT 1 FROM commerce_sponsorships s
    JOIN customer_allowances a ON a.id=s.allowance_id AND s.expires_at=a.expires_at
    JOIN commerce_offers o ON o.id=s.offer_id JOIN commerce_provider_profiles p ON p.id=o.profile_id
    WHERE a.id=$1 AND o.id=$2 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
      AND o.state='published' AND p.enabled`,[scope.allowanceId,id]);
   return allowed.rowCount?next():unavailable(res);
  }
  if(method==='POST'&&path==='/activation/blockers/'+scope.blockerId+'/outcomes'&&body?.kind==='customer_report')return next();
  const agreement=method==='GET'?agreementRead.exec(path):method==='POST'?agreementAction.exec(path):null;
  const unit=method==='POST'?reviewDecision.exec(path):null;
  if(!agreement&&!unit)return unavailable(res);
  const matched=await pool.query(`SELECT 1 FROM commerce_agreements a JOIN activation_blocker_agreements b ON b.agreement_id=a.id
    WHERE a.member_id=$1 AND a.allowance_id=$2 AND b.blocker_id=$3 AND
    ${agreement?'a.id=$4':'EXISTS (SELECT 1 FROM commerce_units u WHERE u.agreement_id=a.id AND u.id=$4)'}`,
   [scope.userId,scope.allowanceId,scope.blockerId,(agreement??unit)![1]]);
  return matched.rowCount?next():unavailable(res);
 },commerce);
 router.use((_req,res)=>unavailable(res));
 return router;
}

function unavailable(res:Response){
 return res.status(404).json({error:'Sponsored resource unavailable'});
}
