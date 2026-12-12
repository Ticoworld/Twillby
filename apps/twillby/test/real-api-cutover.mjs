// Isolated warehouse-cutover review stack: real Twillby API and UI, product-verified review offer, simulated payment network.
// Loopback only, disposable databases (twillby_cutover_review_*), no shared state. Settlement here is SIMULATED; native Fiber
// evidence for the same contract is recorded in docs/architecture/PRODUCT_VERIFIED_REVIEW.md.
// Setup:  node test/real-api-cutover.mjs   (prints runtime info path; start the Relay with test/relay-cutover.mjs)
import {randomBytes,randomUUID,scryptSync} from 'node:crypto';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import express from 'express';
import {commerceFixture} from './commerce-fixture.mjs';

if(process.env.PGDATABASE!=='twillby_cutover_review_test'||process.env.PGHOST!=='127.0.0.1'||process.env.TWILLBY_TEST_DATABASE!=='1')throw Error('Disposable cutover database required');
process.env.TWILLBY_HANDOFF_SIGNING_KEY??=randomBytes(32).toString('base64url');
const appPort=Number(process.env.CUTOVER_APP_PORT??18969),providerPort=Number(process.env.CUTOVER_PROVIDER_PORT??19990);
const relayOrigin=process.env.CUTOVER_RELAY_ORIGIN??'https://localhost:19035';
const rate=process.env.CUTOVER_RATE??'100000';
const f=await commerceFixture('review','isolated-devnet',{providerPort,capacity:'1000000000',rate,reviewSeconds:300,authority:'product_verifier'});
const origin='http://127.0.0.1:'+appPort,transport='http://127.0.0.1:'+providerPort,endpoint=transport+'/'+f.profile;
const dir=mkdtempSync(join(tmpdir(),'twillby-cutover-'));
const write=(name,content)=>{const file=join(dir,name);writeFileSync(file,content,{mode:0o600});return file;};
const credential=write('transport',randomBytes(32).toString('base64url'));
const password='Cutover-Review-Local-014';
for(const id of [f.organizer,f.host]){
 const salt=randomBytes(16);
 await f.pool.query("INSERT INTO auth_accounts(id,account_id,provider_id,user_id,password) VALUES($1,$2,'credential',$3,$4)",
  [randomUUID(),id,id,salt.toString('hex')+':'+scryptSync(password,salt,64).toString('hex')]);
}
await f.pool.query("UPDATE users SET display_name='Maya Okafor' WHERE id=$1",[f.host]);
await f.pool.query("UPDATE users SET display_name='Ridge Outfitters' WHERE id=$1",[f.organizer]);
await f.pool.query("UPDATE communities SET name='Ridge Outfitters' WHERE id=$1",[f.community]);
await f.pool.query("UPDATE programmes SET name='Warehouse cutover help' WHERE id=$1",[f.programme]);
const offer=randomUUID();
await f.pool.query(`INSERT INTO commerce_offers(id,programme_id,profile_id,host_id,host_account_id,kind,title,brief,rate_shannons,unit_seconds,
 max_units,review_seconds,outcome_authority,requirements,state)
 VALUES($1,$2,$3,$4,$5,'review','Warehouse cutover repair review',
 'Diagnose the incident trace and send the corrected inventory consumer configuration. Paid once Relay verifies the repair.',$6,5,1,300,'product_verifier',
 '["Name the cause of each failing check","Give the exact JSON configuration to apply"]','published')`,[offer,f.programme,f.profile,f.host,f.account,rate]);
