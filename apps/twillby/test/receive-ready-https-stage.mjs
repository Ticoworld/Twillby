import {createServer as createHttpsServer} from 'node:https';
import {createServer as createHttpServer} from 'node:http';
import {connect} from 'node:net';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import express from 'express';
import {commerceFixture} from './commerce-fixture.mjs';
import {defineMilestone} from '../build/activation-outcomes.js';
import {createSponsorIntegration,issueSponsoredSession,sponsorHandoff,recordSponsorMilestone} from '../build/customer-activation.js';
import {exchangeSponsoredCode} from '../build/sponsored-session-store.js';
import {createApp} from '../../../examples/receive-ready/web.mjs';
import {openVerifier,fiberClient,sponsorClient} from '../../../examples/receive-ready/verifier.mjs';

const directory=process.env.RR_STAGE_DIR;
const origin=process.env.RR_STAGE_ORIGIN;
const stageUrl=new URL(origin);
const tunneled=process.env.RR_STAGE_TUNNEL==='1';
if(stageUrl.protocol!=='https:'||stageUrl.origin!==origin||!(tunneled?/^[a-z0-9-]+[.]trycloudflare[.]com$/.test(stageUrl.hostname):['localhost','127.0.0.1'].includes(stageUrl.hostname)))throw Error('Expected a loopback or temporary tunnel HTTPS origin');
const tls=tunneled?undefined:{key:readFileSync(join(directory,'key.pem')),cert:readFileSync(join(directory,'cert.pem'))};
if(process.env.TWILLBY_TEST_DATABASE!=='1'||process.env.PGDATABASE!=='twillby_activation_test'||process.env.PGHOST!=='127.0.0.1')throw Error('Isolated staging database required');
const fixture=await commerceFixture('session','pudge-testnet');
process.env.TWILLBY_ORIGIN=origin;
process.env.TWILLBY_HANDOFF_SIGNING_KEY=randomBytes(32).toString('base64url');
const settings={twillbyOrigin:origin,issue:'Receive-ready',outboundAmount:process.env.RR_STAGE_OUTBOUND,inboundAmount:process.env.RR_STAGE_INBOUND,maxFee:'0',invoiceSeconds:1800,acceptAfterSettlement:true};
await defineMilestone(fixture.pool,fixture.organizer,fixture.programme,'Verify the paid challenge invoice and native return settlement to the signed receiving node.');
const integration=await createSponsorIntegration(fixture.pool,fixture.organizer,fixture.programme,{name:'Receive-ready staging',spendingLimit:'500',offers:[{offerId:fixture.offer}],returnUrl:origin+'/'});
const api=express();
api.use(express.json());
api.post('/api/sponsor-integrations/:kind{/:action}',async(req,res)=>{
 if(req.get('authorization')!=='Bearer '+integration.secret)return res.sendStatus(401);
 try {
  if(req.params.kind==='session'){
   const session=await issueSponsoredSession(fixture.pool,integration.secret,req.body,false);
   if(!session.code)return res.json({caseId:session.caseId});
   return res.json({caseId:session.caseId,expiresAt:session.expiresAt,url:origin+'/app/sponsored#handoff='+session.code});
  }
  if(req.params.action==='status')return res.json(await sponsorHandoff(fixture.pool,integration.secret,req.body.requestKey,true));
  if(req.params.action==='milestone')return res.json(await recordSponsorMilestone(fixture.pool,integration.secret,req.body));
  return res.sendStatus(404);
 } catch(error) {
  const status=error.message==='Sponsor handoff unavailable'?404:409;
  return res.status(status).json({error:error.message});
 }
});
api.get('/app/sponsored',(_req,res)=>res.type('html').send('<h1>Open your sponsored staging case</h1><button id="accept">Accept case</button><script>document.querySelector("#accept").onclick=async()=>{const code=location.hash.slice(9);const r=await fetch("/exchange",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({code})});if(r.ok)location.href="/"}</script>'));
api.post('/exchange',async(req,res)=>{try{await exchangeSponsoredCode(fixture.pool,req.body.code);res.sendStatus(204);}catch{res.sendStatus(400);}});
const internal=api.listen(0,'127.0.0.1');
await new Promise(resolve=>internal.once('listening',resolve));
const sponsor=sponsorClient('http://127.0.0.1:'+internal.address().port,integration.secret);
const verifier=await openVerifier({rpc:fiberClient(process.env.RR_STAGE_RPC),sponsor,settings,database:join(directory,'cases.sqlite')});
const web=createApp({verifier,sponsor,settings,database:join(directory,'web.sqlite'),accessCode:readFileSync(join(directory,'access.txt'),'utf8').trim(),origin,browserNodeDir:join(directory,'browser'),browserNodeConnect:"wss: https://testnet.ckbapp.dev"});
const handler=web.listeners('request')[0];
const serve=(req,res)=>{
 if(/^\/(?:app\/sponsored|exchange)(?:$|[?#])/.test(req.url))return api(req,res);
 handler(req,res);
};
const server=tls?createHttpsServer(tls,serve):createHttpServer(serve);
server.on('upgrade',(req,socket,head)=>{
 if(req.url!=='/'||req.headers.origin!==origin){socket.destroy();return;}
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
