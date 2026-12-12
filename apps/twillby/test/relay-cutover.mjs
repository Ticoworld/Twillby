// Starts the Relay warehouse-cutover sandbox over HTTPS against the isolated cutover stack. CUTOVER_RUNTIME=runtime.json CUTOVER_CERT=cert.pem CUTOVER_KEY=key.pem node test/relay-cutover.mjs
import {createServer} from 'node:https';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {referenceApp} from '../../../examples/sponsor-relay/server.mjs';
const [runtimeFile,certFile,keyFile]=[process.env.CUTOVER_RUNTIME,process.env.CUTOVER_CERT,process.env.CUTOVER_KEY];
const info=JSON.parse(readFileSync(runtimeFile,'utf8'));
const relayOrigin=info.relayOrigin,appOrigin='https://twillby.review.invalid';
const actualFetch=globalThis.fetch;
globalThis.fetch=async (url,opts)=>{
 const u=new URL(url);
 if(u.origin!==appOrigin||!u.pathname.startsWith('/api/sponsor-integrations/'))return actualFetch(url,opts);
 const response=await actualFetch(info.origin+u.pathname+u.search,opts);
 if(!response.ok)return response;
 const body=await response.json();
 if(body.url){const h=new URL(body.url);body.url=appOrigin+h.pathname+h.hash;}
 return Response.json(body);
};
const code=randomBytes(32).toString('base64url');
const relay=referenceApp({origin:relayOrigin,twillby:appOrigin,sponsorSecret:info.secret,cookieKey:randomBytes(32).toString('base64url'),
 accessCodes:[randomBytes(32).toString('base64url')],sponsoredSessions:true,qualification:{code,secret:info.secret,repair:true}});
console.log('PASS_CODE '+code);
createServer({cert:readFileSync(certFile),key:readFileSync(keyFile)},(req,res)=>{
 const wh=res.writeHead;
 res.writeHead=function(status,headers){
  if(headers?.Location?.startsWith(appOrigin))headers={...headers,Location:info.origin+headers.Location.slice(appOrigin.length)};
  const policy=this.getHeader('Content-Security-Policy');
  if(typeof policy==='string')this.setHeader('Content-Security-Policy',policy.replaceAll(appOrigin,info.origin));
  return wh.call(this,status,headers);
 };
 relay.emit('request',req,res);
}).listen(Number(new URL(relayOrigin).port),'127.0.0.1',()=>console.log('Relay cutover ready on '+relayOrigin));