f.offer=offer;
const simulator=express();simulator.use(express.json());
process.env.TW_SIM_KEY=(await import('node:fs')).readFileSync(credential,'utf8');
simulator.use((req,res,next)=>req.get('authorization')==='Bearer '+process.env.TW_SIM_KEY?next():res.sendStatus(403));
simulator.post('/capacity',async(_req,res)=>{const capacity=await f.treasury.capacity();await f.pool.query('UPDATE physical_treasury_accounts SET observed_at=clock_timestamp() WHERE id=$1',[f.physical]);res.json(capacity);});
simulator.post('/invoice',async(req,res)=>res.json(await f.treasury.decodeInvoice(req.body.invoice)));
simulator.post('/payment',async(req,res)=>res.json(await f.treasury.payAuthorized(req.body)));
simulator.post('/payment-status',async(req,res)=>res.json(await f.treasury.reconcile(req.body.reference,req.body.paymentHash)));
const router=express.Router();simulator.use('/'+f.profile,router);
router.get('/profile',async(_req,res)=>res.json({network:'isolated-devnet',destination:f.destination,publicMediaReady:false}));
router.post('/agreements',async(req,res)=>res.json(await f.service.agreement(req.body)));
router.post('/units',async(req,res)=>res.json(await f.service.prepare(req.body)));
router.get('/units/:id',async(req,res)=>res.json(await f.service.inspect(req.params.id)));
router.post('/units/:id/delivery',async(req,res)=>res.json(await f.service.deliver(req.params.id,req.body.host,req.body.delivery)));
router.post('/units/:id/decision',async(req,res)=>res.json(await f.service.decide(req.params.id,req.body.decision,req.body.authority,req.body.externalPreimage)));
router.post('/agreements/:id/stop',async(req,res)=>{await f.service.stop(req.params.id);res.json({ok:true});});
router.post('/agreements/:id/notes',async(req,res)=>res.json(await f.service.notes(req.params.id,req.body.host,req.body.notes)));
await new Promise((resolve,reject)=>simulator.listen(providerPort,'127.0.0.1',resolve).once('error',reject));
Object.assign(process.env,{TWILLBY_PRODUCT_VERIFIER_KEY_FILE:write('verifier-key',f.verifierKey.toString('base64')),
 PORT:String(appPort),TWILLBY_ORIGIN:origin,BETTER_AUTH_URL:origin,BETTER_AUTH_SECRET:randomBytes(32).toString('base64url'),
 TWILLBY_ENABLE_TESTNET_PAYMENTS:'explicit-devnet-only',TWILLBY_ENABLE_COMMERCIAL_SERVICES:'explicit-devnet-only',
 TWILLBY_FIBER_RPC:transport+'/unused-native',TWILLBY_FIBER_TOKEN_FILE:credential,TWILLBY_TREASURY_CHANNEL:'0x'+'0'.repeat(64),
 TWILLBY_TREASURY_REF:(await f.pool.query('SELECT t.adapter_reference FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE p.id=$1',[f.programme])).rows[0].adapter_reference,
 TWILLBY_TREASURY_OWNER_ID:f.organizer,TWILLBY_PROVIDER_URL:endpoint,TWILLBY_PROVIDER_PUBKEY:f.destination,
 TWILLBY_PROVIDER_KEY_FILE:credential,TWILLBY_MAX_FEE_SHANNONS:'5',TWILLBY_TREASURY_GATEWAY_URL:transport,
 TWILLBY_GATEWAY_OBSERVER_TOKEN_FILE:credential,TWILLBY_GATEWAY_PAYER_TOKEN_FILE:credential,TWILLBY_TEST_DISABLE_AUTH_RATE_LIMIT:'1',
 TWILLBY_COMMERCIAL_PROVIDERS_FILE:write('providers.json',JSON.stringify([{endpoint,destination:f.destination,credentialFile:credential}])),
});
await import('../build/server.js');
const {defineMilestone}=await import('../build/activation-outcomes.js');
const {createSponsorIntegration}=await import('../build/customer-activation.js');
await defineMilestone(f.pool,f.organizer,f.programme,'Relay verifies the repaired warehouse inventory consumer');
const integration=await createSponsorIntegration(f.pool,f.organizer,f.programme,{name:'Relay',spendingLimit:String(BigInt(rate)*3n),
 offers:[{offerId:f.offer,spendingLimit:String(BigInt(rate)*3n)}],returnUrl:relayOrigin+'/resume'});
const info={origin,relayOrigin,password,sponsorEmail:f.organizer+'@test.invalid',providerEmail:f.host+'@test.invalid',programme:f.programme,community:f.community,offer:f.offer,secret:integration.secret,rate};
writeFileSync(join(dir,'runtime.json'),JSON.stringify(info),{mode:0o600});
console.log('RUNTIME '+join(dir,'runtime.json'));
console.log('Cutover API ready on '+origin);
