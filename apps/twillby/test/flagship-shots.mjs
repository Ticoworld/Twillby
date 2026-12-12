// Captures the flagship candidate journey (landing, four tour chapters, Relay) at desktop and mobile. Needs fixture dev server on 5199 and Relay on 18965/18966. node test/flagship-shots.mjs <outDir>
import {chromium} from 'playwright-core';
import {mkdirSync} from 'node:fs';
const out=process.argv[2];mkdirSync(out,{recursive:true});
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const pages=[
 ['landing','http://127.0.0.1:5199/?fixture=signedout',true],
 ['tour-1-customer','http://127.0.0.1:5199/app/sponsored?fixture=sponsored&tour=sponsored',false],
 ['tour-2-expert','http://127.0.0.1:5199/app/provider?fixture=provider&tour=provider',false],
 ['tour-3-business','http://127.0.0.1:5199/app/organizer?fixture=organizer&tab=outcomes&tour=organizer',false],
 ['tour-4-returning','http://127.0.0.1:5199/app/benefits?fixture=member&tour=member',false],
 ['relay-home','http://127.0.0.1:18965/',false],
 ['relay-practice','http://127.0.0.1:18966/',false]];
for(const [vn,vp] of [['desktop',{width:1280,height:900}],['mobile',{width:390,height:844}]]){
 const ctx=await b.newContext({viewport:vp,reducedMotion:'reduce'});
 for(const [n,u,full] of pages){const p=await ctx.newPage();await p.goto(u);await p.waitForTimeout(3500);
  await p.screenshot({path:`${out}/${n}-${vn}.png`,fullPage:full});console.log('shot',n,vn);await p.close();}
 await ctx.close();}
await b.close();
