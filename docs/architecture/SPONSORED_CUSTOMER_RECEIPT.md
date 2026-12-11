# Sponsored customer receipt

GET /api/sponsored/receipt uses the existing scoped session cookie. There are no query parameters. The response covers the original case, member, programme and allowance. The server returns 401 after the session expires and 404 if the scoped case is unavailable.

| Field | Meaning |
| --- | --- |
| caseId | Current scoped case |
| settlementAssetId | Immutable programme asset. Use the asset registry for label and decimals. |
| sponsorExpenditureUnits | Settled provider principal plus actual routing fee |
| providerPrincipalUnits | Principal on independently confirmed provider receipts |
| routingFeeUnits | Actual fees on settled payments |
| settledPayments, pendingPayments, failedPayments | Counts of payment units |
| payoutStatus | pending while any payment unit is unresolved. Otherwise settled if any unit settled, failed if only failed units exist, or not_started. |
| productOutcome.status, productOutcome.verifiedAt | verified with the originating product observation time, or pending with a null timestamp |

Amounts are base-unit decimal strings. A reservation can exist before a payment unit is created. The payout status covers delivery settlement to the provider's Fiber invoice. The product outcome is independent of payment settlement and customer or merchant reports. Refresh the receipt after a charge or after the visitor returns from the product verification step.
