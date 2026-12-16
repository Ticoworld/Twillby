import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {commerceFixture} from './commerce-fixture.mjs';
import {addReadyService,listReadyServices,myReadyServices,setReadyService} from '../build/ready-services.js';
import {authorizeCommerce} from '../build/commerce-engine.js';

const isolated=process.env.TWILLBY_TEST_DATABASE==='1'&&process.env.PGDATABASE==='twillby_integration_test';

test('a new business adds a consenting expert\'s guide, and nothing without consent',{skip:!isolated},async()=>{
 const f=await commerceFixture('resource');
 try{
  const q=(sql,args)=>f.pool.query(sql,args);
  // A second business with its own open campaign and no relationship to the expert.
  const founder=randomUUID(),community=randomUUID(),treasury=randomUUID(),programme=randomUUID(),learner=randomUUID();
  await q('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3),($4,$5,$6)',[founder,'New founder',founder+'@test.invalid',learner,'Their customer',learner+'@test.invalid']);
  await q('INSERT INTO communities VALUES($1,$2,$3)',[community,'New business',founder]);
  await q("INSERT INTO memberships VALUES($1,$2,'organizer'),($1,$3,'member')",[community,founder,learner]);
  await q('INSERT INTO treasury_accounts(id,community_id,custody_description,adapter_reference,physical_account_id) SELECT $1,$2,custody_description,$3,physical_account_id FROM treasury_accounts WHERE community_id=$4',[treasury,community,'test:'+treasury,f.community]);
  await q("INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation) VALUES($1,$2,$3,'First campaign','published',500)",[programme,community,treasury]);

  assert.deepEqual(await listReadyServices(f.pool,founder,programme),[],'no listing before consent');
  await assert.rejects(addReadyService(f.pool,founder,programme,f.offer),/no longer available/);
  await assert.rejects(setReadyService(f.pool,founder,f.offer,true),/not found/,'only the expert can list it');

  await setReadyService(f.pool,f.host,f.offer,true);
  assert.deepEqual(await myReadyServices(f.pool,f.host),[f.offer]);
  const listed=await listReadyServices(f.pool,founder,programme);
  assert.equal(listed.length,1);
  assert.deepEqual(Object.keys(listed[0]).sort(),['brief','host','id','rate','settlementAssetId','title'],'no payout details');
  await assert.rejects(listReadyServices(f.pool,learner,programme),/Organizer access/);
  await assert.rejects(addReadyService(f.pool,learner,programme,f.offer),/Organizer access/);

  const [first,second]=await Promise.all([addReadyService(f.pool,founder,programme,f.offer),addReadyService(f.pool,founder,programme,f.offer)]);
  assert.equal(first.id,second.id,'a double click adds one service');
  assert.equal(first.state,'published');assert.equal(first.host_id,f.host);assert.equal(first.programme_id,programme);
  const source=(await q('SELECT * FROM commerce_offers WHERE id=$1',[f.offer])).rows[0];
  for(const key of ['rate_shannons','resource_id','profile_id','host_account_id','title','brief','kind'])assert.equal(first[key],source[key],key);
  assert.deepEqual(await listReadyServices(f.pool,founder,programme),[],'already added');

  await assert.rejects(authorizeCommerce(f.pool,learner,{offerId:first.id,funding:'sponsored',cap:source.rate_shannons,maxFee:'0',key:'none-'+randomUUID()},{available:'1000',reserved:'0',observedAt:new Date().toISOString()}),/authorization required/,'adding a service gives no customer money');
  await q("INSERT INTO commerce_sponsorships(id,offer_id,member_id,spending_limit,expires_at) VALUES($1,$2,$3,$4,now()+interval '1 day')",[randomUUID(),first.id,learner,source.rate_shannons]);
  const agreement=await authorizeCommerce(f.pool,learner,{offerId:first.id,funding:'sponsored',cap:source.rate_shannons,maxFee:'0',key:'ready-'+randomUUID()},{available:'1000',reserved:'0',observedAt:new Date().toISOString()});
  assert.equal(agreement.programme_id,programme,'the customer of the new business can buy it');

  await setReadyService(f.pool,f.host,f.offer,false);
  assert.deepEqual(await myReadyServices(f.pool,f.host),[]);
  assert.equal((await q('SELECT state FROM commerce_offers WHERE id=$1',[first.id])).rows[0].state,'published','withdrawal stops new additions only');
 }finally{f.registry.release();await f.pool.end();await f.providerDb.end();}
});
