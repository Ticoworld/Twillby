# Twillby current state

Observed 16 December 2026 in Africa/Lagos. See [audit and acceptance results](TW-WO-026-AUDIT.md) and [the previous release record](CURRENT_STATE_THROUGH_WO013A.md).

| Surface | Observed state | Source identity |
| --- | --- | --- |
| [Twillby](https://twillby.getmatterkeep.com/) | Clean Chrome loaded the current landing and public evidence origin. Anonymous session returned `null`. | The older production evidence release was `1e14ed2` on schema 050. The currently served app commit and schema still need a host-side manifest check. |
| [Relay](https://twillby-relay.getmatterkeep.com/) | The sandbox opened in a fresh profile, health returned `ok` and the public trial showed 27 of 30 places available. | `7de707e` is the prior documented production release. The current served commit needs host-side confirmation. |
| [Receive-ready](https://twillby-receive-staging.getmatterkeep.com/) | Clean Chrome loaded the guided Pudge staging screen. | The 14 December [WO-023 native receipt](../evidence/TW-WO-023-browser-pudge.json) identifies its qualification deployment as `ed625a9ae6c407773419057d5bd81be56c878e99`. |
| Release candidate | WO-026 branch descends from `f1f7c6ebb1a9a045187c1589216629ff5437ec8d`. Its source contains migration 051 and the sponsored session settled-spend correction. | Candidate code and test records live in this branch. |

Google Cloud reports the production VM running. The [cloud cutover and recovery record](GOOGLE-CLOUD-MIGRATION.md) identifies its supervisory services and ledger ownership. Keep deployment identity distinct from source ancestry and dated qualification evidence.

## Capability evidence

- **Sponsored resource and fees.** Public Relay/Practice and the independent SUSD merchant route recorded native Success/Paid, provider principal, sponsor spend, distinct routing fees and receipt recovery. See the [routed accounting and qualification record](CURRENT_STATE_THROUGH_WO013A.md#dedicated-routed-channel-preflight).
- **Metered session.** Two Pudge units settled in the historical paired LiveKit run. Reload, explicit consent on rejoin, reconnect-window completion and zero remaining reservation were observed. See the [WO-010C qualification](CURRENT_STATE_THROUGH_WO013A.md#wo-010c-release-qualification).
- **Conditional review.** Isolated Pudge evidence covers [verifier settlement](../evidence/TW-WO-014A-verifier-pudge-settle.json), [cancellation](../evidence/TW-WO-014A-verifier-pudge-cancel.json) and [worker restart](../evidence/TW-WO-014A-verifier-worker-restart.json). The full funded current judge path needs a clean-profile replay with the actual distributed credentials.
- **Browser wallet.** WO-023 opened a sponsored case before funding, connected Fiber WASM, recorded a native send and receipt and verified that duplicate reporting preserved the original receipt. Sponsor spending was zero in that run. Paid Receive-ready expert assistance across LiveKit, holds and reconciliation remains unqualified as one hosted journey. [WO-023 receipt](../evidence/TW-WO-023-browser-pudge.json)
- **Ambiguous payment.** WO-022 shows one native dispatch, interruption before acknowledgement and recovery by the same hash. The earlier transfers ending `19ca` and `b9fb2b` were last recorded Inflight. Their current status requires scoped observation from each original sender. [Recovery receipt](../evidence/TW-WO-022-native-recovery.json) · [Legacy transfer](PUBLIC-SPONSORED-QUALIFICATION.md#original-transfer-and-ledger) · [Natural expiry](RELEASE_HISTORY_THROUGH_WO010B.md)
- **Local and public simulations.** The public sample tour uses fixtures. The portable PostgreSQL sandbox exercises the product API and ledger with simulated Fiber and metering. The two are independently reproducible without Pudge credentials.

## Operator and architecture references

- [Review state machine, verifier authentication and invoice binding](../architecture/PRODUCT_VERIFIED_REVIEW.md)
- [Customer authorization and sponsored session contract](../architecture/SPONSORED_SESSION_CONTRACT.md) · [Receipt contract](../architecture/SPONSORED_CUSTOMER_RECEIPT.md)
- [Hosted Receive-ready supervision and restore proof](TW-WO-022-STAGING.md) · [Key custody](../security/TESTNET_KEY_CUSTODY.md) · [Historical security findings](../security/OPEN_RISKS.md)
