import type {Offer} from '../consumer-data.js';

/** How one approved service is charged and what releases the payment, in words. Sponsor and expert views use the same sentences. Amounts come from the offer itself. */
export type Money = (units: string) => string;
export const durationText = (seconds: number) => seconds === 60 ? '1 minute' : seconds >= 120 && seconds % 60 === 0 ? seconds / 60 + ' minutes' : seconds + ' seconds';

export function maxSessionIntervals(maximum: number, available: bigint, price: bigint) {
  return Math.max(0, Math.min(maximum, price > 0n ? Number(available / price) : maximum));
}

export const sessionRate = (seconds: number) => seconds === 30 ? 'per half-minute' : seconds === 60 ? 'per minute' : 'per ' + durationText(seconds);

export const releaseRule = (o: Pick<Offer, 'kind' | 'outcome_authority'>) =>
  o.kind === 'session' ? 'Paid for time when both people are connected.'
    : o.kind === 'resource' ? 'Paid when the content is delivered.'
      : o.outcome_authority === 'product_verifier' ? 'Held, and paid only if the sponsor’s product verifies the result in time.'
        : o.outcome_authority === 'organizer' ? 'Held, and paid only if the sponsor accepts the work.'
          : 'Held, and paid only if the customer accepts the work.';

export function priceTerms(o: Offer, money: Money) {
  const rate = o.rateUnits ?? o.rate_shannons;
  if (o.kind === 'session') return money(rate) + ' ' + sessionRate(o.unit_seconds) + ', up to ' + money(String(BigInt(rate) * BigInt(o.max_units))) + ' (' + durationText(o.unit_seconds * o.max_units) + ').';
  if (o.kind === 'review') return money(rate) + ' fixed, ' + durationText(o.review_seconds) + (o.outcome_authority === 'product_verifier' ? ' to deliver and verify.' : ' to deliver and decide.');
  return money(rate) + ' once.';
}
