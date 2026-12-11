import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ExternalFiberAccountObserver} from './member-account-observer.js';
const key='02'+'12'.repeat(32);
const chain='0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19';
test('external readiness binds the independently observed identity and chain',async()=>{
  for(const info of [{pubkey:key,chain_hash:'wrong'},{pubkey:'03'+'34'.repeat(32),chain_hash:chain}]){
    const observer=new ExternalFiberAccountObserver(async()=>info,'isolated-devnet');
    await assert.rejects(observer.observe(key),/identity or network mismatch/);
  }
});
test('external account observations exclude disabled, unresolved and closed liquidity',async()=>{
  const channel={channel_id:'clean',enabled:true,state:{state_name:'ChannelReady'},local_balance:'0x64',remote_balance:'0xc8',pending_tlcs:[]};
  const observer=new ExternalFiberAccountObserver(async method=>method==='node_info'?{pubkey:key,chain_hash:chain}:{channels:[channel,{...channel,channel_id:'pending',pending_tlcs:[{}]},{...channel,enabled:false},{...channel,state:{state_name:'Closed'}}]},'isolated-devnet');
  const result=await observer.observe(key);
  assert.equal(result.localShannons,'100');assert.equal(result.inboundShannons,'200');assert.deepEqual(result.channelIds,['clean']);
  assert.ok(Date.now()-Date.parse(result.observedAt)<1000);
});

test('cooperative exit requires committed matching funding input and live owned output',async()=>{
 const funding='0x'+'ab'.repeat(32),close='0x'+'cd'.repeat(32);
 const owned={code_hash:'0x'+'11'.repeat(32),hash_type:'type',args:'0x'+'22'.repeat(20)},other={...owned,args:'0x'+'33'.repeat(20)};
 const channelId='0x'+'ef'.repeat(32);
 const channel={channel_id:channelId,channel_outpoint:funding+'00000000',state:{state_name:'Closed'},shutdown_transaction_hash:close,pending_tlcs:[]};
 let live=true,committed=true,correctInput=true;
 let anotherChannelOpen=false;
 const node=async(method:string)=>method==='node_info'?{pubkey:key,chain_hash:chain,default_funding_lock_script:owned}:{channels:[channel,...(anotherChannelOpen?[{...channel,channel_id:funding,state:{state_name:'ChannelReady'}}]:[])]};
 const ckb=async(method:string,params:unknown[])=>{
  if(method==='get_block_hash')return chain;
  if(method==='get_live_cell')return {status:live?'live':'dead',cell:{output:{lock:owned}}};
  if(params[0]===funding)return {transaction:{outputs:[{capacity:'40000000000'}]}};
  return {tx_status:{status:committed?'committed':'pending'},transaction:{inputs:[{previous_output:{tx_hash:correctInput?funding:close,index:'0x0'}}],outputs:[{lock:owned,capacity:'20000000000'},{lock:other,capacity:'19999999000'}],outputs_data:['0x','0x']}};
 };
 const observer=new ExternalFiberAccountObserver(node,'isolated-devnet',ckb);
 assert.equal((await observer.exit(key)).returnedShannons,'20000000000');
 anotherChannelOpen=true;
 assert.equal((await observer.channelExit(key,channelId)).returnedShannons,'20000000000');
 await assert.rejects(observer.channelExit(key,funding),/not independently confirmed/);
 await assert.rejects(observer.exit(key),/All account channels/);
 anotherChannelOpen=false;
 live=false;await assert.rejects(observer.exit(key),/not live/);live=true;
 committed=false;await assert.rejects(observer.exit(key),/not committed/);committed=true;
 correctInput=false;await assert.rejects(observer.exit(key),/funding input mismatch/);
});
