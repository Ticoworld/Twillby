import {platformAdmin} from './platform-admin.js';
import {markAway,markSeen} from './presence.js';
import {AS_OF, CLASSES, HUMAN, LIMITS, MULTIHOP, OPEN_ITEMS, OUTCOMES, PAYMENTS, RECONCILIATIONS, TIMINGS_NOTE} from './ui/evidence-data.js';
import {consumerPath} from './consumer-routes.js';
import {testNetwork} from './test-network.js';
import {ExternalFiberAccountObserver} from './member-account-observer.js';
import {receiverConfirmedRewards,type ReceiverRoute} from './reward-receiver.js';
import {fiberRpc} from './native-treasury.js';
import {createMemberPurchase,reconcileMemberPurchase} from './member-commerce.js';
import express, { type Request, type Response, type NextFunction } from 'express';
import pg from 'pg';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import {liveConfig} from './live-config.js';
import {reserve} from './reserve.js';
import {bindInvoice,dispatchOnce,reconcileOrder,cancelBeforeDispatch} from './payment-engine.js';
import {createAuth} from './auth.js';
import {createTask,publishTask,listTasks,submitTask,listTaskSubmissions,reviewSubmission,closeTask,listMemberRewards,memberAccountSummary} from './task-engine.js';
import {isProviderCheckoutEnabled} from './provider-eligibility.js';
import {startReconciliationWorker,type ReconciliationWorker} from './reconciliation-worker.js';
import {isDisposableTestDatabaseName,testDatabaseFingerprint} from './test-database-guard.js';
import {createAccountChallenge,connectExternalAccount,refreshExternalAccount,confirmExternalClosure} from './member-account-engine.js';
import {prepareRewardPayout,dispatchRewardPayout,reconcileRewardPayout} from './reward-payout-engine.js';
import {readFileSync} from 'node:fs';
import {plannerConfig} from './planner-return.js';
import {sponsoredSessionRoutes} from './sponsored-session-routes.js';
import {sponsorIncentive} from './incentive-cycles.js';
import {commerceRoutes} from './commerce-routes.js';
import {activationInvitePreview,redeemActivationInvite,recordSponsorMilestone,sponsorHandoff,issueSponsoredSession} from './customer-activation.js';
import {CommercialProviderClient} from './commerce-provider-client.js';
import {startCommerceWorker} from './commerce-worker.js';
import type {CommerceQueue} from './commerce-engine.js';
import {CommunityTreasuries,DedicatedFundingUnavailable,type EnrolledRoute} from './community-treasury.js';
import {ownerFundingContext} from './member-wallet-connection.js';
import {browserWalletProduct,type BrowserWalletConfig} from './browser-wallet-product.js';
import {HostedAccountViewClient} from './hosted-account-view.js';

const {Pool}=pg;
const pool=new Pool();
const live=liveConfig(pool);
const browserWalletConfig=process.env.TWILLBY_BROWSER_WALLET_CONFIG_FILE?JSON.parse(readFileSync(process.env.TWILLBY_BROWSER_WALLET_CONFIG_FILE,'utf8')) as BrowserWalletConfig:undefined;
if(Boolean(browserWalletConfig?.viewEndpoint)!==Boolean(browserWalletConfig?.viewKeyFile))throw Error('Complete private browser observation configuration required');
const browserViewKey=browserWalletConfig?.viewKeyFile?Buffer.from(readFileSync(browserWalletConfig.viewKeyFile,'utf8').trim(),'base64'):undefined;
async function hostedObserverFor(memberId:string,destination?:string){
 if(!live||!browserWalletConfig?.viewEndpoint||!browserViewKey)throw Error('Independent browser observer unavailable');
 const row=(await pool.query("SELECT a.fiber_public_key FROM member_payment_accounts a JOIN browser_member_connections b ON b.account_id=a.id WHERE a.member_id=$1 AND a.network=$2 AND a.account_kind='hosted_browser' AND a.control_verified_at IS NOT NULL AND b.network_genesis=$3 AND ($4::text IS NULL AND a.superseded_at IS NULL AND a.state<>'closed' OR a.fiber_public_key=$4)",[memberId,live.networkCode,live.genesis,destination??null])).rows[0];
 if(!row)throw Error('Verified browser account unavailable');return new HostedAccountViewClient(browserWalletConfig.viewEndpoint,browserViewKey,memberId,row.fiber_public_key,testNetwork(live.networkCode==='pudge-testnet'?'explicit-pudge-only':'explicit-devnet-only'));
}
const hostedRewardConfirmation=browserViewKey?async(memberId:string,destination:string,paymentHash:string,amount:string,senderState:'settled'|'failed')=>(await hostedObserverFor(memberId,destination)).incoming(paymentHash,amount,senderState):undefined;
const enrolledTreasuries=new CommunityTreasuries(pool,process.env.TWILLBY_ENROLLED_TREASURIES_FILE?JSON.parse(readFileSync(process.env.TWILLBY_ENROLLED_TREASURIES_FILE,'utf8')) as EnrolledRoute[]:[]);
const programmeTreasury=async(id:string)=>{const enrolled=await enrolledTreasuries.resolve(id);if(enrolled)return enrolled;if(!live)throw Error('Treasury unavailable');const row=(await pool.query('SELECT t.adapter_reference FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE p.id=$1',[id])).rows[0];if(row?.adapter_reference!==live.reference)throw Error('Treasury unavailable');return live.treasury;};
const receiverRoutes:ReceiverRoute[]=process.env.TWILLBY_REWARD_RECEIVERS_FILE?JSON.parse(readFileSync(process.env.TWILLBY_REWARD_RECEIVERS_FILE,'utf8')).map((r:any)=>({destination:r.destination,genesis:r.genesis,currency:r.currency,rpc:fiberRpc(r.endpoint,readFileSync(r.observerFile,'utf8').trim())})):[];
for(const receiver of receiverRoutes){
 if(!live)throw Error('Receiver network unavailable');
 const network=testNetwork(live.networkCode==='pudge-testnet'?'explicit-pudge-only':'explicit-devnet-only');
 if(receiver.genesis!==network.genesis||receiver.currency!==network.currency)throw Error('Reward receiver network mismatch');
}
async function memberObserverFor(memberId:string,includeClosed=false){
 const account=(await pool.query("SELECT fiber_public_key,account_kind FROM member_payment_accounts WHERE member_id=$1 AND network=$2 AND superseded_at IS NULL AND control_verified_at IS NOT NULL AND ($3::boolean OR state<>'closed')",[memberId,live?.networkCode,includeClosed])).rows[0];
 if(account?.account_kind==='hosted_browser')return hostedObserverFor(memberId,account.fiber_public_key);
 const route=receiverRoutes.find(r=>r.destination===account?.fiber_public_key);
 if(route&&live)return new ExternalFiberAccountObserver(route.rpc,live.networkCode,
  process.env.TWILLBY_EXTERNAL_MEMBER_CKB_RPC?fiberRpc(process.env.TWILLBY_EXTERNAL_MEMBER_CKB_RPC,'independent-read-only-chain'):undefined);
 if(!live?.memberObserver)throw Error('Independent member observer unavailable');return live.memberObserver;
}
async function programmeRewardTreasury(programmeId:string){
 const enrolled=await enrolledTreasuries.resolve(programmeId,'reward');
 if(enrolled)return receiverConfirmedRewards(pool,enrolled,receiverRoutes,hostedRewardConfirmation);
 const row=(await pool.query('SELECT t.adapter_reference FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE p.id=$1',[programmeId])).rows[0];
 if(!live?.memberTreasury||row?.adapter_reference!==live.reference)throw Error('Programme reward treasury unavailable');
 return receiverConfirmedRewards(pool,live.memberTreasury,receiverRoutes,hostedRewardConfirmation);
}
async function rewardContext(id:string,kind:'reward'|'attempt',member?:string){
 const row=(await pool.query(`SELECT t.programme_id,ta.adapter_reference FROM member_rewards r JOIN tasks t ON t.id=r.task_id JOIN programmes p ON p.id=t.programme_id JOIN treasury_accounts ta ON ta.id=p.treasury_id ${kind==='attempt'?'JOIN reward_payout_attempts a ON a.reward_id=r.id':''} WHERE ${kind==='attempt'?'a.id':'r.id'}=$1 AND ($2::uuid IS NULL OR r.member_id=$2)`,[id,member??null])).rows[0];
 if(!row)throw Error('Reward payout not found');return {...row,treasury:await programmeRewardTreasury(row.programme_id)};
}
async function orderTreasury(id:string){const row=(await pool.query('SELECT p.programme_id FROM orders o JOIN passes p ON p.id=o.pass_id WHERE o.id=$1',[id])).rows[0];if(!row)throw Error('Order not found');return programmeTreasury(row.programme_id);}
let stopping=false;
const workerStarts=new Set<Promise<void>>();
function startWorker(start:()=>Promise<void>){
 if(stopping)return;
 const task=start();
 workerStarts.add(task);
 void task.then(()=>workerStarts.delete(task),()=>workerStarts.delete(task));
}
let reconciliationQueue:ReconciliationWorker|undefined;
let commercialQueue:(CommerceQueue&{stop:()=>Promise<void>})|undefined;
const app=express();
app.disable('x-powered-by');
const auth=createAuth(pool);
const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
const clean=(v:unknown,max=120)=>{if(typeof v!=='string'||!v.trim()||v.length>max) throw new Error('Invalid input'); return v.trim();};
const handoffPath='/api/sponsor-integrations/handoff';
const handoffStatusPath=handoffPath+'/status';
const milestonePath=handoffPath+'/milestone';
const sponsoredIssuePath='/api/sponsor-integrations/session';
const sponsoredRevokePath=sponsoredIssuePath+'/revoke';
const incentiveRoot='/api/sponsor-integrations/incentives/';
const incentiveActions=['events','status','handoff'] as const;
const sponsorPaths=[handoffPath,handoffStatusPath,milestonePath,sponsoredIssuePath,sponsoredRevokePath,
 ...incentiveActions.map(action=>incentiveRoot+action)];
