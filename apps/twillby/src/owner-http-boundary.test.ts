import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {randomBytes} from 'node:crypto';
import {Script} from 'node:vm';
import {ownerRootBoundary} from './owner-http-boundary.js';
import {ownerApprovalScript} from './owner-approval-page.js';
test('owner root permission is usable exclusively from the independent approval origin',async()=>{
 const app=express(),permission=randomBytes(32).toString('hex');
 app.post('/authorize',ownerRootBoundary('http://127.0.0.1:18419',permission),(_req,res)=>res.json({approved:true}));
 const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));
 const address=server.address() as {port:number};
 try{
  for(const origin of ['http://127.0.0.1:18884','null','https://attacker.invalid']){
   const response=await fetch('http://127.0.0.1:'+address.port+'/authorize',{method:'POST',headers:{origin,authorization:'Bearer '+permission}});assert.equal(response.status,403);
  }
  const response=await fetch('http://127.0.0.1:'+address.port+'/authorize',{method:'POST',headers:{origin:'http://127.0.0.1:18419',authorization:'Bearer '+permission}});assert.equal(response.status,200);
 }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
});
test('independent approval script compiles with an exact configured requester origin',()=>{new Script(ownerApprovalScript('http://127.0.0.1:18884'));});
