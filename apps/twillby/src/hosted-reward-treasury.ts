import type {TreasuryAdapter,AuthorizedPayment,PaymentResult} from './treasury.js';
type Rpc=(method:string,params:unknown[])=>Promise<any>;
/** Existing reward engine, canonical physical admission and exact dispatch claim
 * remain authoritative. The pinned native invoice/trampoline router reaches a
 * registered private tenant; its channel is not a public graph destination.
 * The enrolled LSP is selected by private configuration, never request input. */
export class HostedRewardTreasury implements TreasuryAdapter{
 constructor(private base:TreasuryAdapter,private rpc:Rpc,private lsp:string){if(!/^(02|03)[0-9a-f]{64}$/.test(lsp))throw Error('Enrolled Hosted LSP required');}
 capacity(){return this.base.capacity();}
 decodeInvoice(invoice:string){return this.base.decodeInvoice(invoice);}
 reconcile(reference:string,hash:string){return this.base.reconcile(reference,hash);}
 async payAuthorized(input:AuthorizedPayment):Promise<PaymentResult>{
  try{const invoice=await this.decodeInvoice(input.invoice);
   if(!input.reference||invoice.paymentHash!==input.paymentHash||invoice.destination!==input.destination||invoice.amount!==input.amount||invoice.asset!=='CKB'||input.asset!=='CKB'||!/^\d{1,19}$/.test(input.maxFee)||BigInt(input.maxFee)>9223372036854775807n||!Number.isFinite(Date.parse(input.expiresAt))||Date.parse(input.expiresAt)<Date.now()||Date.parse(invoice.expiresAt)>Date.parse(input.expiresAt)||invoice.finalTlcExpiryDeltaMs&&BigInt(invoice.finalTlcExpiryDeltaMs)>259200000n)throw Error('Hosted reward differs from exact authorization');
  }catch{return {state:'failed',evidence:{notDispatched:true}};}
  try{const response=await this.rpc('send_payment',[{invoice:input.invoice,max_fee_amount:'0x'+BigInt(input.maxFee).toString(16),trampoline_hops:[this.lsp],tlc_expiry_limit:'0xf731400',timeout:'0x258',keysend:false,allow_self_payment:false}]);
   if(response?.payment_hash!==input.paymentHash)return {state:'ambiguous',evidence:{paymentHash:input.paymentHash}};
   return {state:'pending',evidence:{paymentHash:input.paymentHash,enrolledLsp:this.lsp}};
  }catch{return {state:'ambiguous',evidence:{paymentHash:input.paymentHash}};}
 }
}
