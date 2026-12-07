import type {TreasuryAdapter,PaymentResult} from './treasury.js';
import {verifyOwnerMessage,type SignedOwnerMessage,type OwnerTerms} from './owner-wallet-protocol.js';

export class OwnerWalletClient{
 constructor(private endpoint:string,private receiptKey:string,private origin:string,private ownerKey:string,private genesis:string){
  const url=new URL(endpoint);if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.pathname!=='/'||url.username||url.password)throw Error('Approved private owner endpoint required');
 }
 private async request(path:string,token:string,body:unknown){
  const response=await fetch(this.endpoint.replace(/\/$/,'')+path,{method:'POST',headers:{origin:this.origin,'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:'error'});
  if(!response.ok)throw Error('Owner authority unavailable');return await response.json();
 }
 verifyGrant(message:SignedOwnerMessage,terms:Partial<OwnerTerms>&Pick<OwnerTerms,'id'|'origin'>){
  const grant=verifyOwnerMessage<OwnerTerms&{ownerKey:string;genesis:string;receiptKey:string}>(this.receiptKey,message,'grant');
  if(grant.ownerKey!==this.ownerKey||grant.genesis!==this.genesis||grant.receiptKey!==this.receiptKey||Object.entries(terms).some(([key,value])=>(grant as any)[key]!==value))throw Error('Owner grant does not match this service');return grant;
 }
 verifyConsent(message:SignedOwnerMessage,id:string){const status=verifyOwnerMessage<any>(this.receiptKey,message,'status'),until=Date.parse(status.leaseUntil);if(status.authorizationId!==id||status.ownerKey!==this.ownerKey||status.genesis!==this.genesis||status.state!=='active'||!Number.isFinite(until)||until<=Date.now()||until>Date.now()+7000)throw Error('Fresh owner consent required');return true;}
 private result(message:SignedOwnerMessage,authorizationId:string,unit:any):PaymentResult{
  const receipt=verifyOwnerMessage<any>(this.receiptKey,message,'receipt');
  if(receipt.authorizationId!==authorizationId||receipt.unitId!==unit.id||receipt.ownerKey!==this.ownerKey||receipt.genesis!==this.genesis||!Number.isFinite(Date.parse(receipt.observedAt))||Date.now()-Date.parse(receipt.observedAt)>15000||Date.parse(receipt.observedAt)>Date.now()+2000)throw Error('Owner receipt binding rejected');
  if(receipt.state==='absent')return {state:'ambiguous',evidence:{paymentHash:unit.payment_hash}};
  if(receipt.paymentHash!==unit.payment_hash)throw Error('Owner payment hash mismatch');
  if(receipt.evidence?.notDispatched!==true&&(receipt.amount!==unit.amount_shannons||receipt.destination!==unit.destination||receipt.sequence!==unit.sequence||receipt.maxFee!==unit.max_fee_shannons))throw Error('Owner payment terms mismatch');
  if(!['settled','failed','dispatching','ambiguous'].includes(receipt.state))throw Error('Invalid owner payment state');
  if(receipt.state==='settled'&&(!/^(0|[1-9]\d*)$/.test(receipt.fee)||BigInt(receipt.fee)>BigInt(unit.max_fee_shannons)))throw Error('Owner fee exceeds cap');
  return {state:['settled','failed'].includes(receipt.state)?receipt.state:'ambiguous',fee:receipt.fee??undefined,evidence:{...receipt.evidence,paymentHash:receipt.paymentHash,ownerReceipt:message}};
 }
 adapter(authorizationId:string,dispatchToken:string,observationToken:string,unit:any,decoder:Pick<TreasuryAdapter,'decodeInvoice'>):TreasuryAdapter{
  return {decodeInvoice:invoice=>decoder.decodeInvoice(invoice),capacity:async()=>{throw Error('Owner native capacity is managed by its admitted authority');},
   payAuthorized:async input=>{if(input.reference!==unit.id||input.paymentHash!==unit.payment_hash||input.destination!==unit.destination||input.amount!==unit.amount_shannons||input.maxFee!==unit.max_fee_shannons||input.invoice!==unit.invoice)throw Error('Personal dispatch differs from bound unit');try{return this.result(await this.request('/payment',dispatchToken,{authorizationId,id:unit.id,sequence:unit.sequence,invoice:unit.invoice}),authorizationId,unit);}catch{return {state:'ambiguous',evidence:{paymentHash:unit.payment_hash}};}},
   reconcile:async()=>{try{return this.result(await this.request('/receipt',observationToken,{authorizationId,unitId:unit.id,paymentHash:unit.payment_hash}),authorizationId,unit);}catch{return {state:'ambiguous',evidence:{paymentHash:unit.payment_hash}};}}};
 }
 async stop(id:string,token:string){await this.request('/stop',token,{authorizationId:id});}
}
