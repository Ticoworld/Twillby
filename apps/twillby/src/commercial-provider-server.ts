import {udtSettlementAsset, encodeFiberTypeScript} from './settlement-assets.js';
import {testNetwork,allowTestDeployment} from './test-network.js';
import express from 'express';
import pg from 'pg';
import {readFileSync} from 'node:fs';
import {timingSafeEqual} from 'node:crypto';
import {fiberRpc} from './native-treasury.js';
import {CommercialProviderService} from './commercial-provider-service.js';
import {LiveSessionMedia} from './live-session-media.js';
import {PreimageVault} from './preimage-vault.js';

const network=testNetwork(process.env.TWILLBY_COMMERCIAL_NETWORK);allowTestDeployment(network,process.env);
const required=(name:string)=>{const value=process.env[name];if(!value)throw Error('Commercial provider configuration incomplete');return value;};
const credential=readFileSync(required('TWILLBY_COMMERCE_PROVIDER_KEY_FILE'),'utf8').trim();
const observer=fiberRpc(required('TWILLBY_COMMERCE_PROVIDER_RPC'),readFileSync(required('TWILLBY_COMMERCE_PROVIDER_OBSERVER_FILE'),'utf8').trim());
const invoices=fiberRpc(required('TWILLBY_COMMERCE_PROVIDER_RPC'),readFileSync(required('TWILLBY_COMMERCE_PROVIDER_INVOICE_FILE'),'utf8').trim());
const pool=new pg.Pool();
const media=new LiveSessionMedia(pool,required('LIVEKIT_URL'),required('LIVEKIT_API_KEY'),readFileSync(required('LIVEKIT_API_SECRET_FILE'),'utf8').trim());
const vault=new PreimageVault(Buffer.from(readFileSync(required('TWILLBY_REVIEW_VAULT_KEY_FILE'),'utf8').trim(),'base64'));
const node=await observer('node_info',[]);if(node.chain_hash!==network.genesis)throw Error('Wrong commercial provider network');
const assetFile=process.env.TWILLBY_COMMERCE_PROVIDER_ASSET_FILE;
const asset=assetFile?udtSettlementAsset(network.genesis,JSON.parse(readFileSync(assetFile,'utf8'))):undefined;
if(asset&&!node.udt_cfg_infos?.some((entry:any)=>encodeFiberTypeScript(entry.script)===asset.encodedScript))
 throw Error('Provider asset missing from native whitelist');
const supportedModes=['resource',...(asset?(process.env.TWILLBY_COMMERCE_PROVIDER_ASSET_MODES??'').split(',').filter(Boolean):['review','session'])];
if(supportedModes.some(mode=>!['resource','review','session'].includes(mode)))throw Error('Invalid provider settlement modes');
const service=new CommercialProviderService(pool,(method,params)=>['new_invoice','settle_invoice','cancel_invoice'].includes(method)?invoices(method,params):observer(method,params),vault,media,String(node.pubkey).replace(/^0x/,''),network.currency,asset);
const app=express();app.disable('x-powered-by');
app.post('/webhooks/livekit',express.text({type:['application/webhook+json','application/json'],limit:'128kb'}),async(req,res)=>{
 try{if(typeof req.body!=='string')return res.sendStatus(400);return res.json(await media.webhook(req.body,req.get('authorization')));}catch{return res.status(403).json({error:'Media event rejected'});}
});
app.use((req,res,next)=>{const provided=Buffer.from(req.get('authorization')?.replace(/^Bearer /,'')??''),expected=Buffer.from(credential);if(provided.length!==expected.length||!timingSafeEqual(provided,expected))return res.status(401).json({error:'Provider authorization required'});res.set('Cache-Control','no-store');next();});
app.use(express.json({limit:'48kb'}));
const route=(run:(req:express.Request)=>Promise<unknown>)=>async(req:express.Request,res:express.Response)=>{try{return res.json(await run(req));}catch{return res.status(503).json({error:'Provider operation unavailable; reconcile the original request'});}};
app.get('/profile',route(async()=>({destination:String(node.pubkey).replace(/^0x/,''),network:network.code,settlementAssetId:asset?.id??'CKB',supportedModes,publicMediaReady:await media.publicReady(),service:'Twillby Sessions and Reviews',custody:'Independent team-operated provider; human outcome decisions are not cryptographic proof of quality'})));
app.post('/enrollment-proof',route(async req=>{
 const description=String(req.body.description);if(!/^Twillby provider enrollment [0-9a-f-]{36} [0-9a-f-]{36}$/.test(description))throw Error('Invalid enrollment challenge');
 const proofAsset=req.body.settlementAssetId??'CKB';
 if(proofAsset!=='CKB'&&proofAsset!==asset?.id)throw Error('Unapproved enrollment asset');
 const tokenFields=asset&&proofAsset===asset.id?{udt_type_script:asset.script,allow_trampoline_routing:false}:{};
 const invoice=await invoices('new_invoice',[{amount:'0x1',description,currency:network.currency,expiry:'0x258',hash_algorithm:'sha256',allow_mpp:false,...tokenFields}]);
 return {invoice:invoice.invoice_address};
}));
app.post('/resources',route(req=>service.publishResource(String(req.body.host),req.body.title,req.body.markdown)));
app.post('/agreements',route(req=>{
 if(!supportedModes.includes(req.body?.kind))throw Error('Unapproved settlement mode');
 return service.agreement(req.body);
}));
app.post('/agreements/:id/usage',route(req=>service.usage(String(req.params.id))));
app.post('/agreements/:id/stop',route(req=>service.stop(String(req.params.id))));
app.post('/agreements/:id/token',route(req=>media.token(String(req.params.id),String(req.body.identity),req.body.displayName)));
app.post('/agreements/:id/notes',route(async req=>{const updated=await pool.query('UPDATE provider_commerce_agreements SET notes=$3 WHERE id=$1 AND host_identity=$2 AND stopped_at IS NULL RETURNING id',[req.params.id,req.body.host,String(req.body.notes??'').slice(0,12000)]);if(!updated.rowCount)throw Error('Responsible host required');return {saved:true};}));
app.post('/units',route(req=>service.prepare(req.body)));
app.get('/units/:id',route(req=>service.inspect(String(req.params.id))));
app.post('/units/:id/delivery',route(req=>service.deliver(String(req.params.id),String(req.body.host),req.body.delivery)));
app.post('/units/:id/decision',route(req=>service.decide(String(req.params.id),req.body.decision,String(req.body.authority),req.body.externalPreimage)));
let maintaining=false;
const timer=setInterval(()=>{if(maintaining)return;maintaining=true;void (async()=>{try{await service.expireReviews();await media.enforceStopped();}catch{}finally{maintaining=false;}})();},1000);timer.unref();
const port=Number(required('TWILLBY_COMMERCE_PROVIDER_PORT'));if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid provider port');
app.listen(port,'127.0.0.1',()=>console.log('Independent Sessions and Reviews provider listening'));
