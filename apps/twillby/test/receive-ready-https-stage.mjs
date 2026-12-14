import {createServer as createHttpsServer} from 'node:https';
import {createServer as createHttpServer} from 'node:http';
import {connect} from 'node:net';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {createHash, randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import express from 'express';
import pg from 'pg';
import {commerceFixture} from './commerce-fixture.mjs';
import {defineMilestone} from '../build/activation-outcomes.js';
import {createSponsorIntegration,issueSponsoredSession,sponsorHandoff,recordSponsorMilestone} from '../build/customer-activation.js';
import {exchangeSponsoredCode} from '../build/sponsored-session-store.js';
import {createApp} from '../../../examples/receive-ready/web.mjs';
import {openVerifier,fiberClient,sponsorClient} from '../../../examples/receive-ready/verifier.mjs';

const directory=process.env.RR_STAGE_DIR;
const origin=process.env.RR_STAGE_ORIGIN;
const stageUrl=new URL(origin);
const edge=process.env.RR_STAGE_TUNNEL;
const tunneled=edge==='1'||edge==='named';
const validHost=edge==='named'?stageUrl.hostname===process.env.RR_STAGE_NAMED_HOST:
 tunneled?/^[a-z0-9-]+[.]trycloudflare[.]com$/.test(stageUrl.hostname):['localhost','127.0.0.1'].includes(stageUrl.hostname);
if(stageUrl.protocol!=='https:'||stageUrl.origin!==origin||!validHost)throw Error('Unexpected staging HTTPS origin');
const tls=tunneled?undefined:{key:readFileSync(join(directory,'key.pem')),cert:readFileSync(join(directory,'cert.pem'))};
const databaseHost=process.env.PGHOST;
if(process.env.TWILLBY_TEST_DATABASE!=='1'||process.env.PGDATABASE!=='twillby_activation_test'||
   !(databaseHost==='127.0.0.1'||(directory.startsWith('/')&&databaseHost===directory)))throw Error('Isolated staging database required');
process.env.TWILLBY_ORIGIN=origin;
const settings={twillbyOrigin:origin,issue:'Receive-ready',outboundAmount:process.env.RR_STAGE_OUTBOUND,inboundAmount:process.env.RR_STAGE_INBOUND,maxFee:'0',invoiceSeconds:1800,acceptAfterSettlement:true,requireDirectBrowserChannel:true};
const identityFile=join(directory,'staging-integration.json');
if(!existsSync(identityFile)){
 const fixture=await commerceFixture('session','pudge-testnet');
 await defineMilestone(fixture.pool,fixture.organizer,fixture.programme,'Verify the paid challenge invoice and native return settlement to the signed receiving node.');
 const integration=await createSponsorIntegration(fixture.pool,fixture.organizer,fixture.programme,{name:'Receive-ready staging',spendingLimit:'500',offers:[{offerId:fixture.offer}],returnUrl:origin+'/'});
 writeFileSync(identityFile,JSON.stringify({origin,secret:integration.secret,signingKey:randomBytes(32).toString('base64url')}),{mode:0o600,flag:'wx'});
 fixture.registry.release();
 await Promise.all([fixture.pool.end(),fixture.providerDb.end()]);
}
const integration=JSON.parse(readFileSync(identityFile,'utf8'));
if(integration.origin!==origin)throw Error('Staging integration origin changed');
process.env.TWILLBY_HANDOFF_SIGNING_KEY=integration.signingKey;
const pool=new pg.Pool({connectionTimeoutMillis:2000});
const api=express();
api.use(express.json());
api.post('/api/sponsor-integrations/:kind{/:action}',async(req,res)=>{
 if(req.get('authorization')!=='Bearer '+integration.secret)return res.sendStatus(401);
 try {
  if(req.params.kind==='session'){
   const session=await issueSponsoredSession(pool,integration.secret,req.body,false);
   if(!session.code)return res.json({caseId:session.caseId});
   return res.json({caseId:session.caseId,expiresAt:session.expiresAt,url:origin+'/app/sponsored#handoff='+session.code});
  }
  if(req.params.action==='status')return res.json(await sponsorHandoff(pool,integration.secret,req.body.requestKey,true));
  if(req.params.action==='milestone')return res.json(await recordSponsorMilestone(pool,integration.secret,req.body));
  return res.sendStatus(404);
 } catch(error) {
  const status=error.message==='Sponsor handoff unavailable'?404:409;
  return res.status(status).json({error:error.message});
 }
});
api.get('/app/sponsored',(_req,res)=>res.type('html').send('<h1>Open your sponsored staging case</h1><button id="accept">Accept case</button><script>document.querySelector("#accept").onclick=async()=>{const code=location.hash.slice(9);const r=await fetch("/exchange",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({code})});if(r.ok)location.href="/"}</script>'));
api.post('/exchange',async(req,res)=>{try{await exchangeSponsoredCode(pool,req.body.code);res.sendStatus(204);}catch{res.sendStatus(400);}});
const internal=api.listen(0,'127.0.0.1');
await new Promise(resolve=>internal.once('listening',resolve));
const fixtureSponsor=sponsorClient('http://127.0.0.1:'+internal.address().port,integration.secret);
const assistanceFile=process.env.RR_STAGE_ASSISTANCE_FILE;
let assistanceRoutes;
let sponsor=fixtureSponsor;
const {rows:[fixtureProgramme]}=await pool.query(`SELECT c.name AS sponsor_name FROM sponsor_integrations i
  JOIN programmes p ON p.id=i.programme_id JOIN communities c ON c.id=p.community_id
  WHERE i.secret_hash=$1`,[createHash('sha256').update(integration.secret).digest('hex')]);
let programme=fixtureProgramme?.sponsor_name;
if(assistanceFile){
 const assisted=JSON.parse(readFileSync(assistanceFile,'utf8'));
 if(typeof assisted.sponsorName!=='string'||!assisted.sponsorName.trim())throw Error('Missing assisted sponsor identity');
 programme=assisted.sponsorName;
 const assistanceSponsor=sponsorClient(assisted.apiOrigin??assisted.origin,assisted.secret);
 assistanceRoutes=new DatabaseSync(join(directory,'assistance-routes.sqlite'));
 assistanceRoutes.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS assistance_requests (request_key TEXT PRIMARY KEY)');
 const select=assistanceRoutes.prepare('SELECT 1 FROM assistance_requests WHERE request_key=?');
 const bind=assistanceRoutes.prepare('INSERT OR IGNORE INTO assistance_requests (request_key) VALUES (?)');
 sponsor=async(path,input)=>{
  if(path==='session'&&!input.acceptWithoutSession){
   // A previously accepted local case keeps its original authority.
   try{
    const existing=await fixtureSponsor('handoff/status',{requestKey:input.requestKey});
    if(existing.accepted||existing.verified_at)return fixtureSponsor(path,input);
   }catch(error){
    if(error.code!=='twillby_rejected_404')throw error;
   }
   bind.run(input.requestKey);
  }
  return (select.get(input.requestKey)?assistanceSponsor:fixtureSponsor)(path,input);
 };
}
const rpc=fiberClient(process.env.RR_STAGE_RPC);
const verifier=await openVerifier({rpc,sponsor,settings,database:join(directory,'cases.sqlite')});
const web=createApp({verifier,sponsor,settings,database:join(directory,'web.sqlite'),accessCode:readFileSync(join(directory,'access.txt'),'utf8').trim(),origin,programme,invitationFile:process.env.RR_STAGE_INVITATIONS_FILE,browserNodeDir:join(directory,'browser'),browserNodeConnect:"wss: https://testnet.ckbapp.dev"});
const handler=web.listeners('request')[0];
const serve=(req,res)=>{
 if(req.method==='GET'&&req.url==='/health'){
  void Promise.all([pool.query('SELECT 1'),rpc('node_info')]).then(
   ()=>res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}).end('{"ok":true}'),
   ()=>res.writeHead(503,{'content-type':'application/json','cache-control':'no-store'}).end('{"ok":false}'),
  );
  return;
 }
 if(/^\/(?:app\/sponsored|exchange)(?:$|[?#])/.test(req.url))return api(req,res);
 handler(req,res);
};
const server=tls?createHttpsServer(tls,serve):createHttpServer(serve);
const upgraded=new Set();
server.on('upgrade',(req,socket,head)=>{
 if(req.url!=='/'||req.headers.origin!==origin){socket.destroy();return;}
 upgraded.add(socket);
 socket.once('close',()=>upgraded.delete(socket));
 const upstream=connect(Number(process.env.RR_STAGE_P2P_PORT),'127.0.0.1',()=>{
  const headers=req.rawHeaders.reduce((lines,value,index,all)=>index%2?lines:lines+value+': '+all[index+1]+'\r\n','');
  upstream.write(req.method+' '+req.url+' HTTP/1.1\r\n'+headers+'\r\n');
  if(head.length)upstream.write(head);
  socket.pipe(upstream).pipe(socket);
 });
 upstream.on('error',()=>socket.destroy());
 socket.on('error',()=>upstream.destroy());
 socket.on('close',()=>upstream.destroy());
});
server.listen(Number(process.env.RR_STAGE_LISTEN_PORT??stageUrl.port),'127.0.0.1',()=>console.log('Local HTTPS Pudge staging '+origin));
async function stop(){
 const drained=new Promise(resolve=>server.close(resolve));
 for(const socket of upgraded)socket.destroy();
 await drained;
 await new Promise(resolve=>internal.close(resolve));
 verifier.close();
 assistanceRoutes?.close();
 web.emit('close');
 await pool.end();
}
for(const signal of ['SIGTERM','SIGINT']){
 process.once(signal,()=>void stop().catch(()=>{
  console.error('Staging shutdown failed');
  process.exitCode=1;
 }));
}
