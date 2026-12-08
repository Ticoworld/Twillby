import init,{BrowserSigner,decodeSignedInvoice,memberExitLock,unlockSignerStore,lockSignerStore,loadWalletData,storeWalletData} from '/pkg/twillby_fiber_browser.js';
import {unresolvedChannelTlcs} from './member-spending-policy.mjs';
import {signerActor} from './signer-actor.mjs';
import {hostedMemberChannel} from './hosted-member-channel.mjs';
import {hostedMemberOwner} from './hosted-member-owner.mjs';
const $=id=>document.getElementById(id),encoder=new TextEncoder(),hex=b=>'0x'+Array.from(b,x=>x.toString(16).padStart(2,'0')).join(''),b64=b=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const marker='twillby.member-wallet.database.v2';let config,signer,vault,dbName,tail=Promise.resolve(),pending=new Map(),busy=false,ownerRequest,cancellationHash,memberFundingAvailable=false,resumableOpening=false;
const unb64=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const action=fn=>{const next=tail.then(async()=>{busy=true;try{return await fn();}finally{busy=false;}});tail=next.catch(error=>{$('status').textContent=error.message||(typeof error==='string'?error:'Account operation unavailable. Retain the current identity.');});return tail;};
const status=text=>$('status').textContent=text;
function buttons(){$('withdrawalKey').hidden=!signer||!(vault?.withdrawal?.confirmedAt||vault?.withdrawalHistory?.length);$('replaceChannel').hidden=!signer||!config?.repeatOpeningEnabled||!vault?.withdrawal?.confirmedAt;const saved=Boolean(localStorage.getItem(marker));$('create').disabled=saved||Boolean(signer);$('unlock').disabled=!saved||Boolean(signer);for(const id of ['connect','refresh','lock','receiveInvoice'])$(id).disabled=!signer;$('setup').hidden=!config?.provisioningEnabled;$('provision').disabled=!signer||!vault?.enrollmentReceipt||Boolean(vault?.opening);$('fundChannel').disabled=!signer||!vault?.opening||Boolean(vault?.fundingAttempted);$('approveSignature').disabled=!signer;$('withdraw').disabled=!signer||!vault?.fundingAttempted||Boolean(vault?.withdrawal);$('connectSpending').disabled=!signer||!config?.ownerApprovalEnabled||!vault?.enrollmentReceipt;$('approveOwner').disabled=!signer||!ownerRequest;memberFundingButtons();}
function memberFundingButtons(){
 const active=Boolean(signer&&vault?.fundingMode==='member'&&vault.opening);
 $('memberFunding').hidden=!signer||!config?.provisioningEnabled||(!active&&!memberFundingAvailable);
 $('provisionMember').hidden=Boolean(vault?.opening)||resumableOpening||Boolean(vault?.openingIntent);
 $('resumeOpening').hidden=!signer||Boolean(vault?.opening)||!(resumableOpening||vault?.openingIntent);
 $('memberFundingTransaction').hidden=!active;
 $('fundChannel').hidden=active;
 const ready=active&&vault.openingExitRecorded&&!vault.fundingAttempted;
 $('downloadFunding').disabled=!ready;
 $('submitMemberFunding').disabled=!ready;
}
async function timed(stage,operation){
 const start=performance.now();
 try{return await operation();}
 finally{
  const name='twillby.wallet.'+stage;
  performance.clearMeasures(name);
  performance.measure(name,{start,end:performance.now()});
 }
}
let moduleReady;
async function initializeSigner(){
 if(!/^[0-9a-f]{64}$/.test(config.wasmHash))throw Error('Verified wallet module unavailable');
 moduleReady??=timed('module',()=>init({module_or_path:new URL('/pkg/twillby_fiber_browser_bg.wasm?sha256='+config.wasmHash,location.origin)})).catch(error=>{moduleReady=undefined;throw error;});
 return moduleReady;
}
async function save(){await storeWalletData(dbName,JSON.stringify(vault));}
function show(){buttons();const withdrawal=vault?.withdrawal??vault?.withdrawalHistory?.at(-1);if(withdrawal?.confirmedAt){const proof=withdrawal.approval;$('withdrawalState').textContent='Withdrawal confirmed: '+proof.amountShannons+' shannons · fee '+proof.feeShannons+' shannons · '+proof.transactionHash;}else $('withdrawalState').textContent=withdrawal?'Checking the original withdrawal.':'';$('connect').textContent=vault?.registrationAttempted?'Resume this account connection':'Connect this identity to Twillby';$('identity').textContent=signer?`Browser signing identity: ${signer.identityPublicKey}\nTenant: ${signer.tenantId}\nNetwork: ${config.network}\nEncrypted signer state stays in this browser profile.`:'';renderServices();}
async function post(path,value,token){
 const stage=path.startsWith('/tenant/')?'tenant-transport':path.split('/',3).at(-1);
 return timed(stage,async()=>{
  const response=await fetch(path,{method:'POST',cache:'no-store',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(value)});
  const body=await response.json();
  if(!response.ok)throw Error(body.error||'Wallet service unavailable');
  return body;
 });
}
function productRequest(kind,value){if(!window.opener)throw Error('Open this account from signed-in Twillby to connect it.');const id=crypto.randomUUID();return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(Error('Twillby connection timed out; retain this account.'));},30000);pending.set(id,{resolve,reject,timer});window.opener.postMessage({domain:'twillby-member-wallet-v1',id,kind,value},config.productOrigin);});}
window.addEventListener('message',event=>{if(!config||event.origin!==config.productOrigin||event.source!==window.opener||event.data?.domain!=='twillby-member-wallet-v1')return;const p=pending.get(event.data.id);if(!p)return;pending.delete(event.data.id);clearTimeout(p.timer);if(event.data.error)p.reject(Error('Twillby did not accept this account operation.'));else p.resolve(event.data.value);});
window.twillbyRpc=async(target,method,paramsJson,token)=>{const params=JSON.parse(paramsJson),credential=token||signer.tenantTokenForTransport(),id=crypto.randomUUID(),operation=method==='open_channel_with_external_funding'?'open':method==='submit_signed_funding_tx'?'submit':null;if(target==='fiber'&&operation)return JSON.stringify({jsonrpc:'2.0',id,result:await post(`/api/provision/${signer.tenantId}/${operation}`,params[0],credential)});return JSON.stringify(await timed('rpc.'+method,()=>post(target==='fiber'?`/tenant/${signer.tenantId}/rpc`:`/api/chain/${signer.tenantId}`,{jsonrpc:'2.0',id,method,params},credential)));};
const tenantRpc=async(method,params)=>{const b=JSON.parse(await window.twillbyRpc('fiber',method,JSON.stringify(params),signer.tenantTokenForTransport()));if(b.error)throw Error('Original tenant operation needs reconciliation');return b.result;};
async function signPayload(payload){const key=await crypto.subtle.importKey('pkcs8',unb64(vault.receiptPrivate),{name:'Ed25519'},false,['sign']);return b64(new Uint8Array(await crypto.subtle.sign('Ed25519',key,encoder.encode(payload))));}
async function signApproval(data){const payload=b64(encoder.encode(JSON.stringify(data)));return {payload,signature:await signPayload(payload)};}
const channel=hostedMemberChannel({signer:()=>signer,vault:()=>vault,config:()=>config,save,signApproval,rpc:tenantRpc,chain:async(method,params)=>{const body=JSON.parse(await window.twillbyRpc('ckb',method,JSON.stringify(params),''));if(body.error)throw Error('Independent CKB observation failed');return body.result;},provision:(operation,value)=>post(`/api/provision/${signer.tenantId}/${operation}`,value,signer.tenantTokenForTransport()),onState:value=>{if(value.withdrawalState)$('withdrawalState').textContent=value.withdrawalState;if(value.channelState)$('channelState').textContent=`Channel: ${value.channelState}\nSpending balance: ${value.localShannons} shannons\nInbound capacity: ${value.inboundShannons} shannons\nPending transfers: ${value.pendingTlcs}\nOpening exit verified: ${value.openingExitVerified?'yes':'pending'}`;if(value.receivingState)$('receiveState').textContent=value.receivingState+(value.paymentHash?' · '+value.paymentHash:'');buttons();},onCancellation:hash=>{cancellationHash=hash;$('reviewCancellation').hidden=!hash;$('cancellationHash').textContent=hash??'';},onReview:review=>{$('review').hidden=!review;$('signatureReview').textContent=review?JSON.stringify({intent:review.intent,channelId:review.channel_id,requestId:review.request_id,commitment:review.commitment,warnings:review.warnings,withdrawal:review.withdrawal},null,2):'';}});
async function create(){if(localStorage.getItem(marker))throw Error('Unlock the saved account; never replace its financial identity.');const phrase=$('phrase').value;if(phrase.length<12)throw Error('Use an unlock phrase of at least 12 characters.');dbName='twillby-wallet-v2-'+crypto.randomUUID();status('Preparing your payment account…');await initializeSigner();await unlockSignerStore(dbName,phrase);signer=signerActor(await BrowserSigner.createFresh(dbName));
 const receipt=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']),exitSecret=hex(crypto.getRandomValues(new Uint8Array(32))),derived=JSON.parse(memberExitLock(exitSecret,config.exitCodeHash));
 vault={root:await signer.takeRootKeyBackupHex(),receiptPrivate:b64(new Uint8Array(await crypto.subtle.exportKey('pkcs8',receipt.privateKey))),receiptPublic:b64(new Uint8Array(await crypto.subtle.exportKey('spki',receipt.publicKey))),exitSecret,exitScript:{code_hash:derived.code_hash,hash_type:derived.hash_type,args:derived.args},network:config.network,genesis:config.genesis,lspKey:config.lspKey};await save();localStorage.setItem(marker,dbName);show();status('Payment identity created locally. Connect it to your signed-in Twillby account.');}
