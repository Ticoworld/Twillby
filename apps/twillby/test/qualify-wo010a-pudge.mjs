import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import pg from 'pg';
import {fiberRpc,NativeFiberTreasury} from '../build/native-treasury.js';
import {udtSettlementAsset} from '../build/settlement-assets.js';
import {AuthorizedTreasury} from '../build/authorized-treasury.js';
import {refreshPhysicalTreasuryObservation} from '../build/physical-treasury.js';
import {ledgerIdentity} from '../build/treasury-admission.js';
import {CommunityTreasuries} from '../build/community-treasury.js';
import {migrateCommerceProvider} from '../build/commerce-provider-migration.js';
import {CommercialProviderService} from '../build/commercial-provider-service.js';
import {CommercialProviderClient} from '../build/commerce-provider-client.js';
import {PreimageVault} from '../build/preimage-vault.js';
import {enrollCommerceProvider} from '../build/provider-enrollment.js';
import {createAccountChallenge,connectExternalAccount} from '../build/member-account-engine.js';
import {createCommerceOffer,publishCommerceOffer,authorizeCommerce,consentCommerce,commitCommerceUnit,decideReview} from '../build/commerce-engine.js';
import {tickCommerce} from '../build/commerce-worker.js';
import {defineMilestone,activationMetrics} from '../build/activation-outcomes.js';
import {createSponsorIntegration,issueSponsoredSession,recordSponsorMilestone} from '../build/customer-activation.js';
import {exchangeSponsoredCode,getSponsoredAccess} from '../build/sponsored-session-store.js';

