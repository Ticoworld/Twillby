import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import express from 'express';
import pg from 'pg';
import {fiberRpc} from '../build/native-treasury.js';
import {udtSettlementAsset} from '../build/settlement-assets.js';
import {CommercialProviderService} from '../build/commercial-provider-service.js';
import {PreimageVault} from '../build/preimage-vault.js';

assert.equal(process.env.TWILLBY_TEST_DATABASE,'1');
assert.equal(process.env.PGDATABASE,'twillby_frontend_review_provider_test');
assert.equal(process.env.PGHOST,'127.0.0.1');
const config=JSON.parse(readFileSync(process.env.TWILLBY_ASSET_REVIEW_CONFIG,'utf8'));
const credential=Buffer.from(readFileSync(config.cred,'utf8'));
const rpc=fiberRpc('http://127.0.0.1:18572','isolated-loopback');
const node=await rpc('node_info',[]);
const asset=udtSettlementAsset(node.chain_hash,JSON.parse(readFileSync(config.assetFile,'utf8')));
assert.equal(asset.id,config.assetId);
assert.equal(node.pubkey,config.destination);
const pool=new pg.Pool();
const media={ensure:async()=>{throw Error('Media unavailable for this resource provider');},participants:async()=>[],close:async()=>{}};
const service=new CommercialProviderService(pool,rpc,new PreimageVault(randomBytes(32)),media,node.pubkey,'Fibt',asset);
const content='Prepare the exercise, verify all materials are available, practise the task, then record follow-up steps.';
await pool.query('INSERT INTO provider_digital_resources(id,host_identity,title,markdown,digest) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
 [config.resource,config.host,'Independent training guide',content,createHash('sha256').update(content).digest('hex')]);
const app=express();
app.use(express.json());
app.use((req,res,next)=>{
 const received=Buffer.from(req.get('authorization')?.replace(/^Bearer /,'')??'');
 return received.length===credential.length&&timingSafeEqual(received,credential)?next():res.sendStatus(403);
});
const route=handler=>async(req,res)=>{
 try{res.json(await handler(req));}
 catch(error){console.error(error.message);res.status(503).json({error:'Review provider unavailable'});}
};
app.get('/profile',route(()=>({network:'pudge-testnet',destination:node.pubkey,settlementAssetId:asset.id,publicMediaReady:false})));
app.post('/agreements',route(req=>{if(req.body.kind!=='resource')throw Error('This provider supports resources');return service.agreement(req.body);}));
app.post('/units',route(req=>service.prepare(req.body)));
app.get('/units/:id',route(req=>service.inspect(req.params.id)));
app.post('/agreements/:id/stop',route(async req=>{await service.stop(req.params.id);return {ok:true};}));
app.listen(19992,'127.0.0.1',()=>console.log('Native asset review provider ready'));