async function unlock(){
 status('Unlocking your saved account…');
 dbName=localStorage.getItem(marker);
 await timed('unlock',async()=>{
  await initializeSigner();
  status('Verifying your unlock phrase…');
  await timed('vault-unlock',()=>unlockSignerStore(dbName,$('phrase').value));
  status('Opening your current account state…');
  vault=JSON.parse(await timed('vault-read',()=>loadWalletData(dbName)));
  if(vault.network!==config.network||vault.genesis!==config.genesis||vault.lspKey!==config.lspKey)throw Error('Saved account network or LSP differs. Preserve this profile.');
  if(vault.enrollmentReceipt)vault.invoiceKey=JSON.parse(new TextDecoder().decode(unb64(vault.enrollmentReceipt.payload))).data.invoiceKey;
  signer=signerActor(await timed('signer-reopen',()=>BrowserSigner.reopen(dbName,vault.root)));
 });
 show();
 status('Account unlocked. Your existing identity is retained.');
 if(vault.enrollmentReceipt)await refresh();
}
async function connect(){
 if(!vault.enrollmentReceipt){const requestId=hex(crypto.getRandomValues(new Uint8Array(32))),proposal={rootPublicKey:signer.identityPublicKey,requestId,receiptKey:vault.receiptPublic,exitScript:vault.exitScript},issued=await productRequest('admission',proposal),a=issued.admission;
  if(!a||a.rootPublicKey!==proposal.rootPublicKey||a.requestId!==requestId||a.receiptKey!==vault.receiptPublic||a.walletOrigin!==location.origin||a.productOrigin!==config.productOrigin||a.network!==config.network||!['code_hash','hash_type','args'].every(k=>a.exitScript?.[k]===vault.exitScript[k])||a.expiresAt<=Date.now())throw Error('Twillby admission changed the account terms.');
  vault.memberId=a.memberId;vault.registrationAttempted=true;await save();const proof=JSON.parse(await signer.registrationProof(config.lspKey,requestId,BigInt(Date.now()))),result=await post('/api/enroll',{ticket:issued.ticket,proof});await signer.finishRegistration(JSON.stringify(result.registration));
  const brokerKey=await crypto.subtle.importKey('spki',unb64(config.brokerReceiptKey),{name:'Ed25519'},false,['verify']);
  if(!await crypto.subtle.verify('Ed25519',brokerKey,unb64(result.receipt.signature),encoder.encode(result.receipt.payload)))throw Error('Independent enrollment receipt rejected');
  const payload=JSON.parse(new TextDecoder().decode(unb64(result.receipt.payload))),data=payload.data;
  if(payload.domain!=='twillby-browser-enrollment-v1'||JSON.stringify(data.admission)!==JSON.stringify(a)||data.tenantId!==signer.tenantId||data.invoiceKey!==result.registration.tenant.invoice_pubkey.replace(/^0x/,'')||data.lspKey!==config.lspKey||data.genesis!==config.genesis)throw Error('Registered identity differs from the approved account');
  const memberKey=await crypto.subtle.importKey('pkcs8',unb64(vault.receiptPrivate),{name:'Ed25519'},false,['sign']);
  vault.memberSignature=b64(new Uint8Array(await crypto.subtle.sign('Ed25519',memberKey,encoder.encode('twillby-member-enrollment-approval-v1\0'+result.receipt.payload))));vault.enrollmentReceipt=result.receipt;vault.invoiceKey=data.invoiceKey;await save();
 }
 await productRequest('connect',{receipt:vault.enrollmentReceipt,memberSignature:vault.memberSignature});status('Identity connected. Funding and receiving readiness still need verification.');await refresh();}
