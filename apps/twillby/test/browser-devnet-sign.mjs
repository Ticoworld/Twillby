// Approves only the exact initial commitment review for the isolated test channel.
import {chromium} from 'playwright-core';import {readFileSync} from 'node:fs';import {resolve} from 'node:path';
if(!process.argv.includes('--approve-initial-devnet'))throw Error('Explicit devnet approval flag required');
const root=resolve('../..'),profile=resolve(root,'.runtime/state/wo003-devnet-browser-profile'),phrase=readFileSync(resolve(root,'.runtime/secrets/wo003-devnet-browser-unlock'),'utf8').trim();
const ctx=await chromium.launchPersistentContext(profile,{headless:true,executablePath:process.env.TWILLBY_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'}),page=ctx.pages()[0]||await ctx.newPage(),events=[],seen=new Set();
try{await page.goto('http://127.0.0.1:8767/',{waitUntil:'domcontentloaded'});const cfg=await page.evaluate(async()=>await (await fetch('/api/config')).json());if(cfg.network!=='isolated devnet'||cfg.currency!=='Fibd'||cfg.lsp_node_id!=='03032b99943822e721a651c5a5b9621043017daa9dc3ec81d83215fd2e25121187')throw Error('Wrong network');await page.locator('#passphrase').fill(phrase);await page.locator('#unlock').click();await page.waitForFunction(()=>document.querySelector('#account')?.textContent?.includes('registration: ready'),null,{timeout:30000});
 for(let i=0;i<5;i++){
  await page.waitForFunction(()=>!!document.querySelector('#approval pre')||document.querySelector('#runtime')?.textContent?.includes('Live reconciliation issue'),null,{timeout:15000}).catch(()=>{});
  if(!await page.locator('#approval pre').count())break;const review=JSON.parse(await page.locator('#approval pre').innerText()),c=review.commitment||{};
  if(seen.has(review.request_id))break;
  if(review.intent!=='CommitmentTransaction'||!Array.isArray(review.warnings)||review.warnings.length||c.version!==1||c.has_outbound_changes!==false||c.local_amount!=='20000000000'||c.remote_amount!=='20000000000'||!review.request_id||!review.content_hash)throw Error('Unexpected review: no signature submitted');
  seen.add(review.request_id);await page.locator('#approval button').click();events.push({stage:'initial_commitment_submitted',forRemote:c.for_remote,version:c.version});
  await page.waitForFunction(id=>{const el=document.querySelector('#approval pre');if(!el)return false;try{return JSON.parse(el.textContent).request_id!==id}catch{return false}},review.request_id,{timeout:10000}).catch(()=>{});
 }
 await page.locator('#recovery').click();await page.waitForTimeout(1000);const text=await page.locator('#channel').innerText();events.push({stage:'recovery_gate',localVerified:text.includes('local verified'),remoteVerified:text.includes('remote verified'),fundingGateOpen:text.includes('open for external wallet signing'),runtime:(await page.locator('#runtime').innerText()).includes('issue')?(await page.locator('#runtime').innerText()):null});
}catch(e){events.push({stage:'error',message:e instanceof Error?e.message.split('\n')[0]:'unknown',runtime:(await page.locator('#runtime').innerText().catch(()=>'' )).slice(0,300)});process.exitCode=1;}finally{console.log(JSON.stringify({network:'isolated devnet',events},null,2));await ctx.close();}
