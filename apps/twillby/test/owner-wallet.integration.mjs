import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {commerceFixture} from './commerce-fixture.mjs';
import {OwnerReceiptSigner,verifyOwnerMessage} from '../build/owner-wallet-protocol.js';
import {OwnerWalletAuthority} from '../build/owner-wallet-authority.js';
import {refreshPhysicalTreasuryObservation} from '../build/physical-treasury.js';
import {BrowserOwnerSigner} from '../build/browser-owner-signer.js';
const eligible=process.env.TWILLBY_TEST_DATABASE==='1'&&process.env.PGDATABASE==='twillby_integration_test';
async function fixture(capacity='1000',kind='session',remoteSigning=false){
 const f=await commerceFixture(kind),id=randomUUID(),signer=new OwnerReceiptSigner(randomBytes(32));
 const physical=(await f.pool.query('SELECT * FROM physical_treasury_accounts WHERE id=$1',[f.physical])).rows[0];let balance=BigInt(capacity);
 const refresh=()=>refreshPhysicalTreasuryObservation(f.pool,f.physical,async()=>({availableShannons:balance.toString(),observedAt:new Date().toISOString()}));
 const messageSigner=remoteSigning?{publicKey:signer.publicKey,token:(id,scope)=>signer.token(id,scope),message:async(kind,data)=>{await new Promise(resolve=>setTimeout(resolve,1));return signer.message(kind,data);}}:signer;
 const authority=new OwnerWalletAuthority(f.pool,f.physical,physical.node_public_key,physical.network_genesis,messageSigner,()=>f.treasury,refresh);
 const terms={id,origin:'http://127.0.0.1:18884',memberId:f.member,providerKey:f.destination,kind,rate:'100',maxFee:'5',cap:'315',maxUnits:3,unitSeconds:5,expiresAt:new Date(Date.now()+60000).toISOString()};
 const unit=async sequence=>{const row={id:randomUUID(),sequence,amount_shannons:'100',input:{}};const invoice=await f.provider.prepare({id,rate_shannons:'100',unit_seconds:5,max_units:terms.maxUnits},row,{});return {id:row.id,sequence,invoice:invoice.invoice};};
 const read=message=>verifyOwnerMessage(signer.publicKey,message,'receipt');
 const cleanup=async()=>{await f.pool.query('DELETE FROM owner_wallet_units WHERE authorization_id=$1',[id]);await f.pool.query('DELETE FROM owner_wallet_authorizations WHERE id=$1',[id]);await f.providerDb.query('DELETE FROM provider_commerce_units WHERE agreement_id=$1',[id]);await f.providerDb.query('DELETE FROM provider_commerce_agreements WHERE id=$1',[id]);await f.cleanup();};
 return {...f,id,authority,terms,unit,read,signer,refresh,setBalance:value=>{balance=BigInt(value);},cleanup};
}

test('multiple owner authorities in one ledger cannot consent, stop, pay or reconcile another physical account',{skip:!eligible},async()=>{
 const a=await fixture(),b=await fixture();try{
  await a.authority.authorize(a.terms,true);await b.authority.authorize(b.terms,true);await b.authority.consent(b.id);
  await assert.rejects(a.authority.authorize(b.terms,true));
  await assert.rejects(a.authority.consent(b.id));
  await assert.rejects(a.authority.stop(b.id,a.signer.token(b.id,'observe')));
  await assert.rejects(a.authority.pay(b.id,a.signer.token(b.id,'dispatch'),{id:randomUUID(),sequence:1,invoice:'not-an-authorized-invoice'}));
  await assert.rejects(a.authority.receipt(b.id,randomUUID(),a.signer.token(b.id,'observe')));
  await b.pool.query("UPDATE owner_wallet_authorizations SET lease_until=now()-interval '1 second' WHERE id=$1",[b.id]);await a.authority.reconcile();assert.equal((await b.pool.query('SELECT state FROM owner_wallet_authorizations WHERE id=$1',[b.id])).rows[0].state,'active');
  await b.authority.reconcile();assert.equal((await b.pool.query('SELECT state FROM owner_wallet_authorizations WHERE id=$1',[b.id])).rows[0].state,'stopped');
 }finally{await a.cleanup();await b.cleanup();}
});

