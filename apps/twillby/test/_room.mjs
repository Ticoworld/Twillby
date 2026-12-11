import fs from 'node:fs';
import {chromium} from 'playwright-core';
const seed=JSON.parse(fs.readFileSync('../../.runtime/founder-review-scenarios.json','utf8')),L=JSON.parse(fs.readFileSync('../../.runtime/combined-review-links.json','utf8')),ui='http://127.0.0.1:18967',o='../../docs/evidence/screenshots/product-10b/';
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-fake-device-for-media-stream']});
const ctx=await b.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}); // no media permission granted
const C=await ctx.newPage();C.setDefaultTimeout(25000);await C.goto(ui+'/');
await C.evaluate(async([e,x])=>fetch('/api/auth/sign-in/email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:e,password:x})}),[seed.customerEmail,seed.password]);
const txt=async n=>(await C.locator('body').innerText()).replace(/\s+/g,' ').slice(0,n);
await C.goto(ui+'/app/benefit/'+L.cycle);await C.waitForTimeout(2000);
console.log('pass',await txt(300));
const resume=C.getByRole('button',{name:/Resume session|Choose a service/});await resume.click();await C.waitForTimeout(3000);
if(await C.getByRole('button',{name:'Use'}).count()){await C.locator('div,li,article').filter({hasText:'SUSD live training'}).filter({has:C.getByRole('button',{name:'Use'})}).last().getByRole('button',{name:'Use'}).click();await C.waitForTimeout(3000);}
console.log('case',await txt(1400));await C.screenshot({path:o+'room-case-m.png',fullPage:true});
await C.getByRole('button',{name:/Join session|Rejoin session/}).click();await C.waitForTimeout(6000);
console.log('after join (no mic permission):',await txt(900));await C.screenshot({path:o+'room-denied-m.png',fullPage:true});
await b.close();
