/** Pinned RC2 list_channels.pending_tlcs serializes all retained TLC records.
 * RemoveAckConfirmed is excluded from BOTH commitment directions (fiber-types
 * channel.rs commitment_signed_tlcs_v2). Every unknown/intermediate state stays
 * unresolved. Terminal payment/receiver status is still required separately.
 */
export function isUnresolvedFiberTlc(tlc:{status?:unknown}):boolean{
 const state=tlc.status;
 if(!state||typeof state!=='object'||Array.isArray(state))return true;
 const entries=Object.entries(state);
 return !(entries.length===1&&['Inbound','Outbound'].includes(entries[0][0])&&entries[0][1]==='RemoveAckConfirmed');
}
