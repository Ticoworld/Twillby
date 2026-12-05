/** All amounts cross this boundary as decimal integer shannon strings. */
export interface TreasuryAdapter {
  capacity(): Promise<{available: string; reserved: string; observedAt: string}>;
  decodeInvoice(invoice: string): Promise<{paymentHash: string; destination: string; asset: string; amount: string; expiresAt: string}>;
  payAuthorized(input: {invoice: string; paymentHash: string; reference: string}): Promise<PaymentResult>;
  reconcile(reference: string, paymentHash: string): Promise<PaymentResult>;
}
export type PaymentResult = {state: 'pending' | 'ambiguous' | 'settled' | 'failed'; fee?: string; evidence?: unknown};
/** Refuse settlement unless an explicitly configured live adapter exists. */
export class UnavailableTreasury implements TreasuryAdapter {
  async capacity(): Promise<never> { throw new Error('Treasury capacity is not verified'); }
  async decodeInvoice(): Promise<never> { throw new Error('Live treasury adapter is not configured'); }
  async payAuthorized(): Promise<never> { throw new Error('Live treasury adapter is not configured'); }
  async reconcile(): Promise<never> { throw new Error('Live treasury adapter is not configured'); }
}
