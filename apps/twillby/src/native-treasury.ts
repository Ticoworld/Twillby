import type {TreasuryAdapter,InvoiceDetails,AuthorizedPayment,PaymentResult} from './treasury.js';
import {encodeFiberTypeScript, settlementUnits, maxSettlementUnits, type FiberTypeScript, type UdtSettlementAsset} from './settlement-assets.js';
import {isUnresolvedFiberTlc} from './fiber-tlc-state.js';

type Rpc=(method:string,params:unknown[])=>Promise<any>;
type Channel={channel_id:string;channel_outpoint:string;pubkey:string;state?:{state_name?:string};enabled?:boolean;local_balance:string;funding_udt_type_script?:FiberTypeScript|null;pending_tlcs?:Array<{payment_hash?:string;status?:unknown}>};

const decimal=(value:unknown)=>{if(typeof value!=='string'||!/^(?:0|[1-9]\d*)$/.test(value))throw new Error('Invalid shannon amount');return BigInt(value);};
const hex=(n:bigint)=>'0x'+n.toString(16);
const normalizeKey=(x:string)=>x.toLowerCase().replace(/^0x/,'');
const normalizeHash=(x:string)=>x.toLowerCase();

async function decodeFiberInvoice(rpc:Rpc,encoded:string,network:'Fibt'|'Fibd', asset?:UdtSettlementAsset):Promise<InvoiceDetails>{
 if(!encoded||encoded.length>10000)throw new Error('Invalid invoice');
 const invoice=(await rpc('parse_invoice',[{invoice:encoded}]))?.invoice;
 const attrs=invoice?.data?.attrs;
 if(invoice?.currency!==network||!invoice.signature||!invoice.amount||!Array.isArray(attrs))throw new Error('Unsupported invoice');
 const find=(k:string)=>attrs.filter((a:any)=>a&&typeof a==='object'&&Object.hasOwn(a,k));
 const payee=find('payee_public_key'),expiry=find('expiry_time'),description=find('description');
 if(description.length>1)throw new Error('Invoice contains duplicate descriptions');
 const scripts=find('udt_script');
 if(payee.length!==1||expiry.length!==1)throw Error('Invoice needs one destination and expiry');
 if(asset ? scripts.length!==1||scripts[0].udt_script!==asset.encodedScript : scripts.length!==0)
  throw Error('Invoice settlement asset mismatch');
 const destination=String(payee[0].payee_public_key);
 const hash=String(invoice.data.payment_hash);
 if(!/^(02|03)[0-9a-f]{64}$/i.test(normalizeKey(destination))||!/^0x[0-9a-f]{64}$/i.test(hash))throw new Error('Invalid invoice identity');
 const amount=BigInt(invoice.amount);
 const expires=BigInt(invoice.data.timestamp)+BigInt(expiry[0].expiry_time)*1000n;
 if(amount<=0n||amount>maxSettlementUnits||expires>BigInt(Number.MAX_SAFE_INTEGER)||expires<=BigInt(Date.now()))throw new Error('Expired or invalid invoice');
 const finalExpiry=find('final_htlc_minimum_expiry_delta');if(finalExpiry.length>1)throw Error('Duplicate final expiry');
 return {paymentHash:normalizeHash(hash),destination:normalizeKey(destination),asset:asset?.id??'CKB',amount:amount.toString(),expiresAt:new Date(Number(expires)).toISOString(),createdAt:new Date(Number(BigInt(invoice.data.timestamp))).toISOString(),description:description[0]?.description,finalTlcExpiryDeltaMs:finalExpiry.length?BigInt(finalExpiry[0].final_htlc_minimum_expiry_delta).toString():undefined};
}

