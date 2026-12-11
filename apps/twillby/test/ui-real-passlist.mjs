// Real-backend check of the authoritative merchant fields on the founder review stack:
// businessName on the customer's passes, the organizer-only pass list, and eventStatus/alreadyCounted on confirmation.
// SEED=<founder-review-scenarios.json> UI=http://127.0.0.1:18967 node test/ui-real-passlist.mjs
import fs from 'node:fs';
import {chromium} from 'playwright-core';
const seed=JSON.parse(fs.readFileSync(process.env.SEED,'utf8')),ui=process.env.UI??'http://127.0.0.1:18967';
const out='../../docs/evidence/screenshots/merchant-real/';fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const login=async(e,vp)=>{const p=await (await b.newContext({viewport:vp,reducedMotion:'reduce'})).newPage();await p.goto(ui+'/');await p.evaluate(async([e,x])=>fetch('/api/auth/sign-in/email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:e,password:x})}),[e,seed.password]);return p;};
const C=await login(seed.customerEmail,{width:390,height:844}),F=await login(seed.founderEmail,{width:1280,height:900});
const list=await C.evaluate(async()=>(await fetch('/api/commerce/merchant-benefits')).json());
console.log('passes',list.length,'businessName',list.map(x=>x.businessName));
if(!list.length||list.some(x=>!x.businessName))throw new Error('businessName missing');
await C.goto(ui+'/app/benefits');await C.getByText(list[0].businessName).first().waitFor({timeout:20000});await C.waitForTimeout(500);await C.screenshot({path:out+'13-passes-real.png',fullPage:true});
const earning=list.find(x=>!x.unlocked);if(!earning)throw new Error('no earning pass in this scenario');
await F.goto(ui+'/app/organizer?tab=benefits');
await F.getByRole('button',{name:/^Customers \(/}).first().click();await F.getByText(/Pass ending/).first().waitFor({timeout:20000});await F.waitForTimeout(400);await F.screenshot({path:out+'14-pass-list-real.png',fullPage:true});console.log('organizer pass list shown');
await F.goto(ui+'/app/organizer?tab=benefits&cycle='+earning.cycleId+'&pass='+earning.passId);await F.getByLabel('Customer’s pass').waitFor({timeout:20000});
const ref='qual-'+Date.now().toString(36);
const confirm=async()=>{await F.getByLabel('Customer’s pass').fill(earning.passId);const d=F.locator('summary',{hasText:'Receipt or order number'});if(!(await F.getByLabel('Optional').isVisible()))await d.click();await F.getByLabel('Optional').fill(ref);await F.getByRole('button',{name:'Confirm',exact:true}).click();};
await confirm();await F.getByText(/Confirmed\.|Unlocked\./).waitFor({timeout:20000});console.log('counted');
await confirm();await F.getByText('Already counted.').waitFor({timeout:20000});console.log('replay reported as already counted');await F.screenshot({path:out+'15-duplicate-real.png'});
await b.close();