async function refresh(){
 if(config?.provisioningEnabled&&vault.enrollmentReceipt){
  const approval=await post(`/api/provision/${signer.tenantId}/status`,{},signer.tenantTokenForTransport());
  if(approval.state==='funding_claimed'&&approval.channel_id===vault.opening?.channel_id&&
     approval.funding_tx_hash===vault.fundingAnchor?.tx_hash&&!vault.fundingAttempted){
   vault.fundingAttempted=true;
   await save();
  }
  const abandoned=approval.abandonedChannelId;
  if(abandoned&&abandoned===vault.opening?.channel_id&&!vault.fundingAttempted){
   vault.abandonedOpenings??=[];
   vault.abandonedOpenings.push(vault.opening);
   for(const key of ['opening','fundingMode','fundingAnchor','openingExitRecorded'])delete vault[key];
   await save();
  }
  memberFundingAvailable=Boolean(approval.memberFundingLock);
  resumableOpening=Boolean(approval.opening_request);
  buttons();
 }
 const result=JSON.parse(await window.twillbyRpc('fiber','list_channels',JSON.stringify([{include_closed:true}]),signer.tenantTokenForTransport()));if(result.error)throw Error('Channel observation unavailable.');const channels=result.result?.channels;if(!Array.isArray(channels))throw Error('Channel observation invalid.');const ready=channels.filter(c=>c.state?.state_name==='ChannelReady'&&c.enabled&&!c.funding_udt_type_script&&!unresolvedChannelTlcs(c.pending_tlcs).length);$('readiness').textContent=ready.length?`Ready channels: ${ready.length}. Inbound capacity: ${ready.reduce((n,c)=>n+BigInt(c.remote_balance),0n)} shannons. Spending balance: ${ready.reduce((n,c)=>n+BigInt(c.local_balance),0n)} shannons. These are native channel observations; product reward claims are separate.`:'Channel provisioning is still required. Sponsored participation remains available.';}
