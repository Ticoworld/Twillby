# Twillby current state

## Public deployment

| Component | Public release | Schema |
| --- | --- | --- |
| Twillby | 935737a | 050 |
| Relay | 935737a package with the qualified 6734c79 Relay source | Uses the existing public trial integration |

WO-010C build f0a216d is the qualified fallback and dc82fe6 is its consolidated engineering baseline. Both public services were verified after the WO-010C cutover. The migration runner verified all 48 prior checksums and added 049 and 050. The pre-cutover dump restored successfully into a separate database. A protected post-settlement dump and the previous service configurations were retained. Code rollback leaves the canonical ledger and additive migrations in place. The retained CKB recovery baseline is cecc0d2. [Release history](RELEASE_HISTORY_THROUGH_WO010B.md)

## WO-013A commercial independence

Claude's funded launcher is available on port 19028 and opens the app on port 19027. Its dedicated 2 SUSD programme provides a 0.05 SUSD allowance per case with three service modes. Two fresh Chromium contexts received independent cases. One paid for a resource and recovered the same verified receipt after resuming. [Claude review handoff](../design/CLAUDE_REVIEW_WO013A.md)

Twillby serves the scoped receipt API from 935737a. An existing Relay browser case returned 100,000 shannons of sponsor expenditure and provider principal, zero fees, a settled payout and its independently recorded verification. An anonymous request returned 401. The contract for the receipt UI is in [Sponsored customer receipt](../architecture/SPONSORED_CUSTOMER_RECEIPT.md). The 6734c79 release artifact and aa1778f engineering baseline remain retained.

The isolated practice build is on codex/commercial-independence. The practice configuration uses its own cycle credential, trial state directory and bounded claim capacity. A failing replay emitted no qualifying event. A passing replay unlocked the benefit and the same visitor recovered it from Relay on return. A separate product programme funded 0.05 SUSD and capped awards at two of 0.01 SUSD each. Automated qualification drove the local Relay HTTP interface and completed the resource checkout in Chromium against the separate Twillby and Pudge stack. The payer and receiver reported Success and Paid. The cycle recorded one unlocked and redeemed benefit, 0.01 SUSD spent, zero fees and zero reserved. Payment hash 0x9ea8ac4be2215bf57dae31011d258088005051aa4a2bbfb2d68c7d3eb7fb39a1. Public practice campaign configuration is pending.

The routed commerce candidate at e4e68da used an explicitly admitted two-hop SUSD route on the isolated ledger, with a bounded fee in the customer authorization. For payment 0xcfcc6680a073872102635444d3d24d304693260fae3ff55ff5de53cdcc8784d6, the payer reported Success and provider invoice Paid. Channel balances independently showed a sponsor debit of 1,001,000 base units, provider credit of 1,000,000 and relay earnings of 1,000. The cycle and allowance had zero remaining reservation, and the sponsor status API reported 1,001,000 units spent and the same cost per verified outcome after an operator-assisted report of the Relay replay. The checkout used the browser UI. Public commerce uses the direct settlement path. The original natural expiry payment ending b9fb2b still reported Inflight by status-only observation.

## WO-012A independent trial

The public evidence page and sanitized JSON download describe dated qualification on Pudge. The original sender probe and retained receipt identify the legacy payment ending 19ca. The natural TLC expiry experiment is a separate payment ending b9fb2b.

Chromium followed the evidence link from Relay and checked the JSON download, /app/benefits and the public earning pass. In the existing registration-free trial browser session, the customer returned from the settled guide, reproduced the inventory failure, applied the policy and passed all six checks. Relay recorded one product observation. The browser read the same case-scoped receipt after a reload. The canonical ledger matched 100,000 shannons spent, zero reserved and cost per verified outcome of 100,000 shannons. Anonymous access to the receipt returned 404. This qualification reused the WO-010C payment ending 92ffee.

The public merchant pass still requires a customer account and organizer confirmation. For an unattended practice business, the existing sponsor-event cycle can use a dedicated credential and bounded inventory. The practice site would report only an activity it verifies itself, such as a passing server-side replay. That avoids letting a visitor confirm or impersonate an actual merchant. The current Relay trial has its own CKB allowance and the deployed Relay has no separate incentive-cycle configuration.

The campaign wizard links directly to signer verification. Signer-claimable funding can use the existing approved route without an enrollment code. Operator admission still covers independently funded routes, provider transports and supported settlement capabilities. Production UDT still uses the exact authorized direct channel and the zero-fee gateway rule.

## WO-010C release qualification

The release includes Claude’s e25245f guided-tour correction. The frozen baseline passed 86 application unit tests, 76 browser fixture flows and the accessibility scan with zero findings or incomplete scans. The final merge built and type-checked. Relay’s restored-stack rehearsal exchanged a real registration-free handoff, then reopened the original case after both application processes rolled back on schema 050.

- **Fresh onboarding.** Separate Chromium contexts registered the merchant and provider and verified distinct Fiber signers with signed control invoices. An operator admitted the dedicated funded treasury and provider transport. The merchant connected its treasury using the operator-issued code and created a 0.5 SUSD programme. The provider enrolled through the UI and the merchant’s invitation. The operator explicitly enabled SUSD session and review capabilities on the provider’s new profile. Browser-facing APIs published and approved the live offer and issued the scoped customer handoff. No additional funding was necessary.
- **Paired LiveKit on Pudge.** A fresh scoped customer joined and reloaded before incurring any charge. Rejoin on the same agreement required fresh consent. With the host connected in a separate Chromium context, one 0.01 SUSD unit settled. The customer reloaded, explicitly rejoined, and settled a second 0.01 SUSD unit. After the last reload the reconnect window expired and the agreement finished with zero reserved and exactly 0.02 SUSD spent. Fiber reported Success and Paid for both original hashes with zero routing fee. Agreement `7a913a41-cbdc-42a7-afdd-734e86432c2a`. Hashes `0x9c0f87470df7986ffbc1810e5415f3f973943e3cdb735574fc961bbda641c9b4` and `0xe404cac2aa267489aa17965d8101abd928e797bd7be6af7696c9f83183059045`.
- **Public Relay CKB.** A fresh Chromium context opened the free sponsored trial without customer registration and retrieved the Inventory Webhook Recovery Guide. Agreement `781dd379-25e5-4aef-bcc7-d8834a8e7695` settled 100,000 shannons. The allowance and agreement both recorded 100,000 spent, zero reserved and a provider receipt. The native sender and recipient reported Success and Paid for `0xf06244bdcad69dfa0bc4e106fe0803d7959a62ac823f715dd1b6a223df92ffee`, with zero routing fee.
- **Public merchant SUSD.** A fresh Chromium customer redeemed the Practice checklist. Agreement `4b246c98-8dba-4098-bae4-5929ef8e2e7b` settled 0.01 SUSD against a 0.03 SUSD allowance, with zero routing fee and zero remaining reservation. The canonical ledger retained the provider receipt and the native sender and recipient reported Success and Paid for `0x1f3fe815ce2a2a78caad6bb2997d05539e97570b99082508650af0501bd1f1c2`.

The original natural expiry payment ending b9fb2b was still Inflight by status-only observation. Its funded pair was kept separate from browser qualification. The fee-bearing route ending 1c43ea remains isolated native evidence. Public commerce uses direct settlement.
