# WO-014A product-verified review

Verifier candidate `codex/wo-014a-verifier` builds on the qualified `codex/wo-014a` fallback at `1b1eca8`. Migration 051 adds the product verifier authority and binds at most one outcome-conditioned review to each sponsor case. Existing review authorities retain their decision paths.

## Frontend and Relay contract

- Set `authority: 'product_verifier'` when publishing a review. The provider publishes the price and checklist. The sponsor approves the offer, fixes the goal in its campaign and funds its customer allowance. The held review includes the frozen case goal, exact price and deadline. The provider explicitly accepts those terms when submitting delivery with `acceptsOutcomeTerms: true`.
- Issue a scoped guest session with `POST /api/sponsor-integrations/session`. For the sample use Relay's opt-in warehouse cutover exercise and give its integration only the product-verified offer. The existing trial and Practice Store remain separate.
- The originating product reports a passing check via `POST /api/sponsor-integrations/handoff/milestone` with the original case and request keys, stable event ID, evidence and `purpose: 'product_review'`. An early report gets a retryable 409. The case binding, observation, durable reconciliation enqueue and guarded decision are transactional. An identical replay returns the first result.
- Show product verification and payout separately. Use `/handoff/status` and `product_review_status` for the exact review. The states are `awaiting_delivery`, `awaiting_verification`, `settling`, `settled`, `cancelling`, `unpaid` and `paid_without_verification`. An ordinary delivered service in the same case can still have a separate payout.
- A cancellation recorded first blocks release. A late verification can still be recorded. The existing worker checks terminal payer and provider status before releasing the reservation. Twillby authorizes release using the sponsor integration credential. The product server is trusted to run the check honestly. Preimage custody differs by branch as documented below.

Use this fixed-fee offer for short, objective tasks within the existing review window. For work exposed to external dependencies, customer delays or subjective acceptance, fund an ordinary review on delivery or human acceptance. A separately funded optional success bonus remains an option for a later compensation policy.

## Native devnet observation

Fresh isolated CKB genesis `0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19`, dedicated Fiber channel `0xb785449b7fea02c23653a39f41aa24ba16c511c0b3e99f9a0e99e64bfa7e2f38`. Test code exercised the scoped guest session, real Relay verifier against the repair fixture, provider's structured delivery, canonical treasury and provider adapters, decision replay and receipt. The database, roles and operator setup were local qualification fixtures.

| Branch | Native payer | Native provider | Sponsor spend | Reserved | Payment hash |
| --- | --- | --- | --- | --- | --- |
| Verified delivery | Success | Paid | 100,000 shannons | 0 | `0x4f8af1604bb86c50f2bf208390838ba9f4fb38143090d2279b75b0a676477016` |
| Customer cancellation | Failed | Cancelled | 0 | 0 | `0x83229c85a85244334dcd442ab765c7d6366e000d04074b9f5a4b93b665a8de9c` |

The replay test checks that an early observation is declined, another integration cannot report, the guest cannot release the funds directly and duplicate reports preserve the original observation. A product report following cancellation does not change the payout. The Relay HTTP suite exercises the repair form and status separately. This evidence covers one direct CKB devnet route and automated qualification. Public Pudge outcome-conditioned checkout, independent human operation and a browser walkthrough of the native payment are separate qualification steps.

## Verification and settlement trust on the fallback

The fallback review provider service generates the SHA-256 preimage and stores it in its own encrypted vault. Its normal Twillby interface waits for the product report. A provider that controls the vault and receiving node can fulfill the hold before the report exists. The protocol enforces possession of the matching preimage. The product check and the decision to release remain application rules. When native spend reconciles with the required provider delivery receipt and the application has no recorded release decision, the review status reads `paid_without_verification`. A native payout without the required delivery record remains an unresolved discrepancy for investigation.

Fiber also supports a hash-only invoice with the preimage retained by a separate verifier. The sponsor needs to pin the verifier's hash before dispatch and check it against the signed receiving invoice. After the agreed check, the verifier releases only the original review's secret to the receiving node through a narrowly scoped authenticated interface. The provider can reject or cancel the hold but cannot fulfill it before disclosure. The verifier still decides whether the product result qualifies and can withhold payment. Expiry and cancellation still need native reconciliation.

For a product integration, use a separate release service or verifier-owned key store rather than the provider vault. Bind each secret to the case, acceptance version, agreement, payee, asset, amount and deadline. Persist the protected secret and terminal decision before external calls, recover by the original hash, and keep plaintext out of browser state, logs and receipts. The fallback uses provider custody. See https://www.fiber.world/docs/concept/payments/hold-invoice#trust-model.

## Browser qualification, December 12, 2026

