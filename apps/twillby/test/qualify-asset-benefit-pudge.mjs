// Actual Pudge qualification. Keep the test ledger and its original dispatch claims.
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import pg from 'pg';
import {udtSettlementAsset} from '../build/settlement-assets.js';
import {fiberRpc,NativeFiberTreasury} from '../build/native-treasury.js';
import {AuthorizedTreasury} from '../build/authorized-treasury.js';
import {migrateCommerceProvider} from '../build/commerce-provider-migration.js';
import {refreshPhysicalTreasuryObservation} from '../build/physical-treasury.js';
import {ledgerIdentity} from '../build/treasury-admission.js';
import {CommercialProviderService} from '../build/commercial-provider-service.js';
import {PreimageVault} from '../build/preimage-vault.js';
import {createCommerceOffer,publishCommerceOffer,authorizeCommerce,consentCommerce,commitCommerceUnit} from '../build/commerce-engine.js';
import {operatorOverview} from '../build/operator-overview.js';
import {tickCommerce} from '../build/commerce-worker.js';
import {defineMilestone} from '../build/activation-outcomes.js';
import {createIncentiveCycle,merchantIncentive,listIncentiveCycles} from '../build/incentive-cycles.js';
import {exchangeSponsoredCode,getSponsoredAccess} from '../build/sponsored-session-store.js';

if(process.env.PGDATABASE!=='twillby_asset_candidate_test'||process.env.TWILLBY_TEST_DATABASE!=='1')
 throw Error('An explicit asset qualification database is required');