test('asynchronous independent signing preserves the existing grant, consent, dispatch and receipt protocol',{skip:!eligible},async()=>{
 const f=await fixture('1000','session',true);try{
  const grant=await f.authority.authorize(f.terms,true);const verified=verifyOwnerMessage(f.signer.publicKey,grant.grant,'grant');assert.equal(verified.id,f.id);assert.equal(verified.cap,'315');
  const consent=await f.authority.scopedConsent(f.id,grant.consentToken);assert.equal(verifyOwnerMessage(f.signer.publicKey,consent,'status').authorizationId,f.id);
  const unit=await f.unit(1),receipt=await f.authority.pay(f.id,grant.dispatchToken,unit);assert.equal(f.read(receipt).state,'settled');assert.equal(f.metrics().sends,1);await f.authority.stop(f.id,grant.observationToken);
 }finally{await f.cleanup();}
});

test('durable browser approval has no signing key; rejects substitution and preserves receipts after revocation',{skip:!eligible},async()=>{
 const f=await fixture();try{
  const physical=(await f.pool.query('SELECT * FROM physical_treasury_accounts WHERE id=$1',[f.physical])).rows[0];
  await f.pool.query('INSERT INTO browser_owner_identities(physical_account_id,member_id,network_genesis,tenant_id,root_public_key,receipt_key) VALUES($1,$2,$3,$4,$5,$6)',[f.physical,f.member,physical.network_genesis,randomBytes(32).toString('hex'),'02'+randomBytes(32).toString('hex'),f.signer.publicKey]);
  const remote=new BrowserOwnerSigner(f.pool,f.physical,f.signer.publicKey,randomBytes(32)),authority=new OwnerWalletAuthority(f.pool,f.physical,physical.node_public_key,physical.network_genesis,remote,()=>f.treasury,f.refresh);
  const sign=async run=>{const result=run();result.catch(()=>{});let requests=[];const end=Date.now()+5000;while(Date.now()<end){requests=await remote.pending();if(requests.length)break;await new Promise(r=>setTimeout(r,10));}assert.equal(requests.length,1);const request=requests[0],decoded=JSON.parse(Buffer.from(request.payload,'base64url').toString());
   const wrong=new OwnerReceiptSigner(randomBytes(32)).message(decoded.kind,decoded.data);await assert.rejects(remote.submit(request.id,wrong.signature),/signature/);const approved=f.signer.message(decoded.kind,decoded.data);assert.equal(approved.payload,request.payload);await remote.submit(request.id,approved.signature);return result;};
  const grant=await sign(()=>authority.authorize(f.terms,true));assert.equal(verifyOwnerMessage(f.signer.publicKey,grant.grant,'grant').id,f.id);
  await assert.rejects(authority.authorize({...f.terms,id:randomUUID(),memberId:randomUUID()},true),/browser owner/);
  await assert.rejects(remote.message('receipt',{authorizationId:f.id,ownerKey:physical.node_public_key,genesis:physical.network_genesis,evidence:{payment_preimage:'forbidden'}}),/Secret material/);
  await sign(()=>authority.scopedConsent(f.id,grant.consentToken));const unit=await f.unit(1);const receipt=await sign(()=>authority.pay(f.id,grant.dispatchToken,unit));assert.equal(f.read(receipt).state,'settled');assert.equal(f.metrics().sends,1);
  await f.pool.query('UPDATE browser_owner_identities SET enabled=false WHERE physical_account_id=$1',[f.physical]);await assert.rejects(authority.scopedConsent(f.id,grant.consentToken),/identity unavailable/);
  const next=await f.unit(2);await assert.rejects(authority.pay(f.id,grant.dispatchToken,next),/revoked future/);const after=await sign(()=>authority.receipt(f.id,unit.id,grant.observationToken));assert.equal(f.read(after).state,'settled');assert.equal(f.metrics().sends,1);await authority.stop(f.id,grant.observationToken);
 }finally{await f.pool.query('DELETE FROM browser_owner_messages WHERE physical_account_id=$1',[f.physical]);await f.pool.query('DELETE FROM browser_owner_identities WHERE physical_account_id=$1',[f.physical]);await f.cleanup();}
});
test('owner caps share physical reservations with programmes; explicit consent and distinct capabilities constrain dispatch',{skip:!eligible},async()=>{
 const f=await fixture();try{
  await f.pool.query('UPDATE programmes SET reserved=700 WHERE id=$1',[f.programme]);await assert.rejects(f.authority.authorize(f.terms,true),/limit/);await f.pool.query('UPDATE programmes SET reserved=0 WHERE id=$1',[f.programme]);
  const grant=await f.authority.authorize(f.terms,true);const u=await f.unit(1);
  await assert.rejects(f.authority.pay(f.id,grant.dispatchToken,u),/active authorization/);
  await assert.rejects(f.authority.pay(f.id,grant.observationToken,u),/capability/);await assert.rejects(f.authority.scopedConsent(f.id,grant.observationToken),/capability/);await assert.rejects(f.authority.scopedConsent(randomUUID(),grant.consentToken),/capability/);await f.authority.scopedConsent(f.id,grant.consentToken);
  await assert.rejects(f.authority.pay(f.id,grant.consentToken,u),/capability/);
  const replies=await Promise.all([f.authority.pay(f.id,grant.dispatchToken,u),f.authority.pay(f.id,grant.dispatchToken,u)]);assert.ok(replies.every(r=>f.read(r).paymentHash));assert.equal(f.metrics().sends,1);
  await f.authority.stop(f.id,grant.observationToken);await assert.rejects(f.authority.consent(f.id),/stopped/);
  const second=await f.unit(2);await assert.rejects(f.authority.pay(f.id,grant.dispatchToken,second),/active authorization/);assert.equal(f.metrics().sends,1);
  const a=(await f.pool.query('SELECT reserved_shannons,spent_shannons FROM owner_wallet_authorizations WHERE id=$1',[f.id])).rows[0];assert.deepEqual(a,{reserved_shannons:'0',spent_shannons:'102'});
 }finally{await f.cleanup();}
});
test('an exactly funded owner payment finalizes once without double counting its native debit or fee',{skip:!eligible},async()=>{
 const f=await fixture('102');try{
  Object.assign(f.terms,{cap:'102',maxFee:'2',maxUnits:1});const grant=await f.authority.authorize(f.terms,true);await f.authority.consent(f.id);const u=await f.unit(1);
  f.setBalance('0');const paid=f.read(await f.authority.pay(f.id,grant.dispatchToken,u));assert.equal(paid.state,'settled');assert.equal(paid.fee,'2');
  const a=(await f.pool.query('SELECT reserved_shannons,spent_shannons FROM owner_wallet_authorizations WHERE id=$1',[f.id])).rows[0];assert.deepEqual(a,{reserved_shannons:'0',spent_shannons:'102'});await f.refresh();assert.equal((await f.pool.query('SELECT observed_available FROM physical_treasury_accounts WHERE id=$1',[f.physical])).rows[0].observed_available,'0');
  await f.authority.receipt(f.id,u.id,grant.observationToken);assert.equal(f.metrics().sends,1);
 }finally{await f.cleanup();}
});

