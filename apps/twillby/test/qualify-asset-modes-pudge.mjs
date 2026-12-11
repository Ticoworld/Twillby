// Actual Pudge qualification. Keep the test ledger and its original dispatch claims.
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import pg from 'pg';
import {LiveSessionMedia} from '../build/live-session-media.js';
import {createServer} from 'node:http';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {udtSettlementAsset} from '../build/settlement-assets.js';
import {fiberRpc,NativeFiberTreasury} from '../build/native-treasury.js';
import {AuthorizedTreasury} from '../build/authorized-treasury.js';
import {migrateCommerceProvider} from '../build/commerce-provider-migration.js';
import {refreshPhysicalTreasuryObservation} from '../build/physical-treasury.js';
import {ledgerIdentity} from '../build/treasury-admission.js';
import {CommercialProviderService} from '../build/commercial-provider-service.js';
import {PreimageVault} from '../build/preimage-vault.js';
import {createCommerceOffer,publishCommerceOffer,authorizeCommerce,consentCommerce,commitCommerceUnit,decideReview,stopCommerce} from '../build/commerce-engine.js';
import {tickCommerce} from '../build/commerce-worker.js';

if(process.env.PGDATABASE!=='twillby_asset_modes_test'||process.env.TWILLBY_TEST_DATABASE!=='1')
 throw Error('An explicit asset qualification database is required');
