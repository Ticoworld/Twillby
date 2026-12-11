// usage: node test/_look.mjs <role> <name> <path> [select-programme-index] [vp d|m]
import fs from 'node:fs';
import {chromium} from 'playwright-core';
const seed=JSON.parse(fs.readFileSync('../../.runtime/founder-review-scenarios.json','utf8')),L=JSON.parse(fs.readFileSync('../../.runtime/combined-review-links.json','utf8')),ui='http://127.0.0.1:18967';
const [role,name,path,idx,vn='d']=process.argv.slice(2);
const email={founder:seed.founderEmail,customer:seed.customerEmail,expert:seed.expertEmail,provider:L.providerEmail}[role];
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const p=await (await b.newContext({viewport:vn==='m'?{width:390,height:844}:{width:1280,height:900},reducedMotion:'reduce'})).newPage();p.setDefaultTimeout(25000);await p.goto(ui+'/');
await p.evaluate(async([e,x])=>fetch('/api/auth/sign-in/email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:e,password:x})}),[email,seed.password]);
await p.goto(ui+path);if(idx!==undefined&&idx!==''&&idx!=='-')await p.locator('select').first().selectOption({index:Number(idx)});
await p.waitForFunction(()=>!document.querySelector('[aria-busy="true"],.skel'),null,{timeout:25000}).catch(()=>{});await p.waitForTimeout(800);
await p.screenshot({path:'../../docs/evidence/screenshots/product-10b/'+name+'-'+vn+'.png',fullPage:true});
console.log((await p.locator('main').innerText()).replace(/\s+/g,' ').slice(0,Number(process.env.N??1800)));
await b.close();