The warehouse cutover passed in Chromium on the isolated CKB devnet. It covered the Relay failure and repair, the scoped guest handoff, two identical outcome reports, a lost settlement acknowledgement, customer cancellation, and receipt recovery after closing and reopening the tab. The provider delivery used the authenticated route from a browser context. The fixture supplied sponsor and provider identities and controlled worker ticks.

| Branch | Payment hash | Payer and provider | Spend and principal | Fee | Reserved |
| --- | --- | --- | --- | --- | --- |
| Verified repair | `0x2f35b6709a0a83c7cdd4141ddea36a866b49fa99028ac9e7b8d26601f25e1dd1` | Success / Paid | 100,000 shannons each | 0 | 0 |
| Customer cancellation | `0x5b8a1daca37db9087e9702d4dc0866def4b63be343e986160332055149c12653` | Failed / Cancelled | 0 | 0 | 0 |

Provider earnings and the campaign budget each reflected the single successful payment. See [the Chromium qualification harness](../../apps/twillby/test/wo014a-browser.integration.mjs).

The separately run [external preimage test](../../apps/twillby/test/wo014a-external-preimage.mjs) exercised hash-only invoice creation with the release secret retained by the qualification process. The original hash `0x716a4c1490e129f6c6a621d216647ea9bf15fa603b87ae5dea46cf03ccd0daa8` remained Inflight / Received until disclosure. It then reached Success / Paid for 100,000 shannons with zero fee. This establishes native support for a separately held release secret. It does not qualify the Twillby verifier as a production custodian.

### Dedicated Pudge review route

The candidate used a local HTTPS browser stack and a private, funded route on public Pudge. The verified review reached payer Success and provider Paid for 1,000,000 SUSD base units with zero routing fee and reservation. The original payment hash was 0x4d3922b34716609730848c235f7f8f07db1c240fb759894a65693e4b812e3aa8. The browser recovered the receipt after a lost acknowledgement. A separate cancellation-only run reached Failed / Cancelled with zero spend, fees and reservation. Its exact hash and receipt are in [the cancellation record](../evidence/TW-WO-014A-browser-pudge-cancellation.json). The two outcomes used separate runs. The qualified public deployments, public trial places and the natural expiry experiment were outside the candidate configuration.

## Verifier-controlled candidate

The verifier candidate derives one secret per immutable payment unit using a 32-byte deployment key held by the Twillby worker. The receiver creates a hold invoice from the hash and retains no encrypted preimage for this mode. The payer checks the signed invoice against the expected hash, destination, asset and amount before dispatch. Release requires both the durable settlement decision and the case-scoped product observation. The receiving service checks the disclosed secret against the original hash before forwarding it to Fiber.

The product verifier must report the agreed check honestly. The Twillby deployment protects the release key and must retain the same key across worker restarts until its holds reconcile. Twillby can withhold release, the provider can cancel or withhold fulfillment, and neither can change the verifier hash bound to the held invoice. Keep the key separate from provider services, browser state and logs. Use a dedicated, protected base64-encoded key file configured by TWILLBY_PRODUCT_VERIFIER_KEY_FILE. This version expects a fresh qualification ledger. Finish or cancel older provider-custody reviews on their original runtime before moving a ledger to this version.

The compiled Chromium journey verified failure, success, two identical product reports, interruption before preimage delivery, loss of acknowledgement after native settlement, and receipt recovery. Both Pudge terminal runs reconciled the provider earnings endpoint and campaign budget. The expert submitted through the authenticated delivery API from a separate Chromium context. The interrupted-worker scenarios re-entered reconciliation with the same key and original payment hash.

- [Devnet settlement and cancellation](../evidence/TW-WO-014A-verifier-devnet.json)
- [Pudge settlement and accounting](../evidence/TW-WO-014A-verifier-pudge-settle.json)
- [Pudge cancellation and accounting](../evidence/TW-WO-014A-verifier-pudge-cancel.json)
- [Devnet worker restart and original-payment recovery](../evidence/TW-WO-014A-verifier-worker-restart.json)

## Consolidated browser qualification

The merge at 823daeb incorporates frontend checkpoint 96e64eb and the verifier implementation at 7ed81c1. The browser qualified the rendered Expert Desk on the dedicated Pudge route with fixture identities. Chromium filled the findings, verification steps and checklist, confirmed the form required acceptance of the exact compensation terms, and submitted through the rendered form. The customer used the Relay handoff, applied the delivered configuration, reported a passing replay, and recovered the reconciled receipt. A separate browser run cancelled the review and reconciled zero spend and reservation.

- [Consolidated native settlement](../evidence/TW-WO-014A-consolidated-pudge-settle.json)
- [Consolidated native cancellation](../evidence/TW-WO-014A-consolidated-pudge-cancel.json)
