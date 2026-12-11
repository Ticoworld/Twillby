import {chromium} from 'playwright-core';
const o='../../docs/evidence/screenshots/product-11a/';import fs from 'node:fs';fs.mkdirSync(o,{recursive:true});
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
for(const [vn,vp] of [['d',{width:1280,height:900}],['m',{width:390,height:844}]]){
 const p=await (await b.newContext({viewport:vp,reducedMotion:'reduce'})).newPage();p.setDefaultTimeout(25000);
 for(const [n,u] of [['1-rescue','/app/sponsored?tour=sponsored'],['2-expert','/app/provider?tour=provider'],['3-return','/app/benefits?tour=member'],['4-outcomes','/app/organizer?tab=outcomes&tour=organizer']]){
  await p.goto('http://127.0.0.1:5399'+u);await p.waitForFunction(()=>!document.querySelector('[aria-busy="true"],.skel'),null,{timeout:20000}).catch(()=>{});await p.waitForTimeout(1200);
  await p.screenshot({path:o+'tour-'+n+'-'+vn+'.png'});
  console.log(vn,n,(await p.locator('.tour-about summary').innerText().catch(()=>'NO GUIDE')).replace(/\s+/g,' '));
 }
}
await b.close();