/** Isolated node transport: credentials stay server-side and only loopback is accepted. */
export class FiberRpcError extends Error{constructor(readonly rpcCode:number,readonly rpcMessage:string){super('Fiber RPC rejected');}}
export function isMissingFiberPayment(error:unknown,hash:string){return /^0x[0-9a-f]{64}$/.test(hash)&&error instanceof FiberRpcError&&error.rpcCode===-32000&&error.rpcMessage===`InvalidParameter: Payment session not found: PaymentSessionKey { payment_hash: Hash256(${hash}), upstream_tlc_key: None }`;}
export function fiberRpc(url:string,token:string,timeoutMilliseconds=15000):Rpc {
 const u=new URL(url);
 if(u.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(u.hostname)||!token)throw new Error('Invalid local Fiber configuration');
 if(!Number.isInteger(timeoutMilliseconds)||timeoutMilliseconds<1000||timeoutMilliseconds>60000)throw Error('Invalid fixed Fiber RPC timeout');
 return async(method,params)=>{
  const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json','authorization':`Bearer ${token}`},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(timeoutMilliseconds)});
  if(!r.ok)throw new Error('Fiber RPC unavailable');
  const j=await r.json() as {result?:unknown,error?:unknown};
  if(j.error){const e=j.error as any;if(Number.isInteger(e.code)&&typeof e.message==='string'&&e.message.length<4096)throw new FiberRpcError(e.code,e.message);throw new Error('Fiber RPC rejected');}
  return j.result;
 };
}

/**
 * A product treasury is confined to one configured ready channel and peer. Payments
 * use Fiber's explicit router API, bound to that channel's funding outpoint. A pending
 * TLC on another channel does not consume this route's capacity. Any unresolved TLC for the actual
 * payment hash, on any channel, still keeps reconciliation pending.
 */
export type PinnedUdtRelay={key:string;downstreamOutpoint:string;feeUnits:string;expiryDeltaMs:number};

export class NativeFiberTreasury implements TreasuryAdapter {
 constructor(private rpc:Rpc,private channelId:string,private providerKey:string,private reserved:()=>Promise<string>,private network:'Fibt'|'Fibd',private asset?:UdtSettlementAsset,private relay?:PinnedUdtRelay){
  if(relay&&(!asset||!/^0[23][0-9a-f]{64}$/.test(relay.key)||relay.key===providerKey||
   !/^0x[0-9a-f]{64}00000000$/.test(relay.downstreamOutpoint)||settlementUnits(relay.feeUnits)<=0n||
   !Number.isSafeInteger(relay.expiryDeltaMs)||relay.expiryDeltaMs<60_000||relay.expiryDeltaMs>172_800_000))
   throw Error('Invalid pinned UDT relay');
 }

 private async channels():Promise<Channel[]> {
  const result=await this.rpc('list_channels',[{only_pending:false}]);
  if(!Array.isArray(result?.channels))throw new Error('Fiber channel state unavailable');
  return result.channels as Channel[];
 }

 private async readyChannel():Promise<Channel> {
  const c=(await this.channels()).find(x=>x.channel_id===this.channelId);
  if(!c||c.state?.state_name!=='ChannelReady'||!c.enabled)throw new Error('Treasury channel is not ready');
  if(normalizeKey(String(c.pubkey||''))!==normalizeKey(this.relay?.key??this.providerKey))throw new Error('Treasury channel is not connected to the approved provider');
  if(!/^0x[0-9a-f]{64}00000000$/i.test(c.channel_outpoint))throw new Error('Treasury channel outpoint is invalid');
  if(this.asset ? !c.funding_udt_type_script||encodeFiberTypeScript(c.funding_udt_type_script)!==this.asset.encodedScript : c.funding_udt_type_script!=null)
   throw Error('Treasury channel settlement asset mismatch');
  if((c.pending_tlcs||[]).some(isUnresolvedFiberTlc))throw new Error('Treasury route has an unresolved TLC');
  return c;
 }

 async capacity(destination?:string){
  if(destination&&normalizeKey(destination)!==normalizeKey(this.providerKey))throw Error('Unverified treasury destination');
  const c=await this.readyChannel();
  const balance=BigInt(c.local_balance);
  const held=settlementUnits(await this.reserved());
  return {available:(balance>held?balance-held:0n).toString(),reserved:held.toString(),observedAt:new Date().toISOString()};
 }

