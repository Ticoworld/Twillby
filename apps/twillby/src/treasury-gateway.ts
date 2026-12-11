import express from 'express';
import type {Pool} from 'pg';
import type {AuthorizedPayment,TreasuryAdapter} from './treasury.js';
import {AuthorizedTreasury} from './authorized-treasury.js';
import {authorizeRpcCapability,type RpcCapability} from './rpc-capabilities.js';
import {assertTreasuryAdmission,type PhysicalTreasuryIdentity} from './treasury-admission.js';
import {refreshPhysicalTreasuryObservation} from './physical-treasury.js';

type Options={ledger:Pool;registry:Pick<Pool,'query'>;identity:PhysicalTreasuryIdentity;physicalId:string;publicKey:string;
 sponsored:TreasuryAdapter;reward?:TreasuryAdapter;
 observe:()=>Promise<{availableShannons:string;observedAt:string}>};

/** Deliberately not a JSON-RPC proxy. Clients cannot supply a router, keysend,
 * preimage or administration command. The gateway consumes a durable, exact
 * application authorization before calling a native adapter once.
 */
export function treasuryGateway(options:Options){
 const app=express();app.disable('x-powered-by');app.use(express.json({limit:'24kb',strict:true}));
 const adapter=(kind:string)=>{
  const base=['sponsored_order','commerce_unit'].includes(kind)?options.sponsored:kind==='reward'?options.reward:undefined;
  if(!base||(options.identity.asset!=='CKB'&&kind!=='commerce_unit'&&kind!=='sponsored_order'))throw Error('Unsupported treasury route');
  return new AuthorizedTreasury(base,options.ledger,options.registry,options.identity,options.physicalId);
 };
 const reconcile=async(kind:string,reference:string,paymentHash:string)=>{
  const result=await adapter(kind).reconcile(reference,paymentHash);
  // An in-flight hold excludes its channel from allocatable liquidity. Refresh
  // that conservative snapshot after native terminal status, before the product
  // converts its reservation to expense or releases it. Recovery needs no send.
  if(['settled','failed'].includes(result.state)){
   try{await refreshPhysicalTreasuryObservation(options.ledger,options.physicalId,options.observe,options.identity);}catch{/* Status remains observable while authority is suspended. */}
  }
  return result;
 };
 const endpoint=(path:string,capability:RpcCapability,method:string,handler:(body:any)=>Promise<unknown>)=>{
  app.post(path,async(req,res)=>{
   try{
    const credential=req.headers.authorization;
    if(!credential?.startsWith('Bearer '))return res.status(403).json({error:'Capability rejected'});
    try{await authorizeRpcCapability(options.publicKey,credential.slice(7),capability,method);}catch{return res.status(403).json({error:'Capability rejected'});}
    return res.json(await handler(req.body));
   }catch{return res.status(503).json({error:'Treasury operation unavailable'});}
  });
 };
 endpoint('/capacity','observe','list_channels',async body=>{
  await assertTreasuryAdmission(options.registry,options.ledger,options.identity);
  await refreshPhysicalTreasuryObservation(options.ledger,options.physicalId,options.observe,options.identity);
  const destination=body?.destination;
  if(destination!==undefined&&(body.kind==='reward'||typeof destination!=='string'||!/^(02|03)[0-9a-f]{64}$/.test(destination)))throw Error('Invalid capacity destination');
  const route=await adapter(body?.kind).capacity(destination);
  const totals=await options.ledger.query(`SELECT a.observed_available::numeric-GREATEST(COALESCE(SUM(p.spent::numeric),0)-a.observed_spent,0)-COALESCE(SUM(p.reserved::numeric+p.task_reserved::numeric),0) AS available
   FROM physical_treasury_accounts a LEFT JOIN treasury_accounts t ON t.physical_account_id=a.id LEFT JOIN programmes p ON p.treasury_id=t.id
   WHERE a.id=$1 AND a.enabled GROUP BY a.id`,[options.physicalId]);
  if(!totals.rowCount)throw Error('Authority suspended');
  const available=BigInt(totals.rows[0].available);
  return {...route,physicalId:options.physicalId,identity:options.identity,available:(available<BigInt(route.available)?(available>0n?available:0n):BigInt(route.available)).toString()};
 });
 endpoint('/invoice','observe','parse_invoice',async body=>{
  if(typeof body?.invoice!=='string')throw Error('Invoice required');
  return options.sponsored.decodeInvoice(body.invoice);
 });
 endpoint('/payment','payment','send_payment_with_router',async body=>{
  if(!validPayment(body,options.identity.asset))throw Error('Invalid authorization');
  const claim=await options.ledger.query('SELECT source_kind FROM treasury_dispatch_claims WHERE physical_account_id=$1 AND reference=$2 AND payment_hash=$3',[options.physicalId,body.reference,body.paymentHash]);
  if(!claim.rowCount)return {state:'ambiguous',evidence:{dispatchClaimUnavailable:true,paymentHash:body.paymentHash}};
  if(options.identity.asset!=='CKB'&&claim.rows[0].source_kind!=='commerce_unit')throw Error('UDT dispatch requires a commerce claim');
  return adapter(claim.rows[0].source_kind).payAuthorized(body);
 });
 endpoint('/payment-status','observe','get_payment',async body=>{
  if(typeof body?.reference!=='string'||!/^0x[0-9a-f]{64}$/.test(body?.paymentHash))throw Error('Invalid status reference');
  const claim=await options.ledger.query('SELECT source_kind,state,dispatch_claimed_at FROM treasury_dispatch_claims WHERE physical_account_id=$1 AND reference=$2 AND payment_hash=$3',[options.physicalId,body.reference,body.paymentHash]);
  if(!claim.rowCount)return {state:'ambiguous'};
  if(claim.rows[0].state==='failed')return {state:'failed',evidence:{paymentHash:body.paymentHash}};
  if(claim.rows[0].state==='prepared'&&!claim.rows[0].dispatch_claimed_at)return {state:'ambiguous',evidence:{paymentHash:body.paymentHash,unclaimedDispatch:true}};
  // A fenced admission must not block read-only recovery of an in-flight payment.
  return reconcile(claim.rows[0].source_kind,body.reference,body.paymentHash);
 });
 endpoint('/recover-dispatch','payment','send_payment_with_router',async body=>{
  if(typeof body?.reference!=='string'||!/^0x[0-9a-f]{64}$/.test(body?.paymentHash))throw Error('Invalid recovery reference');
  // Retire an authorization left between the application transaction and the
  // gateway claim. This races atomically with dispatch: either it is cancelled
  // before any send, or recovery falls back to native status without resending.
  // Observation credentials alone cannot cancel an authorization.
  const retired=await options.ledger.query(`UPDATE treasury_dispatch_claims SET state='failed'
   WHERE physical_account_id=$1 AND reference=$2 AND payment_hash=$3 AND state='prepared' AND dispatch_claimed_at IS NULL RETURNING id`,[options.physicalId,body.reference,body.paymentHash]);
  if(retired.rowCount)return {state:'failed',evidence:{paymentHash:body.paymentHash,notDispatched:true,dispatchNotClaimed:true}};
  const claim=await options.ledger.query('SELECT source_kind,state FROM treasury_dispatch_claims WHERE physical_account_id=$1 AND reference=$2 AND payment_hash=$3',[options.physicalId,body.reference,body.paymentHash]);
  if(!claim.rowCount)return {state:'ambiguous'};
  if(claim.rows[0].state==='failed')return {state:'failed',evidence:{paymentHash:body.paymentHash}};
  return reconcile(claim.rows[0].source_kind,body.reference,body.paymentHash);
 });
 app.use((_req,res)=>res.status(404).json({error:'Operation unavailable'}));
 app.use((_error:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>res.status(400).json({error:'Invalid request'}));
 return app;
}

function validPayment(value:any,asset:string):value is AuthorizedPayment {
 return value&&Object.keys(value).sort().join(',')==='amount,asset,destination,expiresAt,invoice,maxFee,paymentHash,reference'&&
  typeof value.invoice==='string'&&value.invoice.length<=10000&&typeof value.reference==='string'&&value.reference.length>0&&value.reference.length<=128&&
  /^0x[0-9a-f]{64}$/.test(value.paymentHash)&&/^(02|03)[0-9a-f]{64}$/.test(value.destination)&&value.asset===asset&&
  typeof value.amount==='string'&&/^[1-9]\d{0,18}$/.test(value.amount)&&typeof value.maxFee==='string'&&/^(0|[1-9]\d{0,18})$/.test(value.maxFee)&&
  typeof value.expiresAt==='string'&&Number.isFinite(Date.parse(value.expiresAt));
}
