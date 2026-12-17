/** Verified against pinned RC2 b6f722f: hold invoices marked Received ignore
 * the MPP hold timer. The requested 10 minute final delta is only a minimum:
 * RC2 adds privacy padding (4 hour units, up to its 14 day payment limit).
 * Application reviews last at most 30 minutes and explicitly cancel on timeout.
 * A review invoice outlives its window by ten minutes, so funding delay and the
 * settlement margin never shorten the time promised to the expert.
 * Never infer released capacity from invoice/application expiry; poll both peers.
 * These devnet values must not be exported as a mainnet/release-build policy.
 */
export const REVIEW_POLICY={invoiceSeconds:600,finalTlcMilliseconds:600_000,safetyMilliseconds:60_000,maxReviewSeconds:1800} as const;
/** Pinned official RC2 public Pudge rejects final deltas below 9,600,000 ms.
 * Invoice/request deadlines stay short; a long TLC never extends acceptance or
 * proves released liquidity. Independent terminal observations remain mandatory. */
export function commercialInvoicePolicy(currency:string,reviewSeconds=0){
 const invoiceSeconds=Math.max(REVIEW_POLICY.invoiceSeconds,reviewSeconds+REVIEW_POLICY.invoiceSeconds);
 if(currency==='Fibd')return {...REVIEW_POLICY,invoiceSeconds,finalTlcMilliseconds:Math.max(REVIEW_POLICY.finalTlcMilliseconds,invoiceSeconds*1000)};
 if(currency==='Fibt')return {...REVIEW_POLICY,invoiceSeconds,finalTlcMilliseconds:9_600_000};
 throw Error('Unsupported commercial invoice network');
}
export function reviewDeadline(receivedAt:number,invoiceExpiresAt:number,reviewSeconds:number){
 if(!Number.isInteger(reviewSeconds)||reviewSeconds<15||reviewSeconds>REVIEW_POLICY.maxReviewSeconds)throw Error('Unsupported review window');
 const deadline=Math.min(receivedAt+reviewSeconds*1000,invoiceExpiresAt-REVIEW_POLICY.safetyMilliseconds);
 if(deadline-receivedAt<15_000)throw Error('Insufficient safe review window');return new Date(deadline);
}
