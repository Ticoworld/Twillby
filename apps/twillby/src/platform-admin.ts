import {createHash,randomUUID} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {isAbsolute} from 'node:path';
import {Router,type Request} from 'express';
import type {Pool} from 'pg';
import {operatorOverview} from './operator-overview.js';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const overview=`SELECT
 (SELECT count(*)::int FROM communities) AS businesses,
 (SELECT count(DISTINCT member_id)::int FROM customer_allowances) AS "sponsoredCustomers",
 (SELECT count(DISTINCT customer_id)::int FROM merchant_incentive_passes) AS "merchantPassholders",
 (SELECT count(*)::int FROM commerce_provider_profiles WHERE enabled) AS "enabledProviderProfiles",
 (SELECT count(*)::int FROM programmes WHERE status='published') AS "publishedProgrammes",
 (SELECT json_build_object('allocated',coalesce(sum(allocation),0)::text,'checkoutReserved',coalesce(sum(reserved),0)::text,
  'benefitAndRewardReserved',coalesce(sum(task_reserved),0)::text,'spent',coalesce(sum(spent),0)::text) FROM programmes WHERE settlement_asset_id='CKB') AS "programmeLedger",
 (SELECT json_build_object('units',count(*)::int,'principal',coalesce(sum(amount_shannons),0)::text,
  'fees',coalesce(sum(actual_fee_shannons),0)::text) FROM commerce_units u JOIN commerce_agreements a ON a.id=u.agreement_id WHERE u.state='settled' AND a.settlement_asset_id='CKB') AS "settledCommerce",
 (SELECT count(*)::int FROM treasury_dispatch_claims WHERE state IN ('prepared','claimed')) AS "openDispatchClaims"`;
const businesses=`SELECT b.id,b.name,p.programmes,p.allocated,p.reserved,p.spent
 FROM communities b CROSS JOIN LATERAL
 (SELECT count(*)::int AS programmes,coalesce(sum(allocation) FILTER (WHERE settlement_asset_id='CKB'),0)::text AS allocated,
  coalesce(sum(reserved::numeric+task_reserved::numeric) FILTER (WHERE settlement_asset_id='CKB'),0)::text AS reserved,
  coalesce(sum(spent) FILTER (WHERE settlement_asset_id='CKB'),0)::text AS spent FROM programmes WHERE community_id=b.id) p
 WHERE ($1::uuid IS NULL OR b.id>$1) ORDER BY b.id LIMIT 51`;
const exceptions=`SELECT d.id,d.source_kind AS "sourceKind",d.state,pt.asset AS "settlementAssetId",
 d.amount::text AS "amountUnits",d.max_fee::text AS "maxFeeUnits",
 CASE WHEN pt.asset='CKB' THEN d.amount::text END AS "amountShannons",
 CASE WHEN pt.asset='CKB' THEN d.max_fee::text END AS "maxFeeShannons",
 right(d.payment_hash,12) AS "paymentSuffix",d.created_at AS "createdAt",d.dispatch_claimed_at AS "claimedAt"
 FROM treasury_dispatch_claims d JOIN physical_treasury_accounts pt ON pt.id=d.physical_account_id
 WHERE d.state IN ('prepared','claimed') AND ($1::uuid IS NULL OR d.id>$1)
 ORDER BY d.id LIMIT 51`;

async function trialCapacity(file?:string){
 if(!file)return {state:'unconfigured'};
 try{
  const config=JSON.parse(await readFile(file,'utf8')).publicTrial;
  if(!config||typeof config.directory!=='string'||!isAbsolute(config.directory)||
   !Number.isInteger(config.slots)||config.slots<1||config.slots>100||
   typeof config.aggregateCapShannons!=='string'||!/^\d{1,19}$/.test(config.aggregateCapShannons)||
   !Number.isFinite(Date.parse(config.endsAt)))return {state:'unavailable'};
  const files=await readdir(config.directory);
  const claimed=files.filter(name=>/^(0|[1-9]\d*)$/.test(name)&&Number(name)<config.slots).length;
  const state=Date.now()>=Date.parse(config.endsAt)?'ended':'open';
  return {state,claimed,perCaseCapShannons:config.caseCapShannons,secretHash:typeof config.secret==='string'?createHash('sha256').update(config.secret).digest('hex'):null,slots:config.slots,remaining:state==='open'?config.slots-claimed:0,
   aggregateCapShannons:config.aggregateCapShannons,endsAt:config.endsAt};
 }catch{return {state:'unavailable'};}
}

