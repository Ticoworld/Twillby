import {chromium} from 'playwright-core';
const o=process.env.UI_ORIGIN??'http://127.0.0.1:5399',d='../../docs/evidence/screenshots/product-11b/';
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
for(const [vn,vp] of [['d',{width:1280,height:900}],['m',{width:390,height:844}]]){
 const p=await (await b.newContext({viewport:vp,reducedMotion:'reduce'})).newPage();const reqs=[];p.on('request',r=>{if(r.url().includes('/api/'))reqs.push(r.url())});
 await p.goto(o+'/?evidence');await p.waitForSelector('h1');await p.waitForTimeout(1200);
 await p.screenshot({path:d+'evidence-top-'+vn+'.png'});await p.screenshot({path:d+'evidence-full-'+vn+'.png',fullPage:true});
 console.log(vn,'api calls:',reqs.length,'overflow:',await p.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1));}
await b.close();
