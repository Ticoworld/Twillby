import {isOnline} from './presence.js';
import {addReadyService,listReadyServices,myReadyServices,setReadyService} from './ready-services.js';
import {enrollCommerceProvider,type ApprovedProviderTransport} from './provider-enrollment.js';
import {settlementAmountInput} from './settlement-assets.js';
import {closeIncentiveCycle,createIncentiveCycle,listIncentiveCycles,listMerchantPasses,listMerchantProgrammePasses,merchantIncentive} from './incentive-cycles.js';
import {Router,type Request,type Response} from 'express';
import type {Pool} from 'pg';
import {randomUUID} from 'node:crypto';
import {revokeCommerceSponsorship,authorizeCommerce,commitCommerceUnit,consentCommerce,createCommerceOffer,decideReview,getCommerceAgreement,listCommerceOffers,publishCommerceOffer,retireCommerceOffer,stopCommerce,type CommerceQueue} from './commerce-engine.js';
import {CommercialProviderClient} from './commerce-provider-client.js';
import {walletConnectionChallenge,connectOwnerWallet,attachOwnerGrant,ownerFundingContext} from './member-wallet-connection.js';
import type {TreasuryAdapter} from './treasury.js';
import {isPlannerChallenge,plannerReturn,verifyPlannerRequest,type PlannerConfig} from './planner-return.js';
import {activationAccess,activationId,addCustomerAllowanceOffer,adjustCustomerAllowance,createSponsorIntegration,issueActivationInvite,replaceActivationInvite,revokeActivationInvite,revokeCustomerAllowance,revokeSponsorIntegration,rotateSponsorIntegration} from './customer-activation.js';
import {activationMetrics,createBlocker,defineMilestone,linkActivationAgreement,programmeBlockers,recordActivationOutcome} from './activation-outcomes.js';
type UserRequest=Request&{userId?:string};
type Configuration={verificationReviewEnabled?:boolean;publicPreview?:boolean;network?:'isolated-devnet'|'pudge-testnet';transports?:ApprovedProviderTransport[];queue:()=>CommerceQueue|undefined;capacity:(offerId:string)=>ReturnType<TreasuryAdapter['capacity']>;programmeCapacity?:(programmeId:string)=>ReturnType<TreasuryAdapter['capacity']>;fee:string;qualificationRelay?:{physicalAccountId:string;feeUnits:string};provider:(row:{endpoint:string;destination:string;network:string})=>CommercialProviderClient;ownerEndpoints?:string[];browserOwnerEndpoint?:string;browserWalletOrigin?:string;decoder?:TreasuryAdapter;origin?:string;genesis?:string;personalStop?:(agreement:any)=>Promise<void>};
const text=(value:unknown,max:number)=>{if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('Invalid commercial input');return value.trim();};
const money=(value:unknown)=>{const result=text(value,19);if(!/^[1-9]\d*$/.test(result)||BigInt(result)>9223372036854775807n)throw Error('Invalid commercial amount');return result;};
export function commerceRoutes(pool:Pool,config:Configuration & {planner?:PlannerConfig}){
 const router=Router();
 const qualificationFee=async(programme:string)=>config.qualificationRelay&&(await pool.query('SELECT 1 FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE p.id=$1 AND t.physical_account_id=$2',[programme,config.qualificationRelay.physicalAccountId])).rowCount?config.qualificationRelay.feeUnits:'0';
 const route=(run:(req:UserRequest,res:Response,user:string)=>Promise<unknown>)=>async(req:UserRequest,res:Response)=>{
  try{if(!req.userId)return res.status(401).json({error:'Sign in required'});return await run(req,res,req.userId);}
  catch(error){
   const message=error instanceof Error?error.message:'';
   if(message==='Invalid activation input')return res.status(400).json({error:message});
   if(message==='Allowance adjustment key reused'||message==='Invitation replacement conflict'||message==='Customer allowance cannot be adjusted')return res.status(409).json({error:message});
   if(message==='Organizer access required'||message==='Activation outcome authority required')return res.status(403).json({error:message});
   if(['Incentive cycle unavailable','Activation campaign unavailable','Activation invitation unavailable','Customer allowance unavailable','Activation blocker unavailable','Activation agreement link unavailable'].includes(message))return res.status(404).json({error:message});
   if(['Incentive event conflict','Incentive award required','Incentive cycle conflict','Programme allocation exceeded','Activation offers unavailable','Customer allowance unavailable or exhausted','Revoke the redeemed customer allowance','Treasury capacity exceeded'].includes(message))return res.status(409).json({error:message});
   const safe=['Only a published service can be retired','Finish the work in progress before retiring this service','Personal service payments are not qualified','Only a published guide can be offered to new businesses','That service is no longer available','Open the campaign before adding a service','Commercial offer not found','Invalid commercial input','Live sessions are unavailable in this public preview','Invalid commercial amount','Invalid settlement base units','Settlement amount exceeds ledger range','Conflicting settlement amounts','Invalid commercial offer','Verified provider membership required','Organizer access required','Provider control is not verified','Commercial offer unavailable','Commercial settlement asset unavailable','Choose a service hosted by another member','Spending cap is below one service unit','Programme allocation exceeded','Sponsored service authorization required','Verified personal account required','Commercial authorization key reused','Resume the existing session','Session needs fresh consent','Session authorization has stopped','Session spending cap reached','Responsible provider required','Outcome authority required','Only the configured verifier can release this payment','Product verifier release unavailable','Product verification requires a sponsored product case','Product review or milestone already exists for this case','Review outcome already decided','Review delivery is not eligible for acceptance','Commercial agreement not found','Independent consumption is not verified','Previous charge requires reconciliation'].includes(message);
   return res.status(message==='Organizer access required'||message==='Responsible provider required'||message==='Outcome authority required'?403:safe?409:503).json({error:safe?message:'Service temporarily unavailable. Your original request and receipt are preserved.'});
  }
 };
 type Availability={availability:'reachable'|'unavailable'|'disabled';public_media_ready:boolean|null;checked_at:string|null;settlementAssetId?:string;supportedModes?:string[]};
 const providerCache=new Map<string,{result:Promise<Availability>;until:number}>();
 const providerAvailability=async(profileId:string):Promise<Availability>=>{
  const profile=(await pool.query('SELECT endpoint,destination,network,enabled FROM commerce_provider_profiles WHERE id=$1',[profileId])).rows[0];
  if(!profile?.enabled)return {availability:'disabled',public_media_ready:null,checked_at:null};
  const cached=providerCache.get(profileId);
  if(cached&&cached.until>Date.now())return cached.result;
  const result=(async():Promise<Availability>=>{
   try{
    const info=await config.provider(profile).request('/profile',undefined,5000);
    if(info.destination===profile.destination&&info.network===profile.network)
     return {availability:'reachable',settlementAssetId:typeof info.settlementAssetId==='string'?info.settlementAssetId:'CKB',supportedModes:Array.isArray(info.supportedModes)?info.supportedModes.filter((mode:unknown)=>typeof mode==='string'):['resource'],public_media_ready:info.publicMediaReady===true,checked_at:new Date().toISOString()};
   }catch{}
   return {availability:'unavailable',public_media_ready:null,checked_at:new Date().toISOString()};
  })();
  providerCache.set(profileId,{result,until:Date.now()+5000});
  return result;
 };
 const sessionReady=async(offerId:string)=>{
  if(!config.publicPreview)return true;
  const offer=(await pool.query('SELECT profile_id FROM commerce_offers WHERE id=$1',[offerId])).rows[0];
  return !!offer&&(await providerAvailability(offer.profile_id)).public_media_ready===true;
 };
 const queue=()=>{const result=config.queue();if(!result)throw Error('Durable service recovery unavailable');return result;};
 const ownerEnabled=()=>Boolean(config.ownerEndpoints?.length&&config.decoder&&config.origin&&config.genesis);
 router.get('/programmes/:id/receiving-providers',route(async(req,res,user)=>{
  const programme=(await pool.query("SELECT p.settlement_asset_id FROM programmes p JOIN memberships m ON m.community_id=p.community_id WHERE p.id=$1 AND m.user_id=$2 AND m.role='organizer'",[req.params.id,user])).rows[0];
  if(!programme)throw Error('Organizer access required');
  const rows=(await pool.query(`SELECT pv.name,pr.id,
    (pr.enabled AND ($1='CKB' OR (pr.network='pudge-testnet' AND EXISTS(SELECT 1 FROM commerce_provider_settlement_assets x WHERE x.profile_id=pr.id AND x.asset_id=$1)))) AS "canReceive",
    EXISTS(SELECT 1 FROM commerce_offers o WHERE o.profile_id=pr.id AND o.programme_id=$2 AND o.state='published') AS "hasPublishedService"
   FROM commerce_provider_profiles pr JOIN providers pv ON pv.id=pr.provider_id WHERE pr.enabled ORDER BY pv.name,pr.id`,[programme.settlement_asset_id,req.params.id])).rows;
  const providers=await Promise.all(rows.map(async row=>{
   if(!row.canReceive)return row;
   const provider=await providerAvailability(row.id);
   return {...row,canReceive:provider.availability==='reachable'&&provider.settlementAssetId===programme.settlement_asset_id};
  }));
  return res.json({settlementAssetId:programme.settlement_asset_id,providers});
 }));
 router.get('/programmes/:id/activation',route(async(req,res,user)=>res.json(await activationAccess(pool,user,String(req.params.id)))));
 router.get('/merchant-benefits',route(async(_req,res,user)=>{
  res.set('Cache-Control','no-store');
  return res.json(await listMerchantPasses(pool,user));
 }));
 router.get('/merchant-benefits/:cycle',route(async(req,res,user)=>{
  res.set('Cache-Control','no-store');
  return res.json(await merchantIncentive(pool,user,req.params.cycle,'status'));
 }));
 for(const action of ['join','confirm','handoff'] as const)router.post('/merchant-benefits/:cycle/'+action,route(async(req,res,user)=>{
  res.set('Cache-Control','no-store');
  const result=await merchantIncentive(pool,user,req.params.cycle,action,req.body);
  if('code' in result){
   const {code,...terms}=result;
   return res.json({...terms,path:'/app/sponsored#handoff='+code});
  }
  return res.json(result);
 }));
 router.get('/programmes/:id/activation/incentive-cycles/:cycle/passes',route(async(req,res,user)=>{
  res.set('Cache-Control','no-store');
  return res.json(await listMerchantProgrammePasses(pool,user,String(req.params.id),String(req.params.cycle),req.query.after===undefined?undefined:String(req.query.after)));
 }));
 router.post('/programmes/:id/activation/incentive-cycles/:cycle/close',route(async(req,res,user)=>
  res.json(await closeIncentiveCycle(pool,user,String(req.params.id),String(req.params.cycle)))));
 router.get('/programmes/:id/activation/incentive-cycles',route(async(req,res,user)=>
  res.json(await listIncentiveCycles(pool,user,String(req.params.id)))));
 router.post('/programmes/:id/activation/incentive-cycles',route(async(req,res,user)=>{
  res.set('Cache-Control','no-store');
  return res.status(201).json(await createIncentiveCycle(pool,user,String(req.params.id),req.body));
 }));
 router.post('/programmes/:id/activation/milestone',route(async(req,res,user)=>res.status(201).json(await defineMilestone(pool,user,String(req.params.id),req.body?.definition))));
 router.post('/programmes/:id/activation/invitations',route(async(req,res,user)=>res.status(201).json(await issueActivationInvite(pool,user,String(req.params.id),req.body))));
 router.post('/programmes/:id/activation/integrations',route(async(req,res,user)=>{
  res.set('Cache-Control','no-store');
  return res.status(201).json(await createSponsorIntegration(pool,user,String(req.params.id),req.body));
 }));
 router.post('/programmes/:id/activation/integrations/:integration/revoke',route(async(req,res,user)=>{
  const revoked=await revokeSponsorIntegration(pool,user,String(req.params.id),String(req.params.integration));
  return revoked?res.json(revoked):res.status(404).json({error:'Sponsor integration unavailable'});
 }));
 router.post('/programmes/:id/activation/integrations/:integration/rotate',route(async(req,res,user)=>{
  res.set('Cache-Control','no-store');
  const rotated=await rotateSponsorIntegration(pool,user,String(req.params.id),String(req.params.integration));
  return rotated?res.json(rotated):res.status(404).json({error:'Sponsor integration unavailable'});
 }));
 router.post('/activation/invitations/:id/replace',route(async(req,res,user)=>{
  res.set('Cache-Control','no-store');
  return res.status(201).json(await replaceActivationInvite(pool,user,String(req.params.id),req.body));
 }));
 router.post('/activation/invitations/:id/revoke',route(async(req,res,user)=>res.json(await revokeActivationInvite(pool,user,String(req.params.id)))));
 router.post('/activation/allowances/:id/revoke',route(async(req,res,user)=>res.json(await revokeCustomerAllowance(pool,user,String(req.params.id),queue()))));
 router.post('/activation/allowances/:id/offers',route(async(req,res,user)=>res.json(await addCustomerAllowanceOffer(pool,user,String(req.params.id),req.body))));
 router.post('/activation/allowances/:id/adjustments',route(async(req,res,user)=>res.json(await adjustCustomerAllowance(pool,user,String(req.params.id),req.body))));
 router.get('/programmes/:id/activation/blockers',route(async(req,res,user)=>res.json(await programmeBlockers(pool,user,String(req.params.id)))));
 router.post('/programmes/:id/activation/blockers',route(async(req,res,user)=>res.status(201).json(await createBlocker(pool,user,String(req.params.id),req.body))));
 router.post('/activation/blockers/:id/agreements',route(async(req,res,user)=>res.json(await linkActivationAgreement(pool,user,String(req.params.id),activationId(req.body?.agreementId)))));
 router.post('/activation/blockers/:id/outcomes',route(async(req,res,user)=>res.status(201).json(await recordActivationOutcome(pool,user,String(req.params.id),req.body))));
 router.get('/business/campaigns',route(async(_req,res,user)=>res.json((await pool.query(`
   SELECT c.id AS community_id,c.name AS community_name,p.id,p.name,p.status,p.settlement_asset_id AS "settlementAssetId"
   FROM memberships m JOIN communities c ON c.id=m.community_id LEFT JOIN programmes p ON p.community_id=c.id
   WHERE m.user_id=$1 AND m.role='organizer' ORDER BY c.name,p.name`,[user])).rows)));
 router.get('/programmes/:id/activation/report',route(async(req,res,user)=>{
  const id=String(req.params.id);
  const [metrics,blockers,goal,benefits]=await Promise.all([
   activationMetrics(pool,user,id),programmeBlockers(pool,user,id),
   pool.query('SELECT ms.definition FROM programmes p JOIN memberships m ON m.community_id=p.community_id LEFT JOIN activation_milestones ms ON ms.id=p.activation_milestone_id WHERE p.id=$1 AND m.user_id=$2 AND m.role=$3',[id,user,'organizer']),
   listIncentiveCycles(pool,user,id),
  ]);
  return res.json({metrics,blockers,milestone:goal.rows[0]?.definition??null,benefits});
 }));
 router.get('/programmes/:id/activation/metrics',route(async(req,res,user)=>res.json(await activationMetrics(pool,user,String(req.params.id)))));
 router.get('/programmes/:id/budget',route(async(req,res,user)=>{
  const p=(await pool.query(`
   SELECT p.id,p.settlement_asset_id AS "settlementAssetId",p.allocation,p.reserved,p.task_reserved,p.spent,m.role,
    (p.reserved+p.task_reserved)::text AS reserved_total,
    (p.allocation-p.reserved-p.task_reserved-p.spent)::text AS uncommitted_allocation,
    CASE WHEN m.role='organizer' THEN activation_unreserved_permissions(p.id)::text END AS unreserved_permissions,
    CASE WHEN m.role='organizer' THEN (
     SELECT COALESCE(SUM(r.amount_shannons),0)::text
     FROM tasks t JOIN member_rewards r ON r.task_id=t.id
     WHERE t.programme_id=p.id AND r.state IN ('approved_unpaid','payout_pending','ambiguous')
    ) END AS outstanding_reward_shannons
   FROM programmes p JOIN memberships m ON m.community_id=p.community_id
   WHERE p.id=$1 AND m.user_id=$2
  `,[req.params.id,user])).rows[0];if(!p)return res.status(404).json({error:'Programme unavailable'});
  const recent=(await pool.query(`SELECT u.id,o.title AS label,(u.amount_shannons+u.actual_fee_shannons)::text AS amount,u.finalized_at AS at FROM commerce_units u JOIN commerce_agreements a ON a.id=u.agreement_id JOIN commerce_offers o ON o.id=a.offer_id WHERE a.programme_id=$1 AND a.funding='sponsored' AND u.state='settled' UNION ALL SELECT r.id,'Contribution reward' AS label,r.amount_shannons::text,r.paid_at FROM member_rewards r JOIN tasks t ON t.id=r.task_id WHERE t.programme_id=$1 AND r.state='paid' ORDER BY at DESC LIMIT 12`,[p.id])).rows;
  const {role,...budget}=p;
  let liquidity=null;
  if(role==='organizer'&&config.programmeCapacity){
   try{
    const current=await config.programmeCapacity(p.id);
    const age=Date.now()-Date.parse(current.observedAt);
    if(/^\d+$/.test(current.available)&&age>=-2000&&age<=15000)liquidity=current;
   }catch{}
  }
  return res.json({...budget,allocated:p.allocation,settled:p.spent,
   available:liquidity?.available??null,chainCapacity:null,
   funded_liquidity:liquidity?.available??null,funded_liquidity_observed_at:liquidity?.observedAt??null,
   recent,observedAt:new Date().toISOString()});
 }));
 const ownerConsent=async(agreement:any,proof:any)=>{if(agreement.funding==='personal'){if(!ownerEnabled())throw Error('Personal service payments are not qualified');const context=await ownerFundingContext(pool,agreement.id,config.origin!,config.genesis!);context.client.verifyConsent(proof,agreement.id);}};
 router.get('/owner-endpoints',route(async(_req,res)=>res.json(ownerEnabled()&&!config.publicPreview?config.ownerEndpoints?.filter(x=>x!==config.browserOwnerEndpoint):[])));
 router.get('/owner-connections',route(async(_req,res,user)=>res.json(ownerEnabled()?(await pool.query(`SELECT c.id,c.account_id,c.endpoint,c.receipt_key,a.fiber_public_key,a.network,a.state,b.wallet_origin,CASE WHEN b.wallet_origin IS NOT NULL THEN b.wallet_origin||'/service' END AS public_endpoint FROM member_wallet_connections c JOIN member_payment_accounts a ON a.id=c.account_id LEFT JOIN browser_member_connections b ON b.account_id=a.id WHERE a.member_id=$1 AND a.superseded_at IS NULL AND a.state NOT IN ('closed','suspended') AND c.revoked_at IS NULL AND ($2::text IS NULL OR c.endpoint=$2 AND b.wallet_origin=$3)`,[user,config.publicPreview?config.browserOwnerEndpoint??'unavailable':null,config.browserWalletOrigin??null])).rows:[])));
 router.post('/owner-challenges',route(async(req,res,user)=>{if(!ownerEnabled()||config.publicPreview)throw Error('Personal service payments are not qualified');return res.status(201).json(await walletConnectionChallenge(pool,user,config.network??'isolated-devnet',config.origin!,req.body,config.ownerEndpoints!));}));
 router.post('/owner-connect',route(async(req,res,user)=>{if(!ownerEnabled()||config.publicPreview)throw Error('Personal service payments are not qualified');return res.status(201).json(await connectOwnerWallet(pool,config.decoder!,user,text(req.body.challengeId,36),text(req.body.invoice,10000),config.browserOwnerEndpoint));}));
 router.post('/agreements/:id/owner-grant',route(async(req,res,user)=>{if(!ownerEnabled())throw Error('Personal service payments are not qualified');return res.json(await attachOwnerGrant(pool,user,String(req.params.id),req.body,config.origin!,config.genesis!));}));
 router.get('/provider-accounts',route(async(_req,res,user)=>res.json((await pool.query("SELECT id,fiber_public_key,network FROM member_payment_accounts WHERE member_id=$1 AND control_verified_at IS NOT NULL AND state IN ('ready','provisioning') AND superseded_at IS NULL",[user])).rows)));
 router.get('/provider-transports',route(async(_req,res,user)=>{
  res.set('Cache-Control','no-store');
  const {rows}=await pool.query(`SELECT id,fiber_public_key,network FROM member_payment_accounts
   WHERE member_id=$1 AND control_verified_at IS NOT NULL AND superseded_at IS NULL AND state IN ('ready','provisioning')`,[user]);
  const transports=(config.transports??[]).flatMap(t=>rows.filter(
   account=>account.fiber_public_key===t.destination&&account.network===t.network
  ).map(account=>({id:t.id,destination:t.destination,network:t.network,accountId:account.id,settlementAssetId:t.proof?.asset??'CKB'})));
  return res.json(transports);
 }));
 router.post('/provider-enrollments',route(async(req,res,user)=>{
  const accountId=text(req.body.accountId,36);
  const account=(await pool.query(`SELECT fiber_public_key,network FROM member_payment_accounts
   WHERE id=$1 AND member_id=$2 AND control_verified_at IS NOT NULL AND superseded_at IS NULL AND state IN ('ready','provisioning')`,[accountId,user])).rows[0];
  if(!account||!config.decoder)throw Error('Verified provider membership required');
  const matches=(config.transports??[]).filter(t=>t.destination===account.fiber_public_key&&t.network===account.network);
  const transport=req.body.transportId===undefined&&matches.length===1?matches[0]:matches.find(t=>t.id===req.body.transportId);
  if(!transport)throw Error('Verified provider membership required');
  return res.status(201).json(await enrollCommerceProvider(pool,user,transport,accountId,text(req.body.name,120),config.decoder));
 }));
 router.post('/resources',route(async(req,res,user)=>{
  const profile=(await pool.query('SELECT p.* FROM commerce_provider_profiles p JOIN commerce_provider_enrollments e ON e.profile_id=p.id WHERE p.id=$1 AND e.owner_id=$2 AND p.enabled',[req.body.profileId,user])).rows[0];if(!profile)throw Error('Responsible provider required');
  return res.status(201).json(await config.provider(profile).request('/resources',{host:user,title:text(req.body.title,120),markdown:text(req.body.markdown,48000)}));
 }));
 router.get('/provider-earnings',route(async(_req,res,user)=>res.json((await pool.query(`
  SELECT sponsor.id AS sponsor_id,sponsor.name AS sponsor_name,profile.network,a.settlement_asset_id AS "settlementAssetId",
    COUNT(DISTINCT a.id)::int AS paid_agreements,COUNT(*)::int AS settled_units,
    SUM(u.amount_shannons)::text AS provider_principal_units,
    CASE WHEN a.settlement_asset_id='CKB' THEN SUM(u.amount_shannons)::text END AS provider_principal_shannons,
    SUM(u.actual_fee_shannons)::text AS routing_fee_units,
    CASE WHEN a.settlement_asset_id='CKB' THEN SUM(u.actual_fee_shannons)::text END AS network_fee_shannons,
    SUM(u.amount_shannons::numeric+u.actual_fee_shannons)::text AS sponsor_debit_units,
    CASE WHEN a.settlement_asset_id='CKB' THEN SUM(u.amount_shannons::numeric+u.actual_fee_shannons)::text END AS sponsor_debit_shannons
  FROM commerce_units u JOIN commerce_agreements a ON a.id=u.agreement_id
  JOIN programmes p ON p.id=a.programme_id JOIN communities sponsor ON sponsor.id=p.community_id
  JOIN commerce_offers o ON o.id=a.offer_id JOIN commerce_provider_profiles profile ON profile.id=o.profile_id
  WHERE o.host_id=$1 AND a.funding='sponsored' AND u.state='settled'
  GROUP BY sponsor.id,sponsor.name,profile.network,a.settlement_asset_id ORDER BY sponsor.name,sponsor.id,profile.network,a.settlement_asset_id`,[user])).rows)));
 router.get('/profiles',route(async(_req,res,user)=>{
  const profiles=(await pool.query(`SELECT pr.id,p.name,pr.destination,pr.network,a.id AS host_account_id FROM commerce_provider_profiles pr JOIN providers p ON p.id=pr.provider_id JOIN member_payment_accounts a ON a.fiber_public_key=pr.destination AND a.network=pr.network WHERE pr.enabled AND a.member_id=$1 AND a.control_verified_at IS NOT NULL AND a.state<>'closed'`,[user])).rows;
  return res.json(await Promise.all(profiles.map(async profile=>{
   const observation=await providerAvailability(profile.id);
   const approved=(await pool.query('SELECT asset_id FROM commerce_provider_settlement_assets WHERE profile_id=$1',[profile.id])).rows;
   const assetIds=approved.length?approved.map(row=>String(row.asset_id)):['CKB'];
   const assets=assetIds.map(settlementAssetId=>({settlementAssetId,state:observation.availability==='reachable'&&observation.settlementAssetId===settlementAssetId?'reachable':'unavailable'}));
   return {...profile,...observation,assets};
  })));
 }));
 const programmeOffers=async(user:string,programme:string,allowed?:ReadonlySet<string>)=>{
  const offers=(await listCommerceOffers(pool,user,programme)).filter(offer=>!allowed || (allowed.has(offer.id) && offer.host_id !== user));
  // An expert is busy while one of their live sessions is running; otherwise online if they have Twillby open.
  const hosts=[...new Set(offers.filter(offer=>offer.kind!=='resource').map(offer=>offer.host_id))];
  const busy=new Set(hosts.length?(await pool.query(`SELECT DISTINCT o.host_id FROM commerce_agreements g JOIN commerce_offers o ON o.id=g.offer_id
   WHERE o.kind='session' AND g.state='active' AND o.host_id=ANY($1::uuid[])`,[hosts])).rows.map(row=>String(row.host_id)):[]);
  const presence=(host:string)=>busy.has(host)?'busy':isOnline(host)?'online':'away';
  return Promise.all(offers.map(async offer=>{
   const host_presence=offer.kind==='resource'?undefined:presence(offer.host_id);
   const provider_availability=await providerAvailability(offer.profile_id);
   const mediaUnavailable=offer.kind==='session'&&config.publicPreview&&!provider_availability.public_media_ready;
   const unsupportedAsset=offer.settlement_asset_id!=='CKB'&&
    (provider_availability.settlementAssetId!==offer.settlement_asset_id||!provider_availability.supportedModes?.includes(offer.kind)||
     (offer.kind==='review'&&!offer.review_enabled)||(offer.kind==='session'&&(!offer.session_enabled||!provider_availability.public_media_ready)));
   if(unsupportedAsset)return {...offer,host_presence,settlementAssetId:offer.settlement_asset_id,rateUnits:offer.rate_shannons,provider_availability,
    available:false,availabilityReason:'The provider has no verified route for this payment asset and service.'};
   return {...offer,host_presence,settlementAssetId:offer.settlement_asset_id,rateUnits:offer.rate_shannons,provider_availability,...(mediaUnavailable?{available:false,availabilityReason:'Live sessions are unavailable in this public preview. Resources and reviews remain available.'}:{})};
  }));
 };
 router.get('/programmes/:id/offers',route(async(req,res,user)=>res.json(await programmeOffers(user,String(req.params.id)))));
 router.post('/offers',route(async(req,res,user)=>res.status(201).json(await createCommerceOffer(pool,user,{programmeId:text(req.body.programmeId,36),profileId:text(req.body.profileId,36),hostAccountId:text(req.body.hostAccountId,36),kind:req.body.kind,resourceId:req.body.resourceId,title:text(req.body.title,120),brief:text(req.body.brief,12000),rate:settlementAmountInput(req.body.rateUnits,req.body.rate),unitSeconds:req.body.unitSeconds,maxUnits:req.body.maxUnits,reviewSeconds:req.body.reviewSeconds,authority:req.body.authority,requirements:req.body.requirements}))));
 router.get('/ready-services/mine',route(async(_req,res,user)=>res.json(await myReadyServices(pool,user))));
 router.post('/offers/:id/ready',route(async(req,res,user)=>res.json(await setReadyService(pool,user,String(req.params.id),req.body.ready===true))));
 router.get('/programmes/:id/ready-services',route(async(req,res,user)=>res.json(await listReadyServices(pool,user,String(req.params.id)))));
 router.post('/programmes/:id/ready-services/:offerId',route(async(req,res,user)=>res.status(201).json(await addReadyService(pool,user,String(req.params.id),String(req.params.offerId)))));
 router.post('/offers/:id/publish',route(async(req,res,user)=>res.json(await publishCommerceOffer(pool,user,String(req.params.id)))));
 router.post('/offers/:id/retire',route(async(req,res,user)=>res.json(await retireCommerceOffer(pool,user,String(req.params.id)))));
 router.post('/offers/:id/sponsorships',route(async(req,res,user)=>{
  const offer=(await pool.query(`SELECT o.id FROM commerce_offers o JOIN programmes p ON p.id=o.programme_id JOIN memberships m ON m.community_id=p.community_id JOIN memberships target ON target.community_id=p.community_id AND target.user_id=$3 WHERE o.id=$1 AND m.user_id=$2 AND m.role='organizer' AND o.state='published'`,[req.params.id,user,text(req.body.memberId,36)])).rows[0];
  if(!offer)throw Error('Organizer access required');
  const expires=new Date(text(req.body.expiresAt,40));if(!Number.isFinite(expires.getTime())||expires.getTime()<=Date.now())throw Error('Invalid commercial input');
  return res.status(201).json((await pool.query('INSERT INTO commerce_sponsorships(id,offer_id,member_id,spending_limit,expires_at) VALUES($1,$2,$3,$4,$5) RETURNING *',[randomUUID(),offer.id,req.body.memberId,money(req.body.limit),expires])).rows[0]);
 }));
 router.get('/programmes/:id/activity',route(async(req,res,user)=>res.json((await pool.query(`SELECT a.*,o.title,o.kind,o.host_id FROM commerce_agreements a JOIN commerce_offers o ON o.id=a.offer_id JOIN programmes p ON p.id=a.programme_id JOIN memberships m ON m.community_id=p.community_id WHERE a.programme_id=$1 AND m.user_id=$2 AND (a.member_id=$2 OR o.host_id=$2 OR m.role='organizer') ORDER BY a.created_at DESC LIMIT 100`,[req.params.id,user])).rows)));
 router.post('/sponsorships/:id/revoke',route(async(req,res,user)=>res.json(await revokeCommerceSponsorship(pool,user,String(req.params.id),queue()))));
 router.get('/programmes/:id/sponsorships',route(async(req,res,user)=>{
  const allowed=await pool.query("SELECT 1 FROM programmes p JOIN memberships m ON m.community_id=p.community_id WHERE p.id=$1 AND m.user_id=$2 AND m.role='organizer'",[req.params.id,user]);
  if(!allowed.rowCount)throw Error('Organizer access required');
  return res.json((await pool.query('SELECT s.*,o.title,u.display_name FROM commerce_sponsorships s JOIN commerce_offers o ON o.id=s.offer_id JOIN users u ON u.id=s.member_id WHERE o.programme_id=$1 ORDER BY s.expires_at DESC',[req.params.id])).rows);
 }));
 router.get('/sponsorships',route(async(_req,res,user)=>res.json((await pool.query(`SELECT s.*,
   CASE WHEN a.id IS NULL THEN s.spending_limit ELSE LEAST(s.spending_limit,
    a.spending_limit-a.reserved-a.spent+s.reserved+s.spent) END AS spending_limit
   FROM commerce_sponsorships s JOIN commerce_offers o ON o.id=s.offer_id
   LEFT JOIN customer_allowances a ON a.programme_id=o.programme_id AND a.member_id=s.member_id
   WHERE s.member_id=$1 AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
    AND (a.id IS NULL OR (s.allowance_id=a.id AND a.revoked_at IS NULL AND a.expires_at>clock_timestamp()))`,[user])).rows)));
 router.post('/agreements',route(async(req,res,user)=>{
  if(config.publicPreview){const offer=(await pool.query('SELECT kind FROM commerce_offers WHERE id=$1',[req.body.offerId])).rows[0];if(offer?.kind==='session'&&!await sessionReady(req.body.offerId))throw Error('Live sessions are unavailable in this public preview');}
  if(req.body.confirm!==true)throw Error('Invalid commercial input');
  const funding=req.body.funding;if(!['sponsored','personal'].includes(funding))throw Error('Invalid commercial input');
  if(funding==='personal'&&!ownerEnabled())throw Error('Personal service payments are not qualified');
  const blockerId=req.body.blockerId==null?undefined:activationId(req.body.blockerId);
  const offer=(await pool.query('SELECT p.settlement_asset_id,o.kind,o.profile_id,o.programme_id FROM commerce_offers o JOIN programmes p ON p.id=o.programme_id WHERE o.id=$1',[text(req.body.offerId,36)])).rows[0];
  if(!offer)throw Error('Commercial offer unavailable');
  if(req.body.settlementAssetId!==undefined&&req.body.settlementAssetId!==offer.settlement_asset_id)throw Error('Commercial settlement asset unavailable');
  if(offer.settlement_asset_id!=='CKB'&&offer.kind!=='resource'){
   const observed=await providerAvailability(offer.profile_id);
   if(observed.settlementAssetId!==offer.settlement_asset_id||!observed.supportedModes?.includes(offer.kind)||
      (offer.kind==='session'&&!observed.public_media_ready))throw Error('Commercial settlement asset unavailable');
  }
  const agreement=await authorizeCommerce(pool,user,{verificationReviewEnabled:config.verificationReviewEnabled,offerId:text(req.body.offerId,36),funding,cap:settlementAmountInput(req.body.capUnits,req.body.cap),maxFee:offer.settlement_asset_id==='CKB'?config.fee:await qualificationFee(offer.programme_id),qualificationRelay:config.qualificationRelay,key:text(req.body.key,128),blockerId},funding==='sponsored'?await config.capacity(text(req.body.offerId,36)):undefined,queue());
  return res.status(201).json({...agreement,settlementAssetId:agreement.settlement_asset_id,
   capUnits:agreement.cap_shannons,reservedUnits:agreement.reserved_shannons,spentUnits:agreement.spent_shannons,maxFeeUnits:agreement.max_fee_shannons});
 }));
 router.get('/agreements/:id',route(async(req,res,user)=>res.json(await getCommerceAgreement(pool,user,String(req.params.id)))));
 router.post('/external-checkout/context',route(async(req,res,user)=>{
  res.set('Cache-Control','no-store');
  const planner=config.planner;
  const context=planner&&req.body?.offerId===planner.offerId
    ?verifyPlannerRequest(planner,req.body.plannerRequest,req.body.challenge):undefined;
  if(!context||!planner)return res.status(404).json({error:'External checkout context unavailable'});
  const offer=await pool.query(`SELECT 1 FROM commerce_offers o JOIN programmes p ON p.id=o.programme_id
   JOIN memberships m ON m.community_id=p.community_id JOIN commerce_provider_profiles pr ON pr.id=o.profile_id
   WHERE o.id=$1 AND o.resource_id=$2 AND o.kind='resource' AND o.state='published'
    AND pr.enabled AND p.status='published' AND m.user_id=$3`,[planner.offerId,planner.resourceId,user]);
  if(!offer.rowCount)return res.status(404).json({error:'External checkout context unavailable'});
  return res.json({...context,offer_id:planner.offerId});
 }));
 router.post('/agreements/:id/planner-return',route(async(req,res,user)=>{
  const challenge=req.body?.challenge, planner=config.planner;
  if(!planner||!isPlannerChallenge(challenge))return res.sendStatus(404);
  const agreement=await getCommerceAgreement(pool,user,String(req.params.id));
  if(agreement.member_id!==user||agreement.kind!=='resource'||agreement.offer_id!==planner.offerId||
     agreement.resource_id!==planner.resourceId||agreement.network!=='pudge-testnet')return res.sendStatus(404);
  const unit=agreement.units.find((item:any)=>item.state==='settled'&&item.delivery?.resourceId===planner.resourceId&&
    /^0x[0-9a-f]{64}$/.test(item.payment_hash));
  if(!unit)return res.status(409).json({error:'Waiting for payment to settle.'});
  res.set('Cache-Control','no-store');
  return res.json({url:plannerReturn(planner,{challenge,offerId:planner.offerId,resourceId:planner.resourceId,
    unitId:unit.id,paymentHash:unit.payment_hash})});
 }));
 router.post('/agreements/:id/start',route(async(req,res,user)=>{
  let agreement=await getCommerceAgreement(pool,user,String(req.params.id));if(agreement.member_id!==user)throw Error('Invalid commercial input');
  await ownerConsent(agreement,req.body.ownerConsent);
  await consentCommerce(pool,user,agreement.id);
  if(agreement.kind==='review'||agreement.kind==='resource'){
   // The extra detail is optional when the sponsor's product already described the problem fully.
   const extra=typeof req.body.body==='string'&&req.body.body.trim()?text(req.body.body,12000):'';
   const input=agreement.kind==='resource'?{}:{title:text(req.body.title,200),kind:text(req.body.kind,30),body:extra,question:text(req.body.question,2000)};
   if(agreement.kind==='review'&&(!['code','design','document','learning'].includes(input.kind!)||(input.body!.length<40&&input.question!.length<40)||(input.body!.length>0&&input.body!.length<40)))throw Error('Invalid commercial input');
   await commitCommerceUnit(pool,agreement.id,{id:'review:'+agreement.id,observedAt:new Date().toISOString(),activeMilliseconds:0,connected:true,evidence:{source:'Explicit funded review request'}},input,queue());
  }
  agreement=await getCommerceAgreement(pool,user,agreement.id);return res.json(agreement);
 }));
 router.post('/agreements/:id/consent',route(async(req,res,user)=>{const agreement=await getCommerceAgreement(pool,user,String(req.params.id));if(agreement.member_id!==user)throw Error('Invalid commercial input');await ownerConsent(agreement,req.body.ownerConsent);return res.json(await consentCommerce(pool,user,agreement.id,'heartbeat'));}));
 router.post('/agreements/:id/stop',route(async(req,res,user)=>{
  const agreement=await getCommerceAgreement(pool,user,String(req.params.id));const stopped=await stopCommerce(pool,user,agreement.id);
  if(agreement.funding==='personal')try{await config.personalStop?.(agreement);}catch{}
  // Financial stop commits before a best-effort media close. The durable worker
  // retries access cleanup and already-committed payments independently.
  try{await config.provider(agreement).stop(agreement.id);}catch{}
  return res.json(stopped);
 }));
 router.post('/agreements/:id/media-token',route(async(req,res,user)=>{
  const agreement=await getCommerceAgreement(pool,user,String(req.params.id));if(agreement.kind!=='session'||!['authorized','active'].includes(agreement.state)||![agreement.member_id,agreement.host_id].includes(user))throw Error('Session authorization has stopped');
  if(!await sessionReady(agreement.offer_id))throw Error('Live sessions are unavailable in this public preview');
  const provider=config.provider(agreement);await provider.ensure(agreement,agreement);
  const person=(await pool.query('SELECT display_name FROM users WHERE id=$1',[user])).rows[0];
  return res.json(await provider.request('/agreements/'+agreement.id+'/token',{identity:user,displayName:person?.display_name}));
 }));
 router.post('/agreements/:id/notes',route(async(req,res,user)=>{
  const agreement=await getCommerceAgreement(pool,user,String(req.params.id));if(agreement.host_id!==user)throw Error('Responsible provider required');
  if(agreement.kind!=='session'||['stopping','finished','failed'].includes(agreement.state))throw Error('Session is closed to new notes');
  const notes=text(req.body.notes,12000);
  const provider=config.provider(agreement);
  await provider.ensure(agreement,agreement);
  return res.json(await provider.request('/agreements/'+agreement.id+'/notes',{host:user,notes}));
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
 return Object.assign(router,{programmeOffers,qualificationFee});
}
