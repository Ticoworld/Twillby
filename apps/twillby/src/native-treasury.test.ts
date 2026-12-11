import {udtSettlementAsset} from './settlement-assets.js';
import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {NativeFiberTreasury,NativeFiberRewardTreasury,FiberRpcError,isMissingFiberPayment} from './native-treasury.js';

test('native payment absence is recognized only from the exact pinned namespace lookup error',()=>{
 const hash='0x'+'12'.repeat(32),message=`InvalidParameter: Payment session not found: PaymentSessionKey { payment_hash: Hash256(${hash}), upstream_tlc_key: None }`;
 assert.equal(isMissingFiberPayment(new FiberRpcError(-32000,message),hash),true);
 for(const error of [new Error(message),new FiberRpcError(-32001,message),new FiberRpcError(-32000,'Unauthorized'),new FiberRpcError(-32000,message.replace('upstream_tlc_key: None','upstream_tlc_key: Some(other)')),new FiberRpcError(-32000,message+' extra')])assert.equal(isMissingFiberPayment(error,hash),false);
 assert.equal(isMissingFiberPayment(new FiberRpcError(-32000,message),'0x'+'34'.repeat(32)),false);
});

const hash='0x'+'ab'.repeat(32),otherHash='0x'+'cd'.repeat(32);
const destination='02'+'12'.repeat(32),channelId='channel',otherChannel='other';
const outpoint='0x'+'34'.repeat(32)+'00000000';
const now=Date.now();
const invoice={currency:'Fibt',amount:'0x64',signature:'signed',data:{timestamp:'0x'+now.toString(16),payment_hash:hash,attrs:[{payee_public_key:destination},{expiry_time:'0xe10'}]}};
const hop={target:destination,channel_outpoint:outpoint,amount_received:'0x64',incoming_tlc_expiry:'0x100'};
const channels=(selectedPending:any[]=[],otherPending:any[]=[{payment_hash:otherHash}])=>({channels:[
 {channel_id:channelId,channel_outpoint:outpoint,pubkey:destination,state:{state_name:'ChannelReady'},enabled:true,pending_tlcs:selectedPending,local_balance:'0x3e8'},
 {channel_id:otherChannel,channel_outpoint:'0x'+'56'.repeat(32)+'00000000',pubkey:'03'+'78'.repeat(32),state:{state_name:'ChannelReady'},enabled:true,pending_tlcs:otherPending,local_balance:'0x3e8'}
]});
const terms={invoice:'invoice',paymentHash:hash,reference:'order',destination,asset:'CKB' as const,amount:'100',maxFee:'2',expiresAt:new Date(now+4_000_000).toISOString()};

test('pinned native invoice expiry attribute is honored with transit safety margin',async()=>{
 let expiry:unknown;
 const adapter=new NativeFiberTreasury(async(method,params)=>{
  if(method==='parse_invoice')return {invoice:{...invoice,data:{...invoice.data,attrs:[...invoice.data.attrs,{final_htlc_minimum_expiry_delta:'0x927c0'}]}}};
  if(method==='list_channels')return channels();
  if(method==='build_router'){expiry=(params[0] as any).final_tlc_expiry_delta;return {router_hops:[hop]};}
  if(method==='send_payment_with_router')return {payment_hash:hash};throw Error('Unexpected expiry fixture call');
 },channelId,destination,async()=> '0','Fibt');
 assert.equal((await adapter.payAuthorized(terms)).state,'pending');assert.equal(expiry,'0xa1220');
});

test('adapter pins dispatch to the approved provider channel and keeps ambiguous sends for reconciliation',async()=>{
 let sends=0,routerChannel='';
 const rpc=async(method:string,params:any[])=>{
  if(method==='parse_invoice')return {invoice};
  if(method==='build_router'){const request=params[0];assert.equal(request.hops_info[0].pubkey,destination);routerChannel=request.hops_info[0].channel_outpoint;return {router_hops:[hop]};}
  if(method==='send_payment')throw Error('unrestricted send must not be used');
  if(method==='send_payment_with_router'){sends++;assert.equal(params[0].router[0].channel_outpoint,outpoint);throw Error('lost response');}
  if(method==='get_payment')return {payment_hash:hash,status:'Success',fee:'0x2'};
  if(method==='list_channels')return channels();
  throw Error(`unexpected RPC ${method}`);
 };
 const a=new NativeFiberTreasury(rpc,channelId,destination,async()=> '100','Fibt');
 assert.equal((await a.capacity()).available,'900');
 assert.equal(routerChannel,'');
 assert.deepEqual(await a.payAuthorized({...terms,amount:'101'}),{state:'failed',evidence:{notDispatched:true}});
 assert.equal(sends,0);
 assert.deepEqual(await a.payAuthorized(terms),{state:'ambiguous',evidence:{paymentHash:hash,channelOutpoint:outpoint}});
 assert.equal(routerChannel,outpoint);
 assert.equal(sends,1);
 assert.deepEqual(await a.reconcile('order',hash),{state:'settled',fee:'2',evidence:{paymentHash:hash}});
});

