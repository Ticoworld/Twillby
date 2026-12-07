// RC2 PaymentAuthorization.amount is EXACT, never a fee ceiling. Obtain a quote
// without signing, enforce the user's invoice/fee bounds, then let the SDK verify
// that the actual commitment contains this exact hash, algorithm and amount.
export function exactOutgoingAuthorization(approved,payment,now=Date.now()) {
 const number=value=>{if(typeof value!=='string'||!(/^(0|[1-9][0-9]*)$/.test(value)||/^0x[0-9a-f]+$/.test(value)))throw Error('Invalid quoted amount');return BigInt(value);};
 if(!approved||!payment||payment.payment_hash!==approved.payment_hash||!['Created','Inflight'].includes(payment.status)||!['ckb_hash','sha256'].includes(approved.hash_algorithm))throw Error('Payment quote does not match approved invoice');
 const invoice=number(approved.invoice_amount_shannons),maximumFee=number(approved.fee_budget_shannons),fee=number(payment.fee),total=invoice+fee;
 if(invoice<=0n||fee>maximumFee||total>BigInt(Number.MAX_SAFE_INTEGER)||!Number.isSafeInteger(approved.expires_at_ms)||approved.expires_at_ms<=now||!Number.isSafeInteger(approved.max_tlc_expiry_ms)||approved.max_tlc_expiry_ms<now+60000||approved.max_tlc_expiry_ms>now+604800000)throw Error('Quote exceeds approved fee, amount or expiry');
 return {payment_hash:approved.payment_hash,hash_algorithm:approved.hash_algorithm,inbound:false,amount:Number(total),expires_at_ms:approved.expires_at_ms,min_tlc_expiry_delta_ms:60000,max_tlc_expiry_ms:approved.max_tlc_expiry_ms};
}