test('owner restart observes an interrupted held payment without sending again; Stop retains its liability until confirmed failure',{skip:!eligible},async()=>{
 const f=await fixture('1000','review');try{
  Object.assign(f.terms,{cap:'105',maxUnits:1});const grant=await f.authority.authorize(f.terms,true);await f.authority.consent(f.id);const u=await f.unit(1);
  const pending=f.read(await f.authority.pay(f.id,grant.dispatchToken,u));assert.equal(pending.state,'ambiguous');assert.equal(f.metrics().sends,1);
  const physical=(await f.pool.query('SELECT * FROM physical_treasury_accounts WHERE id=$1',[f.physical])).rows[0];
  const restored=new OwnerWalletAuthority(f.pool,f.physical,physical.node_public_key,physical.network_genesis,f.signer,()=>f.treasury,f.refresh);
  await f.pool.query('UPDATE physical_treasury_accounts SET enabled=false WHERE id=$1',[f.physical]);
  await restored.stop(f.id,grant.observationToken);await restored.reconcile();
  assert.equal((await f.pool.query('SELECT reserved_shannons FROM owner_wallet_authorizations WHERE id=$1',[f.id])).rows[0].reserved_shannons,'105');
  assert.equal(f.metrics().sends,1);const native=f.native.get(pending.paymentHash);native.status='Cancelled';await restored.reconcile();await restored.reconcile();
  assert.deepEqual((await f.pool.query('SELECT reserved_shannons,spent_shannons FROM owner_wallet_authorizations WHERE id=$1',[f.id])).rows[0],{reserved_shannons:'0',spent_shannons:'0'});assert.equal(f.metrics().sends,1);
  const never=randomUUID(),absent=f.read(await restored.receipt(f.id,never,grant.observationToken,'0x'+'aa'.repeat(32)));assert.equal(absent.state,'failed');assert.equal(absent.evidence.notDispatched,true);
 }finally{await f.cleanup();}
});
