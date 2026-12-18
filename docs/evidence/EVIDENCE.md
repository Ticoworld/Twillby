# Evidence index

The public evidence page is built from `apps/twillby/src/ui/evidence-data.ts`. It lists dated operator-run Pudge testnet observations, isolated Fiber runs, sample data and the limits of each record.

The JSON receipts in this folder preserve payment hashes, channel observations, reconciliation results and failed attempts. Testnet funds have no monetary value. No independent adoption is claimed.

Start with the dated testing notes in `docs/TESTING_GUIDE.md`, then use the receipts linked by the evidence page. The live page is available at https://twillby.getmatterkeep.com/?evidence.

## Observed on 17 December 2026

The dated notes are in [the testing guide](../TESTING_GUIDE.md#observed-on-17-december-2026).

- **Relay verified the repair before the expert was paid** (Relay inventory verifier, 2026-12-17, Public site). The expert received 0.002 CKB once after Relay verified the fix on the main site. We ran this ourselves, and it has no published payment hash.
- **Metered payments stopped at the cap** (Twillby live sessions, 2026-12-17, Public site). Four half-minute payments completed in about three seconds each. The call stopped at the cap with no funds left held. A separate one-minute call used 0.0002 CKB and returned the unused fee allowance to the campaign.
- **A customer rejoined after closing the tab** (Twillby live sessions, 2026-12-17, Public site). The customer reopened the tab after about 20 seconds and rejoined within the 90-second window. No time was charged during the gap. Two half-minute payments completed after the customer returned.

## SUSD enabled on the public site

- **Public SUSD practice programme** (2026-12-11, Public site). 1 SUSD allocated, with 12 awards capped at 0.03 SUSD each. Twillby’s ledger recorded 0.03 SUSD spent with zero reserved after three journeys. Each sender reported Success and each independent provider invoice reported Paid, at zero routing fee.

| Date | Where | What | Amount | Result | Payment hash |
| --- | --- | --- | --- | --- | --- |
| 2026-12-11 | Public site, build 8bf30cd, SUSD practice programme | Resource (guide) | — | Sender Success, provider invoice Paid | `0xaef6b4cdeac1176850c8171d36b8847a702fd2ec6024e31bdfe9f797f3a9f57e` |
| 2026-12-11 | Public site, build 8bf30cd, SUSD practice programme | Accepted review | — | Sender Success, provider invoice Paid | `0xfb20f5ee69d70905dfd1d1b2dd3e92dd4008896133d0f0e06c23097acf3a93f4` |
| 2026-12-11 | Public site, build 8bf30cd, SUSD practice programme | Metered live session | — | Sender Success, provider invoice Paid | `0x20cbf024eab908d6f09f95d7d5b6338aed4e0b2db3b31b3b532009052907fc9a` |

## Release check on the public site

- **Paired LiveKit reconnect** (2026-12-11, Separate system). The customer reloaded before the first charge and again after settlement. Both rejoins used fresh consent on the same agreement. Two distinct charges totalled 0.02 SUSD with zero fee. The expired reconnect window left zero reserved.
- **Public release f0a216d** (2026-12-11, Public site). The Relay guide settled 100,000 shannons. The practice checklist settled 0.01 SUSD. Each agreement matched its allowance debit and provider receipt, with zero reserved and zero routing fee.

| Date | Where | What | Amount | Result | Payment hash |
| --- | --- | --- | --- | --- | --- |
| 2026-12-11 | Public Relay trial, build f0a216d | Inventory Webhook Recovery Guide | 100,000 shannons | Sender Success, recipient invoice Paid | `0xf06244bdcad69dfa0bc4e106fe0803d7959a62ac823f715dd1b6a223df92ffee` |
| 2026-12-11 | Public merchant practice programme, build f0a216d | Practice checklist | 0.01 SUSD | Sender Success, recipient invoice Paid | `0x1f3fe815ce2a2a78caad6bb2997d05539e97570b99082508650af0501bd1f1c2` |
| 2026-12-11 | Paired LiveKit, build e525151 | First metered unit after reconnect | 0.01 SUSD | Sender Success, recipient invoice Paid | `0x9c0f87470df7986ffbc1810e5415f3f973943e3cdb735574fc961bbda641c9b4` |
| 2026-12-11 | Paired LiveKit, build e525151 | Metered unit after reloading a paid session | 0.01 SUSD | Sender Success, recipient invoice Paid | `0xe404cac2aa267489aa17965d8101abd928e797bd7be6af7696c9f83183059045` |

## Payment checkpoint on a separate system

- **Cost of the verified outcome equalled sponsor expenditure** (Originating product report through a sponsor integration, 2026-12-11, Separate system). 0.02 SUSD of cost for the product-verified outcome, equal to the sponsor’s expenditure and the provider’s principal.
- **Fresh signer pair, isolated ledger** (2026-12-11, Separate system). Sponsor expenditure, provider principal and the cost of the product-verified outcome each reconciled to 0.02 SUSD. The original allowance had 0.01 SUSD remaining with zero reserved. The same sponsor integration then opened a second scoped case with its own allowance.

| Date | Where | What | Amount | Result | Payment hash |
| --- | --- | --- | --- | --- | --- |
| 2026-12-11 | Isolated ledger, fresh Pudge signer pair | Resource (guide) | 0.01 SUSD | Sender Success, independent invoice Paid | `0x808099c7e64e6e03c946df1769e3b05a9f736ecca6c6a3dff3c6c259b4fcc992` |
| 2026-12-11 | Isolated ledger, fresh Pudge signer pair | Accepted review | 0.01 SUSD | Sender Success, independent invoice Paid | `0x8484824e3481e12a96e5ac21da56ca8afbea00a0c4332a48d5a59c623ef10444` |

## Routed channel check

- **Product verification and routed payment appear together on the recovered receipt** (Relay inventory verifier, 2026-12-12, Public site). Our test script ran the inventory replay and reported the result through the sponsor API. The receipt remained visible in a fresh browser context and after reload, with one settled payment and one independently recorded product observation.
- **Public routed SUSD settlement** (2026-12-12, Public site). The sponsor spent 0.01001 SUSD. The provider received 1,000,000 and the relay earned 1,000. The programme had zero reserved units. The customer receipt and provider earnings matched the Twillby’s ledger.

| Date | Where | What | Amount | Result | Payment hash |
| --- | --- | --- | --- | --- | --- |
| 2026-12-12 | Public Twillby, dedicated two-hop Pudge route | Routed inventory reliability guide | 0.01 SUSD | Sender Success, provider invoice Paid. An automated browser completed checkout after we set it up. | `0xda41db5a932e5ba375f52ebe499f843c764df04e35bb5542dcb66d8616916652` |

## Fee-paying checkout on a separate system

- **Fee-paying Twillby checkout** (2026-12-12, Separate system). Sponsor expenditure was 0.01001 SUSD. Provider principal was 1,000,000 and the forwarding node earned 1,000. The allowance released its remaining reservation. After the replay report, sponsor status recorded a cost of 0.01001 SUSD per verified outcome.

| Date | Where | What | Amount | Result | Payment hash |
| --- | --- | --- | --- | --- | --- |
| 2026-12-12 | Relay Practice Store | Verified-activity benefit redemption | 0.01 SUSD | Sender Success, provider invoice Paid | `0x518a00803d76f09ef4d94e5bd109c1e253a7ed12e2a3395b6127a86b81d86581` |
| 2026-12-12 | Twillby checkout with a pinned two-hop SUSD route | Routed practice resource | 0.01 SUSD principal | Sender Success, provider invoice Paid. Channel balances confirmed the relay fee. | `0xcfcc6680a073872102635444d3d24d304693260fae3ff55ff5de53cdcc8784d6` |

## Routed payment setup

- **Independent expert, public CKB** (2026-12-11, Public site). Agreement settled 100,000 shannons with zero fee and zero reservation. Provider earnings reconciled to the same principal as the sponsor’s debit.

| Date | Where | What | Amount | Result | Payment hash |
| --- | --- | --- | --- | --- | --- |
| 2026-12-11 | Public site, independent expert on a second sponsor’s route | Resource (guide) | 100,000 shannons | Success at the second sponsor, Paid on the expert’s own invoice | `0x1c473f4c54362cda510b513f3b0a7b8b2050d18a2cef620c1df35fe30ab5de74` |
| 2026-12-11 | Public site, merchant-confirmed benefit | Redeemed benefit | 100,000 shannons | Sender Success, expert Paid. The visits that unlocked it were fixture visits. | ends `161e50f3` |

- **Two-hop payment through a relay** (2026-12-11). Succeeded in 394 ms: the sender paid 1,001,000, the receiver got 1,000,000 and the relay earned 1,000 (SUSD base units). Hash `0xbb97ba709c6b71198c87f521439b3124fe4e3485ec90ccb1888ae7771c1c43ea`.
- Channel funding: [0x2bc96903…](https://pudge.explorer.nervos.org/transaction/0x2bc969037f7fa0c559044ee57da89d143a58ce72fdae47d46334ffe20bd1bf59). Funded fresh sender, relay and receiver keys with 2,000 plain testnet CKB and 20 SUSD from the test merchant’s verified on-chain change cells.
- A first attempt failed: the explicit route’s upstream expiry did not cover the downstream channel’s observed forwarding delta. Its claim was preserved and confirmed terminal before a new invoice was issued.
- A separate natural-expiry test payment shows committed TLCs after the invoice window elapsed. The native expiry time decodes to December 18, 01:44:21 UTC. It was still Inflight and Received when last recorded. Hash `0x212d2431dd2f6b01fdd3b73a47ed561e90bcce07231e064b3e908947bdb9fb2b`.
- A dedicated Pudge route now settles resource purchases on the public Twillby deployment with a 1,000 SUSD base-unit fee cap. See the public settlement and reconciliation records above.

## Code-free public trial

- **Relay recorded successful inventory verification** (Relay (public trial), 2026-12-11, Public site). The harness had closed the browser after the click; the same authorization was resumed and settled for 100,000 shannons with zero fee.

| Date | Where | What | Amount | Result | Payment hash |
| --- | --- | --- | --- | --- | --- |
| 2026-12-11 | Public Relay trial | Recovery guide | 100,000 shannons | Sender Success, recipient Paid. Relay then recorded successful inventory verification. | ends `b04e87e6` |

## Live session on Pudge with LiveKit

- **Relay’s own replay verified the inventory result** (Relay (inventory sync sandbox), 2026-12-10, Public site). Recorded at 13:02:48 WAT, with 450,000 shannons settled across the case. Both human resolution fields were unset: the customer and the sponsor did not report a resolution.
- **Relay and Inspector qualification case** (2026-12-10, Public site). 450,000 shannons settled and zero reserved for the case. After these runs the ledger held zero open commerce agreements and 40 dispatch claims: 38 settled and 2 failed. Two dispatch claims failed. They are part of the record, not removed from it.

| Date | Where | What | Amount | Result | Payment hash |
| --- | --- | --- | --- | --- | --- |
| 2026-12-10 | Public site, build b6aa334, Relay and Inspector | Metered live session | 100,000 shannons | Sender Success, provider Paid | ends `a7da4320` |
| 2026-12-10 | Public site, build b6aa334, Relay and Inspector | Requester-accepted review | 200,000 shannons | Sender Success, provider Paid | ends `512c90c3` |
| 2026-12-10 | Public site, build b6aa334, Relay and Inspector | Webhook Delivery Inspector purchase | 150,000 shannons | Sender Success, provider Paid. The Inspector redeemed its purchase-bound receipt independently. | ends `80ff09d1` |

## Judge pass

- **A judge pass opened one guide, then Relay verified the result** (Relay (inventory sync sandbox), 2026-12-10, Public site). Verification recorded at 13:03:49 WAT. The guide settled for 100,000 shannons. The customer entered without a separate Twillby account, through Relay’s scoped link.

| Date | Where | What | Amount | Result | Payment hash |
| --- | --- | --- | --- | --- | --- |
| 2026-12-10 | Public site, build b6aa334, Relay judge pass | Recovery guide | 100,000 shannons | Sender Success, provider Paid | ends `00fc9c05` |

## Sponsored help on the public testnet

- **Sponsor and customer each recorded an outcome observation for the test case** (Workshop Planner, Date not recorded, Public site). The API reported 250,000 shannons of linked expenditure, one confirmed resolution and one achieved milestone. These observations describe this test case.

| Date | Where | What | Amount | Result | Payment hash |
| --- | --- | --- | --- | --- | --- |
| Date not recorded | Public site, build 51e8a38, Workshop Planner | Planner resource | 150,000 shannons | Sender Success, provider Paid | `0xc740198ea7a4a90836cf5da330eef0b0b472e94ece786da7ed1a36357db01af5` |
| Date not recorded | Public site, build 51e8a38, Workshop Planner | One metered live-session unit | 100,000 shannons | Sender Success, provider Paid | `0xba9e455e86d5b7531dcfa273f0842d53076e4cdd471a6a889233c409a0dc1dbf` |

## Independent trial run

- **The Relay receipt matched verified inventory and settled sponsor spend** (Relay (public trial), 2026-12-12, Public site). The returned customer reproduced the failure and then passed all six inventory replay checks. The receipt reported one paid service, 100,000 shannons in sponsor expenditure and 100,000 shannons per verified outcome. The Twillby’s ledger recorded zero reserved.

## Independent tester handoff

No independent human validation is recorded.

- The December 9 and 10 runs used browsers we controlled, with simulated microphones.
- The merchant-confirmed benefit used fixture visits.
- Independent customer, expert and founder testing is listed as pending in the project’s own records.

## Original transfer and ledger

- **An earlier transfer is still in flight.** The original treasury-receiving transfer, hash 0x1919d13a1bae0fcc87a636f3398be94dc74a08070c85fdf545518142ccaf19ca, still reported Inflight at the sender on December 11. Its claims are retained and only its status is being read. The source receipt and sender probe establish the suffix as 19ca. Earlier handoff notes contained a transcription error.
