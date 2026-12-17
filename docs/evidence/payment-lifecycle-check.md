# Payment lifecycle check economic lifecycle evidence

Result: PARTIAL; acceptance criteria not met. Current snapshot: 2026-12-04. This update supersedes the earlier record that reported no tenant or funded channel.

## Fresh identity and runtime

- A fresh native RootSigner tenant was registered: eae29cfcd715b72409d25c36ab1f88b0746d267b3ff0090746232f442c55026c. It has no previous tenant or live channel state. This is not the separate ephemeral identity used by the browser-local persistence harness.
- Current tenant channel: 0xbc2b53824367efb404b4972c9bcfc79967fb1837f9d880a5392b0c2cd2583cbf, state ChannelReady, enabled, no pending TLCs, outpoint 0x7d4b5be5b1292441c0c4234016924c9960e09f9ce5a300ac093d6ea95f5de945:0.
- Independent Pudge RPC returned the transaction committed in block 0xa707c610fd35ca2a9ce1de6dde292b58ec0b8b768a503677b17d7caca18119f5 and the channel funding cell live at 400 CKB.
- The independent sponsor has a ChannelReady 400 CKB channel to the Hosted LSP public node, ID 0x1dd8f2fdc1062862f8117354373f3e6ad727ecd0b1d442e30c6d5c5356ef8225, with 100 CKB local and remote balances and no pending TLCs.

## Funding and capital reconciliation

Amounts below are integer shannons (1 CKB = 100,000,000 shannons). The source locks were mapped to sponsor and LSP node_info default funding locks. The complete sanitized transaction references and status snapshot are in receipts/payment-lifecycle-channel-funding.json.

| Funding event | Sponsor net debit | LSP net debit | Channel capacity | Network fee |
|---|---:|---:|---:|---:|
| Sponsor-to-LSP route channel, tx 0x53ae73f70ea43a5f6c328c56ea2b30bede5aeecc9ac94f58cede940fba117d55 | 20,000,000,464 (200 CKB + 464 shannons) | 20,000,000,246 (200 CKB + 246 shannons) | 40,000,000,000 (400 CKB) | 710 shannons |
| Consumer-to-LSP channel, tx 0x7d4b5be5b1292441c0c4234016924c9960e09f9ce5a300ac093d6ea95f5de945 | 20,000,000,464 (200 CKB + 464 shannons) | 20,000,000,246 (200 CKB + 246 shannons) | 40,000,000,000 (400 CKB) | 710 shannons |
| Total across these channels | 40,000,000,928 (400 CKB + 928 shannons) | 40,000,000,492 (400 CKB + 492 shannons) | 80,000,000,000 (800 CKB locked) | 1,420 shannons |

The consumer contributed 0 CKB to the externally funded tenant channel. The consumer channel reports 10,000,000,000 shannons (100 CKB) local and remote balance. Capacity less reported balances is 100 CKB reserved per side; this reserve is an accounting reconciliation, not a separately returned RPC field. Pending TLCs are empty. The sponsor channel reports the same local/remote balances. Each channel therefore has approximately 100 CKB available in each direction and 100 CKB reserved per side; across both channels 400 CKB is reserved and 400 CKB is reported as directional balance.

LSP starting funds include faucet output 0x81e2a271aef9f4007917e6d7779bf1de7742a3f2dae0b4db85ae0d3080802958:0, 10,000 CKB; faucet event time was 2026-12-04 08:47:28 UTC and its reported fee was 464 shannons (paid by the faucet transaction). The sponsor input came from committed CKB output 0x4ed464716064b514278140fcfde3ae3f6375d1da33f1449da4b108f5759b8ebd:0, 10,000 CKB. Following both channel openings, the consumer funding transaction change outputs are independently confirmed live: sponsor 959,999,999,072 shannons (9,599.99999072 CKB), LSP 959,999,999,508 shannons (9,599.99999508 CKB). These are identified live change cells, not a full wallet indexer enumeration.

| Lifecycle amount | Result |
|---|---|
| Consumer starting CKB | Not measured at account creation; consumer has no CKB input in either channel funding transaction |
| Sponsor/LSP channel contributions | Reconciled above from input cells and returned change |
| Consumer contribution | 0 shannons |
| Consumer spendable directional capacity | 100 CKB outgoing; 100 CKB incoming |
| Consumer reserved channel capital | 100 CKB per side |
| Received Fiber payments | 0 |
| Provider A/B payments | 0 |
| Payment pending amount / TLCs | 0; no pending TLCs in either channel at snapshot |
| Routing or settlement fees | None; no Fiber payment executed |
| Consumer wallet return / channel closure | Not performed |
| Recoverable channel capital | 800 CKB remains locked across the two live channels; cooperative close has not been qualified |
| Sponsored zero-CKB onboarding | PARTIAL: sponsor/LSP-funded capacity exists, but initial consumer CKB balance was not measured and no receive/spend was completed |

