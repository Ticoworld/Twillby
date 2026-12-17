// Read-only B3 audit: no invoice creation, financial dispatch or preimage release.
import pg from 'pg';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {isUnresolvedFiberTlc} from '../build/fiber-tlc-state.js';
assert.equal(process.env.PGDATABASE,'twillby_pudge_test');
assert.equal(process.env.PGUSER,'twillby_pudge_app');
assert.equal(process.env.PGHOST,'127.0.0.1');
assert.equal(process.env.PGPORT,'55433');
const pool=new pg.Pool(),provider=new pg.Pool({database:'twillby_pudge_provider_test',user:'twillby_pudge_provider',password:process.env.TWILLBY_AUDIT_PROVIDER_PASSWORD});
const read=path=>JSON.parse(readFileSync(path)),publicJourney=read('../../.runtime/transactions/TW-WO-005B-public-ingress-r1.json'),cloud=read('../../.runtime/transactions/TW-WO-005B-cloud-media-r1.json'),prior=read('../../.runtime/transactions/TW-WO-005B-pudge-journey-r1.json'),nativeRoot='//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo005b-pudge/';
const nodes=Object.fromEntries(read(nativeRoot+'readiness-r1.json').nodes.map(n=>[n.name,n]));
const strip=v=>Array.isArray(v)?v.map(strip):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([k])=>!/preimage|password|secret|token|credential|cookie/i.test(k)).map(([k,x])=>[k,strip(x)])):v;
async function rpc(name,method,params=[]){const res=await fetch('http://127.0.0.1:'+nodes[name].rpc,{method:'POST',headers:{authorization:'Bearer '+readFileSync(nativeRoot+'secrets/observer.biscuit','utf8').trim(),'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(20000)});const b=await res.json();assert.equal(b.error,undefined);return b.result;}
try{
 assert.equal(publicJourney.security.completed,true);assert.equal(publicJourney.purchase.completed,true);
 const results=[],mediaEvents=[];
 for(const [label,item] of [['publicResource',publicJourney.purchase],['cloudCap',cloud.cloudCap],['cloudStop',cloud.cloudStop]]){
  assert.equal(item.completed,true);
  const agreement=(await pool.query('SELECT id,member_id,funding,state,cap_shannons,spent_shannons,reserved_shannons,stop_reason FROM commerce_agreements WHERE id=$1',[item.id])).rows[0];
  assert.equal(agreement.funding,'sponsored');assert.equal(agreement.state,'finished');assert.equal(agreement.reserved_shannons,'0');assert.ok(BigInt(agreement.spent_shannons)<=BigInt(agreement.cap_shannons));
  const units=(await pool.query('SELECT id,sequence,state,payment_hash,amount_shannons,actual_fee_shannons,usage_evidence,delivery,created_at,finalized_at FROM commerce_units WHERE agreement_id=$1 ORDER BY sequence',[item.id])).rows;
  assert.equal(units.length,label==='cloudCap'?3:1);
  const payments=[];
  for(const unit of units){
   const sender=await rpc('treasury','get_payment',[{payment_hash:unit.payment_hash}]),receiver=await rpc('provider','get_invoice',[{payment_hash:unit.payment_hash}]);
   assert.equal(unit.state,'settled');assert.equal(sender.status,'Success');assert.equal(receiver.status,'Paid');assert.equal(receiver.invoice.currency,'Fibt');assert.equal(receiver.invoice.data.payment_hash,unit.payment_hash);assert.equal(BigInt(receiver.invoice.amount).toString(),unit.amount_shannons);assert.equal(BigInt(sender.fee).toString(),unit.actual_fee_shannons);assert.equal(receiver.invoice.data.attrs.find(a=>a.payee_public_key).payee_public_key.replace(/^0x/,''),nodes.provider.info.pubkey);
   const claims=(await pool.query('SELECT source_id,payment_hash,destination,amount,max_fee,state,physical_account_id,settled_fee FROM treasury_dispatch_claims WHERE source_id=$1',[unit.id])).rows;assert.equal(claims.length,1);assert.equal(claims[0].state,'settled');assert.equal(claims[0].payment_hash,unit.payment_hash);assert.equal(claims[0].destination,nodes.provider.info.pubkey);
   if(label!=='publicResource'){assert.equal(unit.usage_evidence.evidence.source,'LiveKit RoomService.listParticipants');assert.ok(unit.delivery.markdown.includes('reproducible'));}else assert.equal(unit.delivery.resourceId,prior.resource.id);
   payments.push({unit,claim:claims[0],senderStatus:sender.status,receiverStatus:receiver.status,feeShannons:BigInt(sender.fee).toString(),nativeLatencyMilliseconds:Number(BigInt(sender.last_updated_at)-BigInt(sender.created_at))});
  }
  assert.equal(BigInt(item.afterBudget.spent)-BigInt(item.beforeBudget.spent),BigInt(agreement.spent_shannons));
  if(label!=='publicResource'){
   assert.equal(item.mediaTokenAfterStopStatus,409);assert.equal(item.roomsAfter.length,0);assert.equal(item.cloud.participants.length,2);
   for(const audio of Object.values(item.remoteAudio))assert.ok(audio.some(a=>a.tracks.some(t=>t.readyState==='live'&&!t.muted)));
   const events=(await provider.query('SELECT id,event_type,room_name,event_at,digest FROM provider_media_events WHERE room_name=$1 ORDER BY event_at',['twillby-'+item.id])).rows;
   for(const expected of ['room_started','participant_joined','track_published','room_finished'])assert.ok(events.some(e=>e.event_type===expected),'Missing verified Cloud webhook: '+expected);
   mediaEvents.push({agreementId:item.id,events});
   const sums=s=>Object.fromEntries(s.nodes.map(n=>[n.name,n.channels.reduce((a,c)=>a+BigInt(c.local),0n)])),before=sums(item.before),after=sums(item.after);assert.equal(after.treasury-before.treasury,-BigInt(agreement.spent_shannons));assert.equal(after.provider-before.provider,BigInt(agreement.spent_shannons));assert.equal(after.member,before.member);
  }else assert.equal((await pool.query('SELECT count(*)::int AS count FROM member_payment_accounts WHERE member_id=$1',[agreement.member_id])).rows[0].count,0);
  results.push({label,sourceCommit:item.sourceCommit??cloud.sourceCommit,agreement,payments});
 }
 const finalNodes=[];for(const name of ['treasury','provider','member']){const info=await rpc(name,'node_info');assert.equal(info.chain_hash,prior.genesis);assert.equal(info.pubkey,nodes[name].info.pubkey);const channels=(await rpc(name,'list_channels',[{only_pending:false}])).channels;assert.ok(channels.every(c=>BigInt(c.offered_tlc_balance)===0n&&BigInt(c.received_tlc_balance)===0n&&!(c.pending_tlcs??[]).some(isUnresolvedFiberTlc)));finalNodes.push({name,channels});}
 const programme=(await pool.query('SELECT id,reserved,task_reserved,spent FROM programmes WHERE id=$1',[prior.programme.id])).rows[0];assert.equal(programme.reserved,'0');assert.equal(programme.task_reserved,'0');
 const evidence=strip({network:'pudge-testnet',genesis:prior.genesis,observedAt:new Date().toISOString(),publicJourney,cloud,audit:{results,mediaEvents,finalNodes,programme}});
 writeFileSync('../../docs/evidence/receipts/public-testnet-public-access-r1.json',JSON.stringify(evidence,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({settledPublicPayments:results.reduce((a,r)=>a+r.payments.length,0),verifiedCloudWebhookEvents:mediaEvents.reduce((a,r)=>a+r.events.length,0),programmeSpent:programme.spent,unresolvedTlcs:0}));
}finally{await Promise.all([pool.end(),provider.end()]);}