test('an unrelated channel TLC does not block the clean pinned treasury route',async()=>{
 const a=new NativeFiberTreasury(async()=>channels([], [{payment_hash:otherHash}]),channelId,destination,async()=> '0','Fibt');
 assert.equal((await a.capacity()).available,'1000');
});

test('adapter refuses capacity when the selected treasury channel retains a TLC',async()=>{
 const a=new NativeFiberTreasury(async()=>channels([{payment_hash:otherHash}]),channelId,destination,async()=> '0','Fibt');
 await assert.rejects(a.capacity(),/unresolved TLC/);
});

test('confirmed removals require independent terminal payment status; intermediate and unknown records still block',async()=>{
 let status:any={Outbound:'RemoveAckConfirmed'},payment='Failed';
 const adapter=new NativeFiberTreasury(async(method)=>{
  if(method==='list_channels')return channels([{payment_hash:hash,status}]);
  if(method==='get_payment')return {payment_hash:hash,status:payment,fee:'0x0'};throw Error('Unexpected terminal-state test RPC');
 },channelId,destination,async()=> '0','Fibt');
 assert.equal((await adapter.capacity()).available,'1000');assert.equal((await adapter.reconcile('original',hash)).state,'failed');
 payment='Inflight';assert.equal((await adapter.reconcile('original',hash)).state,'pending');
 for(status of [{Outbound:'RemoveWaitAck'},undefined,{Unknown:'RemoveAckConfirmed'}]){
  await assert.rejects(adapter.capacity(),/unresolved/);payment='Failed';assert.equal((await adapter.reconcile('original',hash)).state,'pending');
 }
});

test('adapter does not reconcile Success while the same hash remains on another channel',async()=>{
 const a=new NativeFiberTreasury(async(method:string)=>method==='get_payment'?{payment_hash:hash,status:'Success',fee:'0x0'}:channels([], [{payment_hash:hash}]),channelId,destination,async()=> '0','Fibt');
 assert.deepEqual(await a.reconcile('order',hash),{state:'pending',evidence:{paymentHash:hash}});
});

test('adapter fails closed before dispatch when Fiber proposes a different route',async()=>{
 let sends=0;
 const a=new NativeFiberTreasury(async(method:string)=>{
  if(method==='parse_invoice')return {invoice};
  if(method==='list_channels')return channels([],[]);
  if(method==='build_router')return {router_hops:[{...hop,channel_outpoint:'0x'+'90'.repeat(32)+'00000000'}]};
  if(method==='send_payment_with_router')sends++;
  throw Error(`unexpected or unsafe RPC ${method}`);
 },channelId,destination,async()=> '0','Fibt');
 assert.deepEqual(await a.payAuthorized(terms),{state:'failed',evidence:{notDispatched:true}});
 assert.equal(sends,0);
});

test('member reward adapter pins the treasury LSP channel and exact member invoice route',async()=>{
 const member='02'+'12'.repeat(32),lsp='03'+'78'.repeat(32),memberHash='0x'+'ef'.repeat(32);
 const channelOutpoint='0x'+'ab'.repeat(32)+'00000000';
 const memberInvoice={currency:'Fibd',amount:'0x64',signature:'signed',data:{timestamp:'0x'+Date.now().toString(16),payment_hash:memberHash,attrs:[{payee_public_key:member},{expiry_time:'0xe10'}]}};
 const pending:Array<{payment_hash:string}>=[];let sends=0,requestedHops:any[]=[];
 const rpc=async(method:string,params:any[])=>{
  if(method==='parse_invoice')return {invoice:memberInvoice};
  if(method==='list_channels')return {channels:[{channel_id:'member-route',channel_outpoint:channelOutpoint,pubkey:lsp,state:{state_name:'ChannelReady'},enabled:true,local_balance:'0x3e8',pending_tlcs:pending}]};
  if(method==='build_router'){
   requestedHops=params[0].hops_info;
   return {router_hops:[
    {target:lsp,channel_outpoint:channelOutpoint,amount_received:'0x66',incoming_tlc_expiry:'0x100'},
    {target:member,channel_outpoint:'0x'+'cd'.repeat(32)+'00000000',amount_received:'0x64',incoming_tlc_expiry:'0x80'},
   ]};
  }
  if(method==='send_payment_with_router'){sends++;throw Error('lost acknowledgement');}
  if(method==='get_payment')return {payment_hash:memberHash,status:'Success',fee:'0x2'};
  throw Error(`unexpected RPC ${method}`);
 };
 const adapter=new NativeFiberRewardTreasury(rpc,'member-route',lsp,async()=> '100','Fibd');
 const authorized={invoice:'member-invoice',paymentHash:memberHash,reference:'reward-reference',destination:member,asset:'CKB' as const,amount:'100',maxFee:'2',expiresAt:new Date(Date.now()+4_000_000).toISOString()};
 assert.equal((await adapter.capacity()).available,'900');
 assert.deepEqual(await adapter.payAuthorized({...authorized,destination:'03'+'44'.repeat(32)}),{state:'failed',evidence:{notDispatched:true}});
 assert.equal(sends,0);
 assert.deepEqual(await adapter.payAuthorized(authorized),{state:'ambiguous',evidence:{paymentHash:memberHash,channelOutpoint:channelOutpoint}});
 assert.deepEqual(requestedHops,[{pubkey:lsp,channel_outpoint:channelOutpoint},{pubkey:member}]);
 assert.equal(sends,1);
 assert.deepEqual(await adapter.reconcile('reward-reference',memberHash),{state:'settled',fee:'2',evidence:{paymentHash:memberHash}});
});

