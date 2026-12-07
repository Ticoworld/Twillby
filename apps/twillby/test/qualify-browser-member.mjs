// Fresh isolated signer qualification only. Historical profiles/hashes are never opened.
import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
if(!process.argv.includes('--qualify-fresh-browser'))throw Error('Explicit fresh browser qualification required');
const phase=process.argv.find(a=>a.startsWith('--phase='))?.split('=')[1]??'opening';
assert.ok(['opening','inspect'].includes(phase));
const root='../../.runtime/',privateRoot=root+'local/twillby-test-20261206/',recordPath=root+'transactions/TW-WO-006A-browser-devnet-r1.json',profile=root+'state/wo006a-browser-devnet-r1',unlockPath=privateRoot+'wo006a-browser-devnet-r1-unlock.txt';
const record=existsSync(recordPath)?JSON.parse(readFileSync(recordPath)):{network:'isolated-devnet',sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),createdAt:new Date().toISOString(),events:[],historicalStateOpened:false};
const save=()=>writeFileSync(recordPath,JSON.stringify(record,null,2)+'\n');
if(!existsSync(unlockPath)){assert.equal(existsSync(profile),false);writeFileSync(unlockPath,randomBytes(32).toString('base64url'),{flag:'wx'});}mkdirSync(profile,{recursive:true});save();
const browser=await chromium.launchPersistentContext(profile,{headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),page=await browser.newPage();
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function approve(){const button=page.getByRole('button',{name:'Approve and submit this signature',exact:true});if(await button.count()){
 const text=await page.locator('#approval pre').textContent(),review=JSON.parse(text);assert.ok(['CommitmentTransaction','Revocation'].includes(review.intent));
 record.events.push({stage:'sdk_verified_manual_review',intent:review.intent,requestId:review.request_id,commitment:review.commitment});save();await button.click();await delay(150);
}}
try{
 await page.goto('http://127.0.0.1:8767');await page.locator('#runtime').filter({hasText:'isolated devnet'}).waitFor();await page.locator('#passphrase').fill(readFileSync(unlockPath,'utf8'));
 const saved=await page.evaluate(()=>Boolean(localStorage.getItem('twillby.browser.qualification.v1')));
 if(saved)await page.getByRole('button',{name:'Unlock saved account',exact:true}).click();else await page.getByRole('button',{name:'Create fresh browser account',exact:true}).click();
 await page.waitForFunction(()=>/[Ii]dentity:/.test(document.querySelector('#account').textContent));
 const identity=await page.locator('#account').textContent();const tenant=identity.match(/Tenant ID: ([0-9a-f]+)/)?.[1],key=identity.match(/[Ii]dentity: ([0-9a-f]+)/)?.[1];assert.match(tenant,/^[0-9a-f]{64}$/);assert.match(key,/^(02|03)[0-9a-f]{64}$/);
 if(record.tenantId)assert.equal(tenant,record.tenantId);record.tenantId=tenant;record.identityPublicKey=key;save();
 if(phase==='opening'&&!record.opening){
  await page.getByRole('button',{name:'Register with Hosted LSP',exact:true}).click();await delay(1000);
  if(!record.openingRequested){record.openingRequested=true;save();await page.getByRole('button',{name:'Open sponsored test channel',exact:true}).click();}
  const end=Date.now()+60000;let recovery=false;
  while(Date.now()<end){await approve();await delay(350);const button=page.locator('#recovery');if(await button.isEnabled()){await button.click();const channel=await page.locator('#channel').textContent();if(channel.includes('verified')||channel.includes('ready')){const fund=page.locator('#fund');if(await fund.isEnabled()){recovery=true;break;}}}}
  assert.ok(recovery,'Fresh opening did not reach SDK-verified exit; no funding authorized');
  const opening=JSON.parse(readFileSync('//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo003-devnet/browser-helper-wo006a-r1/browser-opening.json'));
  record.opening={channelId:opening.channel_id,transaction:opening.unsigned_funding_tx,context:opening.opening_context,sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),fundingSubmitted:false};
  record.memberExitLock=await page.evaluate(()=>JSON.parse(localStorage.getItem('twillby.browser.member-exit.public.v1')??'null'));save();
 }
 console.log(JSON.stringify({phase,tenantId:record.tenantId,opening:record.opening?.channelId,financialDispatch:false}));
}catch(error){record.failures??=[];record.failures.push({phase,at:new Date().toISOString(),message:String(error.message).replace(/(?:0x)?[0-9a-f]{64,}/gi,'[identifier]')});save();throw error;}finally{await browser.close();}
