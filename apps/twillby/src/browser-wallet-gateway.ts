import express from 'express';import {join} from 'node:path';
import {existsSync,readFileSync} from 'node:fs';import {createHash} from 'node:crypto';import {brotliCompressSync,constants,gzipSync} from 'node:zlib';
import {hostedWalletTransport,authorizeHostedTenant,type HostedTransportOptions} from './hosted-wallet-transport.js';
import type {HostedWalletEnrollment} from './hosted-wallet-enrollment.js';import type {TestNetwork} from './test-network.js';
import type {BrowserWalletProvisioning} from './browser-wallet-provisioning.js';
import type {HostedOwnerAuthorities} from './hosted-owner-authority.js';
export type WalletGatewayOptions={origin:string;productOrigin:string;network:TestNetwork;lspKey:string;brokerReceiptKey:string;authorityPublicKey:string;assets:string;enrollment:Pick<HostedWalletEnrollment,'enroll'>;rpc:HostedTransportOptions['rpc'];chain:(method:string,params:unknown[])=>Promise<unknown>;owners?:Pick<HostedOwnerAuthorities,'wallet'|'scoped'>;provisioning?:BrowserWalletProvisioning;openingNetwork?:unknown;sponsorLock?:unknown;tenantOnOrigin?:(tenant:string)=>Promise<boolean>};
const hash=/^0x[0-9a-f]{64}$/;
function chainRequest(value:any){
 if(!value||value.jsonrpc!=='2.0'||!['string','number'].includes(typeof value.id)||typeof value.id==='string'&&value.id.length>128||!Array.isArray(value.params)||Object.keys(value).some(k=>!['jsonrpc','id','method','params'].includes(k)))throw Error('Invalid chain request');
 const p=value.params;
 switch(value.method){
  case 'get_block_hash':if(p.length!==1||!/^0x[0-9a-f]{1,16}$/.test(p[0]))throw Error('Invalid height');break;
  case 'get_tip_header':if(p.length)throw Error('Invalid tip request');break;
  case 'get_block_median_time':case 'get_header':if(p.length!==1||!hash.test(p[0]))throw Error('Invalid block hash');break;
  case 'get_transaction':if(p.length<1||p.length>2||!hash.test(p[0])||p.length===2&&p[1]!=='0x2')throw Error('Invalid transaction request');break;
  case 'get_live_cell':if(p.length!==2||!p[0]||Object.keys(p[0]).sort().join(',')!=='index,tx_hash'||!hash.test(p[0].tx_hash)||!/^0x[0-9a-f]{1,8}$/.test(p[0].index)||p[1]!==true)throw Error('Invalid cell request');break;
  default:throw Error('Chain method unavailable');
 }
 return value;
}
/** Dedicated origin, fixed scoped native transport, no admin or signer API. */
export function browserWalletGateway(options:WalletGatewayOptions){
 const origin=new URL(options.origin),product=new URL(options.productOrigin);if(origin.protocol!=='https:'||origin.origin!==options.origin||product.protocol!=='https:'||product.origin!==options.productOrigin||origin.origin===product.origin)throw Error('Separate exact HTTPS wallet and product origins required');
 const wasmPath=join(options.assets,'pkg/twillby_fiber_browser_bg.wasm'),wasm=existsSync(wasmPath)?readFileSync(wasmPath):undefined,wasmHash=wasm?createHash('sha256').update(wasm).digest('hex'):undefined,gzippedWasm=wasm?gzipSync(wasm,{level:9}):undefined;
 const brotliWasm=wasm?brotliCompressSync(wasm,{params:{[constants.BROTLI_PARAM_QUALITY]:5}}):undefined;
 const app=express();app.disable('x-powered-by');
 app.use((req,res,next)=>{res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
  if(req.get('host')!==origin.host)return res.status(421).end();if(req.get('x-forwarded-proto')!=='https')return res.status(403).end();
  const scoped=Boolean(options.owners)&&/^\/service\/(?:scoped-consent|stop)$/.test(req.path)&&req.get('origin')===options.productOrigin;
  if(scoped){res.set({'Access-Control-Allow-Origin':options.productOrigin,Vary:'Origin'});if(req.method==='OPTIONS'){res.set({'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'authorization,content-type'});return res.status(204).end();}}
  if(req.method!=='GET'&&req.method!=='HEAD'&&req.get('origin')!==options.origin&&!scoped)return res.status(403).end();next();});
 const tenant=hostedWalletTransport({origin:options.origin,rootPublicKey:options.authorityPublicKey,lspPublicKey:options.lspKey,rpc:options.rpc});
 if(options.tenantOnOrigin){
  app.use(['/tenant/:tenant','/api/owner/:tenant','/api/provision/:tenant','/api/chain/:tenant'],async(req,res,next)=>{
   const tenant=req.params.tenant;
   if(typeof tenant!=='string'||!/^[0-9a-f]{64}$/.test(tenant)||!await options.tenantOnOrigin!(tenant))return res.status(403).end();
   next();
  });
 }
 app.use((req,res,next)=>req.path.startsWith('/tenant/')?tenant(req,res,next):next());
 app.get('/account',(_req,res)=>res.sendFile('account.html',{root:options.assets}));
 app.get('/config',(_req,res)=>res.json({productOrigin:options.productOrigin,walletOrigin:options.origin,brokerReceiptKey:options.brokerReceiptKey,network:options.network.code,genesis:options.network.genesis,currency:options.network.currency,lspKey:options.lspKey,wasmHash,exitCodeHash:'0x9bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce8',provisioningEnabled:Boolean(options.provisioning),repeatOpeningEnabled:Boolean(options.provisioning),ownerApprovalEnabled:Boolean(options.owners),openingNetwork:options.openingNetwork,sponsorLock:options.sponsorLock}));
 // Only this public, content-addressed code asset is cacheable. Wallet pages,
 // keys, capabilities, messages and financial responses retain no-store.
 app.get('/pkg/twillby_fiber_browser_bg.wasm',(req,res)=>{
  if(!wasm)return res.status(404).end();
  if(req.query.sha256!==undefined&&req.query.sha256!==wasmHash)return res.status(409).end();
  res.set({'Content-Type':'application/wasm',Vary:'Accept-Encoding'});
  if(req.query.sha256===wasmHash)res.set('Cache-Control','public,max-age=31536000,immutable');
  const encoding=req.acceptsEncodings('br','gzip','identity');
  if(encoding==='br')return res.set('Content-Encoding','br').send(brotliWasm);
  if(encoding==='gzip')return res.set('Content-Encoding','gzip').send(gzippedWasm);
  return encoding==='identity'?res.send(wasm):res.status(406).set('Cache-Control','no-store').end();
 });
 for(const prefix of ['/pkg','/js'])app.use(prefix,(req,res,next)=>{if(!/\.(?:js|mjs|wasm|css)$/.test(req.path))return res.status(404).end();next();},express.static(join(options.assets,prefix.slice(1)),{index:false,redirect:false,fallthrough:false}));
 app.use(express.json({limit:'32kb',strict:true}));
 app.post('/api/owner/:tenant/:operation',async(req,res)=>{try{const tenant=String(req.params.tenant),operation=String(req.params.operation),credential=req.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]+={0,2})$/)?.[1];if(!options.owners||!credential||!['authorize','messages','signature','commands','stop'].includes(operation))throw Error('Owner operation unavailable');await authorizeHostedTenant(options.authorityPublicKey,credential,tenant,['messages','commands'].includes(operation)?'list_channels':'submit_channel_signature');const native=await options.rpc({jsonrpc:'2.0',id:'owner-scope-check',method:'list_channels',params:[{include_closed:true}]},credential) as any;if(native?.error||!Array.isArray(native?.result?.channels))throw Error('Current native tenant capability rejected');return res.json(await options.owners.wallet(tenant,operation,req.body));}catch{return res.status(409).json({error:'Independent wallet approval unavailable; retain the original commitment'});}});
 for(const operation of ['scoped-consent','stop'])app.post('/service/'+operation,async(req,res)=>{try{if(!options.owners)throw Error('Independent owner unavailable');return res.json(await options.owners.scoped(operation,req.body,req.get('authorization')?.replace(/^Bearer /,'')??''));}catch{return res.status(409).json({error:'Scoped independent approval unavailable'});}});
 app.post('/api/enroll',async(req,res)=>{try{return res.json(await options.enrollment.enroll(req.body.ticket,req.body.proof));}catch{return res.status(409).json({error:'Registration unavailable. Retain this browser identity; do not replace or repeatedly register it.'});}});
 app.post('/api/provision/:tenant/:operation',async(req,res)=>{try{if(!options.provisioning)return res.status(404).end();const operation=String(req.params.operation),tenant=String(req.params.tenant),credential=req.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]+={0,2})$/)?.[1];if(!credential||!['open','status','submit','ready','retire'].includes(operation))throw Error('Provisioning capability required');await authorizeHostedTenant(options.authorityPublicKey,credential,tenant,['status','retire'].includes(operation)?'list_channels':'submit_channel_signature');const result=operation==='open'?await options.provisioning.open(tenant,req.body,credential):operation==='submit'?await options.provisioning.submit(tenant,req.body,credential):operation==='ready'?await options.provisioning.ready(tenant,req.body):operation==='retire'?await options.provisioning.retire(tenant,req.body,credential):await options.provisioning.status(tenant,credential);return res.json(result);}catch{return res.status(409).json({error:'Provisioning unavailable. Retain the original channel intent and reconcile it.'});}});
 app.post('/api/chain/:tenant',async(req,res)=>{try{const request=chainRequest(req.body),credential=req.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]+={0,2})$/)?.[1];if(!credential)throw Error('Tenant capability required');await authorizeHostedTenant(options.authorityPublicKey,credential,String(req.params.tenant),'list_channels');return res.json({jsonrpc:'2.0',id:request.id,result:await options.chain(request.method,request.params)});}catch{return res.status(403).json({error:'Scoped chain request rejected'});}});
 app.use((_req,res)=>res.status(404).end());app.use((_error:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>res.status(400).json({error:'Wallet request rejected'}));
 return app;
}
