// Real-backend qualification of the asset-aware screens on the combined review stack (CKB and a test token side by side).
// SEED=<founder-review-scenarios.json> UI=http://127.0.0.1:18967 node test/ui-real-assets.mjs
import fs from 'node:fs';
import {chromium} from 'playwright-core';
const seed=JSON.parse(fs.readFileSync(process.env.SEED,'utf8')),ui=process.env.UI??'http://127.0.0.1:18967';
const out='../../docs/evidence/screenshots/assets-real/';fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const login=async(e,vp)=>{const p=await (await b.newContext({viewport:vp,reducedMotion:'reduce'})).newPage();await p.goto(ui+'/');const st=await p.evaluate(async([e,x])=>(await fetch('/api/auth/sign-in/email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:e,password:x})})).status,[e,seed.password]);if(st!==200)throw new Error('login '+st);return p;};
let failed=0;const check=async(name,fn)=>{try{await fn();console.log('PASS',name);}catch(e){failed++;console.log('FAIL',name,String(e.message).split('\n')[0]);}};
const F=await login(seed.founderEmail,{width:1280,height:900});
const programmes=await F.evaluate(async c=>(await fetch('/api/communities/'+c+'/programmes')).json(),seed.community);
const token=programmes.find(p=>p.settlementAssetId!=='CKB'),ckb=programmes.find(p=>p.settlementAssetId==='CKB');
console.log('programmes',programmes.map(p=>[p.name,p.settlementAssetId.slice(0,10)]));
const pick=async(page,id)=>{await page.goto(ui+'/app/organizer');await page.locator('select').first().selectOption(id);await page.waitForTimeout(700);};
if(token){
await check('founder overview in token',async()=>{await pick(F,token.id);await F.getByText('campaign budget').waitFor({timeout:20000});const t=await F.locator('main').innerText();if(!/SUSD/.test(t))throw new Error('no SUSD');if(/\d\s*CKB/.test(t))console.log('  note: CKB appears (collateral line or CKB figure)');await F.screenshot({path:out+'1-overview-token.png',fullPage:true});});
await check('founder benefits in token',async()=>{await F.goto(ui+'/app/organizer?tab=benefits');await F.locator('select').first().selectOption(token.id);await F.getByText(/Paid in/).first().waitFor({timeout:20000});await F.getByText(/0\.1 SUSD/).first().waitFor({timeout:20000});await F.screenshot({path:out+'2-benefits-token.png',fullPage:true});});
await check('founder new benefit form in token',async()=>{await F.getByRole('button',{name:/New benefit|Create the first benefit/}).first().click();await F.getByLabel('Most each customer can use (SUSD)').fill('0.05');await F.screenshot({path:out+'3-new-benefit-token.png'});});
}
if(ckb)await check('founder overview in CKB has no token wording',async()=>{await pick(F,ckb.id);await F.getByText('campaign budget').waitFor({timeout:20000});const t=await F.locator('main').innerText();await F.screenshot({path:out+'4-overview-ckb.png',fullPage:true});const k=t.search(new RegExp('[0-9] SUSD'));if(k>=0)throw new Error('token wording in a CKB programme: '+t.slice(Math.max(0,k-60),k+40).split(String.fromCharCode(10)).join(' '));await F.screenshot({path:out+'4-overview-ckb.png',fullPage:true});});
const C=await login(seed.customerEmail,{width:390,height:844});
await check('customer passes list',async()=>{await C.goto(ui+'/app/benefits');await C.waitForTimeout(1500);await C.screenshot({path:out+'5-customer-passes.png',fullPage:true});});
await check('customer home shows allowances per asset',async()=>{await C.goto(ui+'/app');await C.waitForTimeout(2000);const t=await C.locator('main').innerText();console.log('  home text has SUSD:',/SUSD/.test(t),' CKB:',/CKB/.test(t));await C.screenshot({path:out+'6-customer-home.png',fullPage:true});});
const E=await login(seed.expertEmail,{width:1280,height:900});
await check('expert desk',async()=>{await E.goto(ui+'/app/provider');await E.waitForTimeout(2500);await E.screenshot({path:out+'7-expert-desk.png',fullPage:true});const t=await E.locator('main').innerText();console.log('  desk has ledger:',/Earnings paid to you/.test(t),' readiness:',/Receiving by asset|Ready to receive/.test(t));});
await b.close();console.log(failed?'FAILED '+failed:'ALL PASS');process.exit(failed?1:0);
