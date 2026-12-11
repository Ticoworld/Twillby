import {randomUUID} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {isAbsolute} from 'node:path';
import {Router,type Request} from 'express';
import type {Pool} from 'pg';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const overview=`SELECT
 (SELECT count(*)::int FROM communities) AS businesses,
 (SELECT count(DISTINCT member_id)::int FROM customer_allowances) AS "sponsoredCustomers",
 (SELECT count(DISTINCT customer_id)::int FROM merchant_incentive_passes) AS "merchantPassholders",
 (SELECT count(*)::int FROM commerce_provider_profiles WHERE enabled) AS "enabledProviderProfiles",
 (SELECT count(*)::int FROM programmes WHERE status='published') AS "publishedProgrammes",
 (SELECT json_build_object('allocated',coalesce(sum(allocation),0)::text,'checkoutReserved',coalesce(sum(reserved),0)::text,
  'benefitAndRewardReserved',coalesce(sum(task_reserved),0)::text,'spent',coalesce(sum(spent),0)::text) FROM programmes) AS "programmeLedger",
 (SELECT json_build_object('units',count(*)::int,'principal',coalesce(sum(amount_shannons),0)::text,
  'fees',coalesce(sum(actual_fee_shannons),0)::text) FROM commerce_units WHERE state='settled') AS "settledCommerce",
 (SELECT count(*)::int FROM treasury_dispatch_claims WHERE state IN ('prepared','claimed')) AS "openDispatchClaims"`;
const businesses=`SELECT b.id,b.name,p.programmes,p.allocated,p.reserved,p.spent
 FROM communities b CROSS JOIN LATERAL
 (SELECT count(*)::int AS programmes,coalesce(sum(allocation),0)::text AS allocated,
  coalesce(sum(reserved::numeric+task_reserved::numeric),0)::text AS reserved,
  coalesce(sum(spent),0)::text AS spent FROM programmes WHERE community_id=b.id) p
 WHERE ($1::uuid IS NULL OR b.id>$1) ORDER BY b.id LIMIT 51`;
const exceptions=`SELECT id,source_kind AS "sourceKind",state,amount::text AS "amountShannons",
 max_fee::text AS "maxFeeShannons",right(payment_hash,12) AS "paymentSuffix",
 created_at AS "createdAt",dispatch_claimed_at AS "claimedAt"
 FROM treasury_dispatch_claims WHERE state IN ('prepared','claimed') AND ($1::uuid IS NULL OR id>$1)
 ORDER BY id LIMIT 51`;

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
  return {state,claimed,slots:config.slots,remaining:state==='open'?config.slots-claimed:0,
   aggregateCapShannons:config.aggregateCapShannons,endsAt:config.endsAt};
 }catch{return {state:'unavailable'};}
}

export function platformAdmin(pool:Pool,options:{
 allowlistFile:string;
 authenticate:(req:Request)=>Promise<string|undefined>;
 health:()=>{network:string|null;commerceWorker:boolean;paymentWorker:boolean};
 trialConfigFile?:string;
}){
 const router=Router();
 if(!isAbsolute(options.allowlistFile))throw Error('Platform administrator allowlist requires an absolute path');
 for(const section of ['overview','businesses','exceptions','health'] as const){
  router.get('/'+section,async(req,res)=>{
   res.set({'Cache-Control':'no-store','Vary':'Cookie'});
   try{
    const actor=await options.authenticate(req);
    if(!actor)return res.status(401).json({error:'Sign in required'});
    const allowlist:unknown=JSON.parse(await readFile(options.allowlistFile,'utf8'));
    if(!Array.isArray(allowlist)||!allowlist.every(id=>typeof id==='string'&&uuid.test(id)))
     return res.status(503).json({error:'Administrative access unavailable'});
    if(!allowlist.includes(actor))return res.status(403).json({error:'Platform administrator required'});
    const cursor=req.query.after??null;
    if(cursor!==null&&(typeof cursor!=='string'||!uuid.test(cursor)||section==='overview'||section==='health'))
     return res.status(400).json({error:'Invalid cursor'});
    const auditId=randomUUID();
    await pool.query('INSERT INTO platform_admin_reads (id,actor_id,section,cursor_id) VALUES ($1,$2,$3,$4)',
     [auditId,actor,section,cursor]);
    if(section==='health')return res.json({auditId,observedAt:new Date().toISOString(),...options.health(),
     trial:await trialCapacity(options.trialConfigFile)});
    const client=await pool.connect();
    try{
     await client.query('BEGIN READ ONLY');
     await client.query("SET LOCAL statement_timeout = '4000ms'");
     const result=section==='overview'?await client.query(overview):await client.query(section==='businesses'?businesses:exceptions,[cursor]);
     await client.query('COMMIT');
     if(section==='overview')return res.json({auditId,observedAt:new Date().toISOString(),...result.rows[0]});
     const items=result.rows.slice(0,50);
     return res.json({auditId,items,nextCursor:result.rows.length>50?items[49].id:null});
    }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
   }catch{return res.status(503).json({error:'Administrative read unavailable'});}
  });
 }
 return router;
}