## Acceptance status

- Fresh native tenant: PASS.
- Real channel funding and reconciliation: PASS for the two recorded channels.
- Receive a real hosted hold invoice from sponsor: NOT RUN.
- Pay two independently controlled providers, including fractional CKB: NOT RUN.
- Reconcile post-payment balances: NOT APPLICABLE YET; the pre-payment channel snapshot is recorded above.
- Cooperative close/withdrawal and committed exit transaction: NOT RUN.
- Required negative checks: NOT RUN.

Reproduce the current channel and chain snapshot from WSL, without printing credentials: python3 scripts/verify-funded-channel-state.py --tenant-status-file /home/timot/.local/share/twillby/rc2-consumer-native-01/status.json --sponsor-token-file /mnt/c/Users/timot/Desktop/2026/CKB/Twillby/.runtime/secrets/node-operator-token.txt. The output is allowlisted to channel status, balances, transaction status, and cell capacity.

## Continuation update (2026-12-05)

This update supersedes the earlier open-channel snapshot above. The previous native consumer channel has since closed uncooperatively; its capital has not yet returned to a spendable CKB account.

### Failed incoming attempt and channel state

- Sponsor payment hash: `0x16f636c3048941aef63a7aada247102277e22a2e0814923e92c50681e85e6f0f`; invoice amount: 100000000 shannons (1 CKB). The hosted invoice is `Cancelled`; the sponsor's final payment status is `Failed`, error `TemporaryNodeFailure`. The final API-reported fee is 0 shannons; the initial route request included 500000 shannons (0.005 CKB) as its attempted routing fee. No receiver receipt or preimage was produced.
- Elapsed time from invoice creation to the recorded cancelled result was 360775 ms. The sponsor send RPC acknowledged in 71 ms; these are measurements of a failed attempt, not successful-payment timings.
- Consumer channel `0xbc2b53824367efb404b4972c9bcfc79967fb1837f9d880a5392b0c2cd2583cbf` now reports `Closed` with `UNCOOPERATIVE_REMOTE|WAITING_ONCHAIN_SETTLEMENT`. Its last signed balance snapshot remained 10000000000 shannons local and remote. One uncommitted inbound TLC remains, 100000000 shannons, status `Inbound:RemoteAnnounced`.
- The sponsor route channel `0x1dd8f2fdc1062862f8117354373f3e6ad727ecd0b1d442e30c6d5c5356ef8225` remains `ChannelReady`, with one corresponding outbound TLC for 100500000 shannons, status `Outbound:RemoveAckConfirmed`. Do not retry the same payment hash. The TLCs are not a settled balance transfer.
- The LSP log records a forceful close for the consumer channel. Independent Pudge RPC confirms transaction `0x5c4bd2c23b67e1d62ece2609adc68f1a3de0cf9f3270cfe83c8375f7fb137268` committed in block `0xf61d908b4729ee6fa26e87f096f50bc374400d65230964e1d7790500209d4864` at height `0x1633e4c`; one 39999999543-shannon output is live. The fee was 457 shannons. No final settlement or recovery transaction is recorded, so the 400 CKB funding output is not yet a completed withdrawal.
- Provider B remains a separate Hosted LSP tenant and its channel `0x76e19afa4255e390c9bba5aeae4c5277ae2f5e4f5eb485e9c679864d3959fbfa` is `ChannelReady` with 10000000000 shannons local and remote, no pending TLCs. Its 400 CKB funding transaction `0xca80c38e3634655ef6b7bab14a2b542a6dbbeaa480bd01accb02c558a0b4c48b` is committed, but it has not received a payment.
- The failed payment's diagnosed signing blocker is the SDK's bounded authorization expiry: the route's proposed TLC exceeded the then-approved expiry window, producing `new TLC is resolved, expired or outside authorized expiry bounds`. The native payment was not retried with the same hash. The later peer reestablishment timeout and force close are documented as separate runtime events; no claim is made that the expiry fix or channel recovery is qualified.

