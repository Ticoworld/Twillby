import {testNetwork,allowTestDeployment} from './test-network.js';
/** Owner-operated, bounded external native wallet authority. No arbitrary RPC proxy. */
import express from 'express';
import {ownerApprovalPage,ownerApprovalScript} from './owner-approval-page.js';
import pg from 'pg';
import {readFileSync} from 'node:fs';
import {ownerRootBoundary} from './owner-http-boundary.js';
import {fiberRpc,NativeFiberTreasury} from './native-treasury.js';
import {AuthorizedTreasury} from './authorized-treasury.js';
import {refreshPhysicalTreasuryObservation} from './physical-treasury.js';
import {isUnresolvedFiberTlc} from './fiber-tlc-state.js';
import {OwnerReceiptSigner} from './owner-wallet-protocol.js';
import {OwnerWalletAuthority} from './owner-wallet-authority.js';
import type {TreasuryAdapter} from './treasury.js';

const network=testNetwork(process.env.TWILLBY_OWNER_NETWORK);allowTestDeployment(network,process.env);
const required=(name:string)=>{const value=process.env[name];if(!value)throw Error('Owner authority configuration incomplete');return value;};
const secretFile=(name:string)=>readFileSync(required(name),'utf8').trim();
const observer=fiberRpc(required('TWILLBY_OWNER_NATIVE_RPC'),secretFile('TWILLBY_OWNER_OBSERVER_FILE')),
 payer=fiberRpc(required('TWILLBY_OWNER_NATIVE_RPC'),secretFile('TWILLBY_OWNER_PAYER_FILE')),
 invoices=fiberRpc(required('TWILLBY_OWNER_NATIVE_RPC'),secretFile('TWILLBY_OWNER_INVOICE_FILE'));
const rpc=(method:string,params:unknown[])=>method==='send_payment_with_router'?payer(method,params):observer(method,params);
const node=await observer('node_info',[]),genesis=network.genesis,nodeKey=String(node.pubkey).replace(/^0x/,'');if(node.chain_hash!==genesis||nodeKey!==required('TWILLBY_OWNER_NODE_KEY'))throw Error('Owner node identity mismatch');
const origin=new URL(required('TWILLBY_OWNER_ORIGIN')).origin,master=secretFile('TWILLBY_OWNER_MASTER_FILE'),physicalId=required('TWILLBY_OWNER_PHYSICAL_ID');
const ledger=new pg.Pool(),registry=new pg.Pool({database:required('TWILLBY_AUTHORITY_DATABASE'),user:required('TWILLBY_AUTHORITY_READER'),password:secretFile('TWILLBY_AUTHORITY_PASSWORD_FILE')});
const signer=new OwnerReceiptSigner(Buffer.from(secretFile('TWILLBY_OWNER_RECEIPT_SEED_FILE'),'base64'));
const identity={genesis,publicKey:nodeKey,asset:'CKB' as const};
const held=async()=>String((await ledger.query('SELECT held::text AS held FROM physical_budget_totals($1)',[physicalId])).rows[0].held);
const choose=async(destination:string)=>{
 const {channels}=await observer('list_channels',[{only_pending:false}]);
 const routes=channels.filter((c:any)=>String(c.pubkey).replace(/^0x/,'')===destination&&c.state?.state_name==='ChannelReady'&&c.enabled&&!c.funding_udt_type_script&&!(c.pending_tlcs||[]).some(isUnresolvedFiberTlc)).sort((a:any,b:any)=>BigInt(a.local_balance)>BigInt(b.local_balance)?-1:1);
 if(!routes[0])throw Error('No ready owned route to this provider');return new NativeFiberTreasury(rpc,routes[0].channel_id,destination,held,network.currency);
};
const native=(destination:string):TreasuryAdapter=>({
 capacity:async()=> (await choose(destination)).capacity(),
 decodeInvoice:invoice=>new NativeFiberTreasury(rpc,'observation-only',destination,held,network.currency).decodeInvoice(invoice),
 payAuthorized:async input=>{let route;try{route=await choose(destination);}catch{return {state:'failed',evidence:{notDispatched:true}};}return route.payAuthorized(input);},
 reconcile:(reference,hash)=>new NativeFiberTreasury(rpc,'observation-only',destination,held,network.currency).reconcile(reference,hash)
});
const observe=async()=>{const info=await observer('node_info',[]);if(info.chain_hash!==genesis||String(info.pubkey).replace(/^0x/,'')!==nodeKey)throw Error('Owner identity changed');const {channels}=await observer('list_channels',[{only_pending:false}]);return {availableShannons:channels.filter((c:any)=>c.state?.state_name==='ChannelReady'&&c.enabled&&!c.funding_udt_type_script&&!(c.pending_tlcs||[]).some(isUnresolvedFiberTlc)).reduce((sum:bigint,c:any)=>sum+BigInt(c.local_balance),0n).toString(),observedAt:new Date().toISOString()};};
const authority=new OwnerWalletAuthority(ledger,physicalId,nodeKey,genesis,signer,key=>new AuthorizedTreasury(native(key),ledger,registry,identity,physicalId),()=>refreshPhysicalTreasuryObservation(ledger,physicalId,observe,identity));
const port=Number(required('TWILLBY_OWNER_PORT'));if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid owner port');
const approvalOrigin='http://127.0.0.1:'+port;
const app=express();app.disable('x-powered-by');
app.use((req,res,next)=>{if(req.get('host')!==new URL(approvalOrigin).host)return res.sendStatus(403);res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});next();});
app.get('/wallet',(_req,res)=>res.type('html').send(ownerApprovalPage));
app.get('/wallet.js',(_req,res)=>res.type('application/javascript').send(ownerApprovalScript(origin,network.code)));