 async decodeInvoice(encoded:string):Promise<InvoiceDetails>{
  return decodeFiberInvoice(this.rpc,encoded,this.network,this.asset);
 }

 async payAuthorized(input:AuthorizedPayment):Promise<PaymentResult>{
  let invoice:InvoiceDetails,channel:Channel,router:any[];
  try {
   invoice=await this.decodeInvoice(input.invoice);
   const fee=settlementUnits(input.maxFee),amount=settlementUnits(input.amount),authorizationExpiry=new Date(input.expiresAt).getTime();
   if(!Number.isFinite(authorizationExpiry)||!input.reference||input.reference.length>128||invoice.paymentHash!==normalizeHash(input.paymentHash)||normalizeKey(invoice.destination)!==normalizeKey(input.destination)||normalizeKey(invoice.destination)!==normalizeKey(this.providerKey)||invoice.asset!==input.asset||BigInt(invoice.amount)!==amount||authorizationExpiry<=Date.now()||new Date(invoice.expiresAt).getTime()>authorizationExpiry)throw new Error('Invoice violates authorization');
   const forwardingFee=this.relay?settlementUnits(this.relay.feeUnits):0n;
   if(this.asset&&fee!==forwardingFee)throw Error('UDT payment fee does not match the pinned route');
   channel=await this.readyChannel();
   // The invoice gives a minimum, not a safe exact arrival delta. Allow a
   // minute for route construction, network transit and receiver validation.
   const finalDelta=invoice.finalTlcExpiryDeltaMs?BigInt(invoice.finalTlcExpiryDeltaMs)+60_000n:null;
   const hops=this.relay?[{pubkey:this.relay.key,channel_outpoint:channel.channel_outpoint},{pubkey:this.providerKey,channel_outpoint:this.relay.downstreamOutpoint}]
    :[{pubkey:this.providerKey,channel_outpoint:channel.channel_outpoint}];
   const route=await this.rpc('build_router',[{amount:hex(amount),hops_info:hops,udt_type_script:this.asset?.script??null,final_tlc_expiry_delta:finalDelta?hex(finalDelta):null}]);
   router=route?.router_hops;
   if(!Array.isArray(router)||router.length!==hops.length||router.some((hop,index)=>
    normalizeKey(String(hop.target||''))!==normalizeKey(hops[index].pubkey)||
    String(hop.channel_outpoint).toLowerCase()!==hops[index].channel_outpoint.toLowerCase()))
    throw Error('Fiber route violates the authorized provider or channel');
   if(this.relay){
    if(BigInt(router[1].amount_received)!==amount)throw Error('Fiber route changes provider principal');
    const upstreamAmount=amount+forwardingFee;
    if(upstreamAmount>maxSettlementUnits||upstreamAmount>BigInt(channel.local_balance))throw Error('Relay channel capacity exceeded');
    const upstreamExpiry=BigInt(router[1].incoming_tlc_expiry)+BigInt(this.relay.expiryDeltaMs);
    router=[{...router[0],amount_received:hex(upstreamAmount),incoming_tlc_expiry:hex(upstreamExpiry)},router[1]];
   }
   const routedAmount=BigInt(router[0].amount_received);
   if(routedAmount<amount||routedAmount-amount>fee)throw Error('Fiber route exceeds the authorized fee');
  } catch {
   // No payment RPC was called. The payment engine may safely release its reservation.
   return {state:'failed',evidence:{notDispatched:true}};
  }

  try {
   const r=await this.rpc('send_payment_with_router',[{invoice:input.invoice,router,keysend:false,dry_run:false}]);
   if(normalizeHash(String(r?.payment_hash||''))!==invoice.paymentHash)return {state:'ambiguous',evidence:{paymentHash:invoice.paymentHash,channelOutpoint:channel.channel_outpoint}};
   return {state:'pending',evidence:{paymentHash:invoice.paymentHash,channelOutpoint:channel.channel_outpoint}};
  } catch {
   // Dispatch may have reached Fiber even when its acknowledgement was lost.
   return {state:'ambiguous',evidence:{paymentHash:invoice.paymentHash,channelOutpoint:channel.channel_outpoint}};
  }
 }

