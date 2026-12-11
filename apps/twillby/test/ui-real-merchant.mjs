// Real-backend merchant journey: the business publishes a merchant-confirmed benefit in the UI, a customer joins on a phone viewport
// and keeps a pass, the business confirms visits by pasting the pass link, the customer unlocks and starts using the benefit.
// SEED=<seed.json> UI=http://127.0.0.1:18967 node test/ui-real-merchant.mjs
import fs from 'node:fs';
import {chromium} from 'playwright-core';
const seed=JSON.parse(fs.readFileSync(process.env.SEED??'seed.json','utf8')),api=seed.origin,ui=process.env.UI??'http://127.0.0.1:18967';
const out='../../docs/evidence/screenshots/merchant-real/';fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const signIn=async(p,e)=>{await p.goto(ui+'/');await p.evaluate(async([e,x])=>fetch('/api/auth/sign-in/email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:e,password:x})}),[e,seed.password]);};
const F=await (await b.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'})).newPage();
const shot=async(p,n)=>{await p.waitForTimeout(600);await p.screenshot({path:out+n+'.png',fullPage:true});};
await signIn(F,seed.founderEmail);await F.goto(ui+'/app/organizer?tab=benefits');
await F.getByRole('heading',{name:'Bring customers back with a benefit they earn'}).waitFor({timeout:20000});
await F.getByRole('button',{name:/New benefit|Create the first benefit/}).first().click();
await F.getByRole('button',{name:'Come back and use the product'}).click();
await F.getByLabel('What customers see').fill('Visit the shop');
await F.getByLabel('How many times').fill('3');await F.getByLabel('Most each customer can use (CKB)').fill('0.002');await F.getByLabel('Customers who can unlock').fill('3');
await shot(F,'1-form');
await F.getByRole('button',{name:'Publish benefit'}).click();
await F.getByText('Your benefit is live.').waitFor({timeout:30000});await shot(F,'2-share');
const link=(await F.locator('code').first().textContent()).trim().replace(/^https?:\/\/[^/]+/,ui);const cycle=link.split('/').pop();console.log('join link',link);
await F.getByRole('button',{name:'Done'}).click();
// customer
const cctx=await b.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}),C=await cctx.newPage();
await signIn(C,seed.customerEmail);await C.goto(link);
await C.getByRole('img',{name:'Your pass code'}).waitFor({timeout:20000});await C.getByText('3 more times to unlock').first().waitFor();await shot(C,'3-pass');
const status=await C.evaluate(async c=>(await fetch('/api/commerce/merchant-benefits/'+c)).json(),cycle);const passId=status.passId;console.log('pass',passId.slice(0,8),status.state);
// merchant confirms by pasting the link the QR carries
const confirmUrl=ui+'/app/organizer?tab=benefits&cycle='+cycle+'&pass='+passId;
const confirm=async(ref)=>{await F.getByRole('button',{name:'Confirm a visit'}).first().click().catch(()=>{});await F.getByLabel('Customer’s pass').fill(confirmUrl);if(ref){await F.locator('summary',{hasText:'Receipt or order number'}).click();await F.getByLabel('Optional').fill(ref);}await F.getByRole('button',{name:'Confirm',exact:true}).click();};
await confirm();await F.getByText('is at 1 of 3').waitFor({timeout:20000});await shot(F,'4-confirmed');
await C.getByText('2 more times to unlock').first().waitFor({timeout:15000});console.log('customer saw progress live');await shot(C,'5-progress');
await F.getByLabel('Customer’s pass').fill(confirmUrl);await F.getByRole('button',{name:'Confirm',exact:true}).click();await F.getByText('is at 2 of 3').waitFor();
await F.getByLabel('Customer’s pass').fill(confirmUrl);await F.locator('summary',{hasText:'Receipt or order number'}).click();await F.getByLabel('Optional').fill('receipt-9001');await F.getByRole('button',{name:'Confirm',exact:true}).click();await F.getByText('Unlocked.').waitFor();
await F.getByLabel('Customer’s pass').fill(confirmUrl);await F.getByLabel('Optional').fill('RECEIPT-9001');await F.getByRole('button',{name:'Confirm',exact:true}).click();
await F.getByText('Already counted.').waitFor();console.log('server reported duplicate (eventStatus)');await shot(F,'6-unlocked');
await C.getByRole('heading',{name:'You unlocked a benefit'}).waitFor({timeout:15000});await shot(C,'7-unlocked');console.log('customer unlocked');
await C.getByRole('button',{name:'Choose a service'}).click();
await C.getByRole('heading',{name:/You unlocked help paid for by/}).waitFor({timeout:20000});await shot(C,'8-redeem');
await C.getByRole('button',{name:'Use'}).first().click();await C.getByText('Your guide').first().waitFor({timeout:40000});await shot(C,'9-used');console.log('benefit used');
// home lists the pass
await C.goto(ui+'/app');await C.getByText('Visit the shop').first().waitFor({timeout:15000});await shot(C,'10-home');
await F.getByRole('button',{name:'Done'}).click();await F.getByRole('button',{name:/^Customers \(/}).first().click();await F.getByText(/Pass ending/).first().waitFor({timeout:20000});await F.getByText('Unlocked',{exact:true}).first().waitFor();await shot(F,'12-customers');console.log('organizer pass list ok');await F.getByRole('button',{name:'Done'}).click();await F.getByText(/1 of 3/).first().waitFor({timeout:20000});await shot(F,'11-programme');
console.log('programme',await F.locator('.mcard').first().innerText().then(t=>t.replace(/\n+/g,' | ').slice(0,300)));
await b.close();