test('member reward adapter rejects excess fees and any route that escapes the pinned first channel',async()=>{
 const member='02'+'12'.repeat(32),lsp='03'+'78'.repeat(32),channelOutpoint='0x'+'ab'.repeat(32)+'00000000';
 const memberInvoice={currency:'Fibd',amount:'0x64',signature:'signed',data:{timestamp:'0x'+Date.now().toString(16),payment_hash:otherHash,attrs:[{payee_public_key:member},{expiry_time:'0xe10'}]}};
 let sends=0,routeChannel='0x'+'ee'.repeat(32)+'00000000';
 const adapter=new NativeFiberRewardTreasury(async(method:string)=>{
  if(method==='parse_invoice')return {invoice:memberInvoice};
  if(method==='list_channels')return {channels:[{channel_id:'member-route',channel_outpoint:channelOutpoint,pubkey:lsp,state:{state_name:'ChannelReady'},enabled:true,local_balance:'0x3e8',pending_tlcs:[]}]};
  if(method==='build_router')return {router_hops:[
   {target:lsp,channel_outpoint:routeChannel,amount_received:'0x66'},
   {target:member,channel_outpoint:'0x'+'cd'.repeat(32)+'00000000',amount_received:'0x64'},
  ]};
  if(method==='send_payment_with_router')sends++;
  throw Error(`unexpected RPC ${method}`);
 },'member-route',lsp,async()=> '0','Fibd');
 const authorized={invoice:'member-invoice',paymentHash:otherHash,reference:'reward-reference',destination:member,asset:'CKB' as const,amount:'100',maxFee:'2',expiresAt:new Date(Date.now()+4_000_000).toISOString()};
 assert.deepEqual(await adapter.payAuthorized(authorized),{state:'failed',evidence:{notDispatched:true}});
 assert.equal(sends,0);
 routeChannel=channelOutpoint;
 assert.deepEqual(await adapter.payAuthorized({...authorized,maxFee:'1'}),{state:'failed',evidence:{notDispatched:true}});
 assert.equal(sends,0);
});

test('UDT treasury binds invoice, routed asset, capacity, and the original payment status', async()=>{
 const asset=udtSettlementAsset('0x'+'dc'.repeat(32),{code_hash:'0x'+'12'.repeat(32),hash_type:'type',args:'0xab'});
 const compatibleInvoice={...invoice,data:{...invoice.data,attrs:[...invoice.data.attrs,{udt_script:asset.encodedScript}]}};
 let parsed=compatibleInvoice;
 let channelScript:typeof asset.script|null=asset.script;
 let sends=0;
 const rpc=async(method:string,params:unknown[])=>{
  if(method==='parse_invoice')return {invoice:parsed};
  if(method==='list_channels'){
   const result=channels();
   return {channels:[{...result.channels[0],funding_udt_type_script:channelScript}]};
  }
  if(method==='build_router'){
   assert.deepEqual((params[0] as {udt_type_script:unknown}).udt_type_script,asset.script);
   return {router_hops:[hop]};
  }
  if(method==='send_payment_with_router'){sends++;throw Error('Acknowledgement lost');}
  if(method==='get_payment')return {payment_hash:hash,status:'Success',fee:'0x0'};
  throw Error('Unexpected RPC');
 };
 const create=()=>new NativeFiberTreasury(rpc,channelId,destination,async()=> '0','Fibt',asset);
 const adapter=create();
 const authorization={...terms,asset:asset.id,maxFee:'0'};
 assert.equal((await adapter.decodeInvoice('invoice')).asset,asset.id);
 assert.equal((await adapter.capacity()).available,'1000');
 channelScript={...asset.script,args:'0xac'};
 await assert.rejects(adapter.capacity(),/settlement asset mismatch/);
 channelScript=asset.script;
 parsed={...compatibleInvoice,data:{...compatibleInvoice.data,attrs:[...compatibleInvoice.data.attrs,{udt_script:asset.encodedScript}]}};
 assert.equal((await adapter.payAuthorized(authorization)).state,'failed');
 parsed=compatibleInvoice;
 assert.equal((await adapter.payAuthorized({...authorization,asset:'CKB'})).state,'failed');
 assert.equal((await adapter.payAuthorized({...authorization,maxFee:'1'})).state,'failed');
 assert.equal(sends,0);
 assert.equal((await adapter.payAuthorized(authorization)).state,'ambiguous');
 assert.equal((await create().reconcile(authorization.reference,hash)).state,'settled');
 assert.equal(sends,1);
});
