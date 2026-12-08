// Product integration of the existing pinned SDK opening, claimability and exact
// payment flows. Private state stays in the caller's exclusive encrypted actor.
import {ckbTransactionHash,decodeSignedInvoice} from '/pkg/twillby_fiber_browser.js';
import {unresolvedChannelTlcs} from './member-spending-policy.mjs';
import {exactOutgoingAuthorization} from './payment-authorization.mjs';
const hex=n=>'0x'+BigInt(n).toString(16),time=()=>BigInt(Date.now()),bytesHex=b=>'0x'+Array.from(b,n=>n.toString(16).padStart(2,'0')).join('');
export function hostedMemberChannel(options){
 let pendingReview;
 const signer=()=>options.signer(),vault=()=>options.vault(),config=()=>options.config(),rpc=(method,params)=>options.rpc(method,params),channelId=()=>vault().opening?.channel_id;
 const channel=async()=>{if(!channelId())return;return (await rpc('list_channels',[{include_closed:true}])).channels.find(c=>c.channel_id===channelId());};
 const state=value=>options.onState(value);
 const sameLock=(a,b)=>a&&b&&['code_hash','hash_type','args'].every(key=>a[key]===b[key]);
 async function requestWithdrawal(){
  if(vault().withdrawal)throw Error('A withdrawal was already requested. Keep this wallet open to check the original transaction.');
  const current=await channel();
  if(current?.state?.state_name!=='ChannelReady'||unresolvedChannelTlcs(current.pending_tlcs).length||!vault().fundingAnchor||!vault().exitScript)throw Error('Withdrawal requires a ready channel with no pending transfers.');
  if(Object.values(vault().payments??{}).some(payment=>!['Success','Failed'].includes(payment.state)))throw Error('Wait for the original payments to finish before withdrawing.');
  if(Object.values(vault().grants??{}).some(grant=>!grant.stopped&&Date.parse(grant.terms.expiresAt)>Date.now()))throw Error('Stop active service approvals before withdrawing.');
  vault().withdrawal={requestedAt:new Date().toISOString(),channelId:channelId()};await options.save();
  try{await rpc('shutdown_channel',[{channel_id:channelId(),close_script:vault().exitScript,fee_rate:'0x3e8',force:false}]);}
  catch{state({withdrawalState:'Withdrawal response unclear. The wallet will check the original channel without requesting it again.'});return;}
  state({withdrawalState:'Withdrawal requested. Review the destination and fee before signing.'});
 }
 async function reviewWithdrawal(status){
  if(status?.type!=='SignatureRequired'||status.transition!=='SendClosingSigned')return;
  const signable=status.content?.content,transaction=signable?.transaction,close=vault().withdrawal;
  if(signable?.type!=='CooperativeCloseTransaction'||!transaction||close?.channelId!==channelId())throw Error('This wallet has no matching cooperative withdrawal request.');
  const raw=transaction.raw??transaction.inner??transaction,anchor=vault().fundingAnchor,previous=raw.inputs?.[0]?.previous_output;
  if(raw.inputs?.length!==1||previous?.tx_hash!==anchor.tx_hash||BigInt(previous.index)!==BigInt(anchor.index)||raw.outputs?.length!==2||raw.outputs_data?.length!==2||raw.outputs_data.some(data=>data!=='0x')||raw.outputs.some(output=>output.type))throw Error('Withdrawal does not match the verified channel funding cell.');
  const funding=await options.chain('get_live_cell',[anchor,true]);
  if(funding.status!=='live'||!funding.cell?.output||funding.cell.output.type)throw Error('The original CKB funding cell could not be verified.');
  const indexes=raw.outputs.flatMap((output,index)=>sameLock(output.lock,vault().exitScript)?[index]:[]);
  const fee=BigInt(funding.cell.output.capacity)-raw.outputs.reduce((sum,output)=>sum+BigInt(output.capacity),0n);
  if(indexes.length!==1||fee<0n||fee>1000000n)throw Error('Withdrawal destination or fee differs from the approved limits.');
  const transactionHash=ckbTransactionHash(JSON.stringify({...raw,witnesses:transaction.witnesses??raw.witnesses??[]}));
  const index=indexes[0],approval={transactionHash,index,amountShannons:BigInt(raw.outputs[index].capacity).toString(),feeShannons:fee.toString(),destination:vault().exitScript};
  if(close.approval&&close.approval.transactionHash!==transactionHash)throw Error('Withdrawal transaction changed after review.');
  await signer().authorizeClose(channelId(),fee.toString(),fee.toString(),'0');
  close.approval=approval;await options.save();return approval;
 }
 async function observeWithdrawal(){
  const close=vault().withdrawal,approval=close?.approval;
  if(!approval||close.confirmedAt)return;
  const result=await options.chain('get_transaction',[approval.transactionHash,'0x2']);
  if(result?.tx_status?.status!=='committed')return;
  const tx=result.transaction,output=tx?.outputs?.[approval.index],anchor=vault().fundingAnchor,previous=tx?.inputs?.[0]?.previous_output;
  if(!output||!sameLock(output.lock,vault().exitScript)||BigInt(output.capacity)!==BigInt(approval.amountShannons)||previous?.tx_hash!==anchor.tx_hash||BigInt(previous.index)!==BigInt(anchor.index))throw Error('Committed withdrawal does not match the verified transaction.');
  const live=await options.chain('get_live_cell',[{tx_hash:approval.transactionHash,index:hex(approval.index)},true]);
  if(live.status!=='live'||!sameLock(live.cell?.output?.lock,vault().exitScript)||BigInt(live.cell.output.capacity)!==BigInt(approval.amountShannons))throw Error('The wallet could not verify the member withdrawal output.');
  close.confirmedAt=new Date().toISOString();await options.save();
  state({withdrawalState:`Withdrawal confirmed: ${approval.amountShannons} shannons · fee ${approval.feeShannons} shannons · ${approval.transactionHash}`});
 }
 async function open(mode='sponsored'){
  if(!config().provisioningEnabled)throw Error('Account activation is unavailable.');
  if(vault().opening)return vault().opening;
  const approval=await options.provision('status',{});
  const current=vault();
  const saved=current.openingIntent;
  if(saved&&approval.opening_request&&saved.mode!==approval.funding_mode)throw Error('The saved opening mode differs from the broker.');
  const fundingMode=saved?.mode??(approval.opening_request?approval.funding_mode:mode);
  let request=saved?.request??approval.opening_request;
  if(!request){
   if(approval.state!=='not-requested')throw Error('The original opening requires reconciliation.');
   const fundingLock=fundingMode==='member'?approval.memberFundingLock:config().sponsorLock;
   if(!fundingLock||fundingMode==='sponsored'&&approval.sponsorApproved===false)throw Error(fundingMode==='member'?'Your external CKB funding address needs approval before activation.':'An organizer must approve your activation subsidy. You can still use sponsored services.');
   const material=JSON.parse(await signer().allocatePendingChannel());
   request={pubkey:config().lspKey,public:false,funding_amount:'0x2540be400',funding_udt_type_script:null,shutdown_script:current.exitScript,funding_lock_script:fundingLock,funding_lock_script_cell_deps:null,commitment_delay_epoch:'0x10000000001',commitment_fee_rate:'0x3e8',funding_fee_rate:null,tlc_expiry_delta:null,tlc_min_value:null,tlc_fee_proportional_millionths:null,max_tlc_value_in_flight:null,max_tlc_number_in_flight:null,external_channel_signer:material};
  }
  current.openingIntent={mode:fundingMode,request};
  await options.save();
  const result=JSON.parse(await signer().openTenantChannel(JSON.stringify(request),JSON.stringify(config().openingNetwork)));
  if(approval.channel_id&&result.channel_id!==approval.channel_id)throw Error('The original opening channel differs.');
  current.opening=result;
  current.fundingMode=fundingMode;
  current.fundingAnchor={tx_hash:ckbTransactionHash(JSON.stringify(result.unsigned_funding_tx)),index:'0x0'};
  delete current.openingIntent;
  await options.save();
  await poll();
  return result;
 }
 async function retire(){
  const current=vault(),closure=current.withdrawal;
  if(!config().repeatOpeningEnabled||!closure?.confirmedAt||closure.channelId!==channelId())throw Error('Verify the withdrawal before replacing this channel.');
  if(Object.values(current.payments??{}).some(payment=>!['Success','Failed'].includes(payment.state))||
   Object.values(current.invoices??{}).some(invoice=>invoice.channelId===channelId()&&!['Paid','Cancelled','Expired'].includes(invoice.state)))throw Error('Resolve the original payments and invoices first.');
  await options.provision('retire',{channelId:channelId(),closingHash:closure.approval.transactionHash});
  current.withdrawalHistory??=[];
  current.withdrawalHistory.push(closure);
  for(const field of ['opening','fundingMode','fundingAnchor','fundingAttempted','openingExitRecorded','withdrawal'])delete current[field];
  await options.save();
 }
 async function openingExit(){
  if(!channelId())return false;const records=JSON.parse(await signer().openingRecoveryState(channelId()));
  const ready=await signer().hasVerifiedOpeningExit(channelId())&&records.some(r=>!r.for_remote&&r.version===1&&r.complete_signature)&&records.some(r=>r.for_remote&&r.version===1);
  if(ready&&!vault().openingExitRecorded){
   const proof=await options.signApproval({domain:'twillby-member-opening-exit-v1',tenantId:signer().tenantId,channelId:channelId(),fundingTxHash:vault().fundingAnchor.tx_hash,localExitVerified:true,localVersion:1});
   await options.provision('ready',proof);vault().openingExitRecorded=true;await options.save();
  }return Boolean(ready);
 }
 async function fund(memberSigned){
  if(!await openingExit())throw Error('Verify both initial recovery signatures before funding.');
  if(vault().fundingAttempted)throw Error('Funding was already attempted; reconcile the original transaction');
  const approved=await options.provision('status',{});
  const member=vault().fundingMode==='member';
  const signed=member?memberSigned:approved.signed_funding_tx;
  if(approved.channel_id!==channelId()||!signed||
   (member?approved.funding_mode!=='member'||approved.state!=='acknowledged':approved.state!=='funding_approved'||approved.funding_tx_hash!==vault().fundingAnchor.tx_hash)||
   ckbTransactionHash(JSON.stringify(signed))!==vault().fundingAnchor.tx_hash)throw Error('The signed transaction differs from this opening or funding is unavailable.');
  const pending=await rpc('get_channel_signing_status',[{channel_id:channelId()}]),kind=typeof pending.status==='string'?pending.status:pending.status?.type||Object.keys(pending.status||{})[0];if(kind!=='NoSignatureRequired')throw Error('Finish initial signing before funding');
  vault().fundingAttempted=true;await options.save();await rpc('submit_signed_funding_tx',[{channel_id:channelId(),signed_funding_tx:signed}]);await poll();
 }
 async function createInvoice(amount,description){
  amount=BigInt(amount);const c=await channel();if(c?.state?.state_name!=='ChannelReady'||!c.enabled||(c.pending_tlcs||[]).length||amount<1n||amount>BigInt(Number.MAX_SAFE_INTEGER)||amount>BigInt(c.remote_balance)||typeof description!=='string'||description.length>639)throw Error('Ready member channel, verified inbound capacity and bounded reward amount required');
  const bytes=crypto.getRandomValues(new Uint8Array(32)),preimage=bytesHex(bytes),hash=await signer().hashPreimageCkb(preimage);bytes.fill(0);
  const now=Date.now(),authorization={payment_hash:hash,hash_algorithm:'ckb_hash',inbound:true,amount:Number(amount),expires_at_ms:now+86400000,min_tlc_expiry_delta_ms:60000,max_tlc_expiry_ms:now+604800000};
  await signer().authorizeInvoice(channelId(),JSON.stringify(authorization),preimage);
  vault().invoices??={};vault().invoices[hash]={channelId:channelId(),preimage,amountShannons:amount.toString(),description,createdAtMs:now,settlementAttempted:false,state:'creating'};await options.save();
  const issued=await rpc('new_invoice',[{amount:hex(amount),description,currency:config().currency,payment_hash:hash,expiry:'0x15180',final_expiry_delta:'0x5265c00',hash_algorithm:'ckb_hash',allow_mpp:false,allow_trampoline_routing:true}]);
  const decoded=JSON.parse(decodeSignedInvoice(issued.invoice_address,config().currency.toLowerCase(),Date.now()));
  if(decoded.paymentHash!==hash||decoded.destination!==vault().invoiceKey||decoded.amountShannons!==amount.toString()||decoded.description!==description)throw Error('Member receiving invoice identity differs');
  Object.assign(vault().invoices[hash],{invoice:issued.invoice_address,state:'Open'});await options.save();return {invoice:issued.invoice_address,paymentHash:hash,amountShannons:amount.toString()};
 }
 async function pay(input){
  if(vault().withdrawal)throw Error('Withdrawal blocks new payments on this channel.');
  const decoded=JSON.parse(decodeSignedInvoice(input.invoice,config().currency.toLowerCase(),Date.now())),c=await channel();if(c?.state?.state_name!=='ChannelReady'||!c.enabled||decoded.destination!==input.destination||decoded.amountShannons!==input.amountShannons||decoded.description!==input.description||!/^\d{1,19}$/.test(input.maxFeeShannons))throw Error('Personal invoice differs from approved product terms');
  if(vault().noSendHashes?.[decoded.paymentHash])throw Error('A not-sent receipt finalized this hash; never replay it');
  vault().payments??={};if(vault().payments[decoded.paymentHash])return {paymentHash:decoded.paymentHash,reconciled:true};
  if(BigInt(decoded.amountShannons)+BigInt(input.maxFeeShannons)>BigInt(c.local_balance))throw Error('Actually received spending balance is insufficient');
  input.assertActive?.();
  const now=Date.now(),entry={channelId:channelId(),invoice:input.invoice,payment_hash:decoded.paymentHash,invoice_amount_shannons:decoded.amountShannons,fee_budget_shannons:input.maxFeeShannons,hash_algorithm:decoded.hashAlgorithm||'ckb_hash',expires_at_ms:Math.min(now+3000000,decoded.expiresAtMs),max_tlc_expiry_ms:now+86400000,sdkAuthorized:false,dispatchAttempted:true};
  vault().payments[decoded.paymentHash]=entry;await options.save();
  input.assertActive?.();
  try{await rpc('send_payment',[{invoice:input.invoice,max_fee_amount:hex(input.maxFeeShannons),timeout:'0x258',tlc_expiry_limit:hex(86400000),trampoline_hops:[config().lspKey]}]);}catch{state({paymentHash:decoded.paymentHash,paymentState:'ambiguous; original hash will be reconciled without resending'});}
  return {paymentHash:decoded.paymentHash};
 }
 async function outgoing(){for(const [hash,item]of Object.entries(vault().payments||{})){
  // Terminal state is persisted only after the exact hash, fee and TLC removal
  // have been checked. Keep the record for receipt signing and replay checks.
  if(['Success','Failed'].includes(item.state)&&typeof item.feeShannons==='string')continue;
  const outcome=await rpc('get_payment',[{payment_hash:hash}]);if(!item.sdkAuthorized&&['Created','Inflight'].includes(outcome.status)){item.authorization??=exactOutgoingAuthorization(item,outcome);await options.save();await signer().authorizePayment(item.channelId,JSON.stringify(item.authorization));item.sdkAuthorized=true;await options.save();}
  if(item.sdkAuthorized&&!item.fulfillmentAuthorized&&outcome.status==='Success'){
   if(outcome.payment_hash!==hash||!/^0x[0-9a-f]{64}$/.test(outcome.payment_preimage||''))throw Error('Original payment lacks matching fulfillment evidence');
   await signer().authorizeFulfillment(item.channelId,hash,outcome.payment_preimage);item.fulfillmentAuthorized=true;await options.save();
  }
  if(item.sdkAuthorized&&!item.cancellationAuthorized&&outcome.status==='Failed'){await signer().authorizeCancellation(item.channelId,hash);item.cancellationAuthorized=true;await options.save();}
  if(outcome.payment_hash!==hash||!['Success','Failed'].includes(outcome.status))continue;
  const c=await channel();
  if(!Array.isArray(c?.pending_tlcs)||unresolvedChannelTlcs(c.pending_tlcs).some(t=>t.payment_hash===hash))continue;
  // RC2 retains the route quote on failed attempts. An atomic failed payment
  // whose original TLC is removed does not pay that quoted fee.
  const fee=outcome.status==='Failed'?'0':outcome.fee;
  if(typeof fee!=='string'||!/^(?:0x[0-9a-f]+|[0-9]+)$/.test(fee)||BigInt(fee)>BigInt(item.fee_budget_shannons))continue;
  if(item.state===outcome.status&&item.feeShannons===BigInt(fee).toString())continue;
  item.state=outcome.status;item.feeShannons=BigInt(fee).toString();await options.save();state({paymentHash:hash,paymentState:item.state,feeShannons:item.feeShannons});
 }}
 async function reviewCancellation(status){
  if(status?.type!=='SignatureRequired'||status.transition!=='CompleteReceivedCommitment')return;
  const current=await channel();
  return current?.pending_tlcs?.find(tlc=>{
   const hash=tlc.payment_hash,payment=vault().payments?.[hash];
   return tlc.status?.Outbound==='RemoteRemoved'&&payment?.sdkAuthorized&&!payment.cancellationAuthorized&&!payment.fulfillmentAuthorized&&Object.values(vault().grants??{}).some(grant=>grant.terms.kind==='review'&&Object.values(grant.units).some(unit=>unit.paymentHash===hash));
  })?.payment_hash;
 }
 async function approveCancellation(hash){
  const response=await rpc('get_channel_signing_status',[{channel_id:channelId()}]);
  if(hash!==await reviewCancellation(response.status))throw Error('The review return request is no longer current.');
  await signer().authorizeCancellation(channelId(),hash);
  vault().payments[hash].cancellationAuthorized=true;await options.save();await poll();
 }
 async function incoming(){for(const [hash,item]of Object.entries(vault().invoices||{})){
  if(['Paid','Cancelled','Expired'].includes(item.state))continue;
  const result=await rpc('get_invoice',[{payment_hash:hash}]),c=await channel();
  if(result.status==='Received'&&!item.settlementAttempted&&c?.pending_tlcs?.some(t=>t.payment_hash===hash)){
   let protection;try{protection=JSON.parse(await signer().authorizePreimageRelease(item.channelId,hash,item.preimage,time()));}catch{state({paymentHash:hash,receivingState:'Waiting for independent claimability verification'});continue;}
   item.claimability={verifiedAt:new Date().toISOString(),commitment:protection};item.settlementAttempted=true;await options.save();
   try{await rpc('settle_invoice',[{payment_hash:hash,payment_preimage:item.preimage}]);}catch{state({paymentHash:hash,receivingState:'Settlement acknowledgement ambiguous; reconcile the original invoice'});}
  }
  if(result.status==='Paid'&&!c?.pending_tlcs?.some(t=>t.payment_hash===hash)){item.state='Paid';delete item.preimage;await options.save();state({paymentHash:hash,receivingState:'Paid',amountShannons:item.amountShannons,claimability:item.claimability});}
  else if(['Cancelled','Expired'].includes(result.status)&&!c?.pending_tlcs?.some(t=>t.payment_hash===hash)){item.state=result.status;delete item.preimage;await options.save();state({paymentHash:hash,receivingState:item.state});}
 }}
 async function poll(){if(!channelId())return;await outgoing();
  await observeWithdrawal();
  if(!pendingReview&&!vault().withdrawal?.confirmedAt){const response=await rpc('get_channel_signing_status',[{channel_id:channelId()}]);const withdrawal=await reviewWithdrawal(response.status);let review;try{review=JSON.parse(await signer().processChannelSigningStatus(channelId(),JSON.stringify(response.status),time()));}catch(error){const hash=String(error).includes('TLC removed without a locally authorized resolution')?await reviewCancellation(response.status):undefined;if(!hash)throw error;options.onCancellation(hash);return;}options.onCancellation(undefined);if(review.result==='confirmation_required'){pendingReview=review;options.onReview({...review,withdrawal});}}
  await incoming();const c=await channel();const exitReady=await openingExit();state({channelId:channelId(),channelState:c?.state?.state_name,localShannons:c?BigInt(c.local_balance).toString():undefined,inboundShannons:c?BigInt(c.remote_balance).toString():undefined,pendingTlcs:c?unresolvedChannelTlcs(c.pending_tlcs).length:undefined,openingExitVerified:exitReady});
 }
 async function approve(){if(!pendingReview)throw Error('No SDK-verified signature is pending');const review=pendingReview;const submission=JSON.parse(await signer().confirmSigningRequest(review.request_id,time()));if(submission.method!=='submit_channel_signature')throw Error('Unexpected SDK submission method');pendingReview=undefined;options.onReview(undefined);await rpc(submission.method,[submission.params]);await poll();}
 return {open,retire,fund,poll,approve,approveCancellation,createInvoice,pay,requestWithdrawal,hasReview:()=>Boolean(pendingReview)};
}
