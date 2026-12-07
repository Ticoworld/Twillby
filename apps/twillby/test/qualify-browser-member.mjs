// Fresh isolated signer qualification only. Historical profiles/hashes are never opened.
import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
if(!process.argv.includes('--qualify-fresh-browser'))throw Error('Explicit fresh browser qualification required');
const phase=process.argv.find(a=>a.startsWith('--phase='))?.split('=')[1]??'opening';
assert.ok(['opening','funding','inspect'].includes(phase));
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
async function tenantRpc(method,params){return page.evaluate(async({method,params})=>{
 const vault=JSON.parse(localStorage.getItem('twillby.browser.qualification.v1'));
 const session=await new Promise((resolve,reject)=>{const q=indexedDB.open(vault.database_name);q.onerror=()=>reject(Error('State read failed'));q.onsuccess=()=>{const r=q.result.transaction('kv','readonly').objectStore('kv').get(Array.from(new TextEncoder().encode('twillby/session-v1'),b=>b.toString(16).padStart(2,'0')).join(''));r.onsuccess=()=>resolve(JSON.parse(new TextDecoder().decode(Uint8Array.from(r.result.match(/../g),b=>parseInt(b,16)))));};});
 const result=JSON.parse(await window.twillbyRpc('fiber',method,JSON.stringify(params),session.tenant_token));if(result.error)throw Error('Tenant RPC failed: '+result.error.code);return result.result;
},{method,params});}
try{
 await page.goto('http://127.0.0.1:8767');await page.locator('#runtime').filter({hasText:'isolated devnet'}).waitFor();await page.locator('#passphrase').fill(readFileSync(unlockPath,'utf8'));
 const saved=await page.evaluate(()=>Boolean(localStorage.getItem('twillby.browser.qualification.v1')));
 if(saved)await page.getByRole('button',{name:'Unlock saved account',exact:true}).click();else await page.getByRole('button',{name:'Create fresh browser account',exact:true}).click();
 await page.waitForFunction(()=>/[Ii]dentity:/.test(document.querySelector('#account').textContent));
 const identity=await page.locator('#account').textContent();const tenant=identity.match(/Tenant ID: ([0-9a-f]+)/)?.[1],key=identity.match(/[Ii]dentity: ([0-9a-f]+)/)?.[1];assert.match(tenant,/^[0-9a-f]{64}$/);assert.match(key,/^(02|03)[0-9a-f]{64}$/);
 if(record.tenantId)assert.equal(tenant,record.tenantId);record.tenantId=tenant;record.identityPublicKey=key;save();
 if(phase==='opening'&&!record.opening){
  const registration=page.getByRole('button',{name:'Register with Hosted LSP',exact:true});if(await registration.isEnabled())await registration.click();await delay(1000);
  const resume=process.argv.includes('--resume-original-opening');
  if(resume){assert.equal(record.inspection.pendingSigner,true);assert.equal(record.inspection.nativeChannels.length,1);assert.equal(record.inspection.bindings.length,0);record.events.push({stage:'resume_original_sdk_intent_after_verified_peer_acceptance',channelId:record.inspection.nativeChannels[0].id});save();}
  if(!record.openingRequested||resume){record.openingRequested=true;save();await page.getByRole('button',{name:'Open sponsored test channel',exact:true}).click();}
  const end=Date.now()+60000;let recovery=false;
  while(Date.now()<end){await approve();await delay(350);const button=page.locator('#recovery');if(await button.isEnabled()){await button.click();const channel=await page.locator('#channel').textContent();if(channel.includes('verified')||channel.includes('ready')){const fund=page.locator('#fund');if(await fund.isEnabled()){recovery=true;break;}}}}
  assert.ok(recovery,'Fresh opening did not reach SDK-verified exit; no funding authorized');
  const opening=JSON.parse(readFileSync('//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo003-devnet/browser-helper-wo006a-r1/browser-opening.json'));
  record.opening={channelId:opening.channel_id,transaction:opening.unsigned_funding_tx,context:opening.opening_context,sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),fundingSubmitted:false};
  record.memberExitLock=await page.evaluate(()=>JSON.parse(localStorage.getItem('twillby.browser.member-exit.public.v1')??'null'));save();
 }
 if(phase==='funding'){
  assert.ok(record.opening?.channelId);assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'','Committed funding qualifier required');
  const point='//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo003-devnet/browser-helper-wo006a-r1/';
  const signed=JSON.parse(readFileSync(point+'browser-signed.json'));assert.equal(signed.channel_id,record.opening.channelId);assert.deepEqual(signed.signed_funding_tx.outputs,record.opening.transaction.outputs);
  await page.locator('#recovery').click();assert.equal(await page.locator('#fund').isEnabled(),!record.fundingRequested);
  if(!record.fundingRequested){record.fundingRequested=true;record.fundingSourceCommit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();save();await page.locator('#fund').click();}
  let channel;const end=Date.now()+60000;while(Date.now()<end){await approve();const result=await tenantRpc('list_channels',[{include_closed:true}]);channel=result.channels.find(c=>c.channel_id===record.opening.channelId);if(channel?.state?.state_name==='ChannelReady')break;await delay(500);}
  assert.equal(channel?.state?.state_name,'ChannelReady');assert.equal(BigInt(channel.local_balance),0n);assert.equal(BigInt(channel.offered_tlc_balance),0n);assert.equal(BigInt(channel.received_tlc_balance),0n);
  record.initialReadyChannel=channel;record.initialOffchainShannons='0';record.fundingTxHash=await page.evaluate(()=>localStorage.getItem('twillby.browser.funding-tx.v1'));save();
 }
 if(phase==='inspect'){await delay(2500);record.inspection=await page.evaluate(async()=>{
  const vault=JSON.parse(localStorage.getItem('twillby.browser.qualification.v1'));
  const state=await new Promise((resolve,reject)=>{const q=indexedDB.open(vault.database_name);q.onerror=()=>reject(Error('State read failed'));q.onsuccess=()=>{const r=q.result.transaction('kv','readonly').objectStore('kv').get(Array.from(new TextEncoder().encode('twillby/session-v1'),b=>b.toString(16).padStart(2,'0')).join(''));r.onsuccess=()=>{const text=new TextDecoder().decode(Uint8Array.from(r.result.match(/../g),b=>parseInt(b,16)));resolve(JSON.parse(text));};};});
  const request=state.opening_request?JSON.parse(new TextDecoder().decode(new Uint8Array(state.opening_request))):null;
  const channels=JSON.parse(await window.twillbyRpc('fiber','list_channels',JSON.stringify([{include_closed:true}]),state.tenant_token));
  return {runtime:document.querySelector('#runtime').textContent,channel:document.querySelector('#channel').textContent,account:document.querySelector('#account').textContent,pendingSigner:Boolean(state.pending),bindings:Object.keys(state.bindings),openingRequest:request?{fundingAmount:request.funding_amount,shutdownScript:request.shutdown_script,fundingLockScript:request.funding_lock_script}:null,nativeChannels:channels.result?.channels?.map(c=>({id:c.channel_id,state:c.state})),nativeErrorCode:channels.error?.code};
 });save();}
 console.log(JSON.stringify({phase,tenantId:record.tenantId,opening:record.opening?.channelId,inspection:record.inspection,financialDispatch:false}));
}catch(error){record.failures??=[];record.failures.push({phase,at:new Date().toISOString(),message:String(error.message).replace(/(?:0x)?[0-9a-f]{64,}/gi,'[identifier]'),runtime:await page.locator('#runtime').textContent().catch(()=>null),channel:await page.locator('#channel').textContent().catch(()=>null)});save();throw error;}finally{await browser.close();}
