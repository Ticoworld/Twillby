import {test} from 'node:test';import assert from 'node:assert/strict';import {commercialInvoicePolicy,reviewDeadline} from './review-policy.js';
test('public RC2 invoice minimum does not extend the human review window',()=>{
 const now=Date.now(),policy=commercialInvoicePolicy('Fibt');
 assert.ok(policy.finalTlcMilliseconds>=9_600_000,'actual Pudge RC2 minimum observed by native rejection');
 assert.equal(reviewDeadline(now,now+policy.invoiceSeconds*1000,180).getTime(),now+180_000);
 assert.throws(()=>reviewDeadline(now,now+policy.finalTlcMilliseconds,86400));
 assert.throws(()=>commercialInvoicePolicy('mainnet'));
 assert.equal(commercialInvoicePolicy('Fibd').finalTlcMilliseconds,600_000);
 const long=commercialInvoicePolicy('Fibt',1800);
 assert.equal(reviewDeadline(now+60_000,now+long.invoiceSeconds*1000,1800).getTime(),now+1_860_000,'thirty minutes survives a slow funding step');
 assert.ok(long.invoiceSeconds*1000<long.finalTlcMilliseconds,'invoice expires before the hold it protects');
 assert.throws(()=>reviewDeadline(now,now+long.invoiceSeconds*1000,1801));
});
