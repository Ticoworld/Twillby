import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import express from 'express';
import pg from 'pg';
import {fiberRpc} from '../build/native-treasury.js';
import {udtSettlementAsset} from '../build/settlement-assets.js';
import {CommercialProviderService} from '../build/commercial-provider-service.js';
import {LiveSessionMedia} from '../build/live-session-media.js';
import {RoomServiceClient} from 'livekit-server-sdk';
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
const media=new LiveSessionMedia(pool,'ws://127.0.0.1:17880','devkey','secret');
const rooms=new RoomServiceClient('http://127.0.0.1:17880','devkey','secret');
const vaultPath=process.env.TWILLBY_ASSET_REVIEW_CONFIG+'.vault';
if(!existsSync(vaultPath))writeFileSync(vaultPath,randomBytes(32),{flag:'wx',mode:0o600});
const service=new CommercialProviderService(pool,rpc,new PreimageVault(readFileSync(vaultPath)),media,node.pubkey,'Fibt',asset);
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
app.get('/profile',route(async()=>({network:'pudge-testnet',destination:node.pubkey,settlementAssetId:asset.id,supportedModes:['resource','review','session'],publicMediaReady:await rooms.listRooms().then(()=>true,()=>false)})));
app.post('/agreements',route(req=>service.agreement(req.body)));
app.post('/units',route(req=>service.prepare(req.body)));
app.get('/units/:id',route(req=>service.inspect(req.params.id)));
app.post('/units/:id/delivery',route(req=>service.deliver(req.params.id,req.body.host,req.body.delivery)));
app.post('/units/:id/decision',route(req=>service.decide(req.params.id,req.body.decision,req.body.authority)));
app.post('/agreements/:id/usage',route(req=>service.usage(req.params.id)));
app.post('/agreements/:id/token',route(req=>media.token(req.params.id,req.body.identity,req.body.displayName)));
app.post('/agreements/:id/stop',route(async req=>{await service.stop(req.params.id);return {ok:true};}));
app.listen(19992,'127.0.0.1',()=>console.log('Native asset review provider ready'));