app.use((req,res,next)=>{if(![origin,approvalOrigin].includes(req.get('origin')??''))return res.status(403).json({error:'Owner origin rejected'});res.set({'Access-Control-Allow-Origin':req.get('origin')!,Vary:'Origin','Cache-Control':'no-store'});if(req.method==='OPTIONS'){res.set({'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'authorization,content-type'});return res.sendStatus(204);}next();});
app.use(express.json({limit:'24kb'}));const token=(req:express.Request)=>req.get('authorization')?.replace(/^Bearer /,'')??'';
const root=ownerRootBoundary(approvalOrigin,master);
const route=(run:(req:express.Request)=>Promise<unknown>)=>async(req:express.Request,res:express.Response)=>{try{return res.json(await run(req));}catch{return res.status(409).json({error:'Owner operation unavailable; reconcile the original authorization'});}};
app.post('/account',root,route(async()=>({publicKey:nodeKey,receiptKey:signer.publicKey,genesis,origin,custody:'Owner-operated native signer and local authority. Twillby has only explicit per-service spending grants; this is not a browser-held signer.'})));
app.post('/invoice',root,route(async req=>{const amount=String(req.body.amountShannons),description=String(req.body.description);if(!/^[1-9]\d{0,18}$/.test(amount)||BigInt(amount)>9223372036854775807n||!description.startsWith('Twillby ')||description.length>639)throw Error('Invoice outside owner policy');const invoice=await invoices('new_invoice',[{amount:'0x'+BigInt(amount).toString(16),description,currency:network.currency,expiry:'0x258',hash_algorithm:'sha256',allow_mpp:false}]);return {invoice:invoice.invoice_address,paymentHash:invoice.invoice.data.payment_hash};}));
app.post('/authorize',root,route(req=>{if(req.body.terms?.origin!==origin)throw Error('Grant origin rejected');return authority.authorize(req.body.terms,req.body.confirm);}));
app.post('/scoped-consent',route(req=>authority.scopedConsent(String(req.body.authorizationId),token(req))));
app.post('/consent',root,route(req=>authority.consent(String(req.body.authorizationId))));
app.post('/owner-stop',root,route(req=>authority.stop(String(req.body.authorizationId),signer.token(String(req.body.authorizationId),'observe'))));
app.post('/payment',route(req=>authority.pay(String(req.body.authorizationId),token(req),req.body)));
app.post('/receipt',route(req=>authority.receipt(String(req.body.authorizationId),String(req.body.unitId),token(req),String(req.body.paymentHash))));
app.post('/stop',route(req=>authority.stop(String(req.body.authorizationId),token(req))));
let busy=false;const timer=setInterval(()=>{if(busy)return;busy=true;void authority.reconcile().catch(()=>{}).finally(()=>{busy=false;});},1000);timer.unref();
app.listen(port,'127.0.0.1',()=>console.info('Bounded owner authority listening'));