export function platformAdmin(pool:Pool,options:{
 allowlistFile:string;
 authenticate:(req:Request)=>Promise<string|undefined>;
 health:()=>{network:string|null;commerceWorker:boolean;paymentWorker:boolean};
 trialConfigFile?:string;
 console?:boolean;
 buildCommit?:string;
 origin?:string;
}){
 const router=Router();
 if(!isAbsolute(options.allowlistFile))throw Error('Platform administrator allowlist requires an absolute path');
 for(const section of ['access','overview','businesses','exceptions','health'] as const){
  if(section==='access'&&!options.console)continue;
  router.get('/'+section,async(req,res)=>{
   res.set({'Cache-Control':'no-store','Vary':'Cookie'});
   try{
    const actor=await options.authenticate(req);
    if(!actor)return res.status(401).json({error:options.console?'Operator access required':'Sign in required'});
    const allowlist:unknown=JSON.parse(await readFile(options.allowlistFile,'utf8'));
    if(!Array.isArray(allowlist)||!allowlist.every(id=>typeof id==='string'&&uuid.test(id)))
     return res.status(503).json({error:'Administrative access unavailable'});
    // The app asks every signed-in person whether they are an operator; "no" is an answer, not an error.
    if(section==='access'&&!allowlist.includes(actor))return res.json({operator:false});
    if(!allowlist.includes(actor))return res.status(403).json({error:options.console?'Operator access required':'Platform administrator required'});
    if(section==='access')return res.json({operator:true});
    const cursor=req.query.after??null;
    if(cursor!==null&&(typeof cursor!=='string'||!uuid.test(cursor)||section==='overview'||section==='health'))
     return res.status(400).json({error:'Invalid cursor'});
    const auditId=randomUUID();
    await pool.query('INSERT INTO platform_admin_reads (id,actor_id,section,cursor_id) VALUES ($1,$2,$3,$4)',
     [auditId,actor,section,cursor]);
    const {secretHash,...trial}=await trialCapacity(options.trialConfigFile);
    if(section==='health')return res.json({auditId,observedAt:new Date().toISOString(),...options.health(),trial});
    const client=await pool.connect();
    try{
     await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
     await client.query("SET LOCAL statement_timeout = '4000ms'");
     if(section==='overview'&&options.console){
      const data=await operatorOverview(client,secretHash??null);
      await client.query('COMMIT');
      const generatedAt=new Date().toISOString(),health=options.health();
      const checks=[
       {key:'database',label:'Database',state:'ok',checkedAt:generatedAt},
       {key:'jobs',label:'Background workers',state:health.commerceWorker&&health.paymentWorker?'ok':'degraded',checkedAt:generatedAt},
       {key:'treasury',label:'Sponsor treasury',state:'unknown'},
       {key:'livekit',label:'Live sessions',state:'unknown'},
       {key:'relay',label:'Public trial records',state:trial.state==='open'||trial.state==='ended'?'ok':'unknown',checkedAt:generatedAt},
      ];
      return res.json({auditId,generatedAt,network:health.network??'unconfigured',
       build:{commit:options.buildCommit??'local',migrations:data.migrations},health:checks,
       totals:{...data.ledger,byAsset:data.ledgerByAsset,settled:data.settlementByAsset,businesses:data.businesses,providers:data.providers,customers:data.customers+data.scopedCustomers},
       businesses:data.businessRows,providers:data.providerRows,incentives:data.cycleRows,
       reconciliation:{...data.dispatch,ambiguous:data.ambiguous,openAgreements:data.openAgreements,lastBackupAt:null,attention:data.attention},
       trial:{state:trial.state,places:trial.slots??0,claimed:trial.claimed??0,remaining:trial.remaining??0,
        claimsEndAt:trial.endsAt??null,perCaseCap:trial.perCaseCapShannons??'0',combinedCap:trial.aggregateCapShannons??'0',spent:data.trialSpent},
      });
     }
     const result=section==='overview'?await client.query(overview):await client.query(section==='businesses'?businesses:exceptions,[cursor]);
     await client.query('COMMIT');
     if(section==='overview')return res.json({auditId,observedAt:new Date().toISOString(),...result.rows[0]});
     const items=result.rows.slice(0,50);
     return res.json({auditId,items,nextCursor:result.rows.length>50?items[49].id:null});
    }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
   }catch{return res.status(503).json({error:'Administrative read unavailable'});}
  });
 }
 if(options.console)router.get('/recovery',async(req,res)=>{
  res.set({'Cache-Control':'no-store','Vary':'Cookie'});
  try{
   const actor=await options.authenticate(req);
   if(!actor)return res.status(401).json({error:'Operator access required'});
   const allowlist:unknown=JSON.parse(await readFile(options.allowlistFile,'utf8'));
   if(!Array.isArray(allowlist)||!allowlist.includes(actor))return res.status(403).json({error:'Operator access required'});
   const rows=(await pool.query(`SELECT v.identifier, v.created_at, v.expires_at, u.email, u.display_name
     FROM auth_verifications v JOIN users u ON u.id::text=v.value
     WHERE v.identifier LIKE 'reset-password:%' AND v.expires_at>now() ORDER BY v.created_at DESC LIMIT 50`)).rows;
   console.info(JSON.stringify({event:'operator_recovery_read',actor,count:rows.length,at:new Date().toISOString()}));
   const origin=(options.origin??'').replace(/\/$/,'');
   return res.json({items:rows.map(r=>({email:r.email,name:r.display_name,requestedAt:r.created_at,expiresAt:r.expires_at,
    link:origin+'/app/reset?token='+encodeURIComponent(String(r.identifier).slice('reset-password:'.length))}))});
  }catch{return res.status(503).json({error:'Password reset list unavailable'});}
 });
 return router;
}