async function lock(){memberFundingAvailable=false;resumableOpening=false;await signer?.close();signer=undefined;vault=undefined;lockSignerStore(dbName);$('phrase').value='';show();status('Account locked.');}
function exportExitKey(){
 if(!signer||!(vault?.withdrawal?.confirmedAt||vault?.withdrawalHistory?.length))throw Error('Unlock the wallet with a confirmed withdrawal first.');
 const key=vault.exitSecret;
 const lock=JSON.parse(memberExitLock(key,config.exitCodeHash));
 if(!['code_hash','hash_type','args'].every(field=>lock[field]===vault.exitScript[field]))throw Error('Withdrawal key and destination differ.');
 const data={network:config.network,lock:vault.exitScript,privateKey:key};
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
 const link=document.createElement('a');
 link.href=url;link.download='twillby-ckb-withdrawal-key.json';link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const createReceivingInvoice=async()=>{const amount=$('receiveAmount').value.trim(),match=amount.match(/^(0|[1-9][0-9]*)(?:\.([0-9]{1,8}))?$/);if(!match)throw Error('Enter a positive CKB amount with at most eight decimal places.');const shannons=BigInt(match[1])*100000000n+BigInt((match[2]||'').padEnd(8,'0'));const result=await channel.createInvoice(shannons,$('receiveDescription').value.trim()||'Twillby contribution earnings');$('receivingInvoice').value=result.invoice;$('receiveState').textContent='Invoice ready. Keep this wallet open for independently verified receiving.';};

function renderServices(){const container=$('approvedServices');container.replaceChildren();for(const [id,item] of Object.entries(vault?.grants||{})){const article=document.createElement('article'),label=document.createElement('p'),button=document.createElement('button');label.textContent=item.terms.kind+' · '+item.terms.providerKey+' · cap '+item.terms.cap+' shannons · '+(item.stopped?'Stopped':'Approved until '+item.terms.expiresAt);button.textContent='Stop this service';button.disabled=item.stopped;button.addEventListener('click',()=>{owner.block(id);void action(()=>owner.stop(id));});article.append(label,button);container.append(article);}}
const owner=hostedMemberOwner({separateStatus:true,vault:()=>vault,config:()=>config,save,channel,rpc:tenantRpc,paymentAbsent:async hash=>{if(!/^0x[0-9a-f]{64}$/.test(hash))return false;const body=JSON.parse(await window.twillbyRpc('fiber','get_payment',JSON.stringify([{payment_hash:hash}]),signer.tenantTokenForTransport()));return body.error?.data?.missingPaymentHash===hash;},owner:(operation,value)=>post('/api/owner/'+signer.tenantId+'/'+operation,value,signer.tenantTokenForTransport()),signPayload,decodeInvoice:invoice=>JSON.parse(decodeSignedInvoice(invoice,config.currency.toLowerCase(),Date.now())),onChange:renderServices});
window.addEventListener('message',event=>{if(!config||event.origin!==config.productOrigin||event.source!==window.opener||event.data?.type!=='owner-request'||!/^[-0-9a-f]{36}$/.test(event.data.nonce)||event.data.path!=='/authorize'||JSON.stringify(event.data).length>24000||ownerRequest)return;ownerRequest=event.data;$('ownerTerms').textContent=JSON.stringify({network:config.network,...event.data.body?.terms},null,2);$('ownerReview').hidden=false;buttons();});
window.addEventListener('message',event=>{
 if(config&&event.origin===config.productOrigin&&event.source===window.opener&&event.data?.type==='owner-ready-query')
  event.source.postMessage({type:'owner-ready'},event.origin);
});
const ownerReply=(result,error)=>{const request=ownerRequest;ownerRequest=undefined;$('ownerReview').hidden=true;buttons();if(request)window.opener?.postMessage({type:'owner-result',nonce:request.nonce,...(error?{error:true}:{result})},config.productOrigin);};
$('approveOwner').addEventListener('click',()=>action(async()=>{try{if(!ownerRequest)throw Error('Exact service approval unavailable');const result=await owner.approve(ownerRequest.body?.terms);ownerReply(result,false);status('Exact service approved. Keep this wallet unlocked and use Stop here at any time.');}catch(error){ownerReply(undefined,true);throw error;}}));
$('declineOwner').addEventListener('click',()=>ownerReply(undefined,true));
$('connectSpending').addEventListener('click',()=>action(async()=>{const challenge=await productRequest('owner-challenge',{});if(!challenge.connected){if(!challenge.description.startsWith('Twillby owner authority v1 | '+config.productOrigin+' | '+config.network+' | '+vault.memberId+' | '+vault.invoiceKey+' | '+vault.receiptPublic+' | '))throw Error('Spending identity challenge differs');const issued=await channel.createInvoice(1n,challenge.description);await productRequest('owner-connect',{challengeId:challenge.id,invoice:issued.invoice});}vault.ownerConnected=true;await save();status('Personal spending identity connected. Service payments still need your exact approval here.');}));

function downloadFunding(){
 if(!vault?.openingExitRecorded||vault.fundingMode!=='member')throw Error('Verify the opening signatures before signing.');
 const url=URL.createObjectURL(new Blob([JSON.stringify(vault.opening.unsigned_funding_tx,null,2)],{type:'application/json'}));
 const link=document.createElement('a');
 link.href=url;
 link.download='twillby-unsigned-funding.json';
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function submitMemberFunding(){
 const file=$('signedFundingFile').files?.[0];
 if(!file||file.size>24_000)throw Error('Select the signed funding transaction JSON.');
 await channel.fund(JSON.parse(await file.text()));
}
for(const [id,fn]of Object.entries({create,unlock,connect,refresh,lock,provision:()=>channel.open(),fundChannel:()=>channel.fund(),provisionMember:()=>channel.open('member'),resumeOpening:()=>channel.open(),downloadFunding,submitMemberFunding,approveSignature:()=>channel.approve(),withdraw:()=>channel.requestWithdrawal(),replaceChannel:async()=>{await channel.retire();await refresh();show();},approveCancellation:()=>channel.approveCancellation(cancellationHash),exportExitKey,receiveInvoice:createReceivingInvoice}))$(id).addEventListener('click',()=>action(fn));
setInterval(()=>{if(signer&&vault?.opening&&!busy)void action(async()=>{await channel.poll();if(config.ownerApprovalEnabled&&vault.ownerConnected)await owner.tick();});},1000);
let statusPolling=false;
setInterval(()=>{
 if(!signer||!vault?.ownerConnected||!config.ownerApprovalEnabled||statusPolling||!Object.values(vault.grants??{}).some(grant=>!grant.stopped&&Date.parse(grant.terms.expiresAt)>Date.now()))return;
 statusPolling=true;
 void owner.status().catch(()=>{}).finally(()=>{statusPolling=false;});
},500);
try{const response=await fetch('/config',{cache:'no-store'});if(!response.ok)throw Error('Wallet configuration unavailable');config=await response.json();if(config.walletOrigin!==location.origin||!['pudge-testnet','isolated-devnet'].includes(config.network))throw Error('Explicit wallet network differs');$('network').textContent=config.network==='pudge-testnet'?'Pudge testnet · test funds only':'Isolated devnet · development funds';buttons();window.opener?.postMessage({type:'owner-ready'},config.productOrigin);}catch(error){status(error.message);}
if(config?.walletOrigin===location.origin&&localStorage.getItem(marker))void initializeSigner().catch(()=>{});
