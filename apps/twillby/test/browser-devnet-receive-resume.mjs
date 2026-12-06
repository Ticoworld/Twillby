// Reconcile and finish one already-dispatched browser receive. Never creates an invoice or retries a payment.
import {chromium} from 'playwright-core';
import {createHash} from 'node:crypto';
import {existsSync,openSync,closeSync,writeFileSync,fsyncSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';

if(!process.argv.includes('--reconcile-existing-devnet-receive'))throw Error('Explicit existing devnet receive flag required');
const root=resolve('../..'), hash='0xff4b5e6740b18fb1b01e05522a256b07301bdfd6ee060e42713806f15b92154c', channelId='0x5cd6851eb817d67caeab6e67033f56cf866fd1d0acb3de9d6f27487f9b57df49';
const prior=JSON.parse(readFileSync(resolve(root,'.runtime/transactions/TW-WO-003-browser-receive-2.json'),'utf8'));
if(prior.network!=='isolated devnet'||!prior.events.some(x=>x.stage==='payer_acknowledged')||prior.events.some(x=>x.stage==='final'))throw Error('Existing dispatch evidence is not the expected unresolved receive');
const invoice=JSON.parse(readFileSync('\\\\wsl.localhost\\Ubuntu\\home\\timot\\twillby-work\\tw-wo003-devnet\\browser-helper-r2\\browser-invoice.json','utf8'));
if(invoice.payment_hash!==hash||invoice.amount_shannons!=='100000000'||invoice.currency!=='Fibd')throw Error('Existing invoice does not match the recorded one-shot dispatch');
const receipt=resolve(root,'.runtime/transactions/TW-WO-003-browser-receive-final.json');
closeSync(openSync(receipt,'wx',0o600));
const events=[],seen=new Set();
const save=()=>{writeFileSync(receipt,JSON.stringify({network:'isolated devnet',paymentHash:hash,channelId,events},null,2));const fd=openSync(receipt,'r+');fsyncSync(fd);closeSync(fd);};
save();
const rpc=async(method,params)=>{const r=await fetch('http://127.0.0.1:18314',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(5000)});const j=await r.json();if(j.error)throw Error(`${method} rejected (${j.error.code})`);return j.result;};
const preimagePhrase=readFileSync(resolve(root,'.runtime/secrets/wo003-browser-r2-unlock'),'utf8').trim();
const ctx=await chromium.launchPersistentContext(resolve(root,'.runtime/state/wo003-browser-r2'),{headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'}),page=ctx.pages()[0]||await ctx.newPage();
try{
 const info=await rpc('node_info',[]);if(info.chain_hash!=='0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19')throw Error('Payer is not on the pinned isolated devnet');
 await page.goto('http://127.0.0.1:8767/',{waitUntil:'domcontentloaded'});const cfg=await page.evaluate(async()=>await(await fetch('/api/config')).json());if(cfg.network!=='isolated devnet'||cfg.currency!=='Fibd'||cfg.lsp_node_id!=='03032b99943822e721a651c5a5b9621043017daa9dc3ec81d83215fd2e25121187')throw Error('Browser helper is not the pinned isolated devnet');
 await page.locator('#passphrase').fill(preimagePhrase);await page.locator('#unlock').click();await page.waitForFunction(()=>document.querySelector('#account')?.textContent?.includes('registration: ready'),null,{timeout:30000});
 const actualChannel=await page.evaluate(()=>localStorage.getItem('twillby.browser.channel.v1'));if(actualChannel!==channelId)throw Error('Browser profile channel does not match the existing dispatch');
 const start=await rpc('get_payment',[{payment_hash:hash}]);if(!['Inflight','Success','Succeeded','Failed'].includes(start.status))throw Error(`Unexpected payer state: ${start.status}`);events.push({stage:'reconciled_start',senderStatus:start.status});save();
 const startChannels=await rpc('list_channels',[{only_pending:false}]);let pendingCount=startChannels.channels.reduce((n,c)=>n+c.pending_tlcs.filter(t=>t.payment_hash===hash).length,0);if(['Inflight'].includes(start.status)&&pendingCount!==1)throw Error('Inflight payer TLC does not match prior evidence');
 const deadline=Date.now()+120000;let finalSender=start.status;
 while(Date.now()<deadline){
  if(await page.locator('#approval pre').count()){
   const r=JSON.parse(await page.locator('#approval pre').innerText()),c=r.commitment||{};
   if(seen.has(r.request_id))throw Error('Same signing request reappeared after one approval; paused for reconciliation');
   const channelMatches=typeof r.channel_id==='string'&&r.channel_id.toLowerCase().replace(/^0x/,'')===channelId.toLowerCase().replace(/^0x/,'');
   if(!channelMatches||!r.request_id||!r.content_hash||!Array.isArray(r.warnings)||r.warnings.length)throw Error(JSON.stringify({issue:'review_incomplete_or_wrong_channel',intent:r.intent,channelMatches,requestPresent:!!r.request_id,contentHashPresent:!!r.content_hash,warnings:Array.isArray(r.warnings)?r.warnings.length:null}));
   let approved;
   if(r.intent==='Revocation'){
    approved={intent:r.intent};
   }else if(r.intent==='CommitmentTransaction'){
    if(!Number.isInteger(c.version)||c.version<2||c.has_outbound_changes!==false||BigInt(c.local_amount)<0n||BigInt(c.remote_amount)<0n||BigInt(c.local_amount)>20100000000n||BigInt(c.remote_amount)>20100000000n)throw Error('Commitment review falls outside the expected receive-only update');
    approved={intent:r.intent,forRemote:c.for_remote,version:c.version};
   }else throw Error(`Unexpected SDK signing intent: ${r.intent}`);
   const requestTag=createHash('sha256').update(r.request_id).digest('hex').slice(0,16);seen.add(r.request_id);await page.locator('#approval button').click();events.push({stage:'sdk_review_approved',...approved,requestTag});save();await page.waitForTimeout(250);
  }
  const p=await rpc('get_payment',[{payment_hash:hash}]);finalSender=p.status;
  const channels=await rpc('list_channels',[{only_pending:false}]);pendingCount=channels.channels.reduce((n,c)=>n+c.pending_tlcs.filter(t=>t.payment_hash===hash).length,0);
  const invoiceStatus=await page.locator('#invoiceStatus').innerText();
  if(finalSender==='Failed'){events.push({stage:'terminal_failure',pendingCount});save();break;}
  if((finalSender==='Success'||finalSender==='Succeeded')&&invoiceStatus.includes('Paid and reconciled')&&pendingCount===0){events.push({stage:'settled',senderStatus:finalSender,receiverStatus:'Paid',feeShannons:p.fee?BigInt(p.fee).toString():'0',pendingCount,invoiceAmountShannons:'100000000'});save();break;}
  await page.waitForTimeout(1000);
 }
 const final=await rpc('get_payment',[{payment_hash:hash}]),channels=await rpc('list_channels',[{only_pending:false}]);pendingCount=channels.channels.reduce((n,c)=>n+c.pending_tlcs.filter(t=>t.payment_hash===hash).length,0);const invoiceStatus=await page.locator('#invoiceStatus').innerText();
 events.push({stage:'final_observation',senderStatus:final.status,receiverPaid:invoiceStatus.includes('Paid and reconciled'),pendingCount,approvedReviewCount:seen.size,invoiceAmountShannons:'100000000',feeShannons:final.fee?BigInt(final.fee).toString():null});save();
 if(!['Success','Succeeded'].includes(final.status)||!invoiceStatus.includes('Paid and reconciled')||pendingCount!==0)process.exitCode=1;
}catch(e){events.push({stage:'stopped_safely',reason:e instanceof Error?e.message.split('\n')[0]:'unknown'});save();process.exitCode=1;}finally{console.log(JSON.stringify({network:'isolated devnet',paymentHash:hash,events},null,2));await ctx.close();}
