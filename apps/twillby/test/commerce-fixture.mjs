// Explicit disposable PostgreSQL fixture. Native Fiber/media outcomes are simulated.
import pg from 'pg';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {migrateCommerceProvider} from '../build/commerce-provider-migration.js';
import {ledgerIdentity} from '../build/treasury-admission.js';
import {AuthorizedTreasury} from '../build/authorized-treasury.js';
import {CommercialProviderService} from '../build/commercial-provider-service.js';
import {PreimageVault} from '../build/preimage-vault.js';

export async function commerceFixture(kind='session',network='isolated-devnet',options={}){
 const databases={twillby_submission_review_test:'twillby_submission_review_provider_test',twillby_asset_modes_test:'twillby_asset_modes_provider_test',twillby_asset_candidate_test:'twillby_asset_provider_candidate_test',twillby_frontend_review_test:'twillby_frontend_review_provider_test',twillby_integration_test:'twillby_integration_provider_test',twillby_activation_test:'twillby_activation_provider_test',twillby_product_review_test:'twillby_product_review_provider_test',twillby_wo009_activation_test:'twillby_wo009_provider_test',twillby_cutover_review_test:'twillby_cutover_review_provider_test'};
 const database=process.env.PGDATABASE;
 if(!Object.hasOwn(databases,database)||process.env.TWILLBY_TEST_DATABASE!=='1')throw Error('Disposable commerce fixture required');
 if(!['isolated-devnet','pudge-testnet'].includes(network))throw Error('Invalid simulated network');
 const currency=network==='pudge-testnet'?'Fibt':'Fibd';
 const {providerPort=19999,capacity='1000',rate='100',reviewSeconds=90,authority='requester',existing,nativeRoute}=options;
 const transport='http://127.0.0.1:'+providerPort;
 const asset=nativeRoute?.asset;
 const assetId=asset?.id??'CKB';
 const genesis=nativeRoute?.genesis;
 const payerKey=nativeRoute?.payerKey;
 const pool=new pg.Pool(),providerDb=new pg.Pool({database:databases[database]}),registry=await pool.connect();
 await migrateCommerceProvider(providerDb,{allowLocalLineEndings:database==='twillby_product_review_test'});
 const names=['organizer','member','host','community','treasury','physical','programme','providerId','profile','account','offer','grant'];
 const f=Object.fromEntries(names.map(name=>[name,randomUUID()]));f.destination=nativeRoute?.destination??'02'+randomBytes(32).toString('hex');f.kind=kind;if(kind==='resource')f.resource=randomUUID();
 try{
 if(existing){
  const saved=(await pool.query(`SELECT p.id AS programme,p.community_id AS community,p.treasury_id AS treasury,
   t.physical_account_id AS physical,c.organizer_id AS organizer,o.id AS offer,o.host_id AS host,
   o.profile_id AS profile,o.host_account_id AS account,o.resource_id AS resource,pr.destination
   FROM programmes p JOIN communities c ON c.id=p.community_id JOIN treasury_accounts t ON t.id=p.treasury_id
   JOIN commerce_offers o ON o.programme_id=p.id JOIN commerce_provider_profiles pr ON pr.id=o.profile_id
   WHERE p.id=$1 AND o.id=$2 AND o.kind='resource'`,[existing.programme,existing.offers.resource])).rows[0];
  if(!saved||saved.account!==existing.hostAccountId||saved.profile!==existing.profileId)throw Error('Saved local fixture unavailable');
  Object.assign(f,saved);
 }else{
 await pool.query('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3),($4,$5,$6),($7,$8,$9)',[f.organizer,'Commerce organizer',f.organizer+'@test.invalid',f.member,'Commerce learner',f.member+'@test.invalid',f.host,'Commerce provider',f.host+'@test.invalid']);
 await pool.query('INSERT INTO communities VALUES($1,$2,$3)',[f.community,'Commerce fixture',f.organizer]);
 await pool.query("INSERT INTO memberships VALUES($1,$2,'organizer'),($1,$3,'member'),($1,$4,'member')",[f.community,f.organizer,f.member,f.host]);
 if(asset)await pool.query("INSERT INTO settlement_assets(id,symbol,name,decimals,kind,network_genesis,type_script) VALUES($1,'SUSD','Sapa USD',8,'udt',$2,$3) ON CONFLICT DO NOTHING",[assetId,genesis,asset.script]);
 await pool.query("INSERT INTO physical_treasury_accounts(id,network_genesis,node_public_key,asset,observed_available,observed_at,enabled) VALUES($1,$2,$3,$5,$4,now(),true)",[f.physical,genesis??'fixture-'+f.physical,payerKey??'03'+randomBytes(32).toString('hex'),capacity,assetId]);
 await pool.query("INSERT INTO treasury_accounts(id,community_id,custody_description,adapter_reference,physical_account_id,settlement_asset_id) VALUES($1,$2,'Disposable fixture',$3,$4,$5)",[f.treasury,f.community,f.treasury,f.physical,assetId]);
 await pool.query("INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation,settlement_asset_id) VALUES($1,$2,$3,'Commercial programme','published',$4,$5)",[f.programme,f.community,f.treasury,capacity,assetId]);
 await pool.query("INSERT INTO providers VALUES($1,'Independent fixture provider',$2)",[f.providerId,transport]);
 await pool.query("INSERT INTO commerce_provider_profiles(id,provider_id,endpoint,destination,network,enabled) VALUES($1,$2,$3,$4,$5,true)",[f.profile,f.providerId,transport+'/'+f.profile,f.destination,network]);
 await pool.query(`INSERT INTO member_payment_accounts(id,member_id,network,fiber_public_key,state,control_verified_at,verification_evidence) VALUES($1,$2,$4,$3,'provisioning',now(),'{"source":"explicit test fixture, not control qualification"}')`,[f.account,f.host,f.destination,network]);
 if(kind==='resource')await providerDb.query('INSERT INTO provider_digital_resources(id,host_identity,title,markdown,digest) VALUES($1,$2,$3,$4,$5)',[f.resource,f.host,'Debugging checklist','A useful debugging checklist: record inputs, isolate dependencies, reproduce failures, and verify a focused fix.',createHash('sha256').update('resource-fixture').digest('hex')]);
 await pool.query(`INSERT INTO commerce_offers(id,programme_id,profile_id,host_id,host_account_id,kind,title,brief,rate_shannons,unit_seconds,max_units,review_seconds,outcome_authority,requirements,state,resource_id) VALUES($1,$2,$3,$4,$5,$6,'Practical working session','Reproduce a problem and document its verification and next steps.',$9,5,$7,$10,$11,'["Actionable steps","Verification plan"]','published',$8)`,[f.offer,f.programme,f.profile,f.host,f.account,kind,kind!=='session'?1:3,f.resource??null,rate,reviewSeconds,authority]);
 if(asset)await pool.query('INSERT INTO commerce_provider_settlement_assets(profile_id,asset_id,review_enabled) VALUES($1,$2,true)',[f.profile,assetId]);
 await pool.query("INSERT INTO commerce_sponsorships(id,offer_id,member_id,spending_limit,expires_at) VALUES($1,$2,$3,$4,now()+interval '1 day')",[f.grant,f.offer,f.member,capacity]);
 }
 const identity=(await pool.query('SELECT network_genesis AS genesis,node_public_key AS "publicKey",asset FROM physical_treasury_accounts WHERE id=$1',[f.physical])).rows[0],local=await ledgerIdentity(pool);
 await registry.query('CREATE TEMP TABLE treasury_ledger_admissions(network_genesis text,node_public_key text,asset text,ledger_id uuid,database_fingerprint text,state text)');
 await registry.query("INSERT INTO treasury_ledger_admissions VALUES($1,$2,$5,$3,$4,'active')",[identity.genesis,identity.publicKey,local.ledgerId,local.databaseFingerprint,assetId]);
 const native=new Map();let sends=0,settlements=0,cancellations=0;
 const rpc=async(method,params)=>{
  const input=params[0]??{};
  if(method==='new_invoice'){
   const paymentHash=input.payment_hash??'0x'+createHash('sha256').update(Buffer.from(input.payment_preimage.slice(2),'hex')).digest('hex');
   const encoded='fixture-'+paymentHash;
   const result={invoice_address:encoded,status:'Open',invoice:{currency,amount:input.amount,signature:'explicit-fixture',data:{payment_hash:paymentHash,timestamp:'0x'+Date.now().toString(16),attrs:[{description:input.description},{payee_public_key:f.destination},{expiry_time:input.expiry},{final_htlc_minimum_expiry_delta:input.final_expiry_delta}]}}};native.set(paymentHash,{...result,held:Boolean(input.payment_hash),sent:false});return result;
  }
  if(method==='get_invoice'){const item=native.get(input.payment_hash);if(!item)throw Error('Fixture invoice missing');return item;}
  if(method==='list_channels')return {channels:[{pending_tlcs:[...native.values()].filter(item=>item.status==='Received').map(item=>({payment_hash:item.invoice.data.payment_hash,expiry:'0x'+(Date.now()+660000).toString(16)}))}]};
  if(method==='settle_invoice'){settlements++;const item=native.get(input.payment_hash);if(!item||item.status!=='Received'||'0x'+createHash('sha256').update(Buffer.from(input.payment_preimage.slice(2),'hex')).digest('hex')!==input.payment_hash)throw Error('Invalid fixture settlement');item.status='Paid';return {};}
  if(method==='cancel_invoice'){cancellations++;const item=native.get(input.payment_hash);if(!item||item.status==='Paid')throw Error('Cannot cancel paid fixture');item.status='Cancelled';return item;}
  throw Error('Unexpected fixture RPC');
 };
 const media=options.mediaFactory?.(providerDb)??{ensure:async()=>{},participants:async()=>[{identity:f.host,sid:'host',state:2,tracks:[{muted:false,type:0}]},{identity:f.member,sid:'member',state:2,tracks:[]}],close:async()=>{}};
 const service=new CommercialProviderService(providerDb,nativeRoute?.providerRpc??rpc,new PreimageVault(randomBytes(32)),media,f.destination,currency,asset);
 const adapter={capacity:async()=>({available:capacity,reserved:'0',observedAt:new Date().toISOString()}),decodeInvoice:async(encoded)=>{const item=[...native.values()].find(row=>row.invoice_address===encoded);if(!item)throw Error('Unknown fixture invoice');return {description:item.invoice.data.attrs.find(a=>a.description!==undefined)?.description,paymentHash:item.invoice.data.payment_hash,destination:f.destination,asset:'CKB',amount:BigInt(item.invoice.amount).toString(),expiresAt:new Date(Number(BigInt(item.invoice.data.timestamp))+600000).toISOString()};},payAuthorized:async input=>{sends++;const item=native.get(input.paymentHash);item.sent=true;item.status=item.held?'Received':'Paid';return {state:'ambiguous',evidence:{paymentHash:input.paymentHash}};},reconcile:async(_reference,paymentHash)=>{const item=native.get(paymentHash);return item?.status==='Paid'?{state:'settled',fee:'2',evidence:{paymentHash}}:item?.status==='Cancelled'?{state:'failed',evidence:{paymentHash}}:{state:'pending',evidence:{paymentHash}};}};
 const treasury=new AuthorizedTreasury(nativeRoute?.treasury??adapter,pool,registry,identity,f.physical);
 const verifierKey=randomBytes(32);
 const provider={prepare:async(agreement,unit,offer,externalPaymentHash)=>{const serviceKind=offer.kind??kind;await service.agreement({id:agreement.id,kind:serviceKind,assetId,hostIdentity:f.host,memberIdentity:agreement.member_id??f.member,rate:agreement.rate_shannons,unitSeconds:agreement.unit_seconds,maxUnits:agreement.max_units,reviewSeconds:offer.review_seconds??reviewSeconds,authority:offer.outcome_authority??'requester',requirements:['Actionable steps','Verification plan'],resourceId:offer.resource_id??f.resource});if(serviceKind==='session')await providerDb.query('UPDATE provider_commerce_agreements SET active_milliseconds=15000 WHERE id=$1',[agreement.id]);return service.prepare({id:unit.id,agreementId:agreement.id,sequence:unit.sequence,amount:unit.amount_shannons,input:unit.input,externalPaymentHash});},inspect:id=>service.inspect(id),usage:async()=>({id:randomUUID(),observedAt:new Date().toISOString(),activeMilliseconds:0,connected:true,evidence:{fixture:true}}),decide:(id,decision,authority,externalPreimage)=>service.decide(id,decision,authority,externalPreimage),stop:id=>service.stop(id)};
 const queue={enqueueCommerce:async()=>{}};
 const proof=()=>({id:randomUUID(),observedAt:new Date().toISOString(),activeMilliseconds:15000,connected:true,evidence:{source:'explicit independent media fixture'}});
 const cleanup=async()=>{
  const ids=(await pool.query('SELECT id FROM commerce_agreements WHERE programme_id=$1',[f.programme])).rows.map(row=>row.id);
  await providerDb.query('DELETE FROM provider_commerce_units WHERE agreement_id=ANY($1::uuid[])',[ids]);await providerDb.query('DELETE FROM provider_commerce_agreements WHERE id=ANY($1::uuid[])',[ids]);
  await pool.query('DELETE FROM treasury_dispatch_claims WHERE physical_account_id=$1',[f.physical]);
  await pool.query('DELETE FROM activation_blocker_agreements WHERE agreement_id=ANY($1::uuid[])',[ids]);
  await pool.query('DELETE FROM commerce_units WHERE agreement_id=ANY($1::uuid[])',[ids]);await pool.query('DELETE FROM commerce_agreements WHERE programme_id=$1',[f.programme]);
  await pool.query('DELETE FROM commerce_sponsorships WHERE offer_id IN (SELECT id FROM commerce_offers WHERE programme_id=$1)',[f.programme]);
  await pool.query('DELETE FROM sponsor_milestone_observations WHERE integration_id IN (SELECT id FROM sponsor_integrations WHERE programme_id=$1)',[f.programme]);
  await pool.query('DELETE FROM incentive_events WHERE cycle_id IN (SELECT id FROM incentive_cycles WHERE programme_id=$1)',[f.programme]);
  await pool.query('DELETE FROM incentive_participants WHERE cycle_id IN (SELECT id FROM incentive_cycles WHERE programme_id=$1)',[f.programme]);
  await pool.query('DELETE FROM merchant_incentive_passes WHERE cycle_id IN (SELECT id FROM incentive_cycles WHERE programme_id=$1)',[f.programme]);
  await pool.query('DELETE FROM incentive_cycles WHERE programme_id=$1',[f.programme]);
  const scoped=await pool.query(`DELETE FROM sponsored_sessions s USING sponsor_activation_cases c,sponsor_integrations i
    WHERE s.case_id=c.id AND c.integration_id=i.id AND i.programme_id=$1 RETURNING s.member_id`,[f.programme]);
  await pool.query('DELETE FROM sponsor_activation_cases WHERE integration_id IN (SELECT id FROM sponsor_integrations WHERE programme_id=$1)',[f.programme]);
  await pool.query('DELETE FROM customer_allowance_adjustments WHERE allowance_id IN (SELECT id FROM customer_allowances WHERE programme_id=$1)',[f.programme]);
  await pool.query('DELETE FROM customer_allowances WHERE programme_id=$1',[f.programme]);
  await pool.query('DELETE FROM activation_invitation_offers WHERE invitation_id IN (SELECT id FROM invitations WHERE programme_id=$1)',[f.programme]);
  await pool.query('DELETE FROM activation_invitation_policies WHERE invitation_id IN (SELECT id FROM invitations WHERE programme_id=$1)',[f.programme]);
  await pool.query('DELETE FROM invitations WHERE programme_id=$1',[f.programme]);
  await pool.query('DELETE FROM activation_outcome_events WHERE blocker_id IN (SELECT id FROM activation_blockers WHERE programme_id=$1)',[f.programme]);
  await pool.query('DELETE FROM activation_blockers WHERE programme_id=$1',[f.programme]);
  await pool.query('UPDATE programmes SET activation_milestone_id=NULL WHERE id=$1',[f.programme]);
  await pool.query('DELETE FROM activation_milestones WHERE programme_id=$1',[f.programme]);
  await pool.query('DELETE FROM sponsor_integrations WHERE programme_id=$1',[f.programme]);
  if(f.resource)await providerDb.query('DELETE FROM provider_digital_resources WHERE id=$1',[f.resource]);await pool.query('DELETE FROM commerce_offers WHERE programme_id=$1',[f.programme]);if(asset)await pool.query('DELETE FROM commerce_provider_settlement_assets WHERE profile_id=$1',[f.profile]);await pool.query('DELETE FROM commerce_provider_profiles WHERE id=$1',[f.profile]);await pool.query('DELETE FROM member_payment_accounts WHERE id=$1',[f.account]);await pool.query('DELETE FROM providers WHERE id=$1',[f.providerId]);
  await pool.query('DELETE FROM programmes WHERE id=$1',[f.programme]);await pool.query('DELETE FROM treasury_accounts WHERE id=$1',[f.treasury]);await pool.query('DELETE FROM physical_treasury_accounts WHERE id=$1',[f.physical]);await pool.query('DELETE FROM memberships WHERE community_id=$1',[f.community]);await pool.query('DELETE FROM communities WHERE id=$1',[f.community]);await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[[f.organizer,f.member,f.host,...scoped.rows.map(row=>row.member_id)]]);
  registry.release();await pool.end();await providerDb.end();
 };
 return {...f,verifierKey,pool,registry,providerDb,treasury,adapter,identity,local,provider,service,native,media,queue,proof,cleanup,metrics:()=>({sends,settlements,cancellations})};
 }catch(error){registry.release();await pool.end();await providerDb.end();throw error;}
}
