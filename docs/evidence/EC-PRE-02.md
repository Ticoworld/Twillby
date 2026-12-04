# EC-PRE-02 economic lifecycle evidence

Result: PARTIAL; acceptance criteria not met. Current snapshot: 2026-12-04. This update supersedes the earlier record that reported no tenant or funded channel.

## Fresh identity and runtime

- A fresh native RootSigner tenant was registered: eae29cfcd715b72409d25c36ab1f88b0746d267b3ff0090746232f442c55026c. It has no previous tenant or live channel state. This is not the separate ephemeral identity used by the browser-local persistence harness.
- Current tenant channel: 0xbc2b53824367efb404b4972c9bcfc79967fb1837f9d880a5392b0c2cd2583cbf, state ChannelReady, enabled, no pending TLCs, outpoint 0x7d4b5be5b1292441c0c4234016924c9960e09f9ce5a300ac093d6ea95f5de945:0.
- Independent Pudge RPC returned the transaction committed in block 0xa707c610fd35ca2a9ce1de6dde292b58ec0b8b768a503677b17d7caca18119f5 and the channel funding cell live at 400 CKB.
- The independent sponsor has a ChannelReady 400 CKB channel to the Hosted LSP public node, ID 0x1dd8f2fdc1062862f8117354373f3e6ad727ecd0b1d442e30c6d5c5356ef8225, with 100 CKB local and remote balances and no pending TLCs.

## Funding and capital reconciliation

Amounts below are integer shannons (1 CKB = 100,000,000 shannons). The source locks were mapped to sponsor and LSP node_info default funding locks. The complete sanitized transaction references and status snapshot are in receipts/EC-PRE-02-channel-funding.json.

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