const pool=new pg.Pool();
const providerDb=new pg.Pool({database:'twillby_asset_modes_provider_test'});
const registry=await pool.connect();
let browser, browserServer;
const payer=fiberRpc('http://127.0.0.1:18575','local-qualification');
const receiver=fiberRpc('http://127.0.0.1:18576','local-qualification');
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
 await exec("INSERT INTO providers VALUES($1,'Independent Pudge provider','http://127.0.0.1:18576')",[id.provider]);
 await exec("INSERT INTO commerce_provider_profiles(id,provider_id,endpoint,destination,network,enabled) VALUES($1,$2,$3,$4,'pudge-testnet',true)",
  [id.profile,id.provider,'http://127.0.0.1:18576/'+id.profile,provider.pubkey]);
 await exec('INSERT INTO commerce_provider_settlement_assets VALUES($1,$2)',[id.profile,asset.id]);
 if(!existingAccount)await exec("INSERT INTO member_payment_accounts(id,member_id,network,fiber_public_key,state,control_verified_at,verification_evidence) VALUES($1,$2,'pudge-testnet',$3,'provisioning',now(),$4)",
  [id.account,id.host,provider.pubkey,{source:'Dedicated isolated test signer observed directly'}]);

 const ledger=await ledgerIdentity(pool);
 await registry.query('CREATE TEMP TABLE treasury_ledger_admissions(network_genesis text,node_public_key text,asset text,ledger_id uuid,database_fingerprint text,state text)');
 await registry.query("INSERT INTO treasury_ledger_admissions VALUES($1,$2,$3,$4,$5,'active')",
  [genesis,merchant.pubkey,asset.id,ledger.ledgerId,ledger.databaseFingerprint]);

 const native=new NativeFiberTreasury(payer,channel.channel_id,provider.pubkey,async()=> '0','Fibt',asset);
 const treasury=new AuthorizedTreasury(native,pool,registry,identity,id.physical);
 const vaultKey=randomBytes(32);
 let interruption;
 let peers=[];
 const manualMedia=process.argv.includes('--interactive-livekit');
 const realMedia=manualMedia||process.argv.includes('--livekit');
 const media=realMedia?new LiveSessionMedia(providerDb,'ws://127.0.0.1:17880','devkey','secret'):{ensure:async()=>{},participants:async()=>peers,close:async()=>{}};
 const createProvider=()=>new CommercialProviderService(providerDb,async(method,params)=>{
  if(method==='settle_invoice'&&interruption==='before'){interruption=undefined;throw Error('Process stopped before native settlement');}
  return receiver(method,params);
 },new PreimageVault(vaultKey),media,provider.pubkey,'Fibt',asset);
 let service=createProvider();
 const independent={
  ensure:(a,o)=>service.agreement({id:a.id,assetId:a.settlement_asset_id,kind:o.kind,hostIdentity:o.host_id,memberIdentity:a.member_id,
   rate:a.rate_shannons,unitSeconds:a.unit_seconds,maxUnits:a.max_units,reviewSeconds:o.review_seconds,
   authority:o.outcome_authority,requirements:o.requirements,resourceId:o.resource_id}),
  prepare:async(a,u,o)=>{
   await independent.ensure(a,o);
   return service.prepare({id:u.id,agreementId:a.id,sequence:u.sequence,amount:u.amount_shannons,input:u.input});
  },
  inspect:unit=>service.inspect(unit),stop:agreementId=>service.stop(agreementId),
  decide:(unit,decision,authority)=>service.decide(unit,decision,authority),
  usage:async(a,o)=>{await independent.ensure(a,o);return service.usage(a.id);},
 };
 const queue={enqueueCommerce:async()=>{}};
 const dependencies={treasury,provider:()=>independent};
 const poll=async(check,timeout=30000)=>{
  const end=Date.now()+timeout;
  while(Date.now()<end){const out=await check();if(out)return out;await new Promise(resolve=>setTimeout(resolve,350));}
  throw Error('Native state did not converge');
 };
 const readUnit=agreement=>one(pool,'SELECT * FROM commerce_units WHERE agreement_id=$1 ORDER BY sequence DESC LIMIT 1',[agreement]);
 const programme=()=>one(pool,'SELECT spent,reserved FROM programmes WHERE id=$1',[id.programme]);
 const terms={programmeId:id.programme,profileId:id.profile,hostAccountId:id.account,title:'Independent service',brief:'A useful review with reproducible instructions.',rate:'1000000',
  unitSeconds:5,maxUnits:1,reviewSeconds:90,authority:'requester',requirements:[]};
 const review=await createCommerceOffer(pool,id.host,{...terms,kind:'review'});
 await assert.rejects(publishCommerceOffer(pool,id.organizer,review.id),/asset unavailable/);
 await exec('UPDATE commerce_provider_settlement_assets SET review_enabled=true,session_enabled=true WHERE profile_id=$1 AND asset_id=$2',[id.profile,asset.id]);
 const expiryReview=await createCommerceOffer(pool,id.host,{...terms,kind:'review',reviewSeconds:15});
 const session=await createCommerceOffer(pool,id.host,{...terms,kind:'session'});
 for(const offer of [review,expiryReview,session]){
  await publishCommerceOffer(pool,id.organizer,offer.id);
  await exec("INSERT INTO commerce_sponsorships(id,offer_id,member_id,spending_limit,expires_at) VALUES($1,$2,$3,8000000,now()+interval '10 minutes')",[randomUUID(),offer.id,id.customer]);
 }
 const authorize=async(offer)=>{
  await refreshPhysicalTreasuryObservation(pool,id.physical,async()=>({availableShannons:(await balances())[0].toString(),observedAt:later(0)}),identity);
  const agreement=await authorizeCommerce(pool,id.customer,{offerId:offer.id,funding:'sponsored',cap:'1000000',maxFee:'0',key:randomUUID()},await treasury.capacity(),queue);
  await consentCommerce(pool,id.customer,agreement.id);
  return agreement;
 };
 const proof=()=>({id:randomUUID(),observedAt:later(0),activeMilliseconds:0,connected:true,evidence:{}});
 const reviewOnly=process.argv.includes('--provider-restart-only');
 const reviewCases=reviewOnly?['accept']:manualMedia||process.argv.includes('--metered-only')?[]:['accept','cancel','deadline'];
 for(const mode of reviewCases){
  const agreement=await authorize(mode==='deadline'?expiryReview:review);
  const before=await programme();
  const unit=await commitCommerceUnit(pool,agreement.id,proof(),{title:'Training brief',body:'Review the exercise and record actionable findings.'},queue);
  await poll(async()=>{await tickCommerce(pool,agreement.id,dependencies,queue);return (await readUnit(agreement.id)).state==='held';});
  const held=await readUnit(agreement.id);
  assert.equal((await receiver('get_invoice',[{payment_hash:held.payment_hash}])).status,'Received');
  assert.equal(before.reserved,'1000000');
  if(mode==='accept'){
   await service.deliver(unit.id,id.host,{summary:'The training exercise has a clear intended result and good examples.',
    strengths:'Participants can reproduce the initial setup.',actions:'Record the time spent and repeat the exercise with a fresh dataset.',criteria:[]});
   await tickCommerce(pool,agreement.id,dependencies,queue);
   await decideReview(pool,id.customer,unit.id,'settle',queue);
   if(reviewOnly){
    const settleInChild=async interrupt=>{
     const child=fork(new URL('./asset-mode-provider-settlement-child.mjs',import.meta.url),[],{stdio:['ignore','inherit','inherit','ipc']});
     const exited=once(child,'exit');
     child.send({unitId:held.id,authority:'requester:'+id.customer,asset,destination:provider.pubkey,vaultKey:vaultKey.toString('base64'),interrupt});
     return (await exited)[0];
    };
    assert.equal(await settleInChild(true),23);
    const persisted=await one(providerDb,'SELECT decision,payment_hash FROM provider_commerce_units WHERE id=$1',[held.id]);
    assert.deepEqual(persisted,{decision:'settle',payment_hash:held.payment_hash});
    assert.equal((await receiver('get_invoice',[{payment_hash:held.payment_hash}])).status,'Received');
    assert.equal(await settleInChild(false),0);
   }else{
    interruption='before';
    await assert.rejects(tickCommerce(pool,agreement.id,dependencies,queue),/Process stopped/);
    assert.equal((await receiver('get_invoice',[{payment_hash:held.payment_hash}])).status,'Received');
    service=createProvider();
   }
  }else if(mode==='cancel'){
   await decideReview(pool,id.customer,unit.id,'cancel',queue);
  }else{
   const waitMs=Math.max(0,new Date(held.outcome_deadline).getTime()-Date.now()+100);
   await new Promise(resolve=>setTimeout(resolve,waitMs));
  }
  const final=await poll(async()=>{
   await tickCommerce(pool,agreement.id,dependencies,queue);
   const current=await readUnit(agreement.id);
   return ['settled','failed'].includes(current.state)&&current;
  });
  const expected=mode==='accept'?'settled':'failed';
  assert.equal(final.state,expected);
  assert.equal(final.payment_hash,held.payment_hash);
  const invoice=await receiver('get_invoice',[{payment_hash:held.payment_hash}]);
  const sender=await payer('get_payment',[{payment_hash:held.payment_hash}]);
  const after=await programme();
  assert.equal(after.reserved,'0');
  assert.equal(BigInt(after.spent)-BigInt(before.spent),mode==='accept'?1000000n:0n);
  console.log(JSON.stringify({mode,hash:held.payment_hash,invoice:invoice.status,sender:sender.status,programme:after}));
 }
 if(!reviewOnly){
 const metered=await authorize(session);
 peers=[{identity:id.host,sid:'host-fixture',state:2,tracks:[{muted:false,type:0}]},{identity:id.customer,sid:'customer-fixture',state:2,tracks:[]}];
 if(realMedia){
  const termsForMedia=await one(pool,'SELECT * FROM commerce_agreements WHERE id=$1',[metered.id]);
  const offerForMedia=await one(pool,'SELECT * FROM commerce_offers WHERE id=$1',[session.id]);
  await independent.ensure(termsForMedia,offerForMedia);
  const script=readFileSync(new URL('../node_modules/livekit-client/dist/livekit-client.umd.js',import.meta.url));
  const sessionExpiry=Date.now()+180_000;
  const roles=new Map([[randomBytes(24).toString('hex'),id.host],[randomBytes(24).toString('hex'),id.customer]]);
  browserServer=createServer(async(req,res)=>{
   res.setHeader('Cache-Control','no-store');
   const route=new URL(req.url,'http://127.0.0.1');
   if(manualMedia&&route.pathname.startsWith('/join/')){
    const key=route.pathname.slice('/join/'.length), identity=roles.get(key);
    if(!identity||Date.now()>=sessionExpiry)return res.writeHead(404).end();
    if(req.method==='GET')return res.writeHead(200,{'content-type':'text/html'}).end(
     '<button id="join">Join test room</button><p id="status"></p><script src="/livekit.js"></script><script src="/join.js"></script>');
    if(req.method!=='POST'||req.headers.origin!=='http://127.0.0.1:'+browserServer.address().port)return res.writeHead(403).end();
    roles.delete(key);
    try{
     const grant=await media.token(metered.id,identity);
     return res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(grant));
    }
    catch{return res.writeHead(503).end();}
   }
   if(manualMedia&&route.pathname==='/join.js')return res.writeHead(200,{'content-type':'application/javascript'}).end(
    "document.querySelector('#join').onclick=async()=>{const status=document.querySelector('#status');try{const reply=await fetch(location.pathname,{method:'POST'});if(!reply.ok)throw Error('Join link expired or used');const {url,token}=await reply.json();const room=new LivekitClient.Room();room.on(LivekitClient.RoomEvent.TrackSubscribed,track=>document.body.append(track.attach()));await room.connect(url,token);await room.localParticipant.setMicrophoneEnabled(true);status.textContent='Connected';}catch(e){status.textContent=e.message;}}");
   if(req.url==='/livekit.js')return res.writeHead(200,{'content-type':'application/javascript'}).end(script);
   return res.writeHead(200,{'content-type':'text/html'}).end('<script src="/livekit.js"></script>');
  });
  await new Promise(resolve=>browserServer.listen(0,'127.0.0.1',resolve));
  if(manualMedia){
   const [host,customer]=roles.keys();
   console.log('Bounded LiveKit host http://127.0.0.1:'+browserServer.address().port+'/join/'+host);
   console.log('Bounded LiveKit customer http://127.0.0.1:'+browserServer.address().port+'/join/'+customer);
   try{
    await poll(async()=>{
     await consentCommerce(pool,id.customer,metered.id);
     return (await media.participants('twillby-'+metered.id)).length===2;
    },Math.max(1,sessionExpiry-Date.now()));
   }catch(error){await stopCommerce(pool,id.customer,metered.id,'Paired rehearsal expired');throw error;}
  }else{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,
   args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
  await Promise.all([id.host,id.customer].map(async identity=>{
   const page=await browser.newPage();
   await page.goto('http://127.0.0.1:'+browserServer.address().port);
   const token=await media.token(metered.id,identity);
   await page.evaluate(async ({url,token})=>{
    const room=new LivekitClient.Room();
    await room.connect(url,token);
    await room.localParticipant.setMicrophoneEnabled(true);
    window.reviewRoom=room;
   },token);
  }));
  assert.equal((await media.participants('twillby-'+metered.id)).length,2);
  }
 }
 const paid=await poll(async()=>{
  await consentCommerce(pool,id.customer,metered.id);
  await tickCommerce(pool,metered.id,dependencies,queue);
  const unit=await readUnit(metered.id);
  return unit?.state==='settled'&&unit;
 });
 peers=[];
 await stopCommerce(pool,id.customer,metered.id,'Qualification completed');
 await independent.stop(metered.id);
 const expectedSpend=reviewCases.length?2000000n:1000000n;
 assert.equal((await programme()).spent,expectedSpend.toString());
 assert.equal((await programme()).reserved,'0');
 assert.deepEqual(await balances(),[initial[0]-expectedSpend,initial[1]+expectedSpend]);
 console.log(JSON.stringify({mode:'metered',media:realMedia?'two independent Chromium contexts with LiveKit audio':'simulated participant observations',hash:paid.payment_hash,programme:await programme()}));
 }
}finally{
 await browser?.close();
 if(browserServer)await new Promise(resolve=>browserServer.close(resolve));
 registry.release();await Promise.all([pool.end(),providerDb.end()]);
}