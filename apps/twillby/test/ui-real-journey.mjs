// Real funded-review journey. Launcher at LAUNCH (default 19028) issues scoped cases; the UI under test is served by frontend-proxy on UI (default 19040) in front of APP (19027).
// node test/frontend-proxy.mjs 19040 http://127.0.0.1:19027 ; node test/ui-real-journey.mjs d|m
import {chromium} from 'playwright-core';
const L=process.env.LAUNCH??'http://127.0.0.1:19028',APP=process.env.APP??'http://127.0.0.1:19027',UI=process.env.UI??'http://127.0.0.1:19040',vn=process.argv[2]??'m';
const vp=vn==='m'?{width:390,height:844}:{width:1280,height:900},out='../../docs/evidence/screenshots/product-12b/live/';
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const ctx=await b.newContext({viewport:vp,reducedMotion:'reduce'});
await ctx.route(u=>u.origin===APP,r=>r.continue({url:r.request().url().replace(APP,UI)}));
const p=await ctx.newPage();p.setDefaultTimeout(45000);const reqs=[];p.on('response',r=>{if(r.url().includes('/receipt'))reqs.push(r.status())});
const shot=async n=>{await p.waitForTimeout(900);await p.screenshot({path:out+n+'-'+vn+'.png',fullPage:true});};
const txt=async()=>(await p.locator('body').innerText()).replace(/\s+/g,' ');
let f=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)f++;};
await p.goto(L+'/');await p.getByRole('button',{name:'Create fresh sponsored case'}).click();
await p.waitForURL(u=>u.href.startsWith(APP),{timeout:30000});const h=p.url();await p.goto(h.replace(APP,UI));await p.waitForTimeout(3500);
console.log('at',p.url().replace(/#.*/,''));await shot('1-arrive');let t=await txt();ok(!/Unavailable/.test(t),'no "Unavailable" amount shown on arrival');console.log('ARRIVE',t.slice(0,500));
ok(!/unstuck|Resolved\. Here/i.test(t),'fresh case not described as resolved');
ok(!(await p.locator('.sp-receipt').count()),'no receipt before anything is delivered');
// interruption: reload before acting
await p.reload();await p.getByText(/You pay/).first().waitFor({timeout:20000}).catch(()=>{});ok(/covered by|Your task|You pay/i.test(await txt()),'reload before acting keeps the case');
await p.evaluate(()=>0);
const offers=await p.locator('.sp-offer').allInnerTexts();console.log('OFFERS',offers.map(x=>x.split('\n')[0]).join(' | '));
await p.locator('.sp-offer',{hasText:/Review inventory replay guide/}).first().getByRole('button').click();
await p.locator('.sp-doc').first().waitFor({timeout:90000});await shot('2-delivered');
await p.waitForTimeout(2500);t=await txt();console.log('DELIVERED',t.slice(0,1500));
ok(await p.locator('.sp-receipt').count()===1,'receipt shown after delivery');
ok(/Payment/.test(t)&&/(settled|settling)/i.test(t),'receipt states payment status from the server');
ok(/Not verified yet/.test(t),'unverified: says not verified');
ok(!/unstuck|Resolved\./i.test(t.replace('Did this get you unstuck?','')),'never calls an unverified customer unstuck/resolved');
await p.reload();await p.waitForTimeout(3500);await shot('3-reloaded');t=await txt();
ok(await p.getByText('Your guide').count()>0&&/Not verified yet/.test(t),'reload after payment restores the guide and receipt');
// feedback
await p.getByRole('button',{name:'Save my answer'}).click({timeout:20000});await p.getByText('You said this is resolved').waitFor({timeout:20000}).catch(()=>{});await p.waitForTimeout(800);t=await txt();
ok(/You said this is resolved/.test(t)&&/Not verified yet/.test(t)&&/Recorded separately/.test(t),'own answer saved and kept separate from verification');await shot('4-feedback');
// product verification via launcher
let vres='';for(let n=0;n<6;n++){const q=await ctx.newPage();await q.goto(L+'/');const btn=q.getByRole('button',{name:/Record test product verification/});
if(!await btn.count()){vres='no verification control';await q.close();break;}await btn.click();await q.waitForTimeout(2500);vres=(await q.locator('body').innerText()).replace(/\s+/g,' ').slice(0,160);await q.close();
if(!/returned \d{3}|unavailable|failed/i.test(vres))break;console.log('verification attempt',n+1,'->',vres);await new Promise(r=>setTimeout(r,8000));}
console.log('LAUNCHER verification result:',vres);
for(let i=0;i<4;i++){await p.reload();await p.waitForTimeout(3500);t=await txt();if(/Resolved\. Here/.test(t))break;}await shot('5-verified');console.log('VERIFIED',t.slice(0,1000));
ok(/Resolved\. Here is what happened/.test(t)&&/product confirmed it/.test(t),'after product event the receipt shows verified');
// interruption: tab closed, same browser returns through the launcher's Resume
await p.close();const r2=await ctx.newPage();await r2.goto(L+'/');const labels=await r2.getByRole('button').allInnerTexts();console.log('LAUNCHER buttons',labels.join(' | '));
const res=r2.getByRole('button',{name:/Resume this case/});if(await res.count()){await Promise.all([r2.waitForURL(u=>u.href.startsWith(APP),{timeout:30000,waitUntil:'commit'}),res.click()]);await r2.goto(r2.url().replace(APP,UI));await r2.getByRole('heading',{name:/Resolved. Here/}).waitFor({timeout:20000}).catch(()=>{});await r2.waitForTimeout(800);const rt=(await r2.locator('body').innerText()).replace(/\s+/g,' ');await r2.screenshot({path:out+'6-resumed-'+vn+'.png',fullPage:true});ok(/Resolved\. Here is what happened/.test(rt)&&/Your guide/.test(rt),'resumed case keeps guide, receipt and verified result');ok(!/Unavailable/.test(rt),'resumed page never shows an Unavailable amount');}else ok(false,'launcher offers Resume this case');
console.log('receipt responses',reqs.join(','));console.log(f+' failures');await b.close();process.exit(f?1:0);
