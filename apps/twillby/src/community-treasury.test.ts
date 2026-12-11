import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {AddressInfo} from 'node:net';
import type {Pool} from 'pg';
import {CommunityTreasuries,type EnrolledRoute} from './community-treasury.js';
import {testNetwork} from './test-network.js';

test('a signer-claimable treasury requires owner proof at listing and under the enrollment lock',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'twillby-treasury-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const credential=join(dir,'credential');
 writeFileSync(credential,'fixture');
 const genesis=testNetwork('explicit-pudge-only').genesis;
 const publicKey='02'+'ab'.repeat(32);
 let requests=0;
 const gateway=createServer((_req,res)=>{
  requests++;
  res.setHeader('content-type','application/json');
  res.end(JSON.stringify({physicalId:'physical',identity:{genesis,publicKey,asset:'CKB'},observedAt:new Date().toISOString()}));
 });
 await new Promise<void>(resolve=>gateway.listen(0,'127.0.0.1',resolve));
 t.after(()=>gateway.close());
 const route:EnrolledRoute={id:'claimable',physicalId:'physical',genesis,publicKey,
  gateway:'http://127.0.0.1:'+(gateway.address() as AddressInfo).port,observerFile:credential,payerFile:credential,
  enrollmentHash:'0'.repeat(64),ownerEmail:'legacy@example.test',custody:'Pudge test route',claimByVerifiedSigner:true,
  pudgeDepositAddress:'ckt1'+'q'.repeat(50)};
 let currentSigner:string|undefined;
 let transactionSigner:string|undefined;
 let existingOwner='organizer';
 const query=(locked:boolean)=>async(sql:string)=>{
  if(sql.includes('FROM users u'))return {rows:[{email:'legacy@example.test'}]};
  if(sql.includes('FROM member_payment_accounts')){
   const signer=locked?transactionSigner:currentSigner;
   return {rows:signer?[{signer}]:[]};
  }
  if(sql.includes('FROM physical_treasury_accounts'))return {rows:[{enabled:true,network_genesis:genesis,node_public_key:publicKey,asset:'CKB'}]};
  if(sql.includes('FROM treasury_enrollments'))return {rows:[{owner_id:existingOwner,treasury_id:'existing'}]};
  assert.doesNotMatch(sql,/^INSERT/);
  return {rows:[]};
 };
 const pool={query:query(false),connect:async()=>({query:query(true),release:()=>{}})} as unknown as Pool;
 const treasuries=new CommunityTreasuries(pool,[route]);
 assert.deepEqual(await treasuries.availableRoutes('organizer','community'),[]);
 await assert.rejects(treasuries.enroll('organizer','community',route.id),/Organizer access/);
 assert.equal(requests,0);
 currentSigner=publicKey;
 assert.equal((await treasuries.availableRoutes('organizer','community'))[0].enrollmentCodeRequired,false);
 await assert.rejects(treasuries.enroll('organizer','community',route.id),/Organizer access/);
 transactionSigner=publicKey;
 assert.equal((await treasuries.enroll('organizer','community',route.id)).treasury_id,'existing');
 existingOwner='other';
 await assert.rejects(treasuries.enroll('organizer','community',route.id),/already assigned/);
});
