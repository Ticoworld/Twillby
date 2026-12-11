// axe over the public sample tour and landing (production-style build, no fixtures flag). UI_ORIGIN=http://127.0.0.1:5399 AXE=path node test/tour-a11y.mjs
import {readFileSync} from 'node:fs';import {chromium} from 'playwright-core';
const o=process.env.UI_ORIGIN??'http://127.0.0.1:5399',axe=readFileSync(process.env.AXE,'utf8');
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});let bad=0;
for(const [vn,vp] of [['desktop',{width:1280,height:900}],['mobile',{width:390,height:844}]])
 for(const u of ['/','/app/sponsored?tour=sponsored','/app/provider?tour=provider','/app/benefits?tour=member','/app/organizer?tab=outcomes&tour=organizer']){
  const p=await (await b.newContext({viewport:vp,reducedMotion:'reduce'})).newPage();await p.goto(o+u);await p.waitForFunction(()=>!document.querySelector('[aria-busy="true"],.skel'),null,{timeout:20000}).catch(()=>{});await p.waitForTimeout(1500);
  await p.evaluate(axe);const r=await p.evaluate(()=>axe.run(document,{runOnly:['wcag2a','wcag2aa']}));
  for(const v of r.violations){bad++;console.log(vn,u,v.id,v.impact,v.nodes.slice(0,2).map(n=>n.target.join(' ')).join(' | '));}
  console.log('SCANNED',vn,u,r.violations.length);await p.context().close();}
console.log(bad+' findings');await b.close();
