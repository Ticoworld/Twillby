import {createHash,randomBytes,randomUUID,scryptSync} from 'node:crypto';
import {writeFileSync,mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import express from 'express';
import {commerceFixture} from './commerce-fixture.mjs';
import {LiveSessionMedia} from '../build/live-session-media.js';
import {RoomServiceClient} from 'livekit-server-sdk';
import {AuthorizedTreasury} from '../build/authorized-treasury.js';
const additional=process.env.TWILLBY_ASSET_REVIEW_CONFIG
 ?JSON.parse(readFileSync(process.env.TWILLBY_ASSET_REVIEW_CONFIG,'utf8')):undefined;
const demo=process.env.TWILLBY_LOCAL_PRODUCT_FIXTURE==='1';
const frontend=demo&&process.env.TWILLBY_FRONTEND_REVIEW==='1';
const portable=demo&&process.env.TWILLBY_PORTABLE_REVIEW==='1';
const database=portable?'twillby_submission_review_test':frontend?'twillby_frontend_review_test':demo?'twillby_product_review_test':'twillby_activation_test';
if(process.env.PGDATABASE!==database||process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!==(portable?'55446':'55440')||process.env.TWILLBY_TEST_DATABASE!=='1')throw Error('Disposable local database required');
if(additional&&!frontend)throw Error('Asset review must use the isolated frontend database');
const appPort=portable?18966:frontend?18963:demo?18962:18961;
const providerPort=portable?19987:frontend?19995:demo?19997:19998,dedicatedPort=portable?19986:frontend?19994:19996;
const mode=demo?'explicit-pudge-only':'explicit-devnet-only';
const network=demo?'pudge-testnet':'isolated-devnet';
const options=demo?{capacity:'2000000000000',rate:'500000000',reviewSeconds:300}:{};
const savedDir=process.env.TWILLBY_RESUME_PRODUCT_REVIEW;
if(savedDir&&!demo)throw Error('Product review recovery requires the disposable review database');
const existing=savedDir?JSON.parse(readFileSync(process.env.REAL_API_INFO,'utf8')):undefined;
const ckbMedia=frontend&&Boolean(additional);
const f=await commerceFixture('resource',network,{...options,providerPort,existing,
 ...(ckbMedia?{mediaFactory:pool=>new LiveSessionMedia(pool,'ws://127.0.0.1:17880','devkey','secret')}:{})});
const ckbRooms=ckbMedia?new RoomServiceClient('http://127.0.0.1:17880','devkey','secret'):undefined;
const origin='http://127.0.0.1:'+appPort,transport='http://127.0.0.1:'+providerPort;
const endpoint=transport+'/'+f.profile;
const dir=savedDir??mkdtempSync(join(tmpdir(),'twillby-wo008-'));
const credential=existing?join(dir,'transport'):write('transport',randomBytes(32).toString('base64url'));
function write(name,content){const file=join(dir,name);writeFileSync(file,content,{mode:0o600});return file;}
const sponsorEmail=f.organizer+'@test.invalid', providerEmail=f.host+'@test.invalid';
const password='Workshop-Qualification-008';
const customer=randomUUID();
const offers=existing?.offers??{resource:f.offer};
if(!existing){
for(const id of [f.organizer,f.host]){
 const salt=randomBytes(16);
 const hash=salt.toString('hex')+':'+scryptSync(password,salt,64).toString('hex');
 await f.pool.query("INSERT INTO auth_accounts(id,account_id,provider_id,user_id,password) VALUES($1,$2,'credential',$3,$4)",[randomUUID(),id,id,hash]);
}
await f.pool.query('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3)',[customer,'Test Customer',customer+'@test.invalid']);
{const salt=randomBytes(16);await f.pool.query("INSERT INTO auth_accounts(id,account_id,provider_id,user_id,password) VALUES($1,$2,'credential',$3,$4)",[randomUUID(),customer,customer,salt.toString('hex')+':'+scryptSync(password,salt,64).toString('hex')]);}
for(const [kind,title] of [['session','Integration help'],['review','Configuration review']]){
 const id=randomUUID();offers[kind]=id;
 await f.pool.query(`INSERT INTO commerce_offers(id,programme_id,profile_id,host_id,host_account_id,kind,title,brief,
   rate_shannons,unit_seconds,max_units,review_seconds,outcome_authority,requirements,state)
   VALUES($1,$2,$3,$4,$5,$6,$7,'Investigate and document a technical issue.',$8,5,1,$9,'requester','[]','published')`,
   [id,f.programme,f.profile,f.host,f.account,kind,title,demo?'1500000000':'100',options.reviewSeconds??90]);
}
}
const savedRoute=existing?JSON.parse(readFileSync(join(dir,'routes.json'),'utf8')).find(route=>route.id==='local-dedicated'):undefined;
if(existing&&!savedRoute)throw Error('Saved dedicated treasury unavailable');
if(existing&&(await f.pool.query(`SELECT EXISTS(SELECT 1 FROM commerce_units WHERE state NOT IN ('settled','failed')) AS pending`)).rows[0].pending)
 throw Error('Existing simulated invoices require reconciliation before recovery');
const dedicatedId=savedRoute?.physicalId??randomUUID();
const dedicatedIdentity={...f.identity,publicKey:savedRoute?.publicKey??'03'+randomBytes(32).toString('hex')};
const enrollmentCode=existing?.enrollmentCode??randomBytes(20).toString('hex');
const dedicatedEmail=demo?'sponsor-'+f.organizer.slice(0,8)+'@twillby.test':undefined;
if(demo){
 if(!existing){
 await f.pool.query(`INSERT INTO physical_treasury_accounts(id,network_genesis,node_public_key,asset,observed_available,observed_at,enabled)
  VALUES($1,$2,$3,'CKB',500000000000,now(),true)`,[dedicatedId,dedicatedIdentity.genesis,dedicatedIdentity.publicKey]);
 }
 await f.registry.query("INSERT INTO treasury_ledger_admissions VALUES($1,$2,'CKB',$3,$4,'active')",
  [dedicatedIdentity.genesis,dedicatedIdentity.publicKey,f.local.ledgerId,f.local.databaseFingerprint]);
}
const dedicated=new AuthorizedTreasury(f.adapter,f.pool,f.registry,dedicatedIdentity,dedicatedId);
const payer=req=>req.socket.localPort===dedicatedPort?dedicated:f.treasury;
const simulator=express();
simulator.use(express.json());
simulator.use((req,res,next)=>req.get('authorization')==='Bearer '+process.env.TW_SIM_KEY?next():res.sendStatus(403));
process.env.TW_SIM_KEY=(await import('node:fs')).readFileSync(credential,'utf8');
simulator.post('/capacity',async(req,res)=>{
 const capacity=await payer(req).capacity();
 const separate=payer(req)===dedicated;
 const physicalId=separate?dedicatedId:f.physical;
 const identity=separate?dedicatedIdentity:f.identity;
 const updated=await f.pool.query(`UPDATE physical_treasury_accounts SET observed_at=clock_timestamp() WHERE id=$1
  RETURNING observed_available::text`,[physicalId]);
 if(!demo)return res.json(capacity);
 const totals=(await f.pool.query(`SELECT COALESCE(sum(p.spent::numeric),0)::text AS spent,
  COALESCE(sum(p.reserved::numeric+p.task_reserved::numeric),0)::text AS reserved
  FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE t.physical_account_id=$1`,[physicalId])).rows[0];
 const available=BigInt(updated.rows[0].observed_available)-BigInt(totals.spent)-BigInt(totals.reserved);
 res.json({...capacity,physicalId,identity,available:String(available>0n?available:0n),reserved:totals.reserved});
});
simulator.post('/invoice',async(req,res)=>res.json(await f.treasury.decodeInvoice(req.body.invoice)));
simulator.post('/payment',async(req,res)=>res.json(await payer(req).payAuthorized(req.body)));
simulator.post('/payment-status',async(req,res)=>res.json(await payer(req).reconcile(req.body.reference,req.body.paymentHash)));
const router=express.Router();
simulator.use('/'+f.profile,router);
router.get('/profile',async(_req,res)=>res.json({network,destination:f.destination,publicMediaReady:await ckbRooms?.listRooms().then(()=>true,()=>false)??false}));
router.post('/agreements',async(req,res)=>{
 const row=await f.service.agreement(req.body);
 if(!ckbMedia&&req.body.kind==='session')await f.providerDb.query('UPDATE provider_commerce_agreements SET active_milliseconds=5000 WHERE id=$1',[req.body.id]);
 res.json(row);
});
router.post('/units',async(req,res)=>res.json(await f.service.prepare(req.body)));
router.get('/units/:id',async(req,res)=>res.json(await f.service.inspect(req.params.id)));
router.post('/units/:id/delivery',async(req,res)=>res.json(await f.service.deliver(req.params.id,req.body.host,req.body.delivery)));
router.post('/units/:id/decision',async(req,res)=>res.json(await f.service.decide(req.params.id,req.body.decision,req.body.authority)));
router.post('/agreements/:id/usage',async(req,res)=>res.json(ckbMedia?await f.service.usage(req.params.id):{...f.proof(),activeMilliseconds:5000}));
if(ckbMedia)router.post('/agreements/:id/token',async(req,res)=>res.json(await f.media.token(req.params.id,req.body.identity,req.body.displayName)));
router.post('/agreements/:id/stop',async(req,res)=>{await f.service.stop(req.params.id);res.json({ok:true});});
router.post('/agreements/:id/notes',async(req,res)=>res.json(await f.service.notes(req.params.id,req.body.host,req.body.notes)));
const listen=port=>new Promise((resolve,reject)=>simulator.listen(port,'127.0.0.1',resolve).once('error',reject));
await listen(providerPort);
if(demo){
 await listen(dedicatedPort);
 const route=(id,physicalId,identity,gateway,ownerEmail,custody)=>({id,physicalId,...identity,gateway,ownerEmail,custody,
  observerFile:credential,payerFile:credential,enrollmentHash:createHash('sha256').update(enrollmentCode).digest('hex')});
 const direct=route('local-dedicated',dedicatedId,dedicatedIdentity,'http://127.0.0.1:'+dedicatedPort,dedicatedEmail,
  'Simulated dedicated sponsor funds. This address is for display only.');
 // Deliberately invalid checksum. This fixture must never accept a real deposit.
 direct.pudgeDepositAddress='ckt1'+'q'.repeat(70);
 if(savedRoute?.ownerUserId)direct.ownerUserId=savedRoute.ownerUserId;
 Object.assign(process.env,{TWILLBY_TESTNET_GRANT_ROUTE:'local-shared',TWILLBY_TESTNET_GRANT_PROVIDER:f.destination,
  TWILLBY_ENROLLED_TREASURIES_FILE:write('routes.json',JSON.stringify([
   route('local-shared',f.physical,f.identity,transport,'shared@twillby.test','Simulated shared test funds'),direct,...(additional?[additional.route]:[])
  ]))});
}
Object.assign(process.env,{
 PORT:String(appPort),TWILLBY_ORIGIN:origin,BETTER_AUTH_URL:origin,BETTER_AUTH_SECRET:randomBytes(32).toString('base64url'),
 TWILLBY_ENABLE_TESTNET_PAYMENTS:mode,TWILLBY_ENABLE_COMMERCIAL_SERVICES:mode,
 TWILLBY_FIBER_RPC:transport+'/unused-native',TWILLBY_FIBER_TOKEN_FILE:credential,
 TWILLBY_TREASURY_CHANNEL:'0x'+'0'.repeat(64),TWILLBY_TREASURY_REF:f.treasuryId??(await f.pool.query('SELECT adapter_reference FROM treasury_accounts WHERE id=$1',[f.treasuryAccount??(await f.pool.query('SELECT treasury_id FROM programmes WHERE id=$1',[f.programme])).rows[0].treasury_id])).rows[0].adapter_reference,
 TWILLBY_TREASURY_OWNER_ID:f.organizer,TWILLBY_PROVIDER_URL:endpoint,TWILLBY_PROVIDER_PUBKEY:f.destination,
 TWILLBY_PROVIDER_KEY_FILE:credential,TWILLBY_MAX_FEE_SHANNONS:'5',TWILLBY_TREASURY_GATEWAY_URL:transport,
 TWILLBY_GATEWAY_OBSERVER_TOKEN_FILE:credential,TWILLBY_GATEWAY_PAYER_TOKEN_FILE:credential,
 TWILLBY_COMMERCIAL_PROVIDERS_FILE:write('providers.json',JSON.stringify([{endpoint,destination:f.destination,credentialFile:credential},...(additional?[{endpoint:additional.endpoint,destination:additional.destination,credentialFile:additional.cred}]:[])])),
});
await import('../build/server.js');
const info={origin,password,sponsorEmail,providerEmail,customerEmail:customer+'@test.invalid',community:f.community,programme:f.programme,offers,
 ...(demo&&{dedicatedEmail,enrollmentCode,profileId:f.profile,hostAccountId:f.account,resourceId:f.resource})};
if(!existing)writeFileSync(process.env.REAL_API_INFO,JSON.stringify(info));
console.log('Local API ready on '+origin);
