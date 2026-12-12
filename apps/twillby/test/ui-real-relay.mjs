// Real Relay return-and-recovery journey against the private review Relay. Missing controls FAIL the run.
// node test/frontend-proxy.mjs 19040 http://127.0.0.1:19027 ; PASS_LINE=4 node test/ui-real-relay.mjs d|m
import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
const R=process.env.RELAY??'https://localhost:19033',APP=process.env.APP??'http://127.0.0.1:19027',UI=process.env.UI??'http://127.0.0.1:19040',vn=process.argv[2]??'m';
const PF=process.env.PASSES??'C:/Users/timot/.codex/worktrees/twillby-asset-qualification/Twillby/.runtime/review-relay/review-passes.txt';
const pass=readFileSync(PF,'utf8').split(/\r?\n/).filter(Boolean)[Number(process.env.PASS_LINE??4)-1];if(!pass)throw new Error('no pass line');
const vp=vn==='m'?{width:390,height:844}:{width:1280,height:900},out='../../docs/evidence/screenshots/product-12b/relay/';
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const ctx=await b.newContext({viewport:vp,reducedMotion:'reduce',ignoreHTTPSErrors:true});
await ctx.route(u=>u.origin===APP,r=>r.continue({url:r.request().url().replace(APP,UI)}));
const p=await ctx.newPage();p.setDefaultTimeout(150000);
const net=pg=>{const tag=u=>u.replace(/[?#].*/,'');pg.on('request',r=>{if(r.isNavigationRequest()||r.method()!=='GET')console.log('  req',r.method(),tag(r.url()))});
pg.on('requestfailed',r=>console.log('  FAILED',r.method(),tag(r.url()),r.failure()?.errorText));
pg.on('response',r=>{if(r.request().isNavigationRequest()||r.request().method()!=='GET'||r.status()>=400)console.log('  res',r.status(),r.request().method(),tag(r.url()),r.headers().location?'-> '+tag(r.headers().location):'')});
pg.on('framenavigated',f=>{if(f===pg.mainFrame())console.log('  nav',tag(f.url()))});pg.on('console',m=>{if(m.type()==='error')console.log('  console.error',m.text().slice(0,160))})};net(p);
const shot=async n=>{await p.waitForTimeout(900);await p.screenshot({path:out+n+'-'+vn+'.png',fullPage:true});};
const txt=async pg=>((await (pg??p).locator('body').innerText()).replace(/\s+/g,' '));
let f=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)f++;};
const need=async(loc,m)=>{const n=await loc.count();ok(n>0,'control present: '+m);if(!n)throw new Error('missing control: '+m);return loc.first();};
const home=async()=>{await p.goto(R+'/');};
try{
await home();await shot('1-relay-entry');
await p.locator('details.pass summary').click();await p.locator('#code').fill(pass);
await p.getByRole('button',{name:'Unlock sponsored help'}).click();
await p.getByText(/sponsored test access is ready/i).waitFor();ok(true,'private pass unlocked');await shot('2-unlocked');
await (await need(p.getByRole('button',{name:'Request sponsored help'}),'Request sponsored help')).click();
const t0=Date.now();await p.waitForURL(u=>u.href!==R+'/access',{timeout:150000}).catch(()=>{});console.log('  after click',Date.now()-t0,'ms at',p.url().replace(/[#?].*/,''));
console.log('at',p.url().replace(/[#?].*/,''));
if(p.url().startsWith(APP))await p.goto(p.url().replace(APP,UI));
ok(p.url().startsWith(UI),'Relay hands the customer to Twillby (not an error page)');
await p.getByText(/You pay|Your task/).first().waitFor();await p.waitForTimeout(2500);
let t=await txt();ok(!/Unavailable/.test(t),'no "Unavailable" amount on arrival');
ok(!/Resolved\. Here/.test(t),'fresh case is not shown resolved');await shot('3-twillby-arrival');
// interruption: reload before acting
await p.reload();await p.getByText(/You pay|Your task/).first().waitFor();ok(true,'reload before acting keeps the case');
// obtain the review guide
await (await need(p.locator('.sp-offer',{hasText:/Review inventory replay guide/}).first().getByRole('button'),'buy review guide')).click();
await p.locator('.sp-doc').first().waitFor({timeout:90000});await p.waitForTimeout(2500);await shot('4-guide');
t=await txt();ok(/Payment/.test(t)&&/(settled|settling)/i.test(t)&&/Not verified yet/.test(t),'receipt: payment status shown, outcome not verified yet');
// return to Relay
const back=await need(p.getByRole('link',{name:/Back to/}).or(p.getByRole('button',{name:/Back to/})),'Back to <origin>');
await back.click();await p.waitForURL(u=>u.origin===new URL(R).origin,{timeout:60000});
ok(p.url().startsWith(R),'Back returns to Relay origin, not a placeholder');await shot('5-back-in-relay');
// configure + replay
await p.locator('select[name=deduplicate]').selectOption('event');await p.locator('select[name=ordering]').selectOption('revision');await p.locator('select[name=eventFilter]').selectOption('updates');
await (await need(p.getByRole('button',{name:'Replay deliveries'}),'Replay deliveries')).click();
await p.getByText(/Every check passes|Not yet\./).waitFor();t=await txt();ok(/Every check passes/.test(t),'replay passes: inventory correct');
await p.reload();t=await txt();ok(/Relay verified inventory sync: yes/.test(t)&&/Reconciled sponsor expenditure/.test(t),'private-pass Relay progress list shows verified sync and expenditure (no public-trial Outcome receipt in this configuration)');await shot('6-replayed');
// interruption: close tab, reopen Relay (same context = same cookie), recover
await p.close();const q=await ctx.newPage();q.setDefaultTimeout(60000);
net(q);await q.goto(R+'/');t=await txt(q);ok(/Relay verified inventory sync: yes/.test(t),'closed-and-reopened Relay remembers the verified case');
await (await need(q.getByRole('button',{name:'Reopen Twillby'}),'Reopen Twillby')).click();
await q.waitForURL(u=>u.origin===UI||u.origin===APP,{timeout:60000}).catch(()=>{});if(q.url().startsWith(APP))await q.goto(q.url().replace(APP,UI));
await q.getByText(/Your guide/).first().waitFor();await q.waitForTimeout(3500);t=await txt(q);
ok(/Your guide/.test(t),'reopened case keeps the paid guide');ok(/Payment/.test(t)&&/settled/i.test(t),'reopened receipt shows settled payment');ok(!/Unavailable/.test(t),'no "Unavailable" after reopen');
console.log('REOPENED',t.slice(0,900));await q.screenshot({path:out+'7-reopened-'+vn+'.png',fullPage:true});
const rc=async()=>q.evaluate(async()=>{const r=await fetch('/api/sponsored/receipt',{credentials:'include'});return {s:r.status,j:await r.json().catch(()=>null)}});
const chk=async w=>{const {s,j}=await rc();console.log('  receipt',w,s,JSON.stringify(j&&{settled:j.settledPayments,pending:j.pendingPayments,failed:j.failedPayments,payout:j.payoutStatus,units:j.providerPrincipalUnits,spend:j.sponsorExpenditureUnits,outcome:j.productOutcome?.status}));
ok(s===200&&j?.settledPayments===1&&j?.pendingPayments===0&&j?.failedPayments===0&&j?.payoutStatus==='settled'&&j?.productOutcome?.status==='verified','authoritative receipt ('+w+'): exactly one settled payment, no pending/failed, verified outcome')};
await chk('after reopen');
await q.reload();await q.waitForTimeout(3500);t=await txt(q);ok(/Your guide/.test(t)&&/Payment/.test(t),'reload after reopen keeps guide and receipt');
await chk('after reload');
}catch(e){console.log('ERROR',e.message.split('\n')[0]);f++;try{await p.screenshot({path:out+'FAIL-'+vn+'.png'});console.log('PAGE',(await txt()).slice(0,500))}catch{}}
await b.close();console.log(f?`FAILED ${f}`:'ALL PASS');process.exit(f?1:0);
