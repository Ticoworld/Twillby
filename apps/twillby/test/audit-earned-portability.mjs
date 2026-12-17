// Read-only audit: never dispatches, regenerates an invoice or changes a ledger.
import pg from 'pg';import assert from 'node:assert/strict';import {readFileSync,writeFileSync} from 'node:fs';import {ownerFundingContext} from '../build/member-wallet-connection.js';
if(process.env.PGDATABASE!=='twillby_economy_test'||process.env.TWILLBY_TEST_DATABASE!=='1')throw Error('Retained test ledger required');
const run=process.argv.includes('--pinned-source-run-r3')?'r3':process.argv.includes('--followup-balanced-evidence')?'r2':'r1';
const r=JSON.parse(readFileSync('../../.runtime/transactions/TW-WO-005B-earned-journey-'+run+'.json','utf8')),old=JSON.parse(readFileSync('../../docs/evidence/receipts/earnings-build-generalized-devnet-r1.json','utf8')),pool=new pg.Pool();
const strip=value=>Array.isArray(value)?value.map(strip):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).filter(([key])=>!/preimage|password|secret|token|credential|cookie/i.test(key)).map(([key,value])=>[key,strip(value)])):value;
try{
 const reward=(await pool.query('SELECT id,member_id,state,amount_shannons FROM member_rewards WHERE id=$1',[r.reward.id])).rows[0];assert.equal(reward.state,'paid');
 const attempt=(await pool.query('SELECT id,reference,destination,state,payment_hash,amount_shannons,fee_shannons,max_fee_shannons,evidence,created_at,updated_at FROM reward_payout_attempts WHERE id=$1',[r.payout.attemptId])).rows[0];assert.equal(attempt.state,'settled');assert.equal(attempt.fee_shannons,'200');assert.equal(attempt.payment_hash,r.rewardHash);assert.equal(attempt.evidence.receiver.status,'Paid');
 const claim=(await pool.query('SELECT physical_account_id,source_id,state,payment_hash,destination,amount,max_fee FROM treasury_dispatch_claims WHERE source_id=$1',[attempt.id])).rows;assert.equal(claim.length,1);assert.equal(claim[0].state,'settled');assert.equal(claim[0].payment_hash,r.rewardHash);
 const programmes=(await pool.query('SELECT id,treasury_id,reserved,task_reserved,spent FROM programmes WHERE id=ANY($1::uuid[])',[old.communities.map(c=>c.programme.id)])).rows;assert.ok(programmes.every(p=>p.reserved==='0'&&p.task_reserved==='0'));assert.equal(new Set(programmes.map(p=>p.treasury_id)).size,2);
 const unit=(await pool.query('SELECT u.*,p.destination FROM commerce_units u JOIN commerce_agreements a ON a.id=u.agreement_id JOIN commerce_offers o ON o.id=a.offer_id JOIN commerce_provider_profiles p ON p.id=o.profile_id WHERE u.id=$1',[r.purchaseUnit.id])).rows[0];assert.equal(unit.state,'settled');assert.equal(unit.amount_shannons,run!=='r1'?'200000':'110000');
 const context=await ownerFundingContext(pool,r.purchase,'http://127.0.0.1:18884','0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19');
 const outcome=await context.client.adapter(r.purchase,context.dispatchToken,context.observationToken,unit,{decodeInvoice:async()=>{throw Error('Read-only audit');}}).reconcile(unit.id,unit.payment_hash);assert.equal(outcome.state,'settled');assert.ok(outcome.evidence.ownerReceipt);assert.equal(outcome.fee,'0');
 const grants=(await pool.query('SELECT signed_grant FROM commerce_owner_grants WHERE agreement_id=$1',[r.purchase])).rows;assert.equal(grants.length,1);
 const nativeDeltas=[];
 if(run!=='r1'){
  const totals=s=>Object.fromEntries(s.nodes.map(n=>[n.port,n.channels.reduce((sum,c)=>sum+BigInt(c.local),0n)]));
  const before=totals(r.beforeRewardNative),earned=totals(r.afterRewardNative),paid=totals(r.afterPurchaseNative);
  for(const [port,rewardDelta,purchaseDelta] of [[18314,-200200n,0n],[18315,200n,200000n],[18420,200000n,-200000n]]){assert.equal(earned[port]-before[port],rewardDelta);assert.equal(paid[port]-earned[port],purchaseDelta);nativeDeltas.push({port,rewardDelta:rewardDelta.toString(),purchaseDelta:purchaseDelta.toString()});}
  // Historical unrelated holds remain preserved. Changed payment channels must finish clear.
  for(const snapshot of [r.afterRewardNative,r.beforePurchaseNative,r.afterPurchaseNative])for(const node of snapshot.nodes)for(const channel of node.channels){
   if(channel.offered!=='0'||channel.received!=='0'){const prior=r.beforeRewardNative.nodes.find(n=>n.port===node.port).channels.find(c=>c.id===channel.id);assert.deepEqual(channel,prior,'Historical held channel must remain unchanged');}
  }
 }
 for(const signed of [grants[0].signed_grant,outcome.evidence.ownerReceipt]){const decoded=JSON.parse(Buffer.from(signed.payload,'base64url').toString());assert.equal(JSON.stringify(decoded),JSON.stringify(strip(decoded)),'Signed public evidence must not contain hidden secrets');}
 const out=strip({observedAt:new Date().toISOString(),journey:r,audit:{nativeDeltas,reward,attempt,claim,programmes,unit,signedOwnerOutcome:outcome,signedGrant:grants[0].signed_grant}});
 writeFileSync('../../docs/evidence/receipts/public-testnet-earned-devnet-'+run+'.json',JSON.stringify(out,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({network:r.network,sourceCommit:r.sourceCommit,verifiedNativeReward:r.rewardHash,verifiedPersonalPayment:unit.payment_hash,feeShannons:attempt.fee_shannons,signedOwnerReceiptVerified:true}));
}finally{await pool.end();}
