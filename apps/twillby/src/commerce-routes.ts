import {Router,type Request,type Response} from 'express';
import type {Pool} from 'pg';
import {randomUUID} from 'node:crypto';
import {authorizeCommerce,commitCommerceUnit,consentCommerce,createCommerceOffer,decideReview,getCommerceAgreement,listCommerceOffers,publishCommerceOffer,stopCommerce,type CommerceQueue} from './commerce-engine.js';
import {CommercialProviderClient} from './commerce-provider-client.js';
type UserRequest=Request&{userId?:string};
type Configuration={queue:()=>CommerceQueue|undefined;capacity:()=>Promise<{available:string;reserved:string;observedAt:string}>;fee:string;provider:(row:{endpoint:string;destination:string;network:string})=>CommercialProviderClient};
const text=(value:unknown,max:number)=>{if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('Invalid commercial input');return value.trim();};
const money=(value:unknown)=>{const result=text(value,19);if(!/^[1-9]\d*$/.test(result)||BigInt(result)>9223372036854775807n)throw Error('Invalid commercial amount');return result;};
export function commerceRoutes(pool:Pool,config:Configuration){
 const router=Router();
 const route=(run:(req:UserRequest,res:Response,user:string)=>Promise<unknown>)=>async(req:UserRequest,res:Response)=>{
  try{if(!req.userId)return res.status(401).json({error:'Sign in required'});return await run(req,res,req.userId);}
  catch(error){
   const message=error instanceof Error?error.message:'';
   const safe=['Personal service payments are not qualified','Invalid commercial input','Invalid commercial amount','Invalid commercial offer','Verified provider membership required','Organizer access required','Provider control is not verified','Commercial offer unavailable','Choose a service hosted by another member','Spending cap is below one service unit','Programme allocation exceeded','Sponsored service authorization required','Verified personal account required','Commercial authorization key reused','Session authorization has stopped','Session spending cap reached','Responsible provider required','Outcome authority required','Review outcome already decided','Review delivery is not eligible for acceptance','Commercial agreement not found','Independent consumption is not verified','Previous charge requires reconciliation'].includes(message);
   return res.status(message==='Organizer access required'||message==='Responsible provider required'||message==='Outcome authority required'?403:safe?409:503).json({error:safe?message:'Service temporarily unavailable. Your original request and receipt are preserved.'});
  }
 };
 const queue=()=>{const result=config.queue();if(!result)throw Error('Durable service recovery unavailable');return result;};
 router.get('/profiles',route(async(_req,res,user)=>res.json((await pool.query(`SELECT pr.id,p.name,pr.destination,pr.network,a.id AS host_account_id FROM commerce_provider_profiles pr JOIN providers p ON p.id=pr.provider_id JOIN member_payment_accounts a ON a.fiber_public_key=pr.destination AND a.network=pr.network WHERE pr.enabled AND a.member_id=$1 AND a.control_verified_at IS NOT NULL AND a.state<>'closed'`,[user])).rows)));
 router.get('/programmes/:id/offers',route(async(req,res,user)=>res.json(await listCommerceOffers(pool,user,String(req.params.id)))));
 router.post('/offers',route(async(req,res,user)=>res.status(201).json(await createCommerceOffer(pool,user,{programmeId:text(req.body.programmeId,36),profileId:text(req.body.profileId,36),hostAccountId:text(req.body.hostAccountId,36),kind:req.body.kind,title:text(req.body.title,120),brief:text(req.body.brief,12000),rate:money(req.body.rate),unitSeconds:req.body.unitSeconds,maxUnits:req.body.maxUnits,reviewSeconds:req.body.reviewSeconds,authority:req.body.authority,requirements:req.body.requirements}))));
 router.post('/offers/:id/publish',route(async(req,res,user)=>res.json(await publishCommerceOffer(pool,user,String(req.params.id)))));
 router.post('/offers/:id/sponsorships',route(async(req,res,user)=>{
  const offer=(await pool.query(`SELECT o.id FROM commerce_offers o JOIN programmes p ON p.id=o.programme_id JOIN memberships m ON m.community_id=p.community_id JOIN memberships target ON target.community_id=p.community_id AND target.user_id=$3 WHERE o.id=$1 AND m.user_id=$2 AND m.role='organizer' AND o.state='published'`,[req.params.id,user,text(req.body.memberId,36)])).rows[0];
  if(!offer)throw Error('Organizer access required');
  const expires=new Date(text(req.body.expiresAt,40));if(!Number.isFinite(expires.getTime())||expires.getTime()<=Date.now())throw Error('Invalid commercial input');
  return res.status(201).json((await pool.query('INSERT INTO commerce_sponsorships(id,offer_id,member_id,spending_limit,expires_at) VALUES($1,$2,$3,$4,$5) RETURNING *',[randomUUID(),offer.id,req.body.memberId,money(req.body.limit),expires])).rows[0]);
 }));
 router.get('/programmes/:id/activity',route(async(req,res,user)=>res.json((await pool.query(`SELECT a.*,o.title,o.kind,o.host_id FROM commerce_agreements a JOIN commerce_offers o ON o.id=a.offer_id JOIN programmes p ON p.id=a.programme_id JOIN memberships m ON m.community_id=p.community_id WHERE a.programme_id=$1 AND m.user_id=$2 AND (a.member_id=$2 OR o.host_id=$2 OR m.role='organizer') ORDER BY a.created_at DESC LIMIT 100`,[req.params.id,user])).rows)));
 router.get('/sponsorships',route(async(_req,res,user)=>res.json((await pool.query('SELECT * FROM commerce_sponsorships WHERE member_id=$1 AND revoked_at IS NULL AND expires_at>now()',[user])).rows)));
 router.post('/agreements',route(async(req,res,user)=>{
  if(req.body.confirm!==true)throw Error('Invalid commercial input');
  const funding=req.body.funding;if(!['sponsored','personal'].includes(funding))throw Error('Invalid commercial input');
  if(funding==='personal')throw Error('Personal service payments are not qualified');
  return res.status(201).json(await authorizeCommerce(pool,user,{offerId:text(req.body.offerId,36),funding,cap:money(req.body.cap),maxFee:config.fee,key:text(req.body.key,128)},funding==='sponsored'?await config.capacity():undefined,queue()));
 }));
 router.get('/agreements/:id',route(async(req,res,user)=>res.json(await getCommerceAgreement(pool,user,String(req.params.id)))));
 router.post('/agreements/:id/start',route(async(req,res,user)=>{
  let agreement=await getCommerceAgreement(pool,user,String(req.params.id));if(agreement.member_id!==user)throw Error('Invalid commercial input');
  await consentCommerce(pool,user,agreement.id);
  if(agreement.kind==='review'){
   const input={title:text(req.body.title,200),kind:text(req.body.kind,30),body:text(req.body.body,12000),question:text(req.body.question,2000)};
   if(!['code','design','document','learning'].includes(input.kind)||input.body.length<40)throw Error('Invalid commercial input');
   await commitCommerceUnit(pool,agreement.id,{id:'review:'+agreement.id,observedAt:new Date().toISOString(),activeMilliseconds:0,connected:true,evidence:{source:'Explicit funded review request'}},input,queue());
  }
  agreement=await getCommerceAgreement(pool,user,agreement.id);return res.json(agreement);
 }));
 router.post('/agreements/:id/consent',route(async(req,res,user)=>res.json(await consentCommerce(pool,user,String(req.params.id)))));
 router.post('/agreements/:id/stop',route(async(req,res,user)=>{
  const agreement=await getCommerceAgreement(pool,user,String(req.params.id));const stopped=await stopCommerce(pool,user,agreement.id);
  // Financial stop commits before a best-effort media close. The durable worker
  // retries access cleanup and already-committed payments independently.
  try{await config.provider(agreement).stop(agreement.id);}catch{}
  return res.json(stopped);
 }));
 router.post('/agreements/:id/media-token',route(async(req,res,user)=>{
  const agreement=await getCommerceAgreement(pool,user,String(req.params.id));if(agreement.kind!=='session'||!['authorized','active'].includes(agreement.state)||![agreement.member_id,agreement.host_id].includes(user))throw Error('Session authorization has stopped');
  const provider=config.provider(agreement);await provider.ensure(agreement,agreement);
  const person=(await pool.query('SELECT display_name FROM users WHERE id=$1',[user])).rows[0];
  return res.json(await provider.request('/agreements/'+agreement.id+'/token',{identity:user,displayName:person?.display_name}));
 }));
 router.post('/agreements/:id/notes',route(async(req,res,user)=>{
  const agreement=await getCommerceAgreement(pool,user,String(req.params.id));if(agreement.host_id!==user)throw Error('Responsible provider required');
  return res.json(await config.provider(agreement).request('/agreements/'+agreement.id+'/notes',{host:user,notes:text(req.body.notes,12000)}));
 }));
 router.post('/units/:id/delivery',route(async(req,res,user)=>{
  const row=(await pool.query('SELECT agreement_id FROM commerce_units WHERE id=$1',[req.params.id])).rows[0];if(!row)throw Error('Commercial agreement not found');
  const agreement=await getCommerceAgreement(pool,user,row.agreement_id);if(agreement.host_id!==user)throw Error('Responsible provider required');
  return res.json(await config.provider(agreement).request('/units/'+req.params.id+'/delivery',{host:user,delivery:req.body.delivery}));
 }));
 router.post('/units/:id/decision',route(async(req,res,user)=>res.json(await decideReview(pool,user,String(req.params.id),req.body.decision,queue()))));
 router.get('/units/:id/personal-invoice',route(async(req,res,user)=>{
  const unit=(await pool.query('SELECT u.* FROM commerce_units u JOIN commerce_agreements a ON a.id=u.agreement_id WHERE u.id=$1 AND a.member_id=$2 AND a.funding=$3',[req.params.id,user,'personal'])).rows[0];
  if(!unit||!['bound','ambiguous','held'].includes(unit.state))throw Error('Invalid commercial input');return res.json({id:unit.id,invoice:unit.invoice,paymentHash:unit.payment_hash,amount:unit.amount_shannons,maxFee:unit.max_fee_shannons});
 }));
 return router;
}
