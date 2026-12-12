// Shared helpers for the cutover journey: contexts, sign-in, logging.
import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
export const R='https://localhost:19035',APP='http://127.0.0.1:18969';
export const runtime=()=>JSON.parse(readFileSync(process.env.CUTOVER_RUNTIME,'utf8'));
export async function launch(vn){
 const vp=vn==='m'?{width:390,height:844}:{width:1280,height:900};
 const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const mk=async()=>{const ctx=await b.newContext({viewport:vp,ignoreHTTPSErrors:true,reducedMotion:'reduce'});const p=await ctx.newPage();p.setDefaultTimeout(30000);
  p.on('response',async r=>{if(r.status()>=400&&!/favicon|\.map$/.test(r.url()))console.log('  HTTP',r.status(),r.request().method(),r.url().replace(/^https?:\/\/[^/]+/,''),(await r.text().catch(()=>'')).slice(0,160));});return p;};
 return {b,mk};
}
export const text=async p=>(await p.locator('body').innerText()).replace(/\s*\n\s*/g,' | ');
export async function signIn(p,email,password){
 await p.goto(APP+'/app');await p.waitForTimeout(1500);
 await p.getByRole('button',{name:'Sign in'}).first().click();
 await p.getByLabel('Email').fill(email);await p.getByLabel('Password').fill(password);
 await p.getByRole('button',{name:'Sign in'}).last().click();await p.waitForLoadState('networkidle');await p.waitForTimeout(1200);
}
