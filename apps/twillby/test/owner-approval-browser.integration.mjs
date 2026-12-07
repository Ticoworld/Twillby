import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {chromium} from 'playwright-core';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {ownerApprovalPage,ownerApprovalScript} from '../build/owner-approval-page.js';
import {ownerRootBoundary} from '../build/owner-http-boundary.js';
test('separate owner window displays exact cap and isolates permission',{timeout:30000},async()=>{
 const product=express(),owner=express(),secret=randomBytes(32).toString('hex');let productOrigin,ownerOrigin,calls=0;
 product.get('/',(_req,res)=>res.type('html').send('<button id="open">Open account</button>'));
 const ps=product.listen(0,'127.0.0.1');await new Promise(r=>ps.once('listening',r));productOrigin='http://127.0.0.1:'+ps.address().port;
 owner.get('/wallet',(_req,res)=>res.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'").type('html').send(ownerApprovalPage));
 owner.get('/wallet.js',(_req,res)=>res.type('js').send(ownerApprovalScript(productOrigin)));
 owner.use(express.json());owner.post('/authorize',(req,res,next)=>ownerRootBoundary(ownerOrigin,secret)(req,res,next),(req,res)=>{calls++;res.json({grant:{cap:req.body.terms.cap},consentToken:'mock-scoped-consent'});});
 const os=owner.listen(0,'127.0.0.1');await new Promise(r=>os.once('listening',r));ownerOrigin='http://127.0.0.1:'+os.address().port;
 const executablePath=[process.env.PROGRAMFILES&&join(process.env.PROGRAMFILES,'Google/Chrome/Application/chrome.exe'),process.env['PROGRAMFILES(X86)']&&join(process.env['PROGRAMFILES(X86)'],'Microsoft/Edge/Application/msedge.exe')].find(p=>p&&existsSync(p));assert.ok(executablePath);
 const browser=await chromium.launch({headless:true,executablePath});
 try{
  const context=await browser.newContext(),page=await context.newPage();await page.goto(productOrigin);
  await page.evaluate(url=>{document.getElementById('open').onclick=()=>{window.approval=window.open(url);};window.received=null;window.addEventListener('message',event=>{if(event.source===window.approval&&event.data.type==='owner-ready')window.approval.postMessage({type:'owner-request',nonce:'fresh-test',path:'/authorize',body:{terms:{cap:'200000',rate:'100000',maxFee:'0',providerKey:'03-test-provider',expiresAt:'test-expiry'},confirm:true}},new URL(url).origin);if(event.data.type==='owner-result')window.received=event.data;});},ownerOrigin+'/wallet');
  const pending=context.waitForEvent('page');await page.click('#open');const wallet=await pending;
  await wallet.waitForFunction(()=>!document.getElementById('approve').disabled);
  assert.match(await wallet.locator('#terms').innerText(),/0.00200000 CKB/);assert.equal(calls,0);
  assert.equal(await page.evaluate(()=>{try{return Boolean(window.approval.document);}catch{return false;}}),false);
  await wallet.fill('#permission',secret);await wallet.click('#approve');await page.waitForFunction(()=>window.received);
  assert.equal(calls,1);assert.equal(await page.evaluate(()=>JSON.stringify(window.received).includes('mock-scoped-consent')),true);
  assert.equal(await wallet.inputValue('#permission'),'');
 }finally{await browser.close();ps.closeAllConnections();os.closeAllConnections();await Promise.all([new Promise(r=>ps.close(r)),new Promise(r=>os.close(r))]);}
});