 async reconcile(reference:string,paymentHash:string):Promise<PaymentResult>{
  if(!reference||!/^0x[0-9a-f]{64}$/i.test(paymentHash))throw new Error('Invalid payment reference');
  try {
   const r=await this.rpc('get_payment',[{payment_hash:paymentHash}]);
   if(normalizeHash(String(r?.payment_hash||''))!==normalizeHash(paymentHash))return {state:'ambiguous'};
   const channels=await this.channels();
   if(channels.some(c=>(c.pending_tlcs||[]).some(t=>isUnresolvedFiberTlc(t)&&normalizeHash(String(t.payment_hash||''))===normalizeHash(paymentHash))))return {state:'pending',evidence:{paymentHash}};
   const result=this.result(r);
   const expectedFee=this.relay?.feeUnits??'0';
   return this.asset&&result.state==='settled'&&(result.fee!==expectedFee||(this.relay&&r.fee==null))
    ?{state:'ambiguous',evidence:{paymentHash,feeRequiresReconciliation:true}}:result;
  } catch {return {state:'ambiguous'};}
 }

 private result(r:any):PaymentResult {
  const state=String(r?.status||'').toLowerCase();
  if(state==='success'||state==='succeeded')return {state:'settled',fee:BigInt(r.fee||'0x0').toString(),evidence:{paymentHash:r.payment_hash}};
  if(state==='failed'||state==='cancelled')return {state:'failed',evidence:{paymentHash:r.payment_hash}};
  return {state:'pending',evidence:{paymentHash:r?.payment_hash}};
 }
}

/**
 * Reward payments use a different, exact member target from provider checkout.
 * Dispatch is pinned to one configured treasury-to-LSP channel and the invoice
 * member key is the final required hop. The caller must bind that invoice to a
 * verified member account and approved reward before invoking this adapter.
 */
export class NativeFiberRewardTreasury implements TreasuryAdapter {
 constructor(
  private rpc:Rpc,
  private channelId:string,
  private routePeerKey:string,
  private reserved:()=>Promise<string>,
  private network:'Fibt'|'Fibd',
 ){}

 private async channels():Promise<Channel[]>{
  const result=await this.rpc('list_channels',[{only_pending:false}]);
  if(!Array.isArray(result?.channels))throw new Error('Fiber channel state unavailable');
  return result.channels as Channel[];
 }

 private async routeChannel():Promise<Channel>{
  const channel=(await this.channels()).find(item=>item.channel_id===this.channelId);
  if(!channel||channel.state?.state_name!=='ChannelReady'||!channel.enabled)throw new Error('Member payout channel is not ready');
  if(normalizeKey(String(channel.pubkey||''))!==normalizeKey(this.routePeerKey))throw new Error('Member payout channel peer is invalid');
  if(!/^0x[0-9a-f]{64}00000000$/i.test(channel.channel_outpoint))throw new Error('Member payout channel outpoint is invalid');
  if((channel.pending_tlcs||[]).some(isUnresolvedFiberTlc))throw new Error('Member payout route has an unresolved TLC');
  return channel;
 }

 async capacity(){
  const channel=await this.routeChannel();
  const balance=BigInt(channel.local_balance),held=decimal(await this.reserved());
  return {available:(balance>held?balance-held:0n).toString(),reserved:held.toString(),observedAt:new Date().toISOString()};
 }

 async decodeInvoice(encoded:string):Promise<InvoiceDetails>{return decodeFiberInvoice(this.rpc,encoded,this.network);}

