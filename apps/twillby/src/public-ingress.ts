import { consumerPath } from './consumer-routes.js';
import express from 'express';import http from 'node:http';import {isIP} from 'node:net';
export type PublicIngressOptions={origin:string;application:string;webhooks?:Record<string,string>};
const loopback=(value:string)=>{const u=new URL(value);if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||u.username||u.password||u.search||u.hash)throw Error('Private loopback ingress target required');return u;};
/** Fixed product and signed-webhook destinations only. Never a general proxy. */
export function publicIngress(options:PublicIngressOptions){
 const origin=new URL(options.origin);if(origin.protocol!=='https:'||origin.origin!==options.origin)throw Error('Exact public HTTPS origin required');
 const application=loopback(options.application);if(application.pathname!=='/')throw Error('Application root required');
 const webhooks=Object.fromEntries(Object.entries(options.webhooks??{}).map(([name,url])=>{if(!/^[a-z0-9-]{1,64}$/.test(name))throw Error('Invalid webhook identity');const target=loopback(url);if(target.pathname!=='/webhooks/livekit')throw Error('Signed LiveKit webhook target required');return [name,target];}));
 const app=express();app.disable('x-powered-by');
 app.use((req,res)=>{
  if(req.headers.host!==origin.host)return res.status(421).end();
  res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Strict-Transport-Security':'max-age=86400','X-Frame-Options':'DENY'});
  let path:string;try{path=decodeURIComponent(req.path);}catch{return res.status(400).end();}
  if(path.includes('%')||path.includes('\\')||path.includes('..')||/\r|\n/.test(path))return res.status(400).end();
  // Only the private tunnel process reaches this listener. Require its actual
  // external TLS scheme; never upgrade an HTTP mutation by rewriting a header.
  if(req.get('x-forwarded-proto')!=='https'){
   if(['GET','HEAD'].includes(req.method))return res.redirect(308,options.origin+req.originalUrl);
   return res.status(403).end();
  }
  const webhook=path.match(/^\/webhooks\/livekit\/([a-z0-9-]+)$/),target=webhook?webhooks[webhook[1]]:application;
  if(webhook){if(!target||req.method!=='POST')return res.status(404).end();if(!req.get('authorization'))return res.status(403).end();if(Number(req.get('content-length')??'0')>131072||!['identity',undefined].includes(req.get('content-encoding')))return res.status(413).end();}
  else{
   if(path==='/api/public-readiness'||path.startsWith('/api/qualification')||path.startsWith('/wallet')||path.startsWith('/rpc'))return res.status(404).end();
   const api=path.startsWith('/api/'),asset=req.method==='GET'&&(path==='/'||consumerPath.test(path)||path.startsWith('/assets/')||path.startsWith('/icons/')||['/manifest.webmanifest','/service-worker.js','/favicon.ico','/sponsor-integration.md','/incentive-integration.md','/og.png'].includes(path));
   if(!api&&!asset)return res.status(404).end();
   const sponsorHandoff=req.method==='POST'&&['/api/sponsor-integrations/handoff','/api/sponsor-integrations/handoff/status','/api/sponsor-integrations/handoff/milestone','/api/sponsor-integrations/session','/api/sponsor-integrations/session/revoke','/api/sponsor-integrations/incentives/events',
    '/api/sponsor-integrations/incentives/status','/api/sponsor-integrations/incentives/handoff'].includes(path)&&
    !req.get('origin')&&!req.get('cookie')&&/^Bearer [A-Za-z0-9_-]{43}$/.test(req.get('authorization')??'');
   if(['POST','PUT','PATCH','DELETE'].includes(req.method)&&req.get('origin')!==options.origin&&!sponsorHandoff)return res.status(403).end();
  }
  const headers={...req.headers,host:origin.host,'x-forwarded-proto':'https','x-forwarded-host':origin.host};
  const clientIp=req.get('cf-connecting-ip');
  for(const name of ['connection','proxy-authorization','proxy-authenticate','upgrade','transfer-encoding','x-forwarded-for','forwarded','cf-connecting-ip','x-twillby-client-ip'])delete (headers as Record<string,unknown>)[name];
  // This loopback listener receives its public traffic only from the named tunnel.
  if(!webhook&&clientIp&&isIP(clientIp))(headers as Record<string,unknown>)['x-twillby-client-ip']=clientIp;
  const upstream=http.request({hostname:target.hostname,port:target.port,method:req.method,path:webhook?target.pathname:req.originalUrl,headers,timeout:20000},response=>{
   const incoming={...response.headers};delete incoming.connection;if(path.startsWith('/api/')||webhook)incoming['cache-control']='no-store';res.writeHead(response.statusCode??502,incoming);response.pipe(res);
  });upstream.on('timeout',()=>upstream.destroy());upstream.on('error',()=>{if(!res.headersSent)res.status(502).end();else res.destroy();});
  let bytes=0;req.on('data',chunk=>{bytes+=chunk.length;if(bytes>(webhook?131072:65536)){upstream.destroy();if(!res.headersSent)res.status(413).end();}});req.pipe(upstream);
 });return app;
}
