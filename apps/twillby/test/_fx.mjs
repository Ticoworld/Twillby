import {chromium} from 'playwright-core';
const [name,url,vn='d']=process.argv.slice(2);
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const p=await (await b.newContext({viewport:vn==='m'?{width:390,height:844}:{width:1280,height:900},reducedMotion:'reduce'})).newPage();p.setDefaultTimeout(25000);
await p.goto('http://127.0.0.1:5199'+url);await p.waitForFunction(()=>!document.querySelector('[aria-busy="true"],.skel'),null,{timeout:20000}).catch(()=>{});await p.waitForTimeout(900);
await p.screenshot({path:'../../docs/evidence/screenshots/product-10b/'+name+'-'+vn+'.png',fullPage:true});
console.log((await p.locator('body').innerText()).replace(/\s+/g,' ').slice(0,Number(process.env.N??1500)));await b.close();
