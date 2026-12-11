/** All amounts cross this boundary as decimal integer base-unit strings. */
export type InvoiceDetails={paymentHash:string; destination:string; asset:string; amount:string; expiresAt:string; description?:string; createdAt?:string;finalTlcExpiryDeltaMs?:string};
export type AuthorizedPayment={invoice:string; paymentHash:string; reference:string; destination:string; asset:string; amount:string; maxFee:string; expiresAt:string};
export interface TreasuryAdapter {
  capacity(destination?:string): Promise<{available:string; reserved:string; observedAt:string}>;
  decodeInvoice(invoice:string): Promise<InvoiceDetails>;
  payAuthorized(input:AuthorizedPayment): Promise<PaymentResult>;
  reconcile(reference:string,paymentHash:string): Promise<PaymentResult>;
}
export type PaymentResult = {state:'pending'|'ambiguous'|'settled'|'failed'; fee?:string; evidence?:unknown};
export class UnavailableTreasury implements TreasuryAdapter {
  async capacity():Promise<never>{throw new Error('Treasury capacity is not verified');}
  async decodeInvoice():Promise<never>{throw new Error('Live treasury adapter is not configured');}
  async payAuthorized():Promise<never>{throw new Error('Live treasury adapter is not configured');}
  async reconcile():Promise<never>{throw new Error('Live treasury adapter is not configured');}
}
