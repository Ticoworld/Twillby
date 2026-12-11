import assert from 'node:assert/strict';
import pg from 'pg';
import {CommercialProviderService} from '../build/commercial-provider-service.js';
import {PreimageVault} from '../build/preimage-vault.js';
import {fiberRpc} from '../build/native-treasury.js';

assert.equal(process.env.PGDATABASE,'twillby_asset_modes_test');
assert.equal(process.env.TWILLBY_TEST_DATABASE,'1');
assert.ok(process.send);

process.once('message',async ({unitId,authority,asset,destination,vaultKey,interrupt})=>{
 const pool=new pg.Pool({database:'twillby_asset_modes_provider_test'});
 const receiver=fiberRpc('http://127.0.0.1:18576','local-qualification');
 try{
  const provider=new CommercialProviderService(pool,(method,params)=>{
   if(interrupt&&method==='settle_invoice')process.exit(23);
   return receiver(method,params);
  },new PreimageVault(Buffer.from(vaultKey,'base64')),{},destination,'Fibt',asset);
  await provider.decide(unitId,'settle',authority);
 }catch(error){
  process.exitCode=1;
  console.error(error instanceof Error?error.message:'Provider decision failed');
 }finally{
  await pool.end();
  process.disconnect();
 }
});