The sanitized final status is in `receipts/payment-lifecycle-incoming-final-reconciliation.json`; the original failed-attempt receipt remains unchanged as a time-of-attempt record.

### Current acceptance result

- Fresh browser consumer identity: NOT YET CREATED.
- Live funded consumer channel available for a new payment: NO; the existing native channel is waiting for on-chain settlement.
- Successful incoming Fiber payment: FAIL (one real attempt failed; no funds settled).
- Two independently controlled provider payments: NOT RUN.
- Post-payment ledger and pending-TLC reconciliation: FAIL / INCOMPLETE.
- Cooperative consumer withdrawal: NOT RUN. The committed uncooperative close is not a successful exit.
- Negative checks: NOT RUN.
- Sponsored zero-CKB onboarding: PARTIAL; sponsor/LSP-funded channel capital was provided, but consumer initial CKB was not measured and no receive/spend completed.

Current Payment lifecycle check result: **PARTIAL; acceptance criteria not met**. Preserve the failed hash and the pending TLCs; reconcile those exact operations before any further payment attempt.

## Latest chain and funding reconciliation (2026-12-05)

The separate Provider B channel was rechecked using tenant-scoped `list_channels(include_closed=true)` and direct Pudge RPC. Its funding transaction is committed, output 0 is live, and the channel is `ChannelReady` with 10000000000 shannons local and remote and no TLCs. This is a separate funded tenant, not evidence that the consumer received or spent funds.

The transaction inputs were independently resolved to their previous outputs and lock scripts. This reconciles the Provider B 400 CKB channel as follows:

| Item | Sponsor | Hosted LSP | Consumer |
|---|---:|---:|---:|
| Net contribution to Provider B channel | 20000000464 shannons | 20000000246 shannons | 0 |
| Net contribution in CKB | 200.00000464 | 200.00000246 | 0 |
| Funding fee | — | — | 710 shannons total |
| Funding output capacity | — | — | 40000000000 shannons |

Provider B receipt: `receipts/payment-lifecycle-provider-b-funding.json`. The three 400 CKB channel funding outputs (original consumer, sponsor route and Provider B) required 120000000000 shannons of capacity and 2130 shannons of funding fees. Across them, the sponsor's net debit was 60000001392 shannons and the LSP's net debit was 60000000738 shannons. This is capital committed to channels, not subsidy expenditure; no CKB was contributed by the consumer. The consumer's initial wallet balance was not measured.

Current Pudge status for the original consumer close output was independently rechecked: transaction `0x5c4bd2c23b67e1d62ece2609adc68f1a3de0cf9f3270cfe83c8375f7fb137268` is committed and output 0 remains live at 39999999543 shannons. Its 457-shannon close fee is known, but no settlement/recovery transaction has returned the output to a spendable account. The consumer and sponsor channels still show the matching 1 CKB / 1.005 CKB failed-payment TLC states; do not count those amounts as settled.

### Acceptance breakdown

- Fresh consumer identity and ready consumer channel: **PARTIAL**. The originally fresh native consumer channel is now closed pending settlement; Provider B is a distinct ready tenant but has not been used as the consumer in this lifecycle.
- Real funded CKB channel: **PASS** for the original and Provider B funding transactions.
- Successful incoming Fiber payment: **FAIL**. One sponsor payment attempt was made and failed with `TemporaryNodeFailure`; the consumer invoice was cancelled.
- Payments to two independent receiving destinations: **FAIL / NOT RUN**.
- Complete payment and channel reconciliation: **PARTIAL**. Contributor funding is reconciled; the failed TLC is still pending in channel state and no successful payment ledger exists.
- Verified cooperative withdrawal or completed settlement: **FAIL**. Only the uncooperative force-close transaction is committed; the resulting output remains live under the CommitmentLock.
- Invalid outgoing payment authorization: **PASS**. A zero-shannon `PaymentAuthorization` was rejected with HTTP 400 by the Provider B SDK agent; its channel remained `ChannelReady` with zero pending TLCs and no payment was submitted. See `receipts/payment-lifecycle-invalid-payment-authorization.json`.
- Insufficient inbound/outbound capacity, lost payment acknowledgement, browser reload during a pending payment, and concurrent signer-store mutation: **NOT RUN**.
- Sponsored zero-CKB onboarding: **PARTIAL**. Sponsor and LSP funded 200 CKB each into each observed 400 CKB channel. Consumer starting CKB was not measured, and no immediately usable receive/spend journey succeeded.

Payment lifecycle check remains **PARTIAL; acceptance criteria not met**.
