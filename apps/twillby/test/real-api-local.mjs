import {randomBytes,randomUUID,scryptSync} from 'node:crypto';
import {writeFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import express from 'express';
import {readFileSync as read} from 'node:fs';
// The shared fixture pins the simulated provider to port 19999 (used by another local environment). Re-point it to this one.
const fixtureFile=new URL('./.real-api-fixture.mjs',import.meta.url);
writeFileSync(fixtureFile,read(new URL('./commerce-fixture.mjs',import.meta.url),'utf8').replaceAll('19999','19998'));
const {commerceFixture}=await import(fixtureFile.href);
if(process.env.PGDATABASE!=='twillby_activation_test'||process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!=='55440'||process.env.TWILLBY_TEST_DATABASE!=='1')throw Error('Disposable local database required');
const f=await commerceFixture('resource');
const origin='http://127.0.0.1:18961', transport='http://127.0.0.1:19998';
const endpoint=transport+'/'+f.profile;
const dir=mkdtempSync(join(tmpdir(),'twillby-wo008-'));
const credential=write('transport',randomBytes(32).toString('base64url'));
function write(name,content){const file=join(dir,name);writeFileSync(file,content,{mode:0o600});return file;}
const sponsorEmail=f.organizer+'@test.invalid', providerEmail=f.host+'@test.invalid';
const password='Workshop-Qualification-008';
for(const id of [f.organizer,f.host]){
 const salt=randomBytes(16);
 const hash=salt.toString('hex')+':'+scryptSync(password,salt,64).toString('hex');
 await f.pool.query("INSERT INTO auth_accounts(id,account_id,provider_id,user_id,password) VALUES($1,$2,'credential',$3,$4)",[randomUUID(),id,id,hash]);
}
const customer=randomUUID();
await f.pool.query('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3)',[customer,'Test Customer',customer+'@test.invalid']);
{const salt=randomBytes(16);await f.pool.query("INSERT INTO auth_accounts(id,account_id,provider_id,user_id,password) VALUES($1,$2,'credential',$3,$4)",[randomUUID(),customer,customer,salt.toString('hex')+':'+scryptSync(password,salt,64).toString('hex')]);}
const offers={resource:f.offer};
for(const [kind,title] of [['session','Integration help'],['review','Configuration review']]){
 const id=randomUUID();offers[kind]=id;
 await f.pool.query(`INSERT INTO commerce_offers(id,programme_id,profile_id,host_id,host_account_id,kind,title,brief,
   rate_shannons,unit_seconds,max_units,review_seconds,outcome_authority,requirements,state)
   VALUES($1,$2,$3,$4,$5,$6,$7,'Investigate and document a technical issue.',100,5,1,90,'requester','[]','published')`,
   [id,f.programme,f.profile,f.host,f.account,kind,title]);
}
const simulator=express();
simulator.use(express.json());
simulator.use((req,res,next)=>req.get('authorization')==='Bearer '+process.env.TW_SIM_KEY?next():res.sendStatus(403));
process.env.TW_SIM_KEY=(await import('node:fs')).readFileSync(credential,'utf8');
simulator.post('/capacity',async(_req,res)=>{
 const capacity=await f.treasury.capacity();
 await f.pool.query('UPDATE physical_treasury_accounts SET observed_at=clock_timestamp() WHERE id=$1',[f.physical]);
 res.json(capacity);
});
simulator.post('/invoice',async(req,res)=>res.json(await f.treasury.decodeInvoice(req.body.invoice)));
simulator.post('/payment',async(req,res)=>res.json(await f.treasury.payAuthorized(req.body)));
simulator.post('/payment-status',async(req,res)=>res.json(await f.treasury.reconcile(req.body.reference,req.body.paymentHash)));
const router=express.Router();
simulator.use('/'+f.profile,router);
router.get('/profile',(_req,res)=>res.json({network:'isolated-devnet',destination:f.destination,publicMediaReady:false}));
router.post('/agreements',async(req,res)=>{
 const row=await f.service.agreement(req.body);
 if(req.body.kind==='session')await f.providerDb.query('UPDATE provider_commerce_agreements SET active_milliseconds=5000 WHERE id=$1',[req.body.id]);
 res.json(row);
});
router.post('/units',async(req,res)=>res.json(await f.service.prepare(req.body)));
router.get('/units/:id',async(req,res)=>res.json(await f.service.inspect(req.params.id)));
router.post('/units/:id/delivery',async(req,res)=>res.json(await f.service.deliver(req.params.id,req.body.host,req.body.delivery)));
router.post('/units/:id/decision',async(req,res)=>res.json(await f.service.decide(req.params.id,req.body.decision,req.body.authority)));
router.post('/agreements/:id/usage',(_req,res)=>res.json({...f.proof(),activeMilliseconds:5000}));
router.post('/agreements/:id/stop',async(req,res)=>{await f.service.stop(req.params.id);res.json({ok:true});});
router.post('/agreements/:id/notes',async(req,res)=>res.json(await f.service.notes(req.params.id,req.body.host,req.body.notes)));
await new Promise((resolve,reject)=>simulator.listen(19998,'127.0.0.1',resolve).once('error',reject));
Object.assign(process.env,{
 PORT:'18961',TWILLBY_ORIGIN:origin,BETTER_AUTH_URL:origin,BETTER_AUTH_SECRET:randomBytes(32).toString('base64url'),
 TWILLBY_ENABLE_TESTNET_PAYMENTS:'explicit-devnet-only',TWILLBY_ENABLE_COMMERCIAL_SERVICES:'explicit-devnet-only',
 TWILLBY_FIBER_RPC:transport+'/unused-native',TWILLBY_FIBER_TOKEN_FILE:credential,
 TWILLBY_TREASURY_CHANNEL:'0x'+'0'.repeat(64),TWILLBY_TREASURY_REF:f.treasuryId??(await f.pool.query('SELECT adapter_reference FROM treasury_accounts WHERE id=$1',[f.treasuryAccount??(await f.pool.query('SELECT treasury_id FROM programmes WHERE id=$1',[f.programme])).rows[0].treasury_id])).rows[0].adapter_reference,
 TWILLBY_TREASURY_OWNER_ID:f.organizer,TWILLBY_PROVIDER_URL:endpoint,TWILLBY_PROVIDER_PUBKEY:f.destination,
 TWILLBY_PROVIDER_KEY_FILE:credential,TWILLBY_MAX_FEE_SHANNONS:'5',TWILLBY_TREASURY_GATEWAY_URL:transport,
 TWILLBY_GATEWAY_OBSERVER_TOKEN_FILE:credential,TWILLBY_GATEWAY_PAYER_TOKEN_FILE:credential,
 TWILLBY_COMMERCIAL_PROVIDERS_FILE:write('providers.json',JSON.stringify([{endpoint,destination:f.destination,credentialFile:credential}])),
});
await import('../build/server.js');
const info={origin,password,sponsorEmail,providerEmail,customerEmail:customer+'@test.invalid',community:f.community,programme:f.programme,offers};
writeFileSync(process.env.REAL_API_INFO,JSON.stringify(info));
console.log(JSON.stringify(info));
