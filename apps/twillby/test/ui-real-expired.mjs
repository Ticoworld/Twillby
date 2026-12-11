// Real-backend expired benefit: publish a cycle that can be redeemed for only a few seconds, unlock it, open the customer's link,
// wait until redemption ends, then reload and read what the customer sees.  SEED=<seed.json> UI=http://127.0.0.1:18967 node test/ui-real-expired.mjs
import fs from 'node:fs';
import {chromium} from 'playwright-core';
const seed=JSON.parse(fs.readFileSync(process.env.SEED??'seed.json','utf8')),api=seed.origin,ui=process.env.UI??'http://127.0.0.1:18967';
const out='../../docs/evidence/screenshots/incentives/real-';
const call=async(path,method,body,headers={})=>{const r=await fetch(api+'/api'+path,{method,headers:{'Content-Type':'application/json',...(headers.Authorization?{}:{Origin:api}),...headers},body:body?JSON.stringify(body):undefined});return [r.status,await r.json().catch(()=>({})),r.headers.getSetCookie()];};
const [,,ck]=await call('/auth/sign-in/email','POST',{email:seed.founderEmail,password:seed.password});
const cookie=ck.map(x=>x.split(';')[0]).join('; ');
const offers=(await call('/commerce/programmes/'+seed.programme+'/offers','GET',undefined,{cookie}))[1].map(o=>({offerId:o.id}));
const secs=Number(process.env.WINDOW??25);
const [st,cycle]=await call('/commerce/programmes/'+seed.programme+'/activation/incentive-cycles','POST',{integration:{name:'Short benefit',spendingLimit:'2000000000',offers},activity:'order.completed',threshold:1,maxAwards:2,redeemBy:new Date(Date.now()+secs*1000).toISOString()},{cookie});
console.log('create',st,Object.keys(cycle).join(','),cycle.expiresAt??'');
if(st>=300)process.exit(1);
const key=cycle.secret,tag=Math.random().toString(16).slice(2,10),subject='customer-'+tag+'-abcdef01';
const post=(a,body)=>call('/sponsor-integrations/incentives/'+a,'POST',{cycleId:cycle.id,subject,...body},{Authorization:'Bearer '+key});
const ev=await post('events',{eventId:'order-'+tag+'-0001-paid',activity:'order.completed'});console.log('event',ev[0],JSON.stringify(ev[1]));
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const ctx=await b.newContext({viewport:{width:390,height:900},reducedMotion:'reduce'}),p=await ctx.newPage();
const h=(await post('handoff',{}))[1];await p.goto(h.url.replace(api,ui));
await p.getByRole('heading',{name:/You unlocked help paid for by/}).waitFor({timeout:20000});console.log('live before expiry');
await p.waitForTimeout((secs+3)*1000);
console.log('status after:',(await post('status',{}))[1].state);
await p.reload();await p.waitForTimeout(1500);
console.log('heading:',await p.locator('h1').first().textContent(),'| uses buttons:',await p.getByRole('button',{name:'Use'}).count());
await p.screenshot({path:out+'7-expired.png',fullPage:true});
const h2=await post('handoff',{});console.log('fresh handoff after expiry:',h2[0],JSON.stringify(h2[1]).slice(0,120));
if(h2[1].url){const q=await ctx.newPage();await q.goto(h2[1].url.replace(api,ui));await q.waitForTimeout(1500);console.log('fresh link shows:',(await q.locator('h1').first().textContent().catch(()=>'(none)')),'|',(await q.locator('body').innerText()).slice(0,160).replace(/\n/g,' / '));await q.screenshot({path:out+'8-expired-fresh.png',fullPage:true});}
await b.close();
