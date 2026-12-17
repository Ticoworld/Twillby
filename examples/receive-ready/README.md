# Receive-ready integration

This example shows a product opening a scoped Twillby handoff and verifying a delivered result. The browser and verifier tests use it as an integration fixture.


Receive-ready is an external, operator-assisted Pudge integration on the WO-014A verifier candidate. Run the verifier with Node 22.13 or newer. Its three commands accept inputs from a trusted operator. A customer-facing web service can wrap these commands after it adds customer authentication and issuance limits.

| Operator command | Input | Response |
| --- | --- | --- |
| `start <customer-public-key>` | Compressed key from the customer’s independent Fiber node | `{requestKey, outboundInvoice, inboundDescription, inboundAmount, udtTypeScript}` |
| `handoff <request-key>` | Original case key | `{caseId, expiresAt, url}` from Twillby. Open the short-lived URL in the customer’s browser. |
| `verify <request-key> [invoice-file]` | Signed customer invoice and original case key. Omit the invoice file to observe an already bound payment. | `{case_id, event_id, evidence, observed_at, time_to_milestone_seconds}` from Twillby. |

All Twillby calls use the dedicated integration’s Bearer credential on the server. The verifier calls `POST /api/sponsor-integrations/session` with `{requestKey, subject, issue}`, `POST /api/sponsor-integrations/handoff/status` with `{requestKey}`, and `POST /api/sponsor-integrations/handoff/milestone` with `{requestKey, caseId, eventId, evidence, purpose?}`. Status includes `accepted`, `case_id`, `verified_at` and, for a linked review, `product_review_status`. The sponsored customer receives a scoped session and can view the outcome and payout in the existing case receipt. Keep the request key and handoff URL private.

Evidence is a JSON string carrying a type, network, verifier and receiving public keys, the two native hashes and settlement states, inbound principal and fee, and the asset script if configured. The verifier checks its own invoice for Paid. It independently pays a signed invoice bound to the customer key, amount, asset and challenge and requires Success by that exact hash. Fiber does not disclose an arbitrary routed payer’s identity to the recipient. An outbound challenge paid by a collaborator satisfies the outbound check. The verified receiving node is the signer of the inbound invoice.

## Run the customer journey

1. On the isolated WO-014A runtime, create a dedicated sponsor programme and define the receiving milestone. Enroll the existing provider and approve a metered assistance offer. Set the integration’s allowance and callback credential in Twillby. Enable and fund a product-verified review offer only if the sponsor chooses that existing hold-invoice mechanism. For the hold path, configure `purpose` as `product_review`. The programme needs the existing verifier-key and worker configuration.
2. Put the verifier settings in a private JSON file. Supply `twillbyOrigin`, `sponsorTokenFile`, `fiberRpc`, `fiberTokenFile` if needed, `database`, `issue`, `invoiceSeconds`, `outboundAmount`, `inboundAmount` and `maxFee`. Use decimal strings in the selected asset’s base units. For UDT, also supply `assetScript` and the corresponding `encodedAssetScript`. Keep the state and token files in a directory accessible only to the operator. Keep the same settings and verifier node while the state database contains active cases.
3. Set `RECEIVE_READY_CONFIG_FILE` to the private file. Run `node examples/receive-ready/verifier.mjs start <customer-public-key>`, then `node examples/receive-ready/verifier.mjs handoff <request-key>`. Open the returned handoff URL. Use the case’s paid assistance as needed.
4. Run the customer node on Pudge and open or reuse a compatible channel. Check current wallet funds, channel state, remote capacity and fee constraints on both ends. Use a reachable funded peer. A direct channel to the verifier reduces routing dependencies. The official browser-node runtime is an option where its UI can create a signed invoice with the full challenge description and exact amount. [Fiber Browser Node Lab](https://www.fiber.world/labs/browser-node)
5. Pay the outbound invoice from the customer node. Create a fresh ordinary Fiber testnet invoice at the configured inbound amount using the exact `inboundDescription`. Write the invoice string to a private file and run `node examples/receive-ready/verifier.mjs verify <request-key> <invoice-file>`. Keep a product-conditioned review active with its expert delivery attached if that mode is enabled.
6. Compare the verifier’s receipt with the customer node’s invoice status, the Twillby case receipt, Experts earnings and sponsor budget. Inbound verification payments are verifier expenses. Expert assistance and conditional review settlement are separate programme debits. The candidate reuses the configured hold review for outcome-conditioned compensation. An extra ordinary success reward is still open.

| Status | Operator action |
| --- | --- |
| `insufficient_funding` | Check the on-chain spendable balance and channel funding fee. |
| `channel_not_ready` | Wait for confirmation and check both peers for ChannelReady. |
| `outbound_payment_pending` | Observe whether the customer payment settles. |
| `insufficient_inbound_liquidity`, `routing_failure` | Inspect channel balances, payment path and fee cap. Keep the original attempt for reconciliation. |
| `payment_pending` | Run verify again with the same key. The durable dispatch claim fences repeat sends, including after an ambiguous result. |
| `invalid_or_expired_invoice`, `unrelated_invoice` | Correct invoice terms before the verifier binds the invoice. After dispatch, resolve the original by hash before starting a new case. |
| `accept_twillby_case`, `awaiting_expert_delivery` | Open the scoped handoff or wait for delivery, then run verify again. |
| `verification_failure`, `twillby_rejected_*` | Check case binding, worker readiness, integration configuration and the original hash. |

A crash in the interval between storing the dispatch claim and native admission requires operator reconciliation. The verifier preserves the original claim and refuses an automatic resend. A terminal failed payment currently requires a new case. The maintainer can use the existing WO-014A hold and payout statuses documented in [Product Verified Review](../../docs/ARCHITECTURE.md).

