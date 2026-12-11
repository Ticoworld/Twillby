import {timingSafeEqual} from 'node:crypto';
import {readFile,mkdir,open} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import express from 'express';
import {fiberRpc} from './native-treasury.js';
import {testNetwork} from './test-network.js';

const hash=/^0x[0-9a-f]{64}$/;
const key=/^(02|03)[0-9a-f]{64}$/;
const genesis=testNetwork('explicit-pudge-only').genesis;
type Channel={channel_id:string; state?:{state_name?:string}; local_balance:string;
 pending_tlcs?:unknown[]; shutdown_transaction_hash?:string};
type Rpc=(method:string,params:unknown[])=>Promise<any>;

export function pudgeRecoveryConnector(config:{
 origin:string; destination:string; bearer:string; directory:string; channels:readonly string[];
 observer:Rpc; operator:Rpc;
}){
 const origin=new URL(config.origin);
 if(origin.origin!==config.origin||origin.protocol!=='https:'||!key.test(config.destination)||
  !/^[A-Za-z0-9_-]{43}$/.test(config.bearer)||!isAbsolute(config.directory)||
  !config.channels.length||config.channels.some(id=>!hash.test(id)))throw Error('Invalid owner recovery configuration');
 const app=express();
 app.disable('x-powered-by');
 app.use((req,res,next)=>{
  res.set({'Cache-Control':'no-store','Vary':'Origin'});
  if(req.get('origin')!==config.origin)return res.sendStatus(403);
  res.set('Access-Control-Allow-Origin',config.origin);
  if(req.method==='OPTIONS'){
   res.set({'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'authorization, content-type'});
   return res.sendStatus(204);
  }
  const expected=Buffer.from('Bearer '+config.bearer), supplied=Buffer.from(req.get('authorization')??'');
  if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return res.sendStatus(401);
  next();
 });
 app.use(express.json({limit:'4kb'}));
 async function inspect(){
  const info=await config.observer('node_info',[]);
  if(info.chain_hash!==genesis||String(info.pubkey).replace(/^0x/,'')!==config.destination||
   !info.default_funding_lock_script)throw Error('Signer identity unavailable');
  const result=await config.observer('list_channels',[{include_closed:true}]);
  if(!Array.isArray(result.channels))throw Error('Channel state unavailable');
  const channels=(result.channels as Channel[]).filter(row=>config.channels.includes(row.channel_id));
  return {info,channels};
 }
 app.post('/channels',async(_req,res)=>{
  try{
   const {channels}=await inspect();
   return res.json({network:'pudge-testnet',destination:config.destination,channels:channels.map(row=>({
    id:row.channel_id,state:row.state?.state_name,localShannons:BigInt(row.local_balance).toString(),
    pendingCount:Array.isArray(row.pending_tlcs)?row.pending_tlcs.length:null,
    closeTransactionHash:row.shutdown_transaction_hash??null,
   }))});
  }catch{return res.status(503).json({error:'Channel state unavailable'});}
 });
 app.post('/close',async(req,res)=>{
  const id=req.body?.channelId;
  if(req.body?.confirm!==true||typeof id!=='string'||!config.channels.includes(id))
   return res.status(400).json({error:'Choose an approved channel and confirm recovery'});
  try{
   const {info,channels}=await inspect();
   const channel=channels.find(row=>row.channel_id===id);
   if(channel?.state?.state_name==='Closed'||channel?.state?.state_name==='ShuttingDown')
    return res.status(202).json({channelId:id,state:'checking'});
   if(channel?.state?.state_name!=='ChannelReady'||!Array.isArray(channel.pending_tlcs)||channel.pending_tlcs.length)
    return res.status(409).json({error:'Channel is unavailable or has unresolved payments'});
   const operator=await config.operator('node_info',[]);
   if(operator.chain_hash!==genesis||String(operator.pubkey).replace(/^0x/,'')!==config.destination)
    throw Error('Signing authority identity mismatch');
   const filename=join(config.directory,id+'.json');
   const claim=await open(filename,'wx',0o600).catch(error=>{if(error.code==='EEXIST')return null;throw error;});
   if(!claim)return res.status(202).json({channelId:id,state:'checking'});
   try{
    await claim.writeFile(JSON.stringify({channelId:id,requestedAt:new Date().toISOString(),destination:config.destination}));
    await claim.sync();
   }finally{await claim.close();}
   if(process.platform!=='win32'){
    const dir=await open(config.directory,'r');
    try{await dir.sync();}finally{await dir.close();}
   }
   try{
    await config.operator('shutdown_channel',[{channel_id:id,close_script:info.default_funding_lock_script,
     fee_rate:'0x3e8',force:false}]);
   }catch{
    // The durable claim prevents a second shutdown after an uncertain reply.
   }
   return res.status(202).json({channelId:id,state:'checking'});
  }catch{return res.status(503).json({error:'Recovery unavailable. Inspect channel status before retrying.'});}
 });
 return app;
}

if(process.env.TWILLBY_OWNER_RECOVERY_CONFIG_FILE){
 const c=JSON.parse(await readFile(process.env.TWILLBY_OWNER_RECOVERY_CONFIG_FILE,'utf8'));
 const endpoint=new URL(c.fiberEndpoint);
 if(endpoint.protocol!=='http:'||endpoint.hostname!=='127.0.0.1'||endpoint.pathname!=='/'||
  endpoint.username||endpoint.password||endpoint.search||endpoint.hash)
  throw Error('Owner connector requires a private local Fiber node');
 const [bearer,observe,close]=await Promise.all([c.browserTokenFile,c.observerTokenFile,c.operatorTokenFile]
  .map(async path=>(await readFile(path,'utf8')).trim()));
 const app=pudgeRecoveryConnector({...c,bearer,observer:fiberRpc(endpoint.href,observe),operator:fiberRpc(endpoint.href,close)});
 await mkdir(c.directory,{recursive:true,mode:0o700});
 app.listen(18416,'127.0.0.1');
}

