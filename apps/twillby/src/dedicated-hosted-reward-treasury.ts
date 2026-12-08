import type { AuthorizedPayment, TreasuryAdapter } from './treasury.js';
import { HostedRewardTreasury } from './hosted-reward-treasury.js';
import { verifiedSponsorRoutes } from './verified-sponsor-routes.js';

type Rpc = (method: string, params: unknown[]) => Promise<any>;

/** The payer is an independent admitted physical treasury with one channel.
 * Administration stays outside this process and must keep the payer dedicated.
 */
export class DedicatedHostedRewardTreasury implements TreasuryAdapter {
 private readonly hosted: HostedRewardTreasury;

 constructor(
  private readonly base: TreasuryAdapter,
  private readonly rpc: Rpc,
  private readonly channelId: string,
  private readonly lsp: string,
  private readonly genesis: string,
  private readonly payerKey: string,
  private readonly reserved: () => Promise<string>,
 ) {
  if (!/^0x[0-9a-f]{64}$/.test(channelId)) throw Error('Invalid dedicated reward channel');
  this.hosted = new HostedRewardTreasury(base, rpc, lsp);
 }

 async capacity() {
  const node = await this.rpc('node_info', []);
  if (node?.chain_hash !== this.genesis || node.pubkey?.replace(/^0x/, '').toLowerCase() !== this.payerKey)
   throw Error('Wrong dedicated reward payer');
  const active = await this.rpc('list_channels', [{ only_pending: false }]);
  const opening = await this.rpc('list_channels', [{ only_pending: true }]);
  const clean = verifiedSponsorRoutes(active.channels, this.lsp);
  if (!Array.isArray(opening.channels)) throw Error('Opening observation unavailable');
  const isolated = active.channels.length === 1 && clean[0]?.channel_id === this.channelId &&
   opening.channels.length === 0;
  return { available: isolated ? BigInt(clean[0].local_balance).toString() : '0',
   reserved: await this.reserved(), observedAt: new Date().toISOString() };
 }

 decodeInvoice(invoice: string) { return this.base.decodeInvoice(invoice); }

 reconcile(reference: string, hash: string) { return this.base.reconcile(reference, hash); }

 async payAuthorized(input: AuthorizedPayment) {
  try {
   if (BigInt((await this.capacity()).available) >= BigInt(input.amount) + BigInt(input.maxFee))
    return this.hosted.payAuthorized(input);
  } catch {
   // Observation failed before dispatch. Native send is never tried as a fallback.
  }
  return { state: 'failed' as const, evidence: { notDispatched: true, routeUnavailable: true } };
 }
}
