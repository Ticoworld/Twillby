// Real-backend walk of an incentive cycle: the founder publishes a benefit in the UI, a stand-in sponsor server reports verified
// activity, the customer redeems on a phone viewport, then returns with a fresh link.  Same setup as ui-real-sponsored.mjs.
import fs from 'node:fs';
import {chromium} from 'playwright-core';
const seed=JSON.parse(fs.readFileSync(process.env.SEED??'seed.json','utf8')),api=seed.origin,ui=process.env.UI??'http://127.0.0.1:18967';
const out='../../docs/evidence/screenshots/incentives/real-';
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const p=await (await b.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'})).newPage();
await p.goto(ui+'/');
await p.evaluate(async([e,x])=>fetch('/api/auth/sign-in/email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:e,password:x})}),[seed.founderEmail,seed.password]);
await p.goto(ui+'/app/organizer?tab=benefits');
await p.getByRole('heading',{name:'Reward customers who keep succeeding with you'}).waitFor({timeout:20000});
await p.getByRole('button',{name:'Complete a purchase'}).click();
await p.getByLabel('How many times').fill('2');await p.getByLabel('Most each customer can use (CKB)').fill('20');await p.getByLabel('Customers who can unlock').fill('5');
await p.getByRole('button',{name:'Publish benefit'}).click();
await p.getByRole('heading',{name:'Your benefit is live'}).waitFor({timeout:30000});
const key=(await p.locator('.secret code').first().textContent()).trim();
const cycle=(await p.locator('code').filter({hasText:/^[0-9a-f-]{36}$/}).first().textContent()).trim();
const tag=Math.random().toString(16).slice(2,10),subject='customer-'+tag+'-abcdef01';
const post=async(a,body)=>{const r=await fetch(api+'/api/sponsor-integrations/incentives/'+a,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({cycleId:cycle,subject,...body})});return [r.status,await r.json()];};
for(const n of [1,2]){const [st,r]=await post('events',{eventId:'order-'+tag+'-000'+n+'-paid',activity:'purchase.completed'});console.log('event',n,st,r.progress+'/'+r.threshold,r.state);}
const open=async(url)=>{const ctx=await b.newContext({viewport:{width:390,height:900},reducedMotion:'reduce'});const q=await ctx.newPage();await q.goto(url.replace(api,ui));return q;};
const [,h1]=await post('handoff',{});let q=await open(h1.url);
await q.getByRole('heading',{name:/You unlocked help paid for by/}).waitFor({timeout:20000});
await q.getByRole('button',{name:'Use'}).first().click();await q.getByText('Your guide').first().waitFor({timeout:30000});
const [,h2]=await post('handoff',{});console.log('same case on return:',h2.caseId===h1.caseId);
q=await open(h2.url);await q.getByRole('heading',{name:/You unlocked help paid for by/}).waitFor({timeout:20000});
console.log('history kept:',await q.getByText('Your guide').count()>0);await q.waitForTimeout(1000);await q.screenshot({path:out+'6-returning.png',fullPage:true});
await b.close();
