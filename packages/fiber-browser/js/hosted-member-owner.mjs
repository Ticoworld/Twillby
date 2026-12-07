import {approveMemberGrant,reserveMemberUnit,approvedOwnerMessage,approvedNoSendOwnerMessage,stopMemberGrant,unresolvedChannelTlcs} from './member-spending-policy.mjs';
const text=new TextDecoder(),decode=value=>JSON.parse(text.decode(Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))));
// This policy and all execution state live in the independently unlocked wallet.
// The product receives only exact-grant capabilities and member-signed receipts.
export function hostedMemberOwner(options){
 const vault=()=>options.vault(),config=()=>options.config(),context=()=>({productOrigin:config().productOrigin,memberId:vault().memberId,invoiceKey:vault().invoiceKey,receiptKey:vault().receiptPublic,genesis:config().genesis,currency:config().currency.toLowerCase()});
 async function messages(filter){
  const requests=await options.owner('messages',{});
  if(!vault())return;
  for(const request of requests){
   if(!vault()||filter&&!filter(request.kind))continue;
   const message=decode(request.payload);if(message.domain!=='twillby-owner-authority-v1'||message.kind!==request.kind)throw Error('Owner receipt domain differs');
   const id=message.kind==='grant'?message.data?.id:message.data?.authorizationId,state=vault().grants?.[id];if(!state)continue;
   let observed;
   if(message.kind==='receipt'){
    if(message.data?.state==='failed'&&message.data.evidence?.notDispatched===true&&message.data.evidence?.ownerStopped===true){
     const hash=message.data.paymentHash;if(vault().payments?.[hash])continue;const absence=await options.paymentAbsent(hash),channels=(await options.rpc('list_channels',[{include_closed:true}])).channels,channel=channels.find(c=>c.channel_id===vault().opening?.channel_id);if(!channel)continue;
     try{approvedNoSendOwnerMessage(state,message.data,{...context(),locallyUnattempted:true,paymentAbsent:absence,pendingTlcs:unresolvedChannelTlcs(channel.pending_tlcs).length});}catch{continue;}
     vault().grants[id]=stopMemberGrant(state);vault().noSendHashes??={};vault().noSendHashes[hash]={authorizationId:id,unitId:message.data.unitId,verifiedAt:new Date().toISOString()};await options.save();options.onChange();await options.owner('signature',{id:request.id,signature:await options.signPayload(request.payload)});continue;
    }
    const unit=state.units[message.data.unitId],payment=unit&&vault().payments?.[unit.paymentHash];if(!payment||!['Success','Failed'].includes(payment.state))continue;
    const channels=(await options.rpc('list_channels',[{include_closed:true}])).channels,channel=channels.find(c=>c.channel_id===payment.channelId);if(!channel||unresolvedChannelTlcs(channel.pending_tlcs).length)continue;
    observed={paymentHash:unit.paymentHash,state:payment.state==='Success'?'settled':'failed',feeShannons:payment.feeShannons,pendingTlcs:0};
   }
   try{approvedOwnerMessage(state,message.kind,message.data,{...context(),observed});}catch{continue;}
   await options.owner('signature',{id:request.id,signature:await options.signPayload(request.payload)});
  }
 }
 async function approve(terms){
  const approved=approveMemberGrant(terms,context(),true),old=vault().grants?.[terms.id];if(old&&(old.stopped||JSON.stringify(old.terms)!==JSON.stringify(approved.terms)))throw Error('Retain the original approved grant; stopped grants cannot restart');
  const native=(await options.rpc('list_channels',[{include_closed:true}])).channels.find(c=>c.channel_id===vault().opening?.channel_id);
  if(!native||native.state?.state_name!=='ChannelReady'||unresolvedChannelTlcs(native.pending_tlcs).length||BigInt(native.local_balance)<BigInt(terms.cap))throw Error('Actually received funds do not cover this fee-inclusive cap');
  vault().grants??={};vault().grants[terms.id]??=approved;await options.save();options.onChange();
  // The HTTP authorize operation waits for a signature request. Process that
  // request here without letting it deadlock the wallet's exclusive action queue.
  let finished=false;const result=options.owner('authorize',{terms,confirm:true});result.finally(()=>{finished=true;}).catch(()=>{});
  while(!finished){await messages();await new Promise(r=>setTimeout(r,100));}return result;
 }
 async function tick(){
  for(const command of await options.owner('commands',{})){
   const state=vault().grants?.[command.authorization_id];if(!state||state.stopped||Date.parse(state.terms.expiresAt)<=Date.now()||command.authorization_state!=='active')continue;
   const decoded=options.decodeInvoice(command.invoice);if(decoded.paymentHash!==command.payment_hash||decoded.destination!==command.provider_key||decoded.amountShannons!==command.amount_shannons||command.max_fee_shannons!==state.terms.maxFee)throw Error('Wallet command differs from the approved service');
   const reserved=reserveMemberUnit(state,{id:command.id,sequence:command.sequence,invoice:command.invoice},decoded);vault().grants[command.authorization_id]=reserved.state;await options.save();
   // pay() persists its own dispatch attempt before native send and reconciles
   // duplicate hashes. A reload never makes that native claim reusable.
   await options.channel.pay({invoice:command.invoice,destination:command.provider_key,amountShannons:command.amount_shannons,description:decoded.description,maxFeeShannons:command.max_fee_shannons,assertActive:()=>{if(vault().grants[command.authorization_id].stopped||Date.parse(state.terms.expiresAt)<=Date.now())throw Error('Local service Stop blocks new dispatch');}});
  }
  await messages(kind=>kind!=='status'||!options.separateStatus);options.onChange();
 }
 function block(id){const state=vault().grants?.[id];if(!state)throw Error('Approved local service unavailable');vault().grants[id]=stopMemberGrant(state);options.onChange();}
 async function stop(id){block(id);await options.save();return options.owner('stop',{authorizationId:id});}
 return {approve,tick,stop,block,status:()=>messages(kind=>kind==='status')};
}