assert.equal(process.env.PGDATABASE,'twillby_asset_candidate_test');
assert.equal(process.env.TWILLBY_TEST_DATABASE,'1');
const evidencePath=process.argv[2];
assert.ok(evidencePath);
const evidence={payments:[],stage:'started'};
const preflight=process.argv[3]?JSON.parse(readFileSync(process.argv[3],'utf8')):null;
if(preflight)assert.deepEqual(preflight.payments,[]);
const credentialValue=randomBytes(32).toString('hex');
const save=(flag='w')=>writeFileSync(evidencePath,JSON.stringify(evidence,null,2)+'\n',{flag});
save('wx');
const pool=new pg.Pool();
const providerDb=new pg.Pool({database:'twillby_asset_provider_candidate_test'});
const registry=await pool.connect();
const payer=fiberRpc('http://127.0.0.1:18591','local-qualification');
const receiver=fiberRpc('http://127.0.0.1:18592','local-qualification');
const one=async(sql,args)=>(await pool.query(sql,args)).rows[0];
const channels=async rpc=>(await rpc('list_channels',[{}])).channels;
const later=()=>new Date().toISOString();
const principal='1000000';
let gateway,transportServer;
const serve=async run=>{
 const server=createServer(async(req,res)=>{
  try{
   assert.equal(req.headers.authorization,'Bearer '+credentialValue);
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const output=await run(req.url,chunks.length?JSON.parse(Buffer.concat(chunks)):undefined);
   res.setHeader('content-type','application/json');res.end(JSON.stringify(output));
  }catch(error){console.error(error.message);res.statusCode=503;res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return server;
};
const url=server=>'http://127.0.0.1:'+server.address().port;
const runUntil=async fn=>{
 for(let i=0;i<35;i++){if(await fn())return;await new Promise(resolve=>setTimeout(resolve,1000));}
 throw Error('Original operation still pending');
};
try{
 const [merchant,provider]=await Promise.all([payer('node_info',[]),receiver('node_info',[])]);
 const genesis='0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
 assert.equal(merchant.chain_hash,genesis);assert.equal(provider.chain_hash,genesis);
 assert.equal(merchant.pubkey,'02e692e7f338b1ffdf05776f03b58573ffcf0f04fb3d31758f300133a25b7b7b1c');
 assert.equal(provider.pubkey,'024d55d8049d5533c5b8578b363f65f77494e720f663e9a5c4aa79a422e6587c68');
 const channelId='0xba0b09ac9bc528594dd2c725c79844b168d1d976d77dd2892863e06b9c78cce6';
 const findChannel=async rpc=>(await channels(rpc)).find(c=>c.channel_id===channelId);
 await runUntil(async()=> (await Promise.all([findChannel(payer),findChannel(receiver)])).every(c=>c?.state.state_name==='ChannelReady'));
 const [from,to]=await Promise.all([findChannel(payer),findChannel(receiver)]);
 assert.deepEqual([BigInt(from.local_balance),BigInt(to.local_balance)],[1000000000n,0n],'This fresh-pair journey runs once. Reconcile any prior claims by hash.');
 const asset=udtSettlementAsset(genesis,from.funding_udt_type_script);
 assert.equal(asset.id,udtSettlementAsset(genesis,to.funding_udt_type_script).id);
 assert.equal(from.pubkey,provider.pubkey);assert.equal(to.pubkey,merchant.pubkey);
 const identity={asset:asset.id,genesis,publicKey:merchant.pubkey};
 await migrateCommerceProvider(providerDb);
 const ids=preflight?.ids??Object.fromEntries(['merchant','provider','community','physical'].map(role=>[role,randomUUID()]));
 evidence.ids=ids;evidence.channel=channelId;save();
 for(const role of ['merchant','provider']){
  await pool.query('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING',[ids[role],'WO-010A '+role,ids[role]+'@test.invalid']);
 }
 await pool.query('INSERT INTO communities VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING',[ids.community,'WO-010A pilot',ids.merchant]);
 await pool.query("INSERT INTO memberships VALUES($1,$2,'organizer'),($1,$3,'member') ON CONFLICT DO NOTHING",[ids.community,ids.merchant,ids.provider]);
 const decoder=new NativeFiberTreasury(payer,channelId,provider.pubkey,async()=> '0','Fibt');
 const sign=async(rpc,description,script)=> (await rpc('new_invoice',[{amount:'0x1',currency:'Fibt',description,expiry:'0x258',hash_algorithm:'sha256',allow_mpp:false,...(script?{udt_type_script:script}:{} )}])).invoice_address;
 for(const [role,signer,rpc] of [['merchant',merchant,payer],['provider',provider,receiver]]){
  const existing=await one('SELECT id FROM member_payment_accounts WHERE member_id=$1 AND fiber_public_key=$2 AND control_verified_at IS NOT NULL',[ids[role],signer.pubkey]);
  if(existing){assert.ok(preflight);evidence[role+'Account']=existing;continue;}
  const challenge=await createAccountChallenge(pool,ids[role],'pudge-testnet',signer.pubkey,'http://127.0.0.1:18996');
  evidence[role+'Account']=await connectExternalAccount(pool,decoder,ids[role],challenge.id,await sign(rpc,challenge.description),'pudge-testnet');
 }
 await pool.query("INSERT INTO settlement_assets(id,symbol,name,decimals,kind,network_genesis,type_script,enabled) VALUES($1,'SUSD','Sapa USD',8,'udt',$2,$3,true) ON CONFLICT DO NOTHING",[asset.id,genesis,asset.script]);
 await pool.query('INSERT INTO physical_treasury_accounts(id,network_genesis,node_public_key,asset,observed_available,observed_at,enabled) VALUES($1,$2,$3,$4,$5,now(),true) ON CONFLICT(id) DO NOTHING',[ids.physical,genesis,merchant.pubkey,asset.id,BigInt(from.local_balance).toString()]);
 const ledger=await ledgerIdentity(pool);
 await registry.query('CREATE TEMP TABLE treasury_ledger_admissions(network_genesis text,node_public_key text,asset text,ledger_id uuid,database_fingerprint text,state text)');
 await registry.query("INSERT INTO treasury_ledger_admissions VALUES($1,$2,$3,$4,$5,'active')",[genesis,merchant.pubkey,asset.id,ledger.ledgerId,ledger.databaseFingerprint]);
 const native=new NativeFiberTreasury(payer,channelId,provider.pubkey,async()=> '0','Fibt',asset);
 const treasury=new AuthorizedTreasury(native,pool,registry,identity,ids.physical);
 gateway=await serve(async(path,body)=>{
  assert.equal(path,'/capacity');
  const capacity=await treasury.capacity(body.destination);
  await refreshPhysicalTreasuryObservation(pool,ids.physical,async()=>({availableShannons:BigInt((await findChannel(payer)).local_balance).toString(),observedAt:later()}),identity);
  return {...capacity,identity,physicalId:ids.physical};
 });
 const credential=join(mkdtempSync(join(tmpdir(),'wo010a-')),'credential');
 writeFileSync(credential,credentialValue);
 const route={id:'wo010a-merchant',physicalId:ids.physical,publicKey:merchant.pubkey,genesis,assetId:asset.id,
  gateway:url(gateway),observerFile:credential,payerFile:credential,ownerEmail:'unused@test.invalid',enrollmentHash:'0'.repeat(64),custody:'Independently controlled Pudge test signer',
  claimByVerifiedSigner:true,pudgeDepositAddress:'ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsq06yh65zmtw20pnu3try5l3vzjhlx5r3zch7l5w0'};
 const treasuries=new CommunityTreasuries(pool,[route]);
 assert.equal((await treasuries.availableRoutes(ids.merchant,ids.community))[0].enrollmentCodeRequired,false);
 const enrollment=await treasuries.enroll(ids.merchant,ids.community,route.id);
 const programme=await treasuries.createProgramme(ids.merchant,ids.community,enrollment.treasury_id,'Stock import activation','100000000',asset.id);
 await pool.query("UPDATE programmes SET status='published' WHERE id=$1",[programme.id]);
 const vaultKey=randomBytes(32);
 const service=new CommercialProviderService(providerDb,receiver,new PreimageVault(vaultKey),{ensure:async()=>{},close:async()=>{}},provider.pubkey,'Fibt',asset);
 transportServer=await serve(async(path,body)=>{
  if(path==='/profile')return {destination:provider.pubkey,network:'pudge-testnet',settlementAssetId:asset.id};
  assert.equal(path,'/enrollment-proof');assert.equal(body.settlementAssetId,asset.id);
  return {invoice:await sign(receiver,body.description,asset.script)};
 });
 const profile=await enrollCommerceProvider(pool,ids.provider,{id:'wo010a-provider',endpoint:url(transportServer),destination:provider.pubkey,network:'pudge-testnet',
  client:new CommercialProviderClient(url(transportServer),credentialValue),proof:{asset:asset.id,decoder:native}},evidence.providerAccount.id,'WO-010A provider',decoder);
 const resource=await service.publishResource(ids.provider,'Inventory import checklist','Match item identifiers, confirm the importer finished, and compare recorded stock totals.');
 const offer=async kind=>{
  const item=await createCommerceOffer(pool,ids.provider,{programmeId:programme.id,profileId:profile.id,hostAccountId:evidence.providerAccount.id,kind,
   title:kind==='resource'?resource.title:'Stock import review',brief:'Review the inventory import and verify repeatable results.',resourceId:kind==='resource'?resource.id:undefined,
   rate:principal,unitSeconds:5,maxUnits:1,reviewSeconds:90,authority:'requester',requirements:[]});
  await publishCommerceOffer(pool,ids.merchant,item.id);
  return item;
 };
 const resourceOffer=await offer('resource');
 await pool.query('UPDATE commerce_provider_settlement_assets SET review_enabled=true WHERE profile_id=$1 AND asset_id=$2',[profile.id,asset.id]);
 const reviewOffer=await offer('review');
 await defineMilestone(pool,ids.merchant,programme.id,'Complete a verified stock import');
 const integration=await createSponsorIntegration(pool,ids.merchant,programme.id,{name:'WO-010A stock import',spendingLimit:'3000000',offers:[{offerId:resourceOffer.id},{offerId:reviewOffer.id}]});
 const request={requestKey:randomUUID(),subject:randomUUID(),issue:'Stock import totals do not match'};
 const handoff=await issueSponsoredSession(pool,integration.secret,request,false);
 const scope=await getSponsoredAccess(pool,(await exchangeSponsoredCode(pool,handoff.code)).token);
 evidence.programme=programme.id;evidence.caseId=scope.caseId;evidence.allowance=scope.allowanceId;evidence.profile=profile.id;save();
 const queue={enqueueCommerce:async()=>{}};
 const deps={treasury,provider:()=>({
  prepare:async(a,u,o)=>{
   await service.agreement({id:a.id,assetId:a.settlement_asset_id,kind:o.kind,hostIdentity:o.host_id,memberIdentity:a.member_id,
    rate:a.rate_shannons,unitSeconds:a.unit_seconds,maxUnits:a.max_units,reviewSeconds:o.review_seconds,authority:o.outcome_authority,requirements:o.requirements,resourceId:o.resource_id});
   return service.prepare({id:u.id,agreementId:a.id,sequence:u.sequence,amount:u.amount_shannons,input:u.input});
  },
  inspect:id=>service.inspect(id),stop:id=>service.stop(id),decide:(...args)=>service.decide(...args),
 })};
 for(const item of [resourceOffer,reviewOffer]){
  const agreement=await authorizeCommerce(pool,scope.userId,{offerId:item.id,funding:'sponsored',cap:principal,maxFee:'0',key:randomUUID(),blockerId:scope.blockerId},await treasury.capacity(provider.pubkey),queue);
  evidence.payments.push({agreement:agreement.id,kind:item.kind});save();
  await consentCommerce(pool,scope.userId,agreement.id);
  const unit=await commitCommerceUnit(pool,agreement.id,{id:randomUUID(),observedAt:later(),activeMilliseconds:0,connected:true,evidence:{}},
   item.kind==='review'?{title:'Stock import mapping',body:'Review mapping, checksum and repeat import behavior.'}:{},queue);
  const tick=()=>tickCommerce(pool,agreement.id,deps,queue);
  const readUnit=()=>one('SELECT id,payment_hash,state FROM commerce_units WHERE id=$1',[unit.id]);
  if(item.kind==='review'){
   await runUntil(async()=>{await tick();return (await readUnit()).state==='held';});
   await service.deliver(unit.id,ids.provider,{summary:'Item mapping is correct for the sample inventory.',strengths:'The same dataset can be imported twice for verification.',actions:'Record the totals and check that the second import does not duplicate items.',criteria:[]});
   await tick();
   await decideReview(pool,scope.userId,unit.id,'settle',queue);
  }
  await runUntil(async()=>{await tick();return (await readUnit()).state==='settled';});
  const row=await readUnit();
  const [sender,recipient]=await Promise.all([payer('get_payment',[{payment_hash:row.payment_hash}]),receiver('get_invoice',[{payment_hash:row.payment_hash}])]);
  assert.equal(sender.status,'Success');assert.equal(recipient.status,'Paid');
  Object.assign(evidence.payments.at(-1),{hash:row.payment_hash,sender:sender.status,receiver:recipient.status,feeUnits:BigInt(sender.fee).toString(),latencyMs:Number(BigInt(sender.last_updated_at)-BigInt(sender.created_at))});save();
 }
 await recordSponsorMilestone(pool,integration.secret,{...request,caseId:scope.caseId,eventId:randomUUID(),evidence:'Qualification originating product reported matching duplicate-free inventory totals.'});
 evidence.metrics=await activationMetrics(pool,ids.merchant,programme.id);
 assert.equal(evidence.metrics.verified_milestones,'1');
 assert.equal(evidence.metrics.verified_milestone_spend_shannons,'2000000');
 evidence.allowanceTotals=await one('SELECT spending_limit,spent,reserved FROM customer_allowances WHERE id=$1',[scope.allowanceId]);
 assert.deepEqual(evidence.allowanceTotals,{spending_limit:'3000000',spent:'2000000',reserved:'0'});
 const another=await issueSponsoredSession(pool,integration.secret,{requestKey:randomUUID(),subject:randomUUID(),issue:'A second stock import'},false);
 const next=await getSponsoredAccess(pool,(await exchangeSponsoredCode(pool,another.code)).token);
 assert.notEqual(next.allowanceId,scope.allowanceId);
 evidence.secondCase=next.caseId;
 evidence.channelBalances=await Promise.all([findChannel(payer),findChannel(receiver)]).then(nodes=>nodes.map(node=>BigInt(node.local_balance).toString()));
 evidence.stage='qualified';save();
 console.log(JSON.stringify(evidence));
}finally{
 gateway?.close();transportServer?.close();
 registry.release();await Promise.all([pool.end(),providerDb.end()]);
}
