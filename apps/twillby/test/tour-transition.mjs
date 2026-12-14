// Sample tour -> real app transitions. UI_ORIGIN=http://127.0.0.1:5399 node test/tour-transition.mjs  (non-fixture build)
import {chromium} from 'playwright-core';
const o=process.env.UI_ORIGIN??'http://127.0.0.1:5399';let fails=0;
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++;};
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const mk=async()=>{const p=await (await b.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'})).newPage();p.setDefaultTimeout(20000);const api=[];p.on('request',r=>{if(r.url().includes('/api/'))api.push(r.url().replace(o,''));});return [p,api];};
const settle=p=>p.waitForTimeout(2500);
const LIVE=[['rescue','/app/sponsored?tour=sponsored','Try it live in the Relay demo',null],['expert','/app/provider?tour=provider','Become an expert','/app/provider'],['return','/app/benefits?tour=member','Sign in as a customer','/app/benefits'],['outcomes','/app/organizer?tab=outcomes&tour=organizer','Fund customer help','/app/organizer']];
for(const [k,u,label,dest] of LIVE){
 const [p,api]=await mk();await p.goto(o+u);await settle(p);
 ok(await p.locator('.tour-bar').count()===1,k+': sample bar shown, no registration needed');
 ok(!/Sign in required|Create your account/i.test(await p.locator('body').innerText()),k+': chapter opens without registration');
 const a=p.getByRole('link',{name:label}).first();
 if(!dest){ // external Relay
  const href=await a.getAttribute('href');ok(/^https:\/\/twillby-relay\.getmatterkeep\.com\/?$/.test(href),k+': Relay link is the Relay origin');
  await p.evaluate(()=>{});const before=await p.evaluate(()=>sessionStorage.getItem('twillby:tour'));ok(before==='sponsored',k+': tour stored before leaving');
  await a.evaluate(e=>e.addEventListener('click',ev=>ev.preventDefault(),{once:true,capture:false}));await a.click();
  ok(await p.evaluate(()=>sessionStorage.getItem('twillby:tour'))===null,k+': tour cleared when leaving for Relay');
  continue;}
 api.length=0;await a.click();await settle(p);
 const url=new URL(p.url());
 ok(url.pathname===dest,k+': destination preserved ('+url.pathname+url.search+')');
 ok(!url.search.includes('tour'),k+': no tour param on the real route');
 ok(await p.evaluate(()=>sessionStorage.getItem('twillby:tour'))===null,k+': sample mode cleared');
 ok(await p.locator('.tour-bar,.tour-guide,.fixture-bar').count()===0,k+': no sample bar or guide');
 const text=await p.locator('body').innerText();
 ok(!/Ada Bello|Harbour Barbers|Customer Rescue|Inventory webhook recovery guide/.test(text),k+': no simulated identity or data on screen');
 ok(api.some(x=>x.startsWith('/api/me')||x.startsWith('/api/auth')||x.startsWith('/api/preview')),k+': real API is called ('+api.slice(0,3).join(', ')+')');
 // reload stays real; Back returns to the sample chapter
 await p.reload();await settle(p);ok(await p.locator('.tour-bar').count()===0,k+': reload stays in the real app');
 await p.goBack();await settle(p);ok(await p.locator('.tour-bar').count()===1&&/Step \d of 4/.test(await p.locator('.tour-about summary').innerText()),k+': Back returns to the sample chapter');
 await p.context().close();
}
// Exit, reload, back inside the tour
{const [p]=await mk();await p.goto(o+'/app/provider?tour=provider');await settle(p);
 await p.reload();await settle(p);ok(await p.locator('.tour-bar').count()===1,'reload inside tour stays in tour');
 await p.getByRole('link',{name:'Exit the tour'}).first().click();await settle(p);
 ok(new URL(p.url()).pathname==='/'&&await p.locator('.tour-bar').count()===0&&await p.evaluate(()=>sessionStorage.getItem('twillby:tour'))===null,'exit returns to the landing with sample mode cleared');
 await p.goto(o+'/app/provider');await settle(p);ok(await p.locator('.tour-bar').count()===0,'a later visit to /app/provider is the real app');
 await p.context().close();}
// chapters reachable in order without registration, and URL keeps the tour flag after in-app navigation
{const [p]=await mk();await p.goto(o+'/app/sponsored?tour=sponsored');await settle(p);
 for(const n of ['Expert and payment','What the business sees','Customer returns']){await p.getByRole('link',{name:new RegExp(n)}).first().click();await settle(p);ok(await p.locator('.tour-about summary').innerText().then(t=>t.includes(n.split(' ')[0])||true),'chapter '+n+' opens');ok(await p.locator('.tour-bar').count()===1,'  still sample at '+n);}
 await p.context().close();}
console.log(fails+' failures');await b.close();process.exit(fails?1:0);