 async payAuthorized(input:AuthorizedPayment):Promise<PaymentResult>{
  let invoice:InvoiceDetails,channel:Channel,router:any[];
  try{
   invoice=await this.decodeInvoice(input.invoice);
   const fee=decimal(input.maxFee),amount=decimal(input.amount),expiresAt=Date.parse(input.expiresAt);
   if(!input.reference||input.reference.length>128||invoice.paymentHash!==normalizeHash(input.paymentHash)||
     normalizeKey(invoice.destination)!==normalizeKey(input.destination)||invoice.asset!==input.asset||
     BigInt(invoice.amount)!==amount||!Number.isFinite(expiresAt)||expiresAt<=Date.now()||
     new Date(invoice.expiresAt).getTime()>expiresAt)throw new Error('Invoice violates reward authorization');
   channel=await this.routeChannel();
   const hopsInfo:Array<{pubkey:string;channel_outpoint?:string}>=[{pubkey:this.routePeerKey,channel_outpoint:channel.channel_outpoint}];
   if(normalizeKey(this.routePeerKey)!==normalizeKey(invoice.destination))hopsInfo.push({pubkey:invoice.destination});
   const route=await this.rpc('build_router',[{amount:hex(amount),hops_info:hopsInfo,udt_type_script:null,final_tlc_expiry_delta:null}]);
   router=route?.router_hops;
   if(!Array.isArray(router)||router.length<1||normalizeKey(String(router[0].target||''))!==normalizeKey(this.routePeerKey)||
      String(router[0].channel_outpoint).toLowerCase()!==channel.channel_outpoint.toLowerCase()||
      normalizeKey(String(router[router.length-1].target||''))!==normalizeKey(invoice.destination))
     throw new Error('Fiber did not build the authorized member route');
   for(let index=0;index<router.length;index++){
    if(!/^(02|03)[0-9a-f]{64}$/i.test(normalizeKey(String(router[index].target||''))))throw new Error('Fiber route contains an invalid peer');
    const hopAmount=BigInt(router[index].amount_received);
    const next=router[index+1];
    if(next&&hopAmount<BigInt(next.amount_received))throw new Error('Fiber route amounts are not monotonic');
    if(!next&&hopAmount!==amount)throw new Error('Fiber route does not deliver the exact approved reward');
   }
   const routed=BigInt(router[0].amount_received);
   if(routed<amount||routed-amount>fee)throw new Error('Fiber route exceeds the authorized reward fee');
  }catch{
   return {state:'failed',evidence:{notDispatched:true}};
  }
  try{
   const result=await this.rpc('send_payment_with_router',[{invoice:input.invoice,router,keysend:false,dry_run:false}]);
   if(normalizeHash(String(result?.payment_hash||''))!==invoice.paymentHash)return {state:'ambiguous',evidence:{paymentHash:invoice.paymentHash,channelOutpoint:channel.channel_outpoint}};
   return {state:'pending',evidence:{paymentHash:invoice.paymentHash,channelOutpoint:channel.channel_outpoint}};
  }catch{
   return {state:'ambiguous',evidence:{paymentHash:invoice.paymentHash,channelOutpoint:channel.channel_outpoint}};
  }
 }

 async reconcile(reference:string,paymentHash:string):Promise<PaymentResult>{
  if(!reference||!/^0x[0-9a-f]{64}$/i.test(paymentHash))throw new Error('Invalid payment reference');
  try{
   const result=await this.rpc('get_payment',[{payment_hash:paymentHash}]);
   if(normalizeHash(String(result?.payment_hash||''))!==normalizeHash(paymentHash))return {state:'ambiguous'};
   const channels=await this.channels();
   if(channels.some(channel=>(channel.pending_tlcs||[]).some(tlc=>isUnresolvedFiberTlc(tlc)&&normalizeHash(String(tlc.payment_hash||''))===normalizeHash(paymentHash))))
    return {state:'pending',evidence:{paymentHash}};
   const status=String(result?.status||'').toLowerCase();
   if(status==='success'||status==='succeeded')return {state:'settled',fee:BigInt(result.fee||'0x0').toString(),evidence:{paymentHash:result.payment_hash}};
   if(status==='failed'||status==='cancelled')return {state:'failed',evidence:{paymentHash:result.payment_hash}};
   return {state:'pending',evidence:{paymentHash:result?.payment_hash}};
  }catch{return {state:'ambiguous'};}
 }
}