const pool=new pg.Pool();
const providerDb=new pg.Pool({database:'twillby_asset_provider_candidate_test'});
const registry=await pool.connect();
const payer=fiberRpc('http://127.0.0.1:18571','local-qualification');
const receiver=fiberRpc('http://127.0.0.1:18572','local-qualification');
const one=async (db,sql,args)=>(await db.query(sql,args)).rows[0];
const later=ms=>new Date(Date.now()+ms).toISOString();
try{
 await migrateCommerceProvider(providerDb);
 const [merchant,provider]=await Promise.all([payer('node_info',[]),receiver('node_info',[])]);
 const genesis='0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
 assert.equal(merchant.chain_hash,genesis);assert.equal(provider.chain_hash,genesis);
 assert.notEqual(merchant.pubkey,provider.pubkey);
 const route=merchant.udt_cfg_infos.find(entry=>entry.name==='SUSD');
 const asset=udtSettlementAsset(genesis,route.script);
 const channels=async rpc=>(await rpc('list_channels',[{}])).channels;
 const available=(await channels(payer)).filter(c=>c.pubkey===provider.pubkey&&c.enabled&&
  c.state.state_name==='ChannelReady'&&udtSettlementAsset(genesis,c.funding_udt_type_script).id===asset.id);
 assert.equal(available.length,1);
 const channel=available[0];
 const balances=async()=>Promise.all([payer,receiver].map(async rpc=>
  BigInt((await channels(rpc)).find(c=>c.channel_id===channel.channel_id).local_balance)));
 const initial=await balances();
 const id=Object.fromEntries(['organizer','customer','host','community','physical','treasury','programme','provider','profile','account'].map(key=>[key,randomUUID()]));
 const exec=(sql,args)=>pool.query(sql,args);
 const identity={asset:asset.id,genesis,publicKey:merchant.pubkey};
 const existingPhysical=await one(pool,'SELECT id FROM physical_treasury_accounts WHERE network_genesis=$1 AND node_public_key=$2 AND asset=$3',[genesis,merchant.pubkey,asset.id]);
 if(existingPhysical)id.physical=existingPhysical.id;
 await exec("INSERT INTO settlement_assets(id,symbol,name,decimals,kind,network_genesis,type_script,enabled) VALUES($1,'SUSD','Sapa USD',8,'udt',$2,$3,true) ON CONFLICT DO NOTHING",[asset.id,genesis,asset.script]);
 assert.deepEqual((await one(pool,'SELECT type_script FROM settlement_assets WHERE id=$1',[asset.id])).type_script,asset.script);
 const existingAccount=await one(pool,"SELECT id,member_id FROM member_payment_accounts WHERE network='pudge-testnet' AND fiber_public_key=$1",[provider.pubkey]);
 if(existingAccount){id.account=existingAccount.id;id.host=existingAccount.member_id;}
 for(const role of existingAccount?['organizer','customer']:['organizer','customer','host']){
  await exec('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3)',[id[role],role,id[role]+'@test.invalid']);
 }
 await exec("INSERT INTO communities VALUES($1,'Pudge asset qualification',$2)",[id.community,id.organizer]);
 await exec("INSERT INTO memberships VALUES($1,$2,'organizer'),($1,$3,'member'),($1,$4,'member')",[id.community,id.organizer,id.customer,id.host]);
 if(!existingPhysical)await exec('INSERT INTO physical_treasury_accounts(id,network_genesis,node_public_key,asset,observed_available,observed_at,enabled) VALUES($1,$2,$3,$4,$5,now(),true)',
  [id.physical,genesis,merchant.pubkey,asset.id,initial[0].toString()]);
 await refreshPhysicalTreasuryObservation(pool,id.physical,async()=>({
  availableShannons:(await balances())[0].toString(),observedAt:later(0)
 }),identity);
 await exec("INSERT INTO treasury_accounts(id,community_id,custody_description,adapter_reference,physical_account_id,settlement_asset_id) VALUES($1,$2,'Isolated Pudge test treasury',$3,$4,$5)",
  [id.treasury,id.community,id.treasury,id.physical,asset.id]);
 await exec("INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation,settlement_asset_id) VALUES($1,$2,$3,'Training benefits','published',100000000,$4)",
  [id.programme,id.community,id.treasury,asset.id]);
 await exec("INSERT INTO providers VALUES($1,'Independent Pudge provider','http://127.0.0.1:18572')",[id.provider]);
 await exec("INSERT INTO commerce_provider_profiles(id,provider_id,endpoint,destination,network,enabled) VALUES($1,$2,$3,$4,'pudge-testnet',true)",
  [id.profile,id.provider,'http://127.0.0.1:18572/'+id.profile,provider.pubkey]);
 await exec('INSERT INTO commerce_provider_settlement_assets VALUES($1,$2)',[id.profile,asset.id]);
 if(!existingAccount)await exec("INSERT INTO member_payment_accounts(id,member_id,network,fiber_public_key,state,control_verified_at,verification_evidence) VALUES($1,$2,'pudge-testnet',$3,'provisioning',now(),$4)",
  [id.account,id.host,provider.pubkey,{source:'Dedicated isolated test signer observed directly'}]);

 const ledger=await ledgerIdentity(pool);
 await registry.query('CREATE TEMP TABLE treasury_ledger_admissions(network_genesis text,node_public_key text,asset text,ledger_id uuid,database_fingerprint text,state text)');
 await registry.query("INSERT INTO treasury_ledger_admissions VALUES($1,$2,$3,$4,$5,'active')",
  [genesis,merchant.pubkey,asset.id,ledger.ledgerId,ledger.databaseFingerprint]);

 const media={ensure:async()=>{},participants:async()=>[],close:async()=>{}};
 const service=new CommercialProviderService(providerDb,receiver,new PreimageVault(randomBytes(32)),media,provider.pubkey,'Fibt',asset);
 const resource=await service.publishResource(id.host,'Training checklist','Prepare an exercise, check that practice materials are available, and record follow-up steps.');
 const offer=await createCommerceOffer(pool,id.host,{programmeId:id.programme,profileId:id.profile,hostAccountId:id.account,
  kind:'resource',resourceId:resource.id,title:resource.title,brief:'A training checklist with instructions for follow-up.',rate:'10000000',
  unitSeconds:5,maxUnits:1,reviewSeconds:90,authority:'requester',requirements:[]});
 await publishCommerceOffer(pool,id.organizer,offer.id);
 await defineMilestone(pool,id.organizer,id.programme,'Complete two training activities');
 const cycle=await createIncentiveCycle(pool,id.organizer,id.programme,{confirmationMode:'merchant',activity:'training-activity',
  threshold:2,maxAwards:1,closesAt:later(180000),redeemBy:later(600000),integration:{name:'Training business',
   spendingLimit:'10000000',offers:[{offerId:offer.id}],returnUrl:'https://sponsor.example/benefits'}});
 const pass=await merchantIncentive(pool,id.customer,cycle.id,'join');
 const confirm=reference=>merchantIncentive(pool,id.organizer,cycle.id,'confirm',{reference,passId:pass.passId});
 assert.equal((await confirm('training-receipt-first')).progress,1);
 const results=await Promise.all([confirm('training-receipt-second'),confirm('training-receipt-second')]);
 assert.deepEqual(results.map(result=>result.eventStatus).sort(),['counted','duplicate']);
 const handoff=await merchantIncentive(pool,id.customer,cycle.id,'handoff');
 const exchanged=await exchangeSponsoredCode(pool,handoff.code);
 await assert.rejects(exchangeSponsoredCode(pool,handoff.code),/handoff unavailable/);
 const access=await getSponsoredAccess(pool,exchanged.token);
 const native=rpc=>new NativeFiberTreasury(rpc,channel.channel_id,provider.pubkey,async()=> '0','Fibt',asset);
 let calls=0;
 const loseReply=async(method,params)=>{
  if(method==='get_payment'&&calls>0)return {payment_hash:params[0].payment_hash,status:'Inflight'};
  const result=await payer(method,params);
  if(method==='send_payment_with_router'){calls++;throw Error('Qualification interruption after native acknowledgement');}
  return result;
 };
 const treasury=new AuthorizedTreasury(native(loseReply),pool,registry,identity,id.physical);
 const queue={enqueueCommerce:async()=>{}};
 const request={offerId:offer.id,funding:'sponsored',cap:'10000000',maxFee:'0',key:randomUUID(),blockerId:access.blockerId};
 const capacity=await treasury.capacity(provider.pubkey);
 const [agreement,replay]=await Promise.all([
  authorizeCommerce(pool,access.userId,request,capacity,queue),
  authorizeCommerce(pool,access.userId,request,capacity,queue)]);
 assert.equal(agreement.id,replay.id);
 await consentCommerce(pool,access.userId,agreement.id);
 await commitCommerceUnit(pool,agreement.id,{id:randomUUID(),observedAt:later(0),activeMilliseconds:0,connected:true,evidence:{}},{},queue);
 const independent={
  prepare:async(a,u,o)=>{
   await service.agreement({id:a.id,assetId:a.settlement_asset_id,kind:o.kind,hostIdentity:o.host_id,memberIdentity:a.member_id,
    rate:a.rate_shannons,unitSeconds:a.unit_seconds,maxUnits:a.max_units,reviewSeconds:o.review_seconds,
    authority:o.outcome_authority,requirements:o.requirements,resourceId:o.resource_id});
   return service.prepare({id:u.id,agreementId:a.id,sequence:u.sequence,amount:u.amount_shannons,input:u.input});
  },
  inspect:unit=>service.inspect(unit),stop:agreementId=>service.stop(agreementId),
 };
 console.log(JSON.stringify({cycle:cycle.id,programme:id.programme,agreement:agreement.id,asset:asset.id,stage:'reserved'}));
 await tickCommerce(pool,agreement.id,{treasury,provider:()=>independent},queue);
 const afterLostReply=await one(pool,'SELECT id,payment_hash,state FROM commerce_units WHERE agreement_id=$1',[agreement.id]);
 assert.equal(calls,1);
 assert.equal(afterLostReply.state,'ambiguous');
 const recovered=new AuthorizedTreasury(native(payer),pool,registry,identity,id.physical);
 for(let i=0;i<30;i++){
  if(await tickCommerce(pool,agreement.id,{treasury:recovered,provider:()=>independent},queue)==='finished')break;
  await new Promise(resolve=>setTimeout(resolve,1000));
 }
 const unit=await one(pool,'SELECT * FROM commerce_units WHERE id=$1',[afterLostReply.id]);
 const claim=await one(pool,'SELECT payment_hash,dispatch_claimed_at,state,settled_fee FROM treasury_dispatch_claims WHERE source_id=$1',[unit.id]);
 const allowance=await one(pool,'SELECT spent,reserved FROM customer_allowances WHERE id=$1',[access.allowanceId]);
 const programme=await one(pool,'SELECT spent,reserved FROM programmes WHERE id=$1',[id.programme]);
 const metrics=(await listIncentiveCycles(pool,id.organizer,id.programme)).find(row=>row.id===cycle.id);
 const receipt=await service.inspect(unit.id);
 const [sender,recipient,final]=await Promise.all([payer('get_payment',[{payment_hash:unit.payment_hash}]),
  receiver('get_invoice',[{payment_hash:unit.payment_hash}]),balances()]);
 assert.equal(unit.state,'settled');assert.equal(receipt.assetId,asset.id);
 assert.equal(claim.state,'settled');assert.equal(claim.payment_hash,afterLostReply.payment_hash);
 assert.equal(claim.settled_fee,'0');assert.ok(claim.dispatch_claimed_at);
 assert.deepEqual(allowance,{spent:'10000000',reserved:'0'});assert.deepEqual(programme,allowance);
 assert.equal(metrics.unlocked,1);assert.equal(metrics.redeemed,1);assert.equal(metrics.spent,'10000000');
 const operator=await operatorOverview(registry,null);
 const totals=operator.settlementByAsset.find(row=>row.settlementAssetId===asset.id);
 assert.equal(totals.routingFee,'0');
 assert.ok(BigInt(totals.principal)>=10000000n);
 assert.equal(sender.status,'Success');assert.equal(recipient.status,'Paid');
 assert.deepEqual(final,[initial[0]-10000000n,initial[1]+10000000n]);
 console.log(JSON.stringify({asset:asset.id,channel:channel.channel_id,programme:id.programme,cycle:cycle.id,
  agreement:agreement.id,unit:unit.id,paymentHash:unit.payment_hash,sender:sender.status,receiver:recipient.status,
  before:initial.map(String),after:final.map(String),allowance,programmeLedger:programme,claim}));
}finally{
 registry.release();await Promise.all([pool.end(),providerDb.end()]);
}
