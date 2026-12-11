// Public evidence page: registration-free, no API, honest labels, discoverable from landing, tour and Relay. UI_ORIGIN=http://127.0.0.1:5399 AXE=path node test/evidence-check.mjs
import {readFileSync} from 'node:fs';import {chromium} from 'playwright-core';
const o=process.env.UI_ORIGIN??'http://127.0.0.1:5399',axe=readFileSync(process.env.AXE,'utf8');let f=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)f++;};
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
for(const [vn,vp] of [['desktop',{width:1280,height:900}],['mobile',{width:390,height:844}]]){
 const p=await (await b.newContext({viewport:vp,reducedMotion:'reduce'})).newPage();const api=[];p.on('request',r=>{if(r.url().includes('/api/'))api.push(r.url())});
 await p.goto(o+'/?evidence');await p.waitForSelector('h1');await p.waitForTimeout(1200);const t=await p.locator('body').innerText();
 ok(api.length===0,vn+': no API request, no registration');
 ok(!(await p.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1)),vn+': no horizontal overflow');
 for(const need of ['PUBLIC TRANSACTION','ISOLATED QUALIFICATION','OPERATOR-ASSISTED NATIVE','SAMPLE DATA','HUMAN VALIDATION','not production commerce','No independent human validation is recorded','Records as of December 12, 2026','not live statistics','Two dispatch claims failed'])ok(t.includes(need)||t.toLowerCase().includes(need.toLowerCase()),vn+': says "'+need+'"');
 ok(!/Ada Okafor|Builders Guild|Northlight/.test(t),vn+': no sample-tour data on the evidence page');
 ok(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(t),vn+': no email address');
 await p.getByRole('button',{name:'Native experiment'}).click();const n=await p.locator('#settlements .ev-list>li').count();ok(n===0,vn+': filtering to native experiment lists no ordinary settlements ('+n+')');
 await p.getByRole('button',{name:'Public'}).click();ok(await p.locator('#settlements .ev-list>li').count()>=10,vn+': public filter lists the public settlements');
 await p.getByRole('button',{name:'All records'}).click();
 await p.evaluate(axe);const r=await p.evaluate(()=>axe.run(document,{runOnly:['wcag2a','wcag2aa']}));r.violations.forEach(v=>console.log('  axe',v.id,v.nodes.slice(0,2).map(x=>x.target.join(' ')).join(' | ')));ok(r.violations.length===0,vn+': axe 0 findings');
 await p.context().close();}
{const p=await (await b.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'})).newPage();
 await p.goto(o+'/');await p.waitForTimeout(2500);ok(await p.getByRole('link',{name:'Evidence'}).first().isVisible(),'landing header links to the evidence');
 ok(await p.getByRole('link',{name:'See the dated records'}).count()===1,'landing tour section links to the evidence');
 await p.goto(o+'/app/provider?tour=provider');await p.waitForTimeout(2500);await p.getByRole('link',{name:/See the evidence/}).click();await p.waitForSelector('h1');
 ok(new URL(p.url()).search==='?evidence'&&await p.evaluate(()=>sessionStorage.getItem('twillby:tour'))===null&&await p.locator('.tour-bar').count()===0,'tour bar links to the evidence and leaves sample mode');
 await p.goBack();await p.waitForTimeout(2500);ok(await p.locator('.tour-bar').count()===1,'Back from the evidence returns to the sample tour');}
console.log(f+' failures');await b.close();process.exit(f?1:0);
