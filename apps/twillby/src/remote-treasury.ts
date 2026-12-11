import type {TreasuryAdapter,AuthorizedPayment,InvoiceDetails,PaymentResult} from './treasury.js';

/** Product runtime holds scoped gateway credentials, never an admin Fiber RPC.
 * No automatic retry of payment requests: a lost reply is reconciled by hash.
 */
export class RemoteTreasury implements TreasuryAdapter {
 constructor(private url:string,private observerToken:string,private payerToken:string,private kind:'sponsored_order'|'reward'){
  const endpoint=new URL(url);
  if(endpoint.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(endpoint.hostname)||endpoint.pathname!=='/'||!observerToken||!payerToken)throw Error('Invalid local treasury gateway');
 }
 private async request<T>(path:string,body:unknown,pay=false):Promise<T>{
  const response=await fetch(this.url.replace(/\/$/,'')+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+(pay?this.payerToken:this.observerToken)},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('Treasury gateway unavailable');
  return await response.json() as T;
 }
 capacity(destination?:string){
  return this.request<{available:string;reserved:string;observedAt:string;physicalId:string;
   identity:{genesis:string;publicKey:string;asset:string}}>('/capacity',{kind:this.kind,destination});
 }
 decodeInvoice(invoice:string){return this.request<InvoiceDetails>('/invoice',{invoice});}
 async payAuthorized(input:AuthorizedPayment):Promise<PaymentResult>{
  try{return await this.request<PaymentResult>('/payment',input,true);}catch{return {state:'ambiguous',evidence:{paymentHash:input.paymentHash}};}
 }
 async reconcile(reference:string,paymentHash:string):Promise<PaymentResult>{
  try{
   const result=await this.request<PaymentResult>('/payment-status',{reference,paymentHash});
   if((result.evidence as {unclaimedDispatch?:boolean}|undefined)?.unclaimedDispatch)return await this.request<PaymentResult>('/recover-dispatch',{reference,paymentHash},true);
   return result;
  }catch{return {state:'ambiguous',evidence:{paymentHash}};}
 }
}
