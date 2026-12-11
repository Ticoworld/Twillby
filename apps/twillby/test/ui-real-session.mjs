// Real-stack paired SUSD live session: customer redeems an unlocked pass, provider opens the host room, both join with synthetic media.
// SEED=... LINKS=... node test/ui-real-session.mjs (spends one bounded test unit)
import fs from 'node:fs';
import {chromium} from 'playwright-core';
const seed=JSON.parse(fs.readFileSync('../../.runtime/founder-review-scenarios.json','utf8')),L=JSON.parse(fs.readFileSync('../../.runtime/combined-review-links.json','utf8')),ui='http://127.0.0.1:18967',o='../../docs/evidence/screenshots/journeys-real/';
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
const login=async(e,vp)=>{const p=await (await b.newContext({viewport:vp,reducedMotion:'reduce',permissions:['microphone','camera']})).newPage();p.setDefaultTimeout(25000);await p.goto(ui+'/');await p.evaluate(async([e,x])=>fetch('/api/auth/sign-in/email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:e,password:x})}),[e,seed.password]);return p;};
const txt=async(p,n=700)=>(await p.locator('body').innerText()).replace(/\s+/g,' ').slice(0,n);
const C=await login(seed.customerEmail,{width:390,height:844}),E=await login(L.providerEmail,{width:1280,height:900});
await C.goto(ui+'/app/benefit/'+L.cycle);await C.getByRole('button',{name:'Choose a service'}).click();await C.waitForTimeout(2500);
await C.locator('div,li,article').filter({hasText:'SUSD live training'}).filter({has:C.getByRole('button',{name:'Use'})}).last().getByRole('button',{name:'Use'}).click();await C.waitForTimeout(3000);
const path=C.url().replace(ui,'');console.log('url',path);
await C.getByRole('button',{name:'Join session'}).click();await C.waitForTimeout(1500);
await E.goto(ui+'/app/provider');await E.getByText('SUSD live training').first().click();await E.getByRole('button',{name:/Open host room/}).waitFor();
await E.getByRole('button',{name:/Open host room/}).click();await E.waitForTimeout(12000);
console.log('prov',await txt(E,900));await E.screenshot({path:o+'w9-provider-room.png'});console.log('cust',await txt(C,700));await C.screenshot({path:o+'w8-customer-room.png'});
await C.waitForTimeout(15000);console.log('cust later',await txt(C,700));await C.screenshot({path:o+'w10-customer-done.png',fullPage:true});await E.waitForTimeout(2000);console.log('prov later',await txt(E,900));await E.screenshot({path:o+'w11-provider-done.png',fullPage:true});
await b.close();
