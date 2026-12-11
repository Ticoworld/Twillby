// Real-backend walk of the ordinary sponsored journey as a customer who never signs up: arrive, use covered help, sponsor verifies,
// customer reports, link reuse, return with a fresh link, end the session.  Needs a seeded stack and a UI proxy:
//   node test/seed-frontend-scenarios.mjs <runtime.json> > seed.json ; node test/frontend-proxy.mjs 18967 http://127.0.0.1:18963
//   SEED=seed.json UI=http://127.0.0.1:18967 node test/ui-real-sponsored.mjs
import fs from 'node:fs';
import {chromium} from 'playwright-core';
const seed=JSON.parse(fs.readFileSync(process.env.SEED??'seed.json','utf8')),api=seed.origin,ui=process.env.UI??'http://127.0.0.1:18967';
const out=process.env.OUT??'../../docs/evidence/screenshots/sponsored-real/';fs.mkdirSync(out,{recursive:true});
let cookie='';
const call=async(p,d)=>{const r=await fetch(api+'/api'+p,{method:d===undefined?'GET':'POST',headers:{Origin:api,'Content-Type':'application/json',Cookie:cookie},...(d===undefined?{}:{body:JSON.stringify(d)})});const c=r.headers.getSetCookie();if(c.length)cookie=c.map(v=>v.split(';')[0]).join('; ');return [r.status,await r.json().catch(()=>({}))]};
await call('/auth/sign-in/email',{email:seed.founderEmail,password:seed.password});
const [,offers]=await call('/commerce/programmes/'+seed.programme+'/offers');
const [ks,key]=await call('/commerce/programmes/'+seed.programme+'/activation/integrations',{name:'Real walk '+Date.now(),spendingLimit:'20000000000',offers:offers.filter(o=>o.state==='published').map(o=>({offerId:o.id}))});
if(ks>=300)throw Error('integration '+ks+JSON.stringify(key));
const sponsor=async(path,body)=>{const r=await fetch(api+'/api/sponsor-integrations/'+path,{method:'POST',headers:{Authorization:'Bearer '+key.secret,'Content-Type':'application/json'},body:JSON.stringify(body)});return [r.status,await r.json().catch(()=>({}))];};
const tag=Math.random().toString(16).slice(2,10),requestKey='ticket-'+tag+'-0001-abcd',subject='customer-'+tag+'-abcdef01';
const issue='Sign-in loops after redirect\nAfter the OAuth callback the app sends the customer back to /login.';
const [s1,first]=await sponsor('session',{requestKey,subject,issue});console.log('session',s1,first.url?.slice(0,50),s1>=300?JSON.stringify(first):'');
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const open=async(url,w=390)=>{const ctx=await b.newContext({viewport:{width:w,height:900},reducedMotion:'reduce'});const p=await ctx.newPage();await p.goto(url.replace(api,ui));return [ctx,p];};
const shot=async(p,n)=>{await p.waitForTimeout(1200);await p.screenshot({path:out+n+'.png',fullPage:true});};
let [c1,p]=await open(first.url);
await p.getByRole('heading',{name:/Sign-in loops after redirect/}).waitFor({timeout:20000});await shot(p,'1-arrive');
const guide=p.locator('.sp-offer',{hasText:'troubleshooting guide'}).getByRole('button');
await guide.click();await p.getByText('Your guide').first().waitFor({timeout:30000});await shot(p,'2-guide');
const [s2,mile]=await sponsor('handoff/milestone',{caseId:first.caseId,requestKey,eventId:'replay-'+tag+'-abcdef',evidence:'Sign-in now completes and /app loads.'});console.log('milestone',s2,JSON.stringify(mile).slice(0,80));
await p.reload();await p.getByText(/confirmed this/).waitFor({timeout:20000});await shot(p,'3-verified');
// the used link
const [c2,p2]=await open(first.url);await p2.getByRole('heading',{name:/used or has expired/}).waitFor({timeout:20000});await shot(p2,'4-used-link');await c2.close();
// returning with a fresh link: same case, same history
const [s3,again]=await sponsor('session',{requestKey,subject,issue});console.log('reissue',s3,again.caseId===first.caseId?'same case':'DIFFERENT case');
const [c3,p3]=await open(again.url);await p3.getByRole('heading',{name:/Sign-in loops after redirect/}).waitFor({timeout:20000});
console.log('history kept:',await p3.getByText('Your guide').count()>0);await shot(p3,'5-returning');
await p3.getByRole('button',{name:/End this help session/}).click();await p3.getByRole('heading',{name:/session has ended/}).waitFor({timeout:20000});await shot(p3,'6-ended');
await b.close();console.log('done');
