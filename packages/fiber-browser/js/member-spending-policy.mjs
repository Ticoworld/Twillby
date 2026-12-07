// Independently enforced wallet policy, before any tenant send or SDK signature.
// Callers MUST persist returned state in the exclusive encrypted wallet actor
// before native dispatch. Transport quotes never establish invoice identity.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const money=value=>{if(typeof value!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(value)||BigInt(value)>9223372036854775807n)throw Error('Invalid bounded amount');return BigInt(value);};
const fields=['id','origin','memberId','providerKey','kind','rate','maxFee','cap','maxUnits','unitSeconds','expiresAt'];
const equalTerms=(a,b)=>fields.every(k=>a[k]===b[k]);
export function approveMemberGrant(terms,context,confirmed,now=Date.now()){
 if(confirmed!==true||!terms||!uuid.test(terms.id)||terms.origin!==context.productOrigin||terms.memberId!==context.memberId||!uuid.test(terms.memberId)||!['session','review','resource'].includes(terms.kind)||!/^(02|03)[0-9a-f]{64}$/.test(terms.providerKey)||terms.providerKey===context.invoiceKey||!Number.isInteger(terms.maxUnits)||terms.maxUnits<1||terms.maxUnits>240||terms.kind!=='session'&&terms.maxUnits!==1||!Number.isInteger(terms.unitSeconds)||terms.unitSeconds<5||terms.unitSeconds>300)throw Error('Exact member-confirmed service terms required');
 const rate=money(terms.rate),fee=money(terms.maxFee),cap=money(terms.cap),expires=Date.parse(terms.expiresAt);
 if(rate<=0n||cap<rate+fee||!Number.isFinite(expires)||expires<now+10000||expires>now+86400000||!['fibd','fibt'].includes(context.currency)||!/^0x[0-9a-f]{64}$/.test(context.genesis))throw Error('Service amount, cap, network or expiry rejected');
 const origin=new URL(context.productOrigin);if(origin.protocol!=='https:'||origin.origin!==context.productOrigin)throw Error('Exact HTTPS service origin required');
 return {version:1,terms:Object.fromEntries(fields.map(k=>[k,terms[k]])),genesis:context.genesis,currency:context.currency,invoiceKey:context.invoiceKey,receiptKey:context.receiptKey,stopped:false,allocatedShannons:'0',units:{}};
}
export function reserveMemberUnit(state,input,decoded,now=Date.now()){
 const t=state?.terms;if(!t||!input||!uuid.test(input.id)||!Number.isInteger(input.sequence)||typeof input.invoice!=='string'||input.invoice.length>12000||!decoded||decoded.asset!=='CKB'||decoded.currency!==state.currency||decoded.destination!==t.providerKey||decoded.amountShannons!==t.rate||decoded.description!==`Twillby ${t.kind} ${input.id}`||!/^0x[0-9a-f]{64}$/.test(decoded.paymentHash)||!Number.isSafeInteger(decoded.expiresAtMs)||decoded.expiresAtMs<now+5000)throw Error('Invoice violates the locally approved service');
 const previous=state.units[input.id];
 if(previous){if(previous.invoice!==input.invoice||previous.sequence!==input.sequence||previous.paymentHash!==decoded.paymentHash)throw Error('Local unit identity reused');return {state,unit:previous,dispatch:false};}
 if(state.stopped||Date.parse(t.expiresAt)<=now||input.sequence!==Object.keys(state.units).length+1||input.sequence>t.maxUnits||Object.values(state.units).some(u=>u.paymentHash===decoded.paymentHash))throw Error('Service stopped, expired, replayed or out of sequence');
 const allocation=money(state.allocatedShannons)+money(t.rate)+money(t.maxFee);if(allocation>money(t.cap))throw Error('Fee-inclusive local spending cap exceeded');
 const unit={id:input.id,sequence:input.sequence,invoice:input.invoice,paymentHash:decoded.paymentHash,amountShannons:t.rate,maxFeeShannons:t.maxFee,allocatedShannons:(money(t.rate)+money(t.maxFee)).toString(),expiresAtMs:Math.min(decoded.expiresAtMs,Date.parse(t.expiresAt)),state:'reserved-before-dispatch'};
 return {state:{...state,allocatedShannons:allocation.toString(),units:{...state.units,[unit.id]:unit}},unit,dispatch:true};
}
export function stopMemberGrant(state){return {...state,stopped:true};}
export function approvedNoSendOwnerMessage(state,data,context){
 const at=Date.parse(data?.observedAt);if(!Number.isFinite(at)||at>Date.now()+2000||Date.now()-at>15000)throw Error('Not-sent receipt observation is stale');
 if(!state||!data||data.authorizationId!==state.terms.id||data.ownerKey!==state.invoiceKey||data.genesis!==state.genesis||context.receiptKey!==state.receiptKey||data.state!=='failed'||data.evidence?.notDispatched!==true||data.evidence?.ownerStopped!==true||!uuid.test(data.unitId)||!/^0x[0-9a-f]{64}$/.test(data.paymentHash)||data.fee!==undefined&&data.fee!=='0'||state.units[data.unitId]||Object.values(state.units).some(u=>u.paymentHash===data.paymentHash)||context.locallyUnattempted!==true||context.paymentAbsent!==true||context.pendingTlcs!==0)throw Error('Not-sent receipt lacks stopped authorization and independent non-dispatch proof');
 return true;
}
export function approvedOwnerMessage(state,kind,data,context,now=Date.now()){
 if(!state||!data||data.ownerKey!==state.invoiceKey||data.genesis!==state.genesis||context.receiptKey!==state.receiptKey)throw Error('Owner message account substitution');
 if(kind==='grant'){
  if(state.stopped||Date.parse(state.terms.expiresAt)<=now||data.receiptKey!==state.receiptKey||!equalTerms(data,state.terms))throw Error('Grant differs from independently approved terms');return true;
 }
 if(data.authorizationId!==state.terms.id)throw Error('Owner message grant substitution');
 if(kind==='status'){
  const until=Date.parse(data.leaseUntil);if(state.stopped||data.state!=='active'||Date.parse(state.terms.expiresAt)<=now||!Number.isFinite(until)||until<=now||until>Math.min(now+7000,Date.parse(state.terms.expiresAt)))throw Error('Local Stop or consent lease rejected');return true;
 }
 // A broker's assertion is insufficient to sign a financial receipt. The wallet
 // must independently observe and reconcile the SAME payment and SDK state first.
 const unit=state.units[data.unitId],observed=context.observed;
 if(kind!=='receipt'||!unit||!observed||observed.paymentHash!==unit.paymentHash||observed.pendingTlcs!==0||!['settled','failed'].includes(observed.state)||data.state!==observed.state||data.paymentHash!==unit.paymentHash||data.sequence!==unit.sequence||data.destination!==state.terms.providerKey||data.amount!==unit.amountShannons||data.maxFee!==unit.maxFeeShannons||data.fee!==observed.feeShannons||money(data.fee)>money(unit.maxFeeShannons))throw Error('Receipt lacks matching independent settlement evidence');
 return true;
}

export function unresolvedChannelTlcs(tlcs){
 if(!Array.isArray(tlcs))throw Error('Channel transfer state unavailable');
 return tlcs.filter(tlc=>{
  const status=tlc?.status;
  if(!status||typeof status!=='object'||Array.isArray(status))return true;
  const entries=Object.entries(status);
  return !(entries.length===1&&['Inbound','Outbound'].includes(entries[0][0])&&entries[0][1]==='RemoveAckConfirmed');
 });
}