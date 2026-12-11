import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {AddressInfo} from 'node:net';
import {pudgeRecoveryConnector} from './pudge-recovery-connector.js';
import {testNetwork} from './test-network.js';

test('owner recovery fences other channels and preserves a single shutdown claim after restart',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'pudge-closure-'));
 const destination='02'+'1'.repeat(64), selected='0x'+'2'.repeat(64), unassigned='0x'+'3'.repeat(64);
 const origin='https://twillby.example', bearer='t'.repeat(43);
 const info={chain_hash:testNetwork('explicit-pudge-only').genesis,pubkey:destination,default_funding_lock_script:{args:'pinned'}};
 const ready={state:{state_name:'ChannelReady'},local_balance:'0x10',pending_tlcs:[]};
 let requests=0;
 const config={origin,bearer,destination,directory,channels:[selected],
  observer:async(method:string)=>method==='node_info'?info:{channels:[
   {...ready,channel_id:selected},{...ready,channel_id:unassigned},
  ]},
  operator:async(method:string,params:unknown[])=>{
   if(method==='node_info')return info;
   requests++;
   assert.equal(method,'shutdown_channel');
   assert.deepEqual(params,[{channel_id:selected,close_script:info.default_funding_lock_script,fee_rate:'0x3e8',force:false}]);
   throw Error('Lost reply');
  },
 };
 let server=pudgeRecoveryConnector(config).listen(0,'127.0.0.1');
 await once(server,'listening');
 const call=(path:string,body:unknown,tryOrigin=origin,token=bearer)=>fetch(
  'http://127.0.0.1:'+(server.address() as AddressInfo).port+path,{
   method:'POST',headers:{origin:tryOrigin,authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body),
  });
 const stop=async()=>{server.close();await once(server,'close');};
 try{
  assert.equal((await call('/channels',{},'https://other.example')).status,403);
  assert.equal((await call('/channels',{},origin,'u'.repeat(43))).status,401);
  assert.deepEqual((await (await call('/channels',{})).json()).channels.map((x:{id:string})=>x.id),[selected]);
  assert.equal((await call('/close',{channelId:unassigned,confirm:true})).status,400);
  assert.equal((await call('/close',{channelId:selected})).status,400);
  const outcomes=await Promise.all(Array.from({length:2},()=>call('/close',{channelId:selected,confirm:true})));
  assert.ok(outcomes.every(r=>r.status===202));
  assert.equal(requests,1);
  await stop();
  server=pudgeRecoveryConnector(config).listen(0,'127.0.0.1');
  await once(server,'listening');
  assert.equal((await call('/close',{channelId:selected,confirm:true})).status,202);
  assert.equal(requests,1);
 }finally{await stop();await rm(directory,{force:true,recursive:true});}
});

