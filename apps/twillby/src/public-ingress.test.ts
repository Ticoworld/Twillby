import http from 'node:http';import {test} from 'node:test';import assert from 'node:assert/strict';import express from 'express';import {publicIngress} from './public-ingress.js';
test('restricted ingress enforces host/origin, denies private endpoints and forwards exact signed webhook bytes',async()=>{
 const backend=express();backend.use(express.text({type:'*/*'}));let calls=0,body='',header='';backend.use((req,res)=>{calls++;body=req.body;header=req.get('authorization')??'';res.json({path:req.path,protocol:req.get('x-forwarded-proto'),ip:req.get('x-twillby-client-ip')});});
 const b=backend.listen(0,'127.0.0.1');await new Promise<void>(r=>b.once('listening',r));const address=b.address() as {port:number},origin='https://qualified.example';const gateway=publicIngress({origin,application:'http://127.0.0.1:'+address.port,webhooks:{provider:'http://127.0.0.1:'+address.port+'/webhooks/livekit'}}).listen(0,'127.0.0.1');await new Promise<void>(r=>gateway.once('listening',r));const port=(gateway.address() as {port:number}).port,url='http://127.0.0.1:'+port;
 const send=(path:string,options:RequestInit={})=>new Promise<{status:number;json:()=>Promise<any>}>((resolve,reject)=>{const req=http.request(url+path,{method:options.method??'GET',headers:{host:'qualified.example','x-forwarded-proto':'https',...options.headers as Record<string,string>}},res=>{const chunks:Buffer[]=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode!,json:async()=>JSON.parse(Buffer.concat(chunks).toString())}));});req.on('error',reject);req.end(options.body as string|undefined);});
 try{
  assert.equal((await fetch(url+'/')).status,421);
  assert.equal((await send('/',{headers:{'x-forwarded-proto':'http'}})).status,308);
  assert.equal((await send('/api/communities',{method:'POST',headers:{origin,'x-forwarded-proto':'http'}})).status,403);
  for(const path of ['/rpc','/wallet','/api/public-readiness','/api/qualification/test-database','/authorize','/payment'])assert.equal((await send(path)).status,404);
  assert.equal((await send('/api/communities',{method:'POST',headers:{origin:'https://attacker.example'}})).status,403);assert.equal(calls,0);
  const id='10000000-0000-4000-8000-000000000001',detail='/app/communities/'+id+'/programmes/'+id+'/services/'+id;
  assert.equal((await (await send(detail)).json()).path,detail);
  assert.equal((await (await send(detail,{headers:{'x-twillby-client-ip':'192.0.2.17'}})).json()).ip,undefined);
  assert.equal((await (await send(detail,{headers:{'cf-connecting-ip':'203.0.113.5','x-twillby-client-ip':'192.0.2.17'}})).json()).ip,'203.0.113.5');
  assert.equal((await (await send(detail,{headers:{'cf-connecting-ip':'203.0.113.5, 192.0.2.17'}})).json()).ip,undefined);
  const invitation='/app/join/'+('Ab_-'.repeat(10)+'AbA');
  assert.equal((await (await send(invitation)).json()).path,invitation);
  assert.equal((await send('/app/join/too-short')).status,404);
  for(const path of ['/app/wallet/rpc','/app/communities/invalid','/app/qualification'])assert.equal((await send(path)).status,404);
  assert.equal((await send(detail,{method:'POST',headers:{origin}})).status,404);
  const app=await send('/api/communities',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{"name":"Fresh community"}'});assert.equal(app.status,200);assert.equal((await app.json()).protocol,'https');assert.equal(body,'{"name":"Fresh community"}');
  assert.equal((await send('/webhooks/livekit/provider',{method:'POST',body:'signed-raw'})).status,403);
  const webhook=await send('/webhooks/livekit/provider',{method:'POST',headers:{authorization:'signed-by-livekit','content-type':'application/json'},body:'{"event":"participant_left"}'});assert.equal(webhook.status,200);assert.equal((await webhook.json()).path,'/webhooks/livekit');assert.equal(body,'{"event":"participant_left"}');assert.equal(header,'signed-by-livekit');
  assert.equal((await send('/webhooks/livekit/unknown',{method:'POST',headers:{authorization:'signed-by-livekit'}})).status,404);
 }finally{gateway.closeAllConnections();b.closeAllConnections();await Promise.all([new Promise<void>(r=>gateway.close(()=>r())),new Promise<void>(r=>b.close(()=>r()))]);}
});
test('ingress configuration rejects arbitrary hosts, credentials and non-webhook forwarding',()=>{assert.throws(()=>publicIngress({origin:'https://example.test',application:'https://remote.invalid'}));assert.throws(()=>publicIngress({origin:'http://example.test',application:'http://127.0.0.1:1'}));assert.throws(()=>publicIngress({origin:'https://example.test',application:'http://127.0.0.1:1',webhooks:{provider:'http://127.0.0.1:2/payment'}}));});
