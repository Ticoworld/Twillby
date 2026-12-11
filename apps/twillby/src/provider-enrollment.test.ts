import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {Pool} from 'pg';
import {enrollCommerceProvider,type ApprovedProviderTransport} from './provider-enrollment.js';
import {udtSettlementAsset} from './settlement-assets.js';
import {testNetwork} from './test-network.js';
import type {TreasuryAdapter} from './treasury.js';

test('enrollment binds the exact token proof to the authenticated provider transport',async()=>{
 const network=testNetwork('explicit-pudge-only');
 const destination='02'+'ab'.repeat(32);
 const asset=udtSettlementAsset(network.genesis,{code_hash:'0x'+'01'.repeat(32),hash_type:'type',args:'0x01'}).id;
 let description='';
 let decodedAsset='CKB';
 const inserts:string[]=[];
 const db={
  connect:async()=>({
   query:async(sql:string)=>{
    if(sql.includes('SELECT id FROM member_payment_accounts'))return {rows:[{id:'verified-account'}]};
    if(sql.includes('SELECT p.*'))return {rows:[{id:'profile',destination,network:network.code}]};
    if(sql.startsWith('INSERT'))inserts.push(sql);
    return {rows:[]};
   },
   release:()=>{},
  }),
 } as unknown as Pool;
 const client={
  request:async(path:string,body?:{description:string;settlementAssetId:string})=>{
   if(path==='/profile')return {destination,network:network.code,settlementAssetId:asset};
   assert.equal(path,'/enrollment-proof');
   assert.equal(body?.settlementAssetId,asset);
   description=body!.description;
   return {invoice:'proof'};
  },
 } as unknown as ApprovedProviderTransport['client'];
 const transport={id:'test',endpoint:'http://127.0.0.1:12345',destination,network:network.code,client,proof:{
  asset,decoder:{decodeInvoice:async()=>({asset:decodedAsset,destination,amount:'1',description,
   createdAt:new Date().toISOString(),paymentHash:'hash',expiresAt:new Date(Date.now()+10000).toISOString()})},
 }};
 const legacyDecoder={} as TreasuryAdapter;
 await assert.rejects(enrollCommerceProvider(db,'user',transport,'verified-account','Provider',legacyDecoder),/proof rejected/);
 assert.equal(inserts.length,0);
 decodedAsset=asset;
 const result=await enrollCommerceProvider(db,'user',transport,'verified-account','Provider',legacyDecoder);
 assert.equal(result.id,'profile');
 assert.equal(inserts.length,2);
 assert.match(inserts[1],/commerce_provider_settlement_assets\(profile_id,asset_id\)/);
 assert.doesNotMatch(inserts[1],/review_enabled|session_enabled/);
});
