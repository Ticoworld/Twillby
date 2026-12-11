import assert from 'node:assert/strict';
import {randomBytes,randomUUID,scryptSync} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import pg from 'pg';
import {biscuitRuntime} from '../build/biscuit-runtime.js';
import {fiberRpc} from '../build/native-treasury.js';
import {udtSettlementAsset} from '../build/settlement-assets.js';
import {ledgerIdentity} from '../build/treasury-admission.js';
import {createIncentiveCycle,merchantIncentive} from '../build/incentive-cycles.js';
import {defineMilestone} from '../build/activation-outcomes.js';

assert.equal(process.env.PGDATABASE,'twillby_frontend_review_test');
assert.equal(process.env.PGHOST,'127.0.0.1');
assert.equal(process.env.PGPORT,'55440');
assert.equal(process.env.TWILLBY_TEST_DATABASE,'1');
const folder=resolve(process.argv[2]);
const fixture=JSON.parse(readFileSync(process.argv[3],'utf8'));
assert.equal(fixture.origin,'http://127.0.0.1:18963');
mkdirSync(folder,{mode:0o700});
const put=(name,value)=>{
 const path=join(folder,name);
 writeFileSync(path,typeof value==='string'?value:JSON.stringify(value),{mode:0o600,flag:'wx'});
 return path;
};
const pool=new pg.Pool();
const registry=new pg.Pool({database:'twillby_asset_review_authority_test'});
const first=async(sql,args)=>(await pool.query(sql,args)).rows[0];
try{
 const payer=fiberRpc('http://127.0.0.1:18571','isolated-loopback');
 const receiver=fiberRpc('http://127.0.0.1:18572','isolated-loopback');
 const [source,target]=await Promise.all([payer('node_info',[]),receiver('node_info',[])]);
 assert.equal(source.chain_hash,'0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606');
 assert.equal(source.chain_hash,target.chain_hash);
 assert.notEqual(source.pubkey,target.pubkey);
 const script=source.udt_cfg_infos.find(entry=>entry.name==='SUSD').script;
 const asset=udtSettlementAsset(source.chain_hash,script);
 const {channels}=await payer('list_channels',[{}]);
 const channel=channels.find(c=>c.pubkey===target.pubkey&&c.state.state_name==='ChannelReady'&&
  c.enabled&&c.funding_udt_type_script&&udtSettlementAsset(source.chain_hash,c.funding_udt_type_script).id===asset.id);
 assert.ok(channel);
 const available=BigInt(channel.local_balance);
 assert.ok(available>=100000000n);
 const actor=async email=>(await first('SELECT id FROM users WHERE email=$1',[email])).id;
 const [organizer,customer]=await Promise.all([fixture.founderEmail,fixture.customerEmail].map(actor));
 const host=randomUUID(),hostEmail=host+'@test.invalid';
 const old=await first(`SELECT p.id AS programme,t.id AS treasury,a.id AS physical FROM programmes p
  JOIN treasury_accounts t ON t.id=p.treasury_id JOIN physical_treasury_accounts a ON a.id=t.physical_account_id
  WHERE p.community_id=$1 AND a.network_genesis=$2 AND a.node_public_key=$3 AND a.asset=$4`,
 [fixture.community,source.chain_hash,source.pubkey,asset.id]);
 const account=randomUUID(),provider=randomUUID(),profile=randomUUID(),physical=old?.physical??randomUUID(),
  treasury=old?.treasury??randomUUID(),programme=old?.programme??randomUUID(),resource=randomUUID(),offer=randomUUID();
 const cred=put('provider-key',randomBytes(32).toString('base64url'));
 const assetFile=put('type-script.json',script);
 const nativeToken=put('native-token','isolated-loopback');
 const runtime=await biscuitRuntime(),pair=new runtime.KeyPair(0),secret=pair.getPrivateKey();
 const issue=code=>{
  const builder=new runtime.BiscuitBuilder();
  builder.addCode(code);
  const parent=builder.build(secret),block=new runtime.BlockBuilder();
  block.addCode('check if audience("twillby-treasury-gateway");');
  const token=parent.appendBlock(block);
  try{return token.toBase64();}finally{token.free();parent.free();}
 };
 const observerFile=put('gateway-observer',issue('read("node"); read("channels"); read("payments"); read("invoices");'));
 const payerFile=put('gateway-payer',issue('write("payments");'));
 const gateway='http://127.0.0.1:19993',endpoint='http://127.0.0.1:19992';
 const key=pair.getPublicKey().toString();
 const local=await ledgerIdentity(pool);
 const identity={genesis:source.chain_hash,publicKey:source.pubkey,assetId:asset.id};
 if(!(await registry.query("SELECT to_regclass('treasury_ledger_admissions') AS relation")).rows[0].relation){
  await registry.query(readFileSync(new URL('../sql/authority_registry_001.sql',import.meta.url),'utf8'));
  await registry.query(readFileSync(new URL('../sql/authority_registry_002.sql',import.meta.url),'utf8'));
 }
 await registry.query("INSERT INTO treasury_ledger_admissions(network_genesis,node_public_key,asset,ledger_id,database_fingerprint,state) VALUES($1,$2,$3,$4,$5,'active') ON CONFLICT DO NOTHING",
  [identity.genesis,identity.publicKey,asset.id,local.ledgerId,local.databaseFingerprint]);
 await pool.query("INSERT INTO settlement_assets VALUES($1,'SUSD','Sapa USD',8,'udt',$2,$3,true) ON CONFLICT DO NOTHING",[asset.id,identity.genesis,asset.script]);
 if(!old)await pool.query('INSERT INTO physical_treasury_accounts(id,network_genesis,node_public_key,asset,observed_available,observed_at,enabled) VALUES($1,$2,$3,$4,$5,now(),true)',
  [physical,identity.genesis,identity.publicKey,asset.id,available.toString()]);
 const enrollment=randomUUID(),routeId='local-pudge-susd';
 if(!old)await pool.query("INSERT INTO treasury_accounts(id,community_id,custody_description,adapter_reference,physical_account_id,settlement_asset_id) VALUES($1,$2,'Bounded Pudge review treasury',$3,$4,$5)",
  [treasury,fixture.community,'enrolled:'+enrollment,physical,asset.id]);
 if(!old)await pool.query("INSERT INTO treasury_enrollments(id,physical_account_id,owner_id,community_id,treasury_id,route_id,custody_description) VALUES($1,$2,$3,$4,$5,$6,'Bounded Pudge review treasury')",
  [enrollment,physical,organizer,fixture.community,treasury,routeId]);
 if(!old)await pool.query("INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation,settlement_asset_id) VALUES($1,$2,$3,'SUSD merchant review','published',100000000,$4)",
  [programme,fixture.community,treasury,asset.id]);
 const previousProfile=await first('SELECT id,provider_id FROM commerce_provider_profiles WHERE endpoint=$1 AND destination=$2',[endpoint,target.pubkey]);
 await pool.query("INSERT INTO users(id,display_name,email) VALUES($1,'SUSD review provider',$2)",[host,hostEmail]);
 const salt=randomBytes(16);
 const password=salt.toString('hex')+':'+scryptSync(fixture.password,salt,64).toString('hex');
 await pool.query("INSERT INTO auth_accounts(id,account_id,provider_id,user_id,password) VALUES($1,$2,'credential',$3,$4)",[randomUUID(),host,host,password]);
 await pool.query("INSERT INTO memberships VALUES($1,$2,'member')",[fixture.community,host]);
 if(!previousProfile)await pool.query("INSERT INTO providers VALUES($1,'Independent SUSD training provider',$2)",[provider,endpoint]);
 if(!previousProfile)await pool.query("INSERT INTO commerce_provider_profiles VALUES($1,$2,$3,$4,'pudge-testnet',true)",[profile,provider,endpoint,target.pubkey]);
 const profileId=previousProfile?.id??profile;
 await pool.query('INSERT INTO commerce_provider_settlement_assets VALUES($1,$2) ON CONFLICT DO NOTHING',[profileId,asset.id]);
 await pool.query("INSERT INTO member_payment_accounts(id,member_id,network,fiber_public_key,state,control_verified_at,verification_evidence) VALUES($1,$2,'pudge-testnet',$3,'provisioning',now(),$4)",
  [account,host,target.pubkey,{source:'Independent isolated Pudge review signer'}]);
 await pool.query(`INSERT INTO commerce_offers(id,programme_id,profile_id,host_id,host_account_id,kind,title,brief,rate_shannons,
  unit_seconds,max_units,review_seconds,outcome_authority,requirements,state,resource_id) VALUES($1,$2,$3,$4,$5,'resource',
  'Independent training guide','A portable guide to preparing a practical exercise.',10000000,5,1,90,'requester','[]','published',$6)`,
  [offer,programme,profileId,host,account,resource]);
 await defineMilestone(pool,organizer,programme,'Complete two training sessions');
 const expiry=new Date(Date.now()+86400000).toISOString();
 const cycle=await createIncentiveCycle(pool,organizer,programme,{confirmationMode:'merchant',activity:'training',label:'Complete a training session',
  threshold:2,maxAwards:5,closesAt:expiry,redeemBy:expiry,integration:{name:'SUSD merchant review',spendingLimit:'10000000',offers:[{offerId:offer}]}});
 const pass=await merchantIncentive(pool,customer,cycle.id,'join');
 const result={assetId:asset.id,programme,cycle:cycle.id,pass:pass.passId,offer,resource,host,hostEmail,profile:profileId,endpoint,cred,assetFile,nativeToken,
  key,channel:channel.channel_id,destination:target.pubkey,route:{...identity,id:routeId,physicalId:physical,gateway,observerFile,payerFile,
  ownerEmail:fixture.founderEmail,custody:'Bounded Pudge review treasury',enrollmentHash:'0'.repeat(64)}};
 put('config.json',result);
 console.log(JSON.stringify({programme,cycle:cycle.id,pass:pass.passId,assetId:asset.id}));
}finally{await Promise.all([pool.end(),registry.end()]);}

