import express from 'express';
import {biscuitRuntime} from './biscuit-runtime.js';

// RC2 tenant execution methods only. Host/operator registration, generic RPC,
// channel funding and watchtower administration are deliberately absent.
export const hostedWalletMethods:Record<string,[string,string]>={
 list_channels:['read','channels'],
 get_channel_signing_status:['read','channels'],submit_channel_signature:['write','channels'],
 new_invoice:['write','invoices'],get_invoice:['read','invoices'],
 settle_invoice:['write','invoices'],cancel_invoice:['write','invoices'],
 send_payment:['write','payments'],get_payment:['read','payments'],
 shutdown_channel:['write','channels'],
};
const tenantPattern=/^[0-9a-f]{64}$/;
const limits={max_facts:1000,max_iterations:100,max_time:{secs:0,nanos:10000000}};

/** Verify authority-issued tenant scope before forwarding anything to native RPC.
 * A valid host operator token is insufficient. Native RC2 separately enforces
 * current token epoch, namespace and revocation on every forwarded operation.
 */
export async function authorizeHostedTenant(root:string,credential:string,tenant:string,method:string,now=new Date()){
 const permission=hostedWalletMethods[method];
 if(!tenantPattern.test(tenant)||!permission||credential.length>16384)throw Error('Tenant capability rejected');
 const runtime=await biscuitRuntime();let key,token,builder,authorizer;
 try{
  key=runtime.PublicKey.fromString(root.replace(/^ed25519\//,''),0);
  token=runtime.Biscuit.fromBase64(credential,key);builder=new runtime.AuthorizerBuilder();
  builder.addCode(`time(${now.toISOString()}); allow if tenant("${tenant}"), ${permission[0]}("${permission[1]}");`);
  const building=builder;builder=undefined;authorizer=building.buildAuthenticated(token);authorizer.authorizeWithLimits(limits);
 }catch{throw Error('Tenant capability rejected');}
 finally{authorizer?.free();builder?.free();token?.free();key?.free();}
}

type JsonRpc={jsonrpc:'2.0';id:string|number;method:string;params:unknown[]};
export function hostedWalletRequest(value:any,lspPublicKey?:string):JsonRpc{
 if(!value||value.jsonrpc!=='2.0'||!['string','number'].includes(typeof value.id)||typeof value.id==='string'&&value.id.length>128||!Object.hasOwn(hostedWalletMethods,value.method)||!Array.isArray(value.params)||value.params.length>1||Object.keys(value).some(k=>!['jsonrpc','id','method','params'].includes(k)))throw Error('Tenant method rejected');
 const p=value.params[0];
 if(p!==undefined&&(!p||Array.isArray(p)||typeof p!=='object'))throw Error('Tenant parameters rejected');
 // A receiving preimage must remain client-side until independent claimability
 // authorizes the explicit settle_invoice disclosure operation.
 if(value.method==='new_invoice'&&(!/^0x[0-9a-f]{64}$/.test(p?.payment_hash)||Object.hasOwn(p,'payment_preimage')))throw Error('Client-owned hold invoice required');
 if(value.method==='shutdown_channel'&&p?.force!==false)throw Error('Unqualified forced close unavailable');
 if(value.method==='send_payment'&&(typeof p?.invoice!=='string'||p.invoice.length>12000||!/^0x[0-9a-f]{1,16}$/.test(p.max_fee_amount)||!/^0x[0-9a-f]{1,8}$/.test(p.tlc_expiry_limit)||BigInt(p.tlc_expiry_limit)>86400000n||BigInt(p.tlc_expiry_limit)<60000n||Object.keys(p).some(k=>!['invoice','max_fee_amount','timeout','keysend','allow_self_payment','trampoline_hops','tlc_expiry_limit'].includes(k))||p.keysend===true||p.allow_self_payment===true||p.trampoline_hops!==undefined&&(!lspPublicKey||!Array.isArray(p.trampoline_hops)||p.trampoline_hops.length!==1||p.trampoline_hops[0]!==lspPublicKey)))throw Error('Fixed invoice, enrolled LSP and explicit fee/TLC caps required');
 return value;
}

export type HostedTransportOptions={origin:string;rootPublicKey:string;lspPublicKey?:string;rpc:(request:JsonRpc,credential:string)=>Promise<unknown>};
/** Separately served wallet-origin transport. No credentials are minted here,
 * and no operator credential is added to tenant traffic. No dynamic upstream URL.
 */
export function hostedWalletTransport(options:HostedTransportOptions){
 const u=new URL(options.origin);if(u.protocol!=='https:'||u.origin!==options.origin)throw Error('Exact wallet HTTPS origin required');
 const app=express();app.disable('x-powered-by');
 app.use((req,res,next)=>{
  res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"});
  if(req.headers.host!==u.host)return res.status(421).end();
  if(req.get('origin')!==options.origin||req.get('x-forwarded-proto')!=='https')return res.status(403).end();
  next();
 });
 app.use(express.json({limit:'64kb',strict:true}));
 app.post('/tenant/:tenant/rpc',async(req,res)=>{
  try{
   const request=hostedWalletRequest(req.body,options.lspPublicKey),match=req.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]+={0,2})$/);
   if(!match)return res.status(403).json({error:'Tenant capability required'});
   await authorizeHostedTenant(options.rootPublicKey,match[1],String(req.params.tenant),request.method);
   const result=await options.rpc(request,match[1]);return res.json(result);
  }catch{return res.status(403).json({error:'Tenant request rejected'});}
 });
 app.use((_req,res)=>res.status(404).end());
 app.use((_error:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>res.status(400).json({error:'Invalid wallet transport request'}));
 return app;
}