const amount=(v:unknown)=>{const s=clean(v,19); if(!/^[1-9]\d*$/.test(s)||BigInt(s)>9223372036854775807n) throw new Error('Invalid amount'); return s;};
async function isConfiguredTreasuryOwner(userId:string):Promise<boolean>{if(!live)return false;if(live.ownerId)return live.ownerId===userId;if(!live.ownerEmail)return false;const r=await pool.query('SELECT email FROM users WHERE id=$1',[userId]);return String(r.rows[0]?.email??'').trim().toLowerCase()===live.ownerEmail;}
const tokenFrom=(req:Request)=>req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith('session='))?.slice(8);
interface AuthRequest extends Request { userId?: string }
const requireAuth=async(req:AuthRequest,res:Response,next:NextFunction)=>{try {const current=await auth.api.getSession({headers:fromNodeHeaders(req.headers)}); if(current?.user.id){req.userId=current.user.id;return next();} const token=process.env.NODE_ENV==='production'?undefined:tokenFrom(req); if(token){const legacy=await pool.query('SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>now()',[hash(token)]); if(legacy.rowCount){req.userId=legacy.rows[0].user_id;return next();}} return res.status(401).json({error:'Sign in required'});}catch(e){next(e);}};
// Same-origin requests only; deployment must configure ORIGIN and terminate TLS before leaving loopback.
app.use((req,res,next)=>{if(['POST','PUT','PATCH','DELETE'].includes(req.method)){
 if(req.method==='POST'&&sponsorPaths.includes(req.path)&&!req.get('origin')&&!req.get('cookie'))return next();
 const expected=process.env.TWILLBY_ORIGIN; if(!expected || req.headers.origin!==expected) return res.status(403).json({error:'Origin rejected'});
} next();});
// Better Auth consumes the request stream, so it must be mounted before express.json().
app.all('/api/auth/*splat',toNodeHandler(auth));
app.use(express.json({limit:'32kb'}));
const route=(fn:(req:AuthRequest,res:Response)=>Promise<unknown>)=>(req:AuthRequest,res:Response,next:NextFunction)=>{fn(req,res).catch(next);};
app.post(sponsorPaths,route(async(req,res)=>{
 const credential=req.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
 const origin=process.env.TWILLBY_ORIGIN;
 res.set('Cache-Control','no-store');
 if(!credential||!origin||req.get('origin')||req.get('cookie'))return res.status(401).json({error:'Sponsor credential unavailable'});
 try{
  const action=incentiveActions.find(value=>req.path===incentiveRoot+value);
  if(action){
   if(!commercialEnabled)return res.sendStatus(404);
   const result=await sponsorIncentive(pool,credential,req.body,action);
   if(!('code' in result))return res.json(result);
   const {code,...terms}=result;
   return res.json({...terms,url:new URL('/app/sponsored#handoff='+code,origin).href});
  }
  if(req.path===sponsoredIssuePath||req.path===sponsoredRevokePath){
   if(!commercialEnabled)return res.sendStatus(404);
   const result=await issueSponsoredSession(pool,credential,req.body,req.path===sponsoredRevokePath);
   if(!('code' in result))return res.json(result);
   const {code,...terms}=result;
   return res.json({...terms,url:new URL('/app/sponsored#handoff='+code,origin).href});
  }
  if(req.path===milestonePath)return res.json(await recordSponsorMilestone(pool,credential,req.body,commercialQueue));
  const readStatus=req.path===handoffStatusPath;
  const result=await sponsorHandoff(pool,credential,req.body?.requestKey,readStatus,readStatus?undefined:req.body?.issue,readStatus?undefined:req.body?.previousRequestKey,readStatus?undefined:req.body?.inviteThrough);
  if(readStatus)return res.json(result);
  const {token,...terms}=result;
  return res.json({...terms,url:new URL('/app/join/'+token,origin).href});
 }catch(error){
  const message=error instanceof Error?error.message:'';
  if(message==='Sponsor credential unavailable'||message==='Organizer access required')return res.status(401).json({error:'Sponsor credential unavailable'});
  if(message==='Product review reconciliation unavailable')return res.status(503).json({error:message});
  if(message==='Invalid activation input')return res.status(400).json({error:message});
  if(['Sponsor handoff unavailable','Sponsored handoff unavailable','Incentive cycle unavailable'].includes(message))return res.status(404).json({error:message});
  if(['Incentive award required','Incentive event conflict','Programme allocation exceeded','Activation offers unavailable','Activation campaign unavailable',
   'Sponsor case has not been accepted','Product review is awaiting delivery','Product review milestone requires explicit purpose','Sponsor repeat request unavailable','Sponsor milestone already recorded or event ID reused','Sponsor request key reused with a different issue','Sponsor request key unavailable'].includes(message))
   return res.status(409).json({error:message});
  throw error;
 }
}));
if(process.env.TWILLBY_BROWSER_WALLET_CONFIG_FILE){
 if(!live)throw Error('Explicit browser account network required');
 app.use('/api/member/browser-wallet',requireAuth,browserWalletProduct(pool,browserWalletConfig!,process.env.TWILLBY_ORIGIN!,live.networkCode,live.treasury));
}else app.get('/api/member/browser-wallet/settings',requireAuth,(_req,res)=>res.json({enabled:false}));
const commercialEnabled=process.env.TWILLBY_ENABLE_COMMERCIAL_SERVICES;
const verifierKeyFile=process.env.TWILLBY_PRODUCT_VERIFIER_KEY_FILE;
const verifierKey=verifierKeyFile?Buffer.from(readFileSync(verifierKeyFile,'utf8').trim(),'base64'):undefined;
if(verifierKey&&verifierKey.length!==32)throw Error('Invalid product verifier release key');
const configuredOwnerEndpoints:string[]=process.env.TWILLBY_OWNER_ENDPOINTS_FILE?JSON.parse(readFileSync(process.env.TWILLBY_OWNER_ENDPOINTS_FILE,'utf8')):[];
if(!Array.isArray(configuredOwnerEndpoints)||configuredOwnerEndpoints.some(value=>typeof value!=='string'||!/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(value)))throw Error('Approved local owner authority endpoints required');
const ownerEndpoints=process.env.TWILLBY_PUBLIC_ACCESS==='explicit-testnet-only'?(browserWalletConfig?.ownerEndpoint?[browserWalletConfig.ownerEndpoint]:[]):[...configuredOwnerEndpoints,...(browserWalletConfig?.ownerEndpoint?[browserWalletConfig.ownerEndpoint]:[])];
app.get('/api/public-readiness',async(_req,res)=>{
 let runtimeVerified=false;
 if(process.env.NODE_ENV==='production'&&process.env.TWILLBY_PUBLIC_ACCESS==='explicit-testnet-only'&&live?.networkCode==='pudge-testnet'&&reconciliationQueue&&commercialQueue){
  try{await live.readiness();runtimeVerified=true;}catch{}
 }
 return res.json({publicAccess:runtimeVerified,runtimeVerified,origin:process.env.TWILLBY_ORIGIN,network:live?.networkCode,genesis:live?.genesis,remoteOwnerApproval:false});
});
if(process.env.TWILLBY_PLATFORM_ADMIN_ALLOWLIST_FILE){
 const adminOptions={
  allowlistFile:process.env.TWILLBY_PLATFORM_ADMIN_ALLOWLIST_FILE,
  authenticate:async (req:Request)=>(await auth.api.getSession({headers:fromNodeHeaders(req.headers),query:{disableCookieCache:true,disableRefresh:true}}))?.user.id,
  health:()=>({network:live?.networkCode??null,commerceWorker:Boolean(commercialQueue),paymentWorker:Boolean(reconciliationQueue)}),
  trialConfigFile:process.env.TWILLBY_PLATFORM_ADMIN_TRIAL_CONFIG_FILE,
  buildCommit:process.env.TWILLBY_RELEASE_COMMIT,
  origin:process.env.TWILLBY_ORIGIN,
 };
 app.use('/api/platform-admin',platformAdmin(pool,adminOptions));
 app.use('/api/operator',platformAdmin(pool,{...adminOptions,console:true}));
}
app.get('/api/settlement-assets',route(async(_req,res)=>{
 const assets=await pool.query(
  'SELECT id,symbol,name,decimals,kind,network_genesis FROM settlement_assets WHERE enabled AND (network_genesis IS NULL OR network_genesis=$1) ORDER BY kind,symbol,id',
  [live?.genesis??null]);
 return res.json(assets.rows.map(({network_genesis,...asset})=>({...asset,networkGenesis:network_genesis??live?.genesis??null,testnet:Boolean(live)})));
}));
app.get('/api/commerce-status',requireAuth,(_req,res)=>res.json({network:live?.networkCode,publicPreview:process.env.TWILLBY_PUBLIC_ACCESS==='explicit-testnet-only',enabled:Boolean(commercialEnabled),recoveryReady:Boolean(commercialQueue),personalFundingReady:Boolean(ownerEndpoints.length),personalFundingReason:process.env.TWILLBY_PUBLIC_ACCESS==='explicit-testnet-only'?(browserWalletConfig?.ownerEndpoint?'Approve personal services in your independent browser wallet. Keep it open and unlocked during a service.':'Personal approval requires an independently controlled reachable owner authority. Your browser localhost is not the operator account.'):undefined,maxFeeShannons:live?.fee??'0'}));
let ensureCommercialWorker:()=>Promise<void>=async()=>{};
if(commercialEnabled){
 const commercialNetwork=testNetwork(commercialEnabled);if(commercialNetwork.code!==live?.networkCode)throw Error('Commercial payment network mismatch');
 const configured=JSON.parse(readFileSync(process.env.TWILLBY_COMMERCIAL_PROVIDERS_FILE!,'utf8')) as Array<{endpoint:string;destination:string;credentialFile:string;id?:string;proofTreasuryRouteId?:string}>;
 const transports=configured.map((item,index)=>{
  const proof=item.proofTreasuryRouteId?enrolledTreasuries.proofDecoder(item.proofTreasuryRouteId):undefined;
  if(proof&&proof.genesis!==commercialNetwork.genesis)throw Error('Provider enrollment proof network mismatch');
  return {id:item.id??'provider-'+index,endpoint:item.endpoint,destination:item.destination,network:commercialNetwork.code,proof};
 });
 const clients=new Map(configured.map(item=>[item.endpoint,{destination:item.destination,client:new CommercialProviderClient(item.endpoint,readFileSync(item.credentialFile,'utf8').trim())}]));
 const provider=(row:{endpoint:string;destination:string;network:string})=>{const selected=clients.get(row.endpoint);if(!selected||selected.destination!==row.destination||row.network!==commercialNetwork.code)throw Error('Commercial provider route not approved');return selected.client;};
 const ownerOrigin=process.env.TWILLBY_ORIGIN!,ownerGenesis=commercialNetwork.genesis;
 const personalStop=async(agreement:any)=>{if(!(await pool.query('SELECT 1 FROM commerce_owner_grants WHERE agreement_id=$1',[agreement.id])).rowCount)return;const owner=await ownerFundingContext(pool,agreement.id,ownerOrigin,ownerGenesis,true);await owner.client.stop(agreement.id,owner.observationToken);};
 const personalTreasury=ownerEndpoints.length?async(agreement:any,unit:any)=>{const owner=await ownerFundingContext(pool,agreement.id,ownerOrigin,ownerGenesis,true);return owner.client.adapter(agreement.id,owner.dispatchToken,owner.observationToken,unit,live.treasury);}:undefined;
 const plannerFile=process.env.TWILLBY_PLANNER_RETURN_CONFIG;
 const planner=plannerFile?JSON.parse(readFileSync(plannerFile,'utf8')):undefined;
 const programmeCapacity=async(id:string)=>{
  const treasury=await enrolledTreasuries.resolve(id,'budget')??await programmeTreasury(id);
  return treasury.capacity();
 };
 const admittedRelay=process.env.TWILLBY_ADMITTED_PUDGE_RELAY;
 if(admittedRelay&&(commercialNetwork.code!=='pudge-testnet'||process.env.NODE_ENV!=='production'||process.env.TWILLBY_PUBLIC_ACCESS!=='explicit-testnet-only'))throw Error('Public relay requires explicit Pudge deployment');
 const relayConfig=process.env.TWILLBY_QUALIFICATION_RELAY;
 if(relayConfig&&(process.env.NODE_ENV!=='test'||process.env.TWILLBY_TEST_DATABASE!=='1'||process.env.PGDATABASE!=='twillby_gate_test'))throw Error('Pinned relay requires the isolated qualification ledger');
 if(relayConfig&&admittedRelay)throw Error('Configure one relay authority');
 const relayPolicy=relayConfig||admittedRelay;
 const qualificationRelay=relayPolicy?JSON.parse(relayPolicy):undefined;
 if(qualificationRelay&&(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(qualificationRelay.physicalAccountId)||typeof qualificationRelay.feeUnits!=='string'||!/^[1-9][0-9]{0,17}$/.test(qualificationRelay.feeUnits)))throw Error('Invalid relay authority');
 const commerce=commerceRoutes(pool,{verificationReviewEnabled:Boolean(verifierKey),qualificationRelay,planner:planner?plannerConfig({...planner,key:Buffer.from(readFileSync(planner.keyFile,'utf8').trim(),'base64')}):undefined,publicPreview:process.env.TWILLBY_PUBLIC_ACCESS==='explicit-testnet-only',transports:transports.map(item=>({...item,client:clients.get(item.endpoint)!.client})),network:commercialNetwork.code,queue:()=>commercialQueue,programmeCapacity,capacity:async(offerId:string)=>{const o=(await pool.query('SELECT o.programme_id, p.destination FROM commerce_offers o JOIN commerce_provider_profiles p ON p.id=o.profile_id WHERE o.id=$1',[offerId])).rows[0];if(!o)throw Error('Commercial offer unavailable');return (await programmeTreasury(o.programme_id)).capacity(String(o.destination).replace(/^0x/, '').toLowerCase());},fee:live.fee,provider,ownerEndpoints,browserOwnerEndpoint:browserWalletConfig?.ownerEndpoint,browserWalletOrigin:browserWalletConfig?.walletOrigin,decoder:live.treasury,origin:ownerOrigin,genesis:ownerGenesis,personalStop});
 app.use('/api/commerce',requireAuth,commerce);
 app.use('/api/sponsored',sponsoredSessionRoutes(pool,commerce,commerce.programmeOffers,live?.fee??'0',commerce.qualificationFee));
 ensureCommercialWorker=async()=>{
  if(stopping||commercialQueue)return;
  try{commercialQueue=await startCommerceWorker(pool,{verifierKey,treasury:live.treasury,treasuryFor:programmeTreasury,provider,personalTreasury,personalStop});console.info('Commercial reconciliation ready');}
  catch{console.error('Commercial reconciliation unavailable');const retry=setTimeout(()=>startWorker(ensureCommercialWorker),5000);retry.unref();}
 };
}
// A loopback qualification harness may proceed only when this server itself is connected to a named test database.
app.get('/api/qualification/test-database',route(async(_req,res)=>{
 if(process.env.NODE_ENV==='production'||process.env.TWILLBY_TEST_DATABASE!=='1')return res.status(404).json({eligible:false});
 const result=await pool.query("SELECT current_database() AS name,COALESCE(inet_server_addr()::text,'local') AS address,inet_server_port() AS port");
 const row=result.rows[0];
 if(!row||!isDisposableTestDatabaseName(row.name))return res.json({eligible:false});
 return res.json({eligible:true,databaseFingerprint:testDatabaseFingerprint(row.name,row.address,row.port)});
}));
app.post('/api/logout',route(async(req,res)=>{const t=tokenFrom(req); if(t) await pool.query('DELETE FROM sessions WHERE token_hash=$1',[hash(t)]); res.clearCookie('session',{httpOnly:true,sameSite:'strict',secure:process.env.TWILLBY_SECURE_COOKIE==='1',path:'/'}); return res.json({ok:true});}));
app.post('/api/presence',requireAuth,route(async(req,res)=>{if(req.body?.away===true)markAway(req.userId!);else markSeen(req.userId!);res.json({ok:true});}));
app.get('/api/me',requireAuth,route(async(req,res)=>{const r=await pool.query('SELECT id,display_name FROM users WHERE id=$1',[req.userId]); res.json(r.rows[0]);}));
app.get('/api/preview',route(async(_req,res)=>{
 const programmeId=process.env.TWILLBY_PUBLIC_PREVIEW_PROGRAMME;
 if(!programmeId||!(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(programmeId)))return res.status(404).json({error:'Public preview unavailable'});
 const preview=(await pool.query(`
   SELECT p.name, COALESCE((
    SELECT jsonb_agg(jsonb_build_object('title',o.title,'brief',o.brief,'kind',o.kind,
      'amount',o.rate_shannons::text,'unitSeconds',o.unit_seconds) ORDER BY o.created_at DESC)
    FROM commerce_offers o
    JOIN commerce_provider_profiles pr ON pr.id=o.profile_id AND pr.enabled
    WHERE o.programme_id=p.id AND o.state='published'
   ),'[]'::jsonb) AS offers
   FROM programmes p WHERE p.id=$1 AND p.status='published'
 `,[programmeId])).rows[0];
 return preview?res.json(preview):res.status(404).json({error:'Public preview unavailable'});
}));
app.get('/api/communities',requireAuth,route(async(req,res)=>{const r=await pool.query('SELECT c.id,c.name,m.role FROM communities c JOIN memberships m ON m.community_id=c.id WHERE m.user_id=$1 ORDER BY c.name',[req.userId]); res.json(r.rows);}));
app.post('/api/communities',requireAuth,route(async(req,res)=>{const name=clean(req.body.name), id=randomUUID(), client=await pool.connect(); try{await client.query('BEGIN'); await client.query('INSERT INTO communities VALUES($1,$2,$3)',[id,name,req.userId]); await client.query("INSERT INTO memberships VALUES($1,$2,'organizer')",[id,req.userId]); await client.query('COMMIT');}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();} res.status(201).json({id,name});}));
async function organizer(user:string,community:string){const r=await pool.query("SELECT 1 FROM memberships WHERE user_id=$1 AND community_id=$2 AND role='organizer'",[user,community]); if(!r.rowCount) throw new Error('Organizer access required');}
app.get('/api/communities/:id/programmes',requireAuth,route(async(req,res)=>{const r=await pool.query('SELECT p.id,p.name,p.status,p.allocation,p.reserved,p.spent,p.task_reserved,p.settlement_asset_id AS "settlementAssetId",t.custody_description FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id JOIN memberships m ON m.community_id=p.community_id WHERE p.community_id=$1 AND m.user_id=$2 ORDER BY p.name',[req.params.id,req.userId]); res.json(r.rows);}));
app.post('/api/communities/:id/treasury-enrollments',requireAuth,route(async(req,res)=>res.status(201).json(await enrolledTreasuries.enroll(req.userId!,String(req.params.id),clean(req.body.routeId,80),req.body.code===undefined?undefined:clean(req.body.code,256)))));
app.get('/api/communities/:id/funding-options',requireAuth,route(async(req,res)=>{
 res.set('Cache-Control','no-store');
 return res.json(await enrolledTreasuries.fundingOptions(req.userId!,String(req.params.id)));
}));
app.post('/api/communities/:id/funding-grants',requireAuth,route(async(req,res)=>{
 res.set('Cache-Control','no-store');
 return res.status(201).json(await enrolledTreasuries.claimFunding(req.userId!,String(req.params.id),{
  optionId:req.body?.optionId,allocation:req.body?.allocation,key:req.get('idempotency-key')??req.body?.key,
 }));
}));
app.get('/api/communities/:id/treasury-routes',requireAuth,route(async(req,res)=>{
 res.set('Cache-Control','no-store');
 return res.json(await enrolledTreasuries.availableRoutes(req.userId!,String(req.params.id)));
}));
app.get('/api/communities/:id/treasuries/:treasuryId/funding',requireAuth,route(async(req,res)=>{
 res.set('Cache-Control','no-store');
 const treasuryId=String(req.params.treasuryId);
 if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(treasuryId))throw Error('Invalid input');
 try{
  const funding=await enrolledTreasuries.dedicatedFunding(req.userId!,String(req.params.id),treasuryId);
  return funding?res.json(funding):res.status(404).json({error:'Dedicated treasury funding unavailable'});
 }catch(error){
  if(!(error instanceof DedicatedFundingUnavailable))throw error;
  return res.status(503).json({error:error.message});
 }
}));
app.get('/api/communities/:id/campaign-eligibility',requireAuth,route(async(req,res)=>{
 const community=String(req.params.id);
 await organizer(req.userId!,community);
 const treasuries=(await pool.query(`SELECT e.treasury_id,g.allocation::text AS max_allocation_shannons,
    CASE WHEN NOT p.enabled THEN 'treasury_disabled'
     WHEN g.treasury_id IS NOT NULL AND EXISTS (SELECT 1 FROM programmes WHERE treasury_id=e.treasury_id)
      THEN 'grant_campaign_exists' END AS reason
  FROM treasury_enrollments e JOIN physical_treasury_accounts p ON p.id=e.physical_account_id
  LEFT JOIN testnet_funding_grants g ON g.treasury_id=e.treasury_id
  WHERE e.community_id=$1 ORDER BY e.treasury_id`,[community])).rows;
 return res.json({eligible:treasuries.some(row=>row.reason===null),treasuries});
}));
app.get('/api/communities/:id/treasuries',requireAuth,route(async(req,res)=>{await organizer(req.userId!,String(req.params.id));return res.json((await pool.query('SELECT e.treasury_id,e.custody_description,a.node_public_key,a.network_genesis,a.asset AS "settlementAssetId" FROM treasury_enrollments e JOIN physical_treasury_accounts a ON a.id=e.physical_account_id WHERE e.community_id=$1',[req.params.id])).rows);}));
app.post('/api/communities/:id/programmes',requireAuth,route(async(req,res)=>{const community=String(req.params.id); await organizer(req.userId!,community); if(req.body.treasuryId)return res.status(201).json(await enrolledTreasuries.createProgramme(req.userId!,community,clean(req.body.treasuryId,36),clean(req.body.name),amount(req.body.allocation),req.body.assetId)); if(req.body.assetId!==undefined&&req.body.assetId!=='CKB')throw Error('Invalid input'); if(await isConfiguredTreasuryOwner(req.userId!))await live!.readiness(); const name=clean(req.body.name), allocation=amount(req.body.allocation), custody=clean(req.body.custody,500), tid=randomUUID(), id=randomUUID(), client=await pool.connect(); try {await client.query('BEGIN'); let treasuryId=tid; if(await isConfiguredTreasuryOwner(req.userId!)){const existing=await client.query('SELECT id,community_id FROM treasury_accounts WHERE adapter_reference=$1 FOR UPDATE',[live!.reference]);if(existing.rowCount){if(existing.rows[0].community_id!==community)throw new Error('Treasury already assigned');treasuryId=existing.rows[0].id;}else await client.query('INSERT INTO treasury_accounts VALUES($1,$2,$3,$4)',[tid,community,custody,live!.reference]);}else await client.query('INSERT INTO treasury_accounts VALUES($1,$2,$3,$4)',[tid,community,custody,'unconfigured']); await client.query("INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation) VALUES($1,$2,$3,$4,'draft',$5)",[id,community,treasuryId,name,allocation]); await client.query('COMMIT');}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();} res.status(201).json({id,name,status:'draft',allocation,readiness:'unverified'});}));
app.post('/api/programmes/:id/publish',requireAuth,route(async(req,res)=>{const r=await pool.query('SELECT community_id FROM programmes WHERE id=$1',[req.params.id]); if(!r.rowCount) return res.status(404).json({error:'Programme not found'}); await organizer(req.userId!,r.rows[0].community_id); await pool.query("UPDATE programmes SET status='published' WHERE id=$1 AND status='draft'",[req.params.id]); return res.json({status:'published',paymentReadiness:'unverified'});}));
app.get('/api/programmes/:id/tasks',requireAuth,route(async(req,res)=>res.json(await listTasks(pool,req.userId!,String(req.params.id)))));
app.post('/api/programmes/:id/tasks',requireAuth,route(async(req,res)=>{const programme=await pool.query('SELECT community_id FROM programmes WHERE id=$1',[req.params.id]);if(!programme.rowCount)return res.status(404).json({error:'Programme not found'});await organizer(req.userId!,programme.rows[0].community_id);const maxAwards=req.body.maxAwards;if(!Number.isSafeInteger(maxAwards))throw new Error('Invalid award count');const task=await createTask(pool,req.userId!,String(req.params.id),{title:clean(req.body.title),description:clean(req.body.description,10000),rewardEach:amount(req.body.rewardEach),maxAwards,closesAt:typeof req.body.closesAt==='string'?req.body.closesAt:undefined});return res.status(201).json(task);}));
app.post('/api/tasks/:id/publish',requireAuth,route(async(req,res)=>{if(!live)return res.status(503).json({error:'Verified treasury capacity is required to publish a funded task'});const task=await pool.query('SELECT p.community_id,p.id AS programme_id,ta.adapter_reference FROM tasks t JOIN programmes p ON p.id=t.programme_id JOIN treasury_accounts ta ON ta.id=p.treasury_id WHERE t.id=$1',[req.params.id]);if(!task.rowCount)return res.status(404).json({error:'Task not found'});await organizer(req.userId!,task.rows[0].community_id);let capacity;try{const programmeId=task.rows[0].programme_id;const treasury=await enrolledTreasuries.resolve(programmeId,'task')??await programmeTreasury(programmeId);capacity=await treasury.capacity();}catch{return res.status(503).json({error:'Verified treasury capacity is unavailable'});}return res.json(await publishTask(pool,req.userId!,String(req.params.id),capacity,task.rows[0].adapter_reference));}));
app.get('/api/tasks/:id/submissions',requireAuth,route(async(req,res)=>res.json(await listTaskSubmissions(pool,req.userId!,String(req.params.id)))));
app.post('/api/tasks/:id/submissions',requireAuth,route(async(req,res)=>res.status(201).json(await submitTask(pool,req.userId!,String(req.params.id),{idempotencyKey:clean(req.body.idempotencyKey,128),contribution:clean(req.body.contribution,10000)}))));
app.post('/api/task-submissions/:id/review',requireAuth,route(async(req,res)=>{const decision=req.body.decision;if(decision!=='approve'&&decision!=='reject')throw new Error('Invalid review decision');return res.json(await reviewSubmission(pool,req.userId!,String(req.params.id),decision));}));
app.post('/api/tasks/:id/close',requireAuth,route(async(req,res)=>res.json(await closeTask(pool,req.userId!,String(req.params.id)))));
app.get('/api/member/rewards',requireAuth,route(async(req,res)=>res.json(await listMemberRewards(pool,req.userId!))));
app.get('/api/member/account',requireAuth,route(async(req,res)=>res.json({...await memberAccountSummary(pool,req.userId!),rewardPayoutEnabled:Boolean(live&&reconciliationQueue&&(receiverRoutes.length||browserViewKey))})));
app.post('/api/member/purchases',requireAuth,route(async(req,res)=>{
 if(!live?.personalProvider)return res.status(503).json({error:'Personal service commerce is not configured'});
 return res.status(201).json(await createMemberPurchase(pool,live.treasury,live.personalProvider,req.userId!,clean(req.body.offeringId,36),clean(req.body.idempotencyKey,128),live.networkCode));
}));
app.post('/api/member/purchases/:id/reconcile',requireAuth,route(async(req,res)=>{
 if(!live?.personalProvider)return res.status(503).json({error:'Independent personal payment verification is unavailable'});
 return res.json(await reconcileMemberPurchase(pool,await memberObserverFor(req.userId!),live.personalProvider,req.userId!,String(req.params.id)));
}));
app.get('/api/member/purchases',requireAuth,route(async(req,res)=>res.json((await pool.query('SELECT id,offering_id,state,invoice,payment_hash,amount_shannons::text,fee_shannons::text,provider_reference,created_at FROM member_service_orders WHERE member_id=$1 ORDER BY created_at DESC',[req.userId])).rows)));
app.post('/api/member/account/confirm-closure',requireAuth,route(async(req,res)=>{
 if(!live?.memberObserver)return res.status(503).json({error:'Independent account closure verification is unavailable'});
 try{return res.json(await confirmExternalClosure(pool,live.memberObserver,req.userId!,live.networkCode));}catch{return res.status(409).json({error:'Account closure is not independently confirmed yet'});}
}));
app.post('/api/member/account/verify-channel-closure',requireAuth,route(async(req,res)=>{
 res.set('Cache-Control','no-store');
 const channelId=String(req.body?.channelId??'');
 if(!/^0x[0-9a-f]{64}$/.test(channelId))return res.status(400).json({error:'Invalid channel identity'});
 if(!live)return res.status(503).json({error:'Account network unavailable'});
 const account=(await pool.query(`SELECT fiber_public_key FROM member_payment_accounts
  WHERE member_id=$1 AND network=$2 AND account_kind='external_fiber'
  AND superseded_at IS NULL AND control_verified_at IS NOT NULL`,[req.userId!,live.networkCode])).rows[0];
 if(!account)return res.status(404).json({error:'Verified external account unavailable'});
 try{
  const observer=await memberObserverFor(req.userId!,true);
  if(!(observer instanceof ExternalFiberAccountObserver))return res.status(409).json({error:'Independent closure verification unavailable'});
  return res.json(await observer.channelExit(account.fiber_public_key,channelId));
 }catch{return res.status(409).json({error:'Channel closure is not independently confirmed yet'});}
}));
app.post('/api/member/account/refresh',requireAuth,route(async(req,res)=>{
 if(!live)return res.status(503).json({error:'Account network unavailable'});
 return res.json(await refreshExternalAccount(pool,await memberObserverFor(req.userId!),req.userId!,live.networkCode));
}));
app.post('/api/member/account/challenges',requireAuth,route(async(req,res)=>{
 if(!live)return res.status(503).json({error:'Account verification is not configured'});
 return res.status(201).json(await createAccountChallenge(pool,req.userId!,live.networkCode,clean(req.body.publicKey,68),process.env.TWILLBY_ORIGIN!));
}));
app.post('/api/member/account/connect',requireAuth,route(async(req,res)=>{
 if(!live)return res.status(503).json({error:'Account verification is not configured'});
 return res.status(201).json(await connectExternalAccount(pool,live.treasury,req.userId!,clean(req.body.challengeId,36),clean(req.body.invoice,10000),live.networkCode));
}));
app.post('/api/member/rewards/:id/payout',requireAuth,route(async(req,res)=>{
 if(!live)return res.status(503).json({error:'Payment network unavailable'});
 const funding=await rewardContext(String(req.params.id),'reward',req.userId!);
 if(!reconciliationQueue)return res.status(503).json({error:'Payment reconciliation is unavailable'});
 let capacity;try{capacity=await funding.treasury.capacity();}catch{return res.status(503).json({error:'Member payout capacity is not verified'});}
 const attempt=await prepareRewardPayout(pool,funding.treasury,req.userId!,String(req.params.id),clean(req.body.idempotencyKey,128),clean(req.body.invoice,10000),live.fee,live.networkCode,capacity,funding.adapter_reference);
 const result=await dispatchRewardPayout(pool,funding.treasury,attempt.id,reconciliationQueue);
 return res.status(202).json({attemptId:attempt.id,state:result.state});
}));
app.post('/api/member/reward-payouts/:id/reconcile',requireAuth,route(async(req,res)=>{
 const funding=await rewardContext(String(req.params.id),'attempt',req.userId!);
 return res.json(await reconcileRewardPayout(pool,funding.treasury,String(req.params.id),req.userId!));
}));
app.post('/api/programmes/:id/invitations',requireAuth,route(async(req,res)=>{const r=await pool.query('SELECT community_id FROM programmes WHERE id=$1',[req.params.id]); if(!r.rowCount)return res.status(404).json({error:'Programme not found'}); await organizer(req.userId!,r.rows[0].community_id); const token=randomBytes(32).toString('base64url'); await pool.query("INSERT INTO invitations(id,programme_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",[randomUUID(),req.params.id,hash(token)]); return res.status(201).json({token,expiresIn:'7 days'});}));
app.get('/api/invitations/:token',route(async(req,res)=>{
 res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
 const session=await auth.api.getSession({headers:fromNodeHeaders(req.headers),query:{disableRefresh:true}});
 const preview=await activationInvitePreview(pool,String(req.params.token),session?.user.id);
 if(!preview)return res.status(404).json({error:'Invitation preview unavailable'});
 return res.json(preview);
}));
app.post('/api/invitations/:token/join',requireAuth,route(async(req,res)=>{
 try{return res.json(await redeemActivationInvite(pool,req.userId!,String(req.params.token)));}
 catch(error){
  if(error instanceof Error&&['Customer already has a campaign allowance','Activation offers unavailable'].includes(error.message))
   return res.status(409).json({error:error.message});
  throw error;
 }
}));
app.get('/api/communities/:id/members',requireAuth,route(async(req,res)=>{await organizer(req.userId!,String(req.params.id)); const r=await pool.query('SELECT u.id,u.display_name,m.role FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.community_id=$1 ORDER BY u.display_name',[req.params.id]); res.json(r.rows);}));
app.get('/api/programmes/:id/services',requireAuth,route(async(req,res)=>{const r=await pool.query(`SELECT o.id,o.name,o.description,o.price,o.asset,o.destination,pr.name AS provider,pr.settlement_endpoint,t.adapter_reference FROM programme_offerings po JOIN programmes p ON p.id=po.programme_id JOIN treasury_accounts t ON t.id=p.treasury_id JOIN memberships m ON m.community_id=p.community_id JOIN offerings o ON o.id=po.offering_id JOIN providers pr ON pr.id=o.provider_id WHERE p.id=$1 AND m.user_id=$2 AND o.active`,[req.params.id,req.userId]);res.json(r.rows.map(x=>{const approved=isProviderCheckoutEnabled({settlementEndpoint:String(x.settlement_endpoint),destination:String(x.destination),asset:String(x.asset),price:x.price},String(x.adapter_reference),live);const recoveryReady=Boolean(reconciliationQueue);return {...x,personal_payment_enabled:Boolean(live?.personalProvider&&x.settlement_endpoint===live.personalProvider.url&&String(x.destination).toLowerCase()===live.personalProvider.publicKey&&String(x.price)===live.personalProvider.price&&x.asset==='CKB'),payment_enabled:approved&&recoveryReady,payment_reason:!live?'Payment service is not configured':!recoveryReady?'Payment reconciliation is unavailable':approved?null:'Provider route is not configured'};}));}));
app.post('/api/programmes/:id/services',requireAuth,route(async(req,res)=>{const r=await pool.query('SELECT community_id FROM programmes WHERE id=$1',[req.params.id]); if(!r.rowCount)return res.status(404).json({error:'Programme not found'}); await organizer(req.userId!,r.rows[0].community_id); const provider=clean(req.body.provider), name=clean(req.body.name), description=clean(req.body.description,1000), destination=clean(req.body.destination,500), endpoint=clean(req.body.endpoint,500), price=amount(req.body.price); const client=await pool.connect(), pid=randomUUID(), id=randomUUID(); try{await client.query('BEGIN'); await client.query('INSERT INTO providers VALUES($1,$2,$3)',[pid,provider,endpoint]); await client.query("INSERT INTO offerings VALUES($1,$2,$3,$4,$5,'CKB',$6,true)",[id,pid,name,description,destination,price]); await client.query('INSERT INTO programme_offerings VALUES($1,$2)',[req.params.id,id]); await client.query('COMMIT');}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}const paymentEnabled=isProviderCheckoutEnabled({settlementEndpoint:endpoint,destination,asset:'CKB',price},live?.reference??'',live);return res.status(201).json({id,name,price,asset:'CKB',status:'listed',paymentIntegration:paymentEnabled?'configured_testnet_only':'not_configured',paymentEnabled});}));
app.get('/api/programmes/:id/passes',requireAuth,route(async(req,res)=>{const r=await pool.query(`SELECT p.id,p.member_id,p.offering_id,p.spending_limit,p.reserved,p.spent,p.expires_at,p.revoked_at,o.name AS service FROM passes p JOIN offerings o ON o.id=p.offering_id JOIN programmes pr ON pr.id=p.programme_id JOIN memberships m ON m.community_id=pr.community_id WHERE p.programme_id=$1 AND m.user_id=$2 AND (p.member_id=$2 OR m.role='organizer') ORDER BY p.expires_at`,[req.params.id,req.userId]);res.json(r.rows);}));
app.post('/api/programmes/:id/passes',requireAuth,route(async(req,res)=>{const r=await pool.query('SELECT community_id FROM programmes WHERE id=$1',[req.params.id]); if(!r.rowCount)return res.status(404).json({error:'Programme not found'}); await organizer(req.userId!,r.rows[0].community_id); const member=clean(req.body.memberId), offering=clean(req.body.offeringId), limit=amount(req.body.limit), expiry=new Date(clean(req.body.expiresAt)); if(!Number.isFinite(expiry.getTime())||expiry.getTime()<=Date.now())throw new Error('Invalid input'); const x=await pool.query('SELECT o.destination,o.asset,o.price FROM offerings o JOIN programme_offerings po ON po.offering_id=o.id JOIN programmes p ON p.id=po.programme_id JOIN memberships m ON m.community_id=p.community_id WHERE p.id=$1 AND m.user_id=$2 AND o.id=$3 AND o.active',[req.params.id,member,offering]); if(!x.rowCount)throw new Error('Invalid input'); const id=randomUUID(); await pool.query('INSERT INTO passes(id,programme_id,member_id,offering_id,destination,asset,max_price,spending_limit,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,req.params.id,member,offering,x.rows[0].destination,x.rows[0].asset,x.rows[0].price,limit,expiry]); return res.status(201).json({id});}));
app.post('/api/passes/:id/revoke',requireAuth,route(async(req,res)=>{const r=await pool.query('SELECT pr.community_id FROM passes p JOIN programmes pr ON pr.id=p.programme_id WHERE p.id=$1',[req.params.id]); if(!r.rowCount)return res.status(404).json({error:'Pass not found'}); await organizer(req.userId!,r.rows[0].community_id); await pool.query('UPDATE passes SET revoked_at=COALESCE(revoked_at,now()) WHERE id=$1',[req.params.id]); return res.json({revoked:true});}));
app.get('/api/activity',requireAuth,route(async(req,res)=>{const r=await pool.query('SELECT id,amount,state,created_at,pass_id,offering_id,idempotency_key FROM orders WHERE member_id=$1 AND ($2::uuid IS NULL OR programme_id=$2) ORDER BY created_at DESC',[req.userId,typeof req.query.programmeId==='string'?req.query.programmeId:null]);res.json(r.rows);}));
// Payment execution is enabled only by explicit server-side Pudge configuration.
app.get('/api/payment-readiness',requireAuth,route(async(req,res)=>{
 const programmeId=req.query.programmeId;
 if(!live||typeof programmeId!=='string')return res.json({
  ready:false,reconciliationReady:Boolean(reconciliationQueue),reason:'Payment service not configured',
 });
 const programme=(await pool.query(
  'SELECT p.settlement_asset_id FROM programmes p JOIN memberships m ON m.community_id=p.community_id WHERE p.id=$1 AND m.user_id=$2',
  [programmeId,req.userId],
 )).rows[0];
 if(!programme)return res.json({ready:false,reconciliationReady:false,reason:'Programme unavailable'});
 const settlementAssetId=programme.settlement_asset_id;
 const isNative=settlementAssetId==='CKB';
 const reconciliationReady=Boolean(isNative?reconciliationQueue:commercialQueue);
 try{
  const capacity=await (await programmeTreasury(programmeId)).capacity();
  const treasuryReady=BigInt(capacity.available)>0n;
  return res.json({
   ready:treasuryReady&&reconciliationReady,treasuryReady,reconciliationReady,settlementAssetId,
   reason:!reconciliationReady?'Payment reconciliation is unavailable':treasuryReady?undefined:'No available treasury capacity',
   network:live.network,availableUnits:capacity.available,reservedUnits:capacity.reserved,observedAt:capacity.observedAt,
   ...(isNative?{availableShannons:capacity.available,programmeCommittedShannons:capacity.reserved}:{}),
  });
 }catch{
  return res.json({ready:false,treasuryReady:false,reconciliationReady,settlementAssetId,reason:'Treasury capacity is not verified'});
 }
}));
app.post('/api/orders',requireAuth,route(async(req,res)=>{if(!live)return res.status(503).json({error:'Payment service not configured'});if(!reconciliationQueue)return res.status(503).json({error:'Payment reconciliation is unavailable'});const passId=clean(req.body.passId),offeringId=clean(req.body.offeringId),key=clean(req.body.idempotencyKey,128);if(req.body.confirm!==true)throw Error('Invalid input');const eligible=await pool.query(`SELECT t.adapter_reference,pv.settlement_endpoint,o.destination,o.price,o.asset FROM passes p JOIN programmes pr ON pr.id=p.programme_id JOIN treasury_accounts t ON t.id=pr.treasury_id JOIN offerings o ON o.id=p.offering_id JOIN providers pv ON pv.id=o.provider_id WHERE p.id=$1 AND p.member_id=$2 AND o.id=$3 AND pr.settlement_asset_id='CKB'`,[passId,req.userId,offeringId]);if(!eligible.rowCount)throw Error('Invalid input');const e=eligible.rows[0];if(!isProviderCheckoutEnabled({settlementEndpoint:e.settlement_endpoint,destination:e.destination,asset:e.asset,price:e.price},e.adapter_reference,live))return res.status(403).json({error:'Service is not connected to the approved provider'});
 let order=(await pool.query('SELECT * FROM orders WHERE member_id=$1 AND idempotency_key=$2',[req.userId,key])).rows[0];if(order&&(order.pass_id!==passId||order.offering_id!==offeringId||order.max_fee!==live.fee))throw Error('Invalid input');if(order&&(order.state==='delivered'||order.state==='failed'))return res.status(200).json({id:order.id,state:order.state});if(!order){const capacity=await live.readiness();order=await reserve(pool,req.userId!,passId,offeringId,key,live.fee,capacity);}if(order.state==='reserved'){try{const inv=await live.provider.invoice(order.id);if(inv.state==='ambiguous')return res.status(202).json({id:order.id,state:'awaiting_invoice'});const decoded=await live.treasury.decodeInvoice(inv.invoice);if(decoded.paymentHash!==inv.paymentHash)throw Error('Invoice hash mismatch');await bindInvoice(pool,live.treasury,order.id,inv.invoice);order.state='invoice_bound';}catch{return res.status(202).json({id:order.id,state:'awaiting_invoice'});}}if(order.state==='invoice_bound'){try{await dispatchOnce(pool,live.treasury,order.id,reconciliationQueue);}catch{return res.status(202).json({id:order.id,state:'review_required'});}}const latest=(await pool.query('SELECT state FROM orders WHERE id=$1',[order.id])).rows[0];return res.status(202).json({id:order.id,state:latest.state});}));
app.post('/api/orders/:id/reconcile',requireAuth,route(async(req,res)=>{if(!live)return res.status(503).json({error:'Payment service not configured'});const q=await pool.query('SELECT id FROM orders WHERE id=$1 AND member_id=$2',[req.params.id,req.userId]);if(!q.rowCount)return res.status(404).json({error:'Order not found'});const result=await reconcileOrder(pool,await orderTreasury(String(req.params.id)),live.provider,String(req.params.id));return res.json(result);}));
app.post('/api/orders/:id/cancel',requireAuth,route(async(req,res)=>{const q=await pool.query('SELECT id FROM orders WHERE id=$1 AND member_id=$2',[req.params.id,req.userId]);if(!q.rowCount)return res.status(404).json({error:'Order not found'});await cancelBeforeDispatch(pool,String(req.params.id));return res.json({state:'cancelled'});}));
app.get('/api/orders/:id',requireAuth,route(async(req,res)=>{const q=await pool.query('SELECT o.id,o.amount,o.state,o.created_at,e.provider_reference FROM orders o LEFT JOIN entitlements e ON e.order_id=o.id WHERE o.id=$1 AND o.member_id=$2',[req.params.id,req.userId]);if(!q.rowCount)return res.status(404).json({error:'Order not found'});return res.json(q.rows[0]);}));

// The signed-in app needs about 4 + 4 per campaign reads. Each browser round trip costs ~0.8 s, so serve them in one.
// The parts are fetched from this same server on loopback with the caller's cookie: every endpoint's own permission
// checks and filters still apply unchanged, and the response is never cached.
app.get('/api/consumer-overview',requireAuth,route(async(req,res)=>{
 const base='http://127.0.0.1:'+port+'/api', headers={cookie:String(req.headers.cookie??'')};
 const get=async(path:string)=>{const r=await fetch(base+path,{headers});if(!r.ok)throw Object.assign(Error('Overview unavailable'),{status:r.status});return r.json() as Promise<any>;};
 const soft=(path:string)=>get(path).catch(()=>null);
 const [communities,status,access,connections]=await Promise.all([get('/communities'),get('/commerce-status'),get('/commerce/sponsorships'),get('/commerce/owner-connections')]);
 const lists=await Promise.all((communities as any[]).map(async community=>({community,programmes:await get('/communities/'+community.id+'/programmes') as any[]})));
 const programmes=await Promise.all(lists.flatMap(({community,programmes})=>programmes.map(async programme=>{
  const [offers,tasks,activity,activation]=await Promise.all([soft('/commerce/programmes/'+programme.id+'/offers'),soft('/programmes/'+programme.id+'/tasks'),
   soft('/commerce/programmes/'+programme.id+'/activity'),programme.status==='published'?soft('/commerce/programmes/'+programme.id+'/activation'):Promise.resolve(null)]);
  return {community,programme,offers:offers??[],tasks:tasks??[],activity:activity??[],degraded:offers===null||tasks===null||activity===null,activation};
 })));
 res.set('Cache-Control','no-store').json({communities,status,access,connections,programmes});
}));
app.use('/api',(_req,res)=>res.status(404).json({error:'Not found'}));
app.get('/assets/qualification-evidence.json',(_req,res)=>{
 res.attachment('twillby-qualification-evidence.json').json({asOf:AS_OF,network:'Pudge testnet',classes:CLASSES,
  settlements:PAYMENTS,reconciliations:RECONCILIATIONS,outcomes:OUTCOMES,timingsNote:TIMINGS_NOTE,
  routedExperiment:MULTIHOP,humanValidation:HUMAN,openItems:OPEN_ITEMS,limits:LIMITS});
});
app.use(express.static('dist', {index: false}));
app.get(['/', consumerPath],(_req,res)=>res.set('Cache-Control','no-cache').sendFile('index.html',{root:'dist'}));
app.use((err:unknown,_req:Request,res:Response,_next:NextFunction)=>{const msg=err instanceof Error?err.message:'Request failed';const details:Record<string,string>={};let current:unknown=err;for(let depth=0;depth<3&&current&&typeof current==='object';depth++){const e=current as Record<string,unknown>;for(const key of ['name','code','table','column','constraint'])if(typeof e[key]==='string'&&!details[key])details[key]=String(e[key]);if(Array.isArray(e.findings))details.findings=JSON.stringify(e.findings.map((x)=>{const f=x as Record<string,unknown>;return {kind:f.kind,table:f.table,column:f.column};}));current=e.cause;}const conflicts=['Testnet funding unavailable','Testnet funding already claimed','Testnet funding limit exceeded','Testnet grant programme limit exceeded','A submission already exists for this task','Idempotency key reused with different contribution','Idempotency key already used for a different payout','Invoice payment hash was already used','A reward payout needs reconciliation before another attempt','Reward is not available for payout','Task or programme is not publishable','Task is not accepting submissions','Treasury capacity exceeded','Treasury fee capacity exceeded','Programme allocation exceeded','Submission is not awaiting review','All task awards are already allocated','Review submitted work before closing this task','Task reward ledger requires reconciliation','Sponsored limit exceeded','Pass is not valid for this service'];const safe=['Invalid activation input','Purchase key already used','Verified account and approved personal service required','Personal service invoice mismatch','Member purchase not found','Verified external account not found','External account observation is invalid','Invalid account public key','Account challenge expired or unavailable','Signed invoice does not match the account challenge','An account is already connected on this network','Invalid input','Invalid amount','Invalid reward amount','Invalid award count','Invalid task details','Invalid task deadline','Invalid submission','Invalid review decision','Invalid idempotency key','Invalid invoice','Invalid fee budget','Invoice does not meet reward payout policy','Reward payout not found','Verified member account or reward not found','Member receiving account is not ready on this network','Member receiving capacity needs a fresh verification','Invoice does not match the member account or reward amount','Password must contain at least 12 characters','Organizer access required','Community membership required','Invitation invalid or used','Treasury capacity is stale or invalid','Programme treasury is not connected','Treasury enrollment rejected',...conflicts].includes(msg);const forbidden=msg==='Organizer access required'||msg==='Community membership required';if(!safe)console.error('Twillby request failed',JSON.stringify(details));res.status(forbidden?403:safe?(conflicts.includes(msg)?409:400):500).json({error:safe?msg:'Request failed'});});
async function ensureReconciliationWorker():Promise<void>{
 if(stopping||!live||reconciliationQueue)return;
 try{
  reconciliationQueue=await startReconciliationWorker(pool,live.treasury,live.provider,{onError:()=>console.error('Payment reconciliation worker reported an error'),orderTreasuryFor:orderTreasury,rewardTreasuryFor:async id=>(await rewardContext(id,'attempt')).treasury});
  console.info('Payment reconciliation worker ready');
 }catch{
  console.error('Payment reconciliation worker unavailable; sponsored checkout remains disabled');
  const retry=setTimeout(()=>startWorker(ensureReconciliationWorker),5_000);
  retry.unref();
 }
}
startWorker(ensureReconciliationWorker);
startWorker(ensureCommercialWorker);
const port=Number(process.env.PORT||8780);
const server=app.listen(port,'127.0.0.1',()=>console.log('Twillby local application listening on '+port));
async function shutdown(){
 if(stopping)return;
 stopping=true;
 const deadline=setTimeout(()=>{
  console.error('Twillby shutdown exceeded its deadline');
  process.exit(1);
 },45_000);
 deadline.unref();
 try{
  await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  await Promise.allSettled(workerStarts);
  const results=await Promise.allSettled([reconciliationQueue?.stop(),commercialQueue?.stop()]);
  await pool.end();
  if(results.some(result=>result.status==='rejected'))throw Error('A worker failed to stop');
 }catch{
  process.exitCode=1;
  console.error('Twillby did not shut down cleanly');
 }finally{
  clearTimeout(deadline);
 }
}
process.once('SIGTERM',()=>void shutdown());
process.once('SIGINT',()=>void shutdown());
