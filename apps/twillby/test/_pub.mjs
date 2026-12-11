import {chromium} from 'playwright-core';
const o='../../docs/evidence/screenshots/product-10b/';
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const pages=[['pub-landing','https://twillby.getmatterkeep.com/'],['pub-relay','https://twillby-relay.getmatterkeep.com/'],['pub-pass','https://twillby.getmatterkeep.com/app/benefit/538135cf-4e13-40d4-a9d7-4f08bf229f20']];
for(const [vn,vp] of [['d',{width:1360,height:900}],['m',{width:390,height:844}]]){
 const ctx=await b.newContext({viewport:vp,reducedMotion:'reduce'});
 for(const [n,u] of pages){const p=await ctx.newPage();p.setDefaultTimeout(20000);
  try{await p.goto(u,{waitUntil:'domcontentloaded'});await p.waitForTimeout(3500);
   if(n==='pub-landing'){for(let y=0;y<9000;y+=700){await p.evaluate(v=>scrollTo(0,v),y);await p.waitForTimeout(100);}await p.evaluate(()=>scrollTo(0,0));await p.waitForTimeout(400);}
   await p.screenshot({path:o+n+'-'+vn+'.png',fullPage:true});
   if(vn==='d')console.log('==',n,p.url(),'\n',(await p.locator('body').innerText()).replace(/\s+/g,' ').slice(0,1800));}
  catch(e){console.log('ERR',n,e.message.slice(0,100));}
  await p.close();}
 await ctx.close();}
await b.close();
