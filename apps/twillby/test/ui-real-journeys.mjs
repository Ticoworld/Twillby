// Real-backend walkthrough of the combined CKB + SUSD review stack. Screenshots to docs/evidence/screenshots/journeys-real/.
// SEED=<founder-review-scenarios.json> LINKS=<combined-review-links.json> OPERATOR=<platform-operator.private.json> UI=http://127.0.0.1:18967
import fs from 'node:fs';
import {chromium} from 'playwright-core';
const seed=JSON.parse(fs.readFileSync(process.env.SEED,'utf8')),links=JSON.parse(fs.readFileSync(process.env.LINKS,'utf8'));
const op=process.env.OPERATOR?JSON.parse(fs.readFileSync(process.env.OPERATOR,'utf8')):null;
const ui=process.env.UI??'http://127.0.0.1:18967',out='../../docs/evidence/screenshots/journeys-real/';fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const login=async(email,password,vp)=>{const p=await (await b.newContext({viewport:vp,reducedMotion:'reduce'})).newPage();p.setDefaultTimeout(20000);await p.goto(ui+'/');const st=await p.evaluate(async([e,x])=>(await fetch('/api/auth/sign-in/email',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:e,password:x})})).status,[email,password]);if(st!==200)throw new Error('login '+st);return p;};
let failed=0;const R={};
const step=async(name,fn)=>{try{const r=await fn();console.log('PASS',name,r??'');}catch(e){failed++;console.log('FAIL',name,String(e.message).split('\n')[0]);}};
const text=async p=>(await p.locator('main').innerText()).replace(/\s+/g,' ');
const D={width:1280,height:900},M={width:390,height:844};
const F=await login(seed.founderEmail,seed.password,D),C=await login(seed.customerEmail,seed.password,M);
const progs=await F.evaluate(async c=>(await fetch('/api/communities/'+c+'/programmes')).json(),seed.community);
const ckb=progs.find(p=>p.settlementAssetId==='CKB'),tok=progs.find(p=>p.settlementAssetId!=='CKB');
const pick=async(p,id,tab='')=>{await p.goto(ui+'/app/organizer'+tab);await p.locator('select').first().selectOption(id);await p.waitForTimeout(900);};
await step('funding panel real token',async()=>{await pick(F,tok.id);await F.getByText('campaign budget').waitFor();const t=await text(F);if(/unknown asset/i.test(t))throw new Error('unknown asset shown');await F.locator('summary:has-text("Manage funding")').click().catch(()=>{});await F.screenshot({path:out+'f1-overview-token.png',fullPage:true});return (t.match(/Who can be paid[^.]*\./)||[''])[0];});
await step('outcomes real',async()=>{await pick(F,tok.id,'?tab=outcomes');await F.waitForTimeout(1500);await F.screenshot({path:out+'f2-outcomes-token.png',fullPage:true});const t=await text(F);return /SUSD|outcome/i.test(t)?'ok':'empty';});
await step('founder benefits mixed',async()=>{await pick(F,ckb.id,'?tab=benefits');await F.waitForTimeout(1200);await F.screenshot({path:out+'f3-benefits-ckb.png',fullPage:true});});
await step('customer fresh SUSD pass',async()=>{await C.goto(ui+'/app/benefit/'+links.cycle);await C.waitForTimeout(2000);const t=await text(C);await C.screenshot({path:out+'c1-susd-pass.png',fullPage:true});R.pass=t;if(/\bCKB\b/.test(t))throw new Error('CKB on a SUSD pass');return t.slice(0,200);});
await step('customer fresh CKB pass',async()=>{await C.goto(ui+'/app/benefit/'+links.ckbCycle);await C.waitForTimeout(2000);const t=await text(C);await C.screenshot({path:out+'c2-ckb-pass.png',fullPage:true});if(/SUSD/.test(t))throw new Error('SUSD on a CKB pass');return t.slice(0,200);});
await step('customer returning merchant pass',async()=>{await C.goto(ui+'/app/benefits');await C.waitForTimeout(2000);await C.screenshot({path:out+'c3-passes.png',fullPage:true});});
await step('customer home (payment wording)',async()=>{await C.goto(ui+'/app');await C.waitForTimeout(2500);const t=await text(C);await C.screenshot({path:out+'c4-home.png',fullPage:true});return (t.match(/.{50}SUSD.{50}/)||[''])[0];});
const E=await login(seed.expertEmail,seed.password,D);
await step('expert desk (CKB provider)',async()=>{await E.goto(ui+'/app/provider');await E.waitForTimeout(2500);await E.screenshot({path:out+'p1-desk-ckb.png',fullPage:true});});
if(links.providerEmail){const P=await login(links.providerEmail,seed.password,D);await step('SUSD provider desk',async()=>{await P.goto(ui+'/app/provider');await P.waitForTimeout(2500);const t=await text(P);await P.screenshot({path:out+'p2-desk-susd.png',fullPage:true});return (t.match(/Receiving.{0,200}/)||[''])[0];});}
if(op)await step('operator overview',async()=>{const O=await login(op.email,op.password,D);await O.goto(ui+'/app/operator');await O.waitForTimeout(3000);const t=await text(O);await O.screenshot({path:out+'o1-operator.png',fullPage:true});if(!/SUSD/.test(t))throw new Error('no SUSD in operator view');return (t.match(/committed in [A-Z]+/g)||[]).join(',');});
await b.close();console.log(failed?'FAILED '+failed:'ALL PASS');
