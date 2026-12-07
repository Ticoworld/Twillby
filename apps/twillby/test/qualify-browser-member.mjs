// Fresh isolated signer qualification only. Historical profiles/hashes are never opened.
import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
if(!process.argv.includes('--qualify-fresh-browser'))throw Error('Explicit fresh browser qualification required');
const round=process.argv.find(a=>a.startsWith('--round='))?.split('=')[1]??'r1';assert.match(round,/^r[1-9][0-9]{0,2}$/);
const phase=process.argv.find(a=>a.startsWith('--phase='))?.split('=')[1]??'opening';
assert.ok(['opening','funding','receive','spend','continuity','inspect'].includes(phase));
const root='../../.runtime/',privateRoot=root+'local/twillby-test-20261206/',recordPath=root+'transactions/TW-WO-006A-browser-devnet-'+round+'.json',profile=root+'state/wo006a-browser-devnet-'+round,unlockPath=privateRoot+'wo006a-browser-devnet-'+round+'-unlock.txt';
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
const nativeRoot='//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo006a-devnet/';
async function native(port,method,params,role='observer'){
 const response=await fetch('http://127.0.0.1:'+port,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+readFileSync(nativeRoot+'secrets/'+role+'.biscuit','utf8').trim()},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(20000)}),b=await response.json();if(b.error)throw Error('Native qualification RPC rejected '+method+': '+b.error.code);return b.result;
}
async function snapshots(){const out={observedAt:new Date().toISOString(),nodes:[]};for(const [name,port] of [['payer',18314],['lsp',18316],['provider',18315]]){const info=await native(port,'node_info',[]);assert.equal(info.chain_hash,'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19');out.nodes.push({name,key:info.pubkey,channels:(await native(port,'list_channels',[{only_pending:false}])).channels});}return out;}
try{
 await page.goto('http://127.0.0.1:8767/?run=wo006a-'+round);await page.locator('#runtime').filter({hasText:'isolated devnet'}).waitFor();await page.locator('#passphrase').fill(readFileSync(unlockPath,'utf8'));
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
  while(Date.now()<end){
   if(!record.peerAcceptanceRequested){const registered=(await native(18316,'lsp_list_tenants',[],'registration')).tenants.find(t=>t.tenant_id===record.tenantId);assert.equal(registered.root_signer_pubkey.replace(/^0x/,''),record.identityPublicKey);const pending=(await native(18316,'list_channels',[{only_pending:true}])).channels.filter(c=>c.pubkey===registered.invoice_pubkey&&c.state.state_name==='NegotiatingFunding');if(pending.length){assert.equal(pending.length,1);assert.equal(pending[0].is_acceptor,true);assert.equal(pending[0].channel_outpoint,null);record.peerAcceptanceRequested={temporaryChannelId:pending[0].channel_id,fundingShannons:'20000000000'};save();record.peerAcceptanceResult=await native(18316,'accept_channel',[{temporary_channel_id:pending[0].channel_id,funding_amount:'0x4a817c800'}],'provisioner');save();}}
   await approve();await delay(350);const button=page.locator('#recovery');if(await button.isEnabled()){await button.click();const channel=await page.locator('#channel').textContent();if(channel.includes('verified')||channel.includes('ready')){const fund=page.locator('#fund');if(await fund.isEnabled()){recovery=true;break;}}}}
  assert.ok(recovery,'Fresh opening did not reach SDK-verified exit; no funding authorized');
  const opening=JSON.parse(readFileSync('//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo003-devnet/browser-helper-wo006a-'+round+'/browser-opening.json'));
  record.opening={channelId:opening.channel_id,transaction:opening.unsigned_funding_tx,context:opening.opening_context,sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),fundingSubmitted:false};
  record.memberExitLock=await page.evaluate(()=>JSON.parse(localStorage.getItem('twillby.browser.member-exit.public.v1')??'null'));save();
 }
 if(phase==='funding'){
  assert.ok(record.opening?.channelId);assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'','Committed funding qualifier required');
  const point='//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo003-devnet/browser-helper-wo006a-'+round+'/';
  const signed=JSON.parse(readFileSync(point+'browser-signed.json'));assert.equal(signed.channel_id,record.opening.channelId);assert.deepEqual(signed.signed_funding_tx.outputs,record.opening.transaction.outputs);
  await page.locator('#recovery').click();assert.equal(await page.locator('#fund').isEnabled(),!record.fundingRequested);
  if(!record.fundingRequested){record.fundingRequested=true;record.fundingSourceCommit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();save();await page.locator('#fund').click();}
  if(process.argv.includes('--confirm-devnet-funding')&&!record.developmentConfirmation){
   await page.waitForFunction(()=>Boolean(localStorage.getItem('twillby.browser.funding-tx.v1')));record.fundingTxHash=await page.evaluate(()=>localStorage.getItem('twillby.browser.funding-tx.v1'));save();
   const chain=async(method,params=[])=>{const response=await fetch('http://127.0.0.1:8114',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(15000)}),b=await response.json();assert.equal(b.error,undefined);return b.result;};
   assert.equal(await chain('get_block_hash',['0x0']),'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19');record.developmentConfirmation={beforeTip:await chain('get_tip_block_number'),blocks:[],clockChanged:false};save();for(let n=0;n<12;n++){record.developmentConfirmation.blocks.push(await chain('generate_block'));save();await delay(400);}record.developmentConfirmation.transactionStatus=(await chain('get_transaction',[record.fundingTxHash,'0x2'])).tx_status;save();assert.equal(record.developmentConfirmation.transactionStatus.status,'committed');
  }
  let channel;const end=Date.now()+60000;while(Date.now()<end){await approve();const result=await tenantRpc('list_channels',[{include_closed:true}]);channel=result.channels.find(c=>c.channel_id===record.opening.channelId);if(channel?.state?.state_name==='ChannelReady')break;await delay(500);}
  assert.equal(channel?.state?.state_name,'ChannelReady');assert.equal(BigInt(channel.local_balance),0n);assert.equal(BigInt(channel.offered_tlc_balance),0n);assert.equal(BigInt(channel.received_tlc_balance),0n);
  record.initialReadyChannel=channel;record.initialOffchainShannons='0';record.readyObservedAt=new Date().toISOString();record.fundingTxHash=await page.evaluate(()=>localStorage.getItem('twillby.browser.funding-tx.v1'));save();
 }
 if(phase==='receive'){
  assert.equal(record.initialOffchainShannons,'0');assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'','Committed receiving qualifier required');
  if(!record.receive){record.receive={invoiceRequested:true,amountShannons:'2000000',sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),before:await snapshots()};save();await page.locator('#receiveAmount').fill('2000000');await page.locator('#invoice').click();await page.waitForFunction(()=>Boolean(localStorage.getItem('twillby.browser.invoice-hash.v1')));await page.locator('#saveInvoice').click();}
  const item=record.receive,invoice=JSON.parse(readFileSync('//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo003-devnet/browser-helper-wo006a-'+round+'/browser-invoice.json'));assert.equal(invoice.amount_shannons,item.amountShannons);if(item.hash)assert.equal(item.hash,invoice.payment_hash);item.hash=invoice.payment_hash;save();
  if(!item.dispatchRequested){item.dispatchRequested=true;save();try{item.initialSender=await native(18314,'send_payment',[{invoice:invoice.invoice_address,max_fee_amount:'0xf4240',timeout:'0x12c'}],'payer');save();}catch(error){item.dispatchAcknowledgementError=error.message;save();}}
  let sender,receiver,channel;const end=Date.now()+120000;
  while(Date.now()<end){await approve();sender=await native(18314,'get_payment',[{payment_hash:item.hash}]);receiver=await tenantRpc('get_invoice',[{payment_hash:item.hash}]);const channels=await tenantRpc('list_channels',[{include_closed:true}]);channel=channels.channels.find(c=>c.channel_id===record.opening.channelId);item.last={senderStatus:sender.status,receiverStatus:receiver.status,runtime:await page.locator('#runtime').textContent(),channelState:channel?.state,localShannons:channel?BigInt(channel.local_balance).toString():null,pendingTlcCount:channel?.pending_tlcs?.length};save();if(sender.status==='Success'&&receiver.status==='Paid'&&!channel.pending_tlcs.length)break;if(sender.status==='Failed')break;await delay(300);}
  item.sender=sender;item.receiver=receiver;item.after=await snapshots();item.channelAfter=channel;item.claimability=await page.evaluate(()=>JSON.parse(localStorage.getItem('twillby.browser.claimability.public.v1')??'null'));save();assert.equal(sender.status,'Success');assert.equal(receiver.status,'Paid');assert.equal(BigInt(channel.local_balance),BigInt(item.amountShannons));assert.equal(item.claimability.paymentHash,item.hash);item.completed=true;save();
 }
 if(phase==='spend'){
  assert.equal(record.receive.completed,true);assert.equal(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim(),'','Committed spending qualifier required');
  if(process.argv.includes('--fresh-after-route-fix')){const previous=record.spend;assert.ok(previous?.hash);assert.equal(previous.sender.status,'Failed');const observed=await tenantRpc('get_payment',[{payment_hash:previous.hash}]);assert.equal(observed.status,'Failed');const channel=(await tenantRpc('list_channels',[{include_closed:true}])).channels.find(c=>c.channel_id===record.opening.channelId);assert.equal(channel.pending_tlcs.length,0);assert.equal(BigInt(channel.local_balance),BigInt(record.receive.amountShannons));previous.receiverAfterCancellation=await native(18315,'cancel_invoice',[{payment_hash:previous.hash}],'invoice-manager');record.failedSpendingAttempts??=[];record.failedSpendingAttempts.push(previous);delete record.spend;save();}
  record.spend??={amountShannons:'1000000',sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()};const item=record.spend;save();
  if(!item.invoice){item.before=await snapshots();const issued=await native(18315,'new_invoice',[{amount:'0xf4240',currency:'Fibd',description:'Twillby 006A browser signer outbound qualification; not a product resource purchase',expiry:'0xe10',final_expiry_delta:'0x927c0',allow_trampoline_routing:true}],'invoice-manager');item.invoice=issued.invoice_address;item.hash=issued.invoice.data.payment_hash;save();}
  if(!item.dispatchRequested){item.dispatchRequested=true;save();await page.locator('#paymentInvoice').fill(item.invoice);await page.locator('#pay').click();}
  let sender,receiver,channel;const end=Date.now()+120000;while(Date.now()<end){await approve();try{sender=await tenantRpc('get_payment',[{payment_hash:item.hash}]);}catch{await delay(350);continue;}receiver=await native(18315,'get_invoice',[{payment_hash:item.hash}]);channel=(await tenantRpc('list_channels',[{include_closed:true}])).channels.find(c=>c.channel_id===record.opening.channelId);item.last={senderStatus:sender.status,receiverStatus:receiver.status,runtime:await page.locator('#runtime').textContent(),localShannons:BigInt(channel.local_balance).toString(),pendingTlcCount:channel.pending_tlcs.length};save();if(sender.status==='Success'&&receiver.status==='Paid'&&!channel.pending_tlcs.length)break;if(sender.status==='Failed')break;await delay(350);}
  item.sender=sender;item.receiver=receiver;item.channelAfter=channel;item.after=await snapshots();save();assert.equal(sender.status,'Success');assert.equal(receiver.status,'Paid');assert.equal(BigInt(channel.local_balance),BigInt(record.receive.amountShannons)-BigInt(item.amountShannons)-BigInt(sender.fee));item.completed=true;save();
 }
 if(phase==='continuity'){
  const second=await browser.newPage();await second.goto('http://127.0.0.1:8767/?run=wo006a-'+round);await second.locator('#runtime').filter({hasText:'isolated devnet'}).waitFor();await second.locator('#passphrase').fill(readFileSync(unlockPath,'utf8'));await second.locator('#unlock').click();await delay(1000);assert.ok(!(await second.locator('#account').textContent()).includes(record.identityPublicKey));
  record.continuity={sameProfileConcurrentSignerBlocked:true,rootBackupAlone:await page.evaluate(async()=>{
   const env=JSON.parse(localStorage.getItem('twillby.browser.qualification.v1')),bytes=v=>Uint8Array.from(v.replace(/^0x/,'').match(/../g),b=>parseInt(b,16)),source=await crypto.subtle.importKey('raw',new TextEncoder().encode(document.querySelector('#passphrase').value),'PBKDF2',false,['deriveKey']),key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:bytes(env.salt),iterations:310000,hash:'SHA-256'},source,{name:'AES-GCM',length:256},false,['decrypt']),plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(env.iv)},key,bytes(env.ciphertext));
   const saved=JSON.parse(new TextDecoder().decode(plaintext));new Uint8Array(plaintext).fill(0);const {BrowserSigner}=await import('/pkg/twillby_fiber_browser.js');let signer;try{signer=await BrowserSigner.reopen('wo006a-empty-recovery-'+crypto.randomUUID(),saved.root_backup_hex);signer.close();return {rejected:false};}catch(error){return {rejected:true,reason:String(error).replace(/(?:0x)?[0-9a-f]{32,}/gi,'[identifier]')};}finally{saved.root_backup_hex='';}
  })};assert.equal(record.continuity.rootBackupAlone.rejected,true);save();
  await page.close();await second.waitForFunction(key=>document.querySelector('#account').textContent.includes(key),record.identityPublicKey);record.continuity.sameIdentityAfterExclusiveLockHandoff=true;record.continuity.observedAt=new Date().toISOString();save();await second.close();
 }
 if(phase==='inspect'){await delay(2500);record.inspection=await page.evaluate(async()=>{
  const vault=JSON.parse(localStorage.getItem('twillby.browser.qualification.v1'));
  const state=await new Promise((resolve,reject)=>{const q=indexedDB.open(vault.database_name);q.onerror=()=>reject(Error('State read failed'));q.onsuccess=()=>{const r=q.result.transaction('kv','readonly').objectStore('kv').get(Array.from(new TextEncoder().encode('twillby/session-v1'),b=>b.toString(16).padStart(2,'0')).join(''));r.onsuccess=()=>{const text=new TextDecoder().decode(Uint8Array.from(r.result.match(/../g),b=>parseInt(b,16)));resolve(JSON.parse(text));};};});
  const request=state.opening_request?JSON.parse(new TextDecoder().decode(new Uint8Array(state.opening_request))):null;
  const channels=JSON.parse(await window.twillbyRpc('fiber','list_channels',JSON.stringify([{include_closed:true}]),state.tenant_token));
  return {runtime:document.querySelector('#runtime').textContent,channel:document.querySelector('#channel').textContent,account:document.querySelector('#account').textContent,pendingSigner:Boolean(state.pending),bindings:Object.keys(state.bindings),openingRequest:request?{fundingAmount:request.funding_amount,shutdownScript:request.shutdown_script,fundingLockScript:request.funding_lock_script}:null,nativeChannels:channels.result?.channels?.map(c=>({id:c.channel_id,state:c.state})),nativeErrorCode:channels.error?.code};
 });
 if(record.spend?.hash){const payment=await tenantRpc('get_payment',[{payment_hash:record.spend.hash}]);const channel=(await tenantRpc('list_channels',[{include_closed:true}])).channels.find(c=>c.channel_id===record.opening.channelId);record.inspection.spending={hash:record.spend.hash,status:payment.status,fee:payment.fee,failedError:payment.failed_error,pending:channel.pending_tlcs.map(t=>({paymentHash:t.payment_hash,amount:t.amount,tlcAmount:t.payment_amount,status:t.status}))};}save();}
 console.log(JSON.stringify({phase,tenantId:record.tenantId,opening:record.opening?.channelId,inspection:phase==='inspect'?record.inspection:undefined,financialDispatch:phase==='receive'?Boolean(record.receive?.dispatchRequested):phase==='spend'?Boolean(record.spend?.dispatchRequested):phase==='funding'?Boolean(record.fundingRequested):false}));
}catch(error){record.failures??=[];record.failures.push({phase,at:new Date().toISOString(),message:String(error.message).replace(/(?:0x)?[0-9a-f]{64,}/gi,'[identifier]'),runtime:await page.locator('#runtime').textContent().catch(()=>null),channel:await page.locator('#channel').textContent().catch(()=>null)});save();throw error;}finally{await browser.close();}
