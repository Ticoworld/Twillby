# Twillby current state

Observed 16 December 2026 in Africa/Lagos. See [audit and acceptance results](TW-WO-026-AUDIT.md) and [the previous release record](CURRENT_STATE_THROUGH_WO013A.md).

| Surface | Observed state | Source identity |
| --- | --- | --- |
| [Twillby](https://twillby.getmatterkeep.com/) | Published frontend assets match the session-total build, based on `f1f7c6e`. | API `1e14ed2`, ingress `cecc0d2`, PostgreSQL 16.16 at migration 050. |
| [Relay](https://twillby-relay.getmatterkeep.com/) | Health returned 200. Judge invitation admission and the redirect into Twillby were observed. | `7de707e` deployment directory with a locally modified server and a repair module staged under `release-10319fd`. |
| [Receive-ready](https://twillby-receive-staging.getmatterkeep.com/) | Staging health returned 200. The configured assistance integration points at the separate founder runtime. | Staging runtime files have host-side edits. Its dedicated ledger is at migration 051. Assistance points at the founder API running from `823daeb`. The WO-023 receipt identifies the earlier qualification deployment as `ed625a9`. |
| [Planner](https://twillby-planner.getmatterkeep.com/) and [wallet](https://twillby-wallet.getmatterkeep.com/) | Planner page and wallet configuration returned 200. | Planner runs from `b6aa334`. The wallet runs from the retained runtime tree and its exact Git identity has not been established. |

WO-027 verified the VM's SSH identity against its existing PuTTY host-key pin before using IAP. Public endpoints and loopback application readiness passed. The supervised backup and renewal timers last completed successfully. The separate transient asset-modes recovery review service had timed out. The hosted stack uses several release trees and local overlays.

## Capability evidence

- **Sponsored resource and fees.** Public Relay/Practice and the independent SUSD merchant route recorded native Success/Paid, provider principal, sponsor spend, distinct routing fees and receipt recovery. See the [routed accounting and qualification record](CURRENT_STATE_THROUGH_WO013A.md#dedicated-routed-channel-preflight).
- **Metered session.** Two Pudge units settled in the historical paired LiveKit run. Reload, explicit consent on rejoin, reconnect-window completion and zero remaining reservation were observed. See the [WO-010C qualification](CURRENT_STATE_THROUGH_WO013A.md#wo-010c-release-qualification).
- **Conditional review.** Isolated Pudge evidence covers [verifier settlement](../evidence/TW-WO-014A-verifier-pudge-settle.json), [cancellation](../evidence/TW-WO-014A-verifier-pudge-cancel.json) and [worker restart](../evidence/TW-WO-014A-verifier-worker-restart.json). The public judge campaign offers the recovery guide. In WO-027 a clean Chrome profile used a previously unused judge invitation, received the settled guide and returned to Relay. The passing replay was bound to the case in PostgreSQL. The sender reported Success and the provider invoice Paid. Sponsor expenditure was 100,000 shannons with zero fees and reservations. The judge case showed product verification while its expenditure display was unavailable. The scoped downloadable receipt is currently limited to the public trial. A verifier-bound expert review still needs a funded hosted judge campaign. [WO-027 native evidence](../evidence/TW-WO-027-relay-judge-guide.json)
- **Browser wallet.** WO-023 opened a sponsored case before funding, connected Fiber WASM, recorded a native send and receipt and verified that duplicate reporting preserved the original receipt. Sponsor spending was zero in that run. A simulated Chromium regression now covers reconnect during an in-flight send and verifies a single dispatch on each side. Hosted paid assistance across LiveKit, conditional settlement and sponsor reconciliation remains open. [WO-023 receipt](../evidence/TW-WO-023-browser-pudge.json)
- **Ambiguous payment.** WO-022 shows one native dispatch, interruption before acknowledgement and recovery by the same hash. On 16 December at 03:45 UTC, the original senders still reported `Inflight` with committed outgoing TLCs for both `19ca` and `b9fb2b`. The latter receiver reported `Received` with a committed incoming TLC. Neither hash appeared in the active ledger payment or dispatch-claim tables checked. Both remain nonterminal and their channel liabilities remain in place. [Recovery receipt](../evidence/TW-WO-022-native-recovery.json) · [Legacy transfer](PUBLIC-SPONSORED-QUALIFICATION.md#original-transfer-and-ledger) · [Natural expiry](RELEASE_HISTORY_THROUGH_WO010B.md)
- **Local and public simulations.** The public sample tour uses fixtures. The portable PostgreSQL sandbox exercises the product API and ledger with simulated Fiber and metering. The two are independently reproducible without Pudge credentials.

## Operator and architecture references

- [Review state machine, verifier authentication and invoice binding](../architecture/PRODUCT_VERIFIED_REVIEW.md)
- [Customer authorization and sponsored session contract](../architecture/SPONSORED_SESSION_CONTRACT.md) · [Receipt contract](../architecture/SPONSORED_CUSTOMER_RECEIPT.md)
- [Hosted Receive-ready supervision and restore proof](TW-WO-022-STAGING.md) · [Key custody](../security/TESTNET_KEY_CUSTODY.md) · [Historical security findings](../security/OPEN_RISKS.md)
