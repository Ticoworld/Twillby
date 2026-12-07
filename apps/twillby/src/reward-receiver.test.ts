import {test} from 'node:test';import assert from 'node:assert/strict';import {receiverConfirmedRewards,type ReceiverRoute} from './reward-receiver.js';import type {Pool} from 'pg';import type {TreasuryAdapter} from './treasury.js';
const destination='02'+'ab'.repeat(32),hash='0x'+'cd'.repeat(32);
function fixture(){let node={pubkey:destination,chain_hash:'expected-genesis'},invoice:any={status:'Paid',invoice:{currency:'Fibt',amount:'0x64',data:{payment_hash:hash,attrs:[{payee_public_key:destination}]}}};let tlcs:any[]=[];let sends=0;
 const base:TreasuryAdapter={capacity:async()=>({available:'100',reserved:'0',observedAt:new Date().toISOString()}),decodeInvoice:async()=>{throw Error('unused');},payAuthorized:async()=>{sends++;return {state:'pending'};},reconcile:async()=>({state:'settled',fee:'3',evidence:{paymentHash:hash}})};
 const pool={query:async()=>({rows:[{destination,amount_shannons:'100',payment_hash:hash}]})} as unknown as Pool;
 const route:ReceiverRoute={destination,genesis:'expected-genesis',currency:'Fibt',rpc:async method=>method==='node_info'?node:method==='get_invoice'?invoice:{channels:[{pending_tlcs:tlcs}]}};
 return {adapter:receiverConfirmedRewards(pool,base,[route]),base,pool,route,node,invoice,setTLCs:(value:any[])=>{tlcs=value;},sends:()=>sends};
}
test('reward completion requires independently Paid exact recipient invoice and retains sender fee',async()=>{const f=fixture();const result=await f.adapter.reconcile('reward-reference',hash);assert.equal(result.state,'settled');assert.equal(result.fee,'3');assert.equal((result.evidence as any).receiver.status,'Paid');assert.equal(f.sends(),0);});
test('unavailable, wrong-network, substituted and unpaid receivers retain reward liability',async()=>{
 const missing=fixture();assert.equal((await receiverConfirmedRewards(missing.pool,missing.base,[]).reconcile('reference',hash)).state,'ambiguous');
 for(const alter of [(f:ReturnType<typeof fixture>)=>{f.node.chain_hash='other';},(f:ReturnType<typeof fixture>)=>{f.node.pubkey='03'+'ab'.repeat(32);},(f:ReturnType<typeof fixture>)=>{f.invoice.status='Received';},(f:ReturnType<typeof fixture>)=>{f.invoice.invoice.amount='0x65';},(f:ReturnType<typeof fixture>)=>{f.invoice.invoice.currency='Fibd';},(f:ReturnType<typeof fixture>)=>{f.invoice.invoice.data.payment_hash='0x'+'ef'.repeat(32);},(f:ReturnType<typeof fixture>)=>{f.setTLCs([{payment_hash:hash,status:'unknown'}]);}]){const f=fixture();alter(f);assert.equal((await f.adapter.reconcile('reference',hash)).state,'ambiguous');assert.equal(f.sends(),0);}
});

test('sender failure cannot release a reward while receiver is Paid, held or unobservable',async()=>{
 const f=fixture();f.base.reconcile=async()=>({state:'failed',evidence:{paymentHash:hash}});
 assert.equal((await f.adapter.reconcile('reference',hash)).state,'ambiguous');
 f.invoice.status='Received';assert.equal((await f.adapter.reconcile('reference',hash)).state,'ambiguous');
 f.invoice.status='Cancelled';assert.equal((await f.adapter.reconcile('reference',hash)).state,'failed');assert.equal(f.sends(),0);
});

test('browser reward confirmation binds member, destination, amount and terminal receipt without dispatch',async()=>{
 const f=fixture(),member='505f4678-4949-4283-9e11-90d030920252';
 const pool={query:async()=>({rows:[{destination,amount_shannons:'100',payment_hash:hash,member_id:member}]})} as unknown as Pool;
 let calls=0;const received={confirmed:true,destination,paymentHash:hash,status:'Paid',amount:'100',currency:'Fibt',genesis:'0x'+'12'.repeat(32),observedAt:new Date().toISOString()};
 const adapter=receiverConfirmedRewards(pool,f.base,[],async(m,d,h,a,s)=>{calls++;assert.deepEqual([m,d,h,a,s],[member,destination,hash,'100','settled']);return received;});
 assert.equal((await adapter.reconcile('reference',hash)).state,'settled');assert.equal(calls,1);assert.equal(f.sends(),0);
 for(const change of [{destination:'03'+'ab'.repeat(32)},{amount:'101'},{status:'Received'},{observedAt:new Date(Date.now()-30000).toISOString()},{confirmed:false}]){
  const result=await receiverConfirmedRewards(pool,f.base,[],async()=>({...received,...change})).reconcile('reference',hash);assert.equal(result.state,'ambiguous');
 }
 f.base.reconcile=async()=>({state:'failed'});assert.equal((await receiverConfirmedRewards(pool,f.base,[],async()=>received).reconcile('reference',hash)).state,'ambiguous');
 assert.equal((await receiverConfirmedRewards(pool,f.base,[],async()=>({...received,status:'Cancelled'})).reconcile('reference',hash)).state,'failed');
});
