# Earnings and public testnet check public Pudge financial qualification

7 December 2026. B2 principal journeys are **real public-Pudge qualified** within
local Windows/WSL, operator-enrolled infrastructure. B3 public media/access is separate.

Runtime: official Fiber v0.11.0-rc2, commit b6f722f; actual public genesis
`0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606`,
Fibt/CKB. Application/provider financial source is
`01fece47a6ba908077089859fee30bce57cb1a16`; cancellation harness source is
`8376c5a2fddbeb3a65868b92d49086c5e27ade69` (application engine unchanged).
The failed pre-correction attempt at `44160b0` is preserved, not counted as a PASS.
All qualification requests required committed source and retained exact operation IDs.

| Journey/unit | Actual native payment hash | Amount / fee, shannons | Sender / receiver | Native status ms |
| --- | --- | --- | --- | --- |
| sponsored 1 | `0x2aa1005ff18b3806f4174d3a8543d28e5cbad35cf7644b74f1d4fd588a6cdfb2` | 110000 / 0 | Success / Paid | 164 |
| contribution reward | `0x263be91cdb19fff9941c9929586be722502235bd53a432ce92e7f72800241c3b` | 200000 / 200 | Success / Paid | 413 |
| personal 1 | `0x855a67781195340f3f947d137273d6eebe4a26d8089164250314d76f889c1cb7` | 110000 / 0 | Success / Paid | 183 |
| meteredCap 1 | `0x22165fe669fd34b066d431999e7f4264ea6fd582db53e7718c5124dc88a9aa7a` | 100000 / 0 | Success / Paid | 192 |
| meteredCap 2 | `0xc75143396be567b26fe7a8cb6230ac7d1ea2b75322c861e709023dfbe6c3e47e` | 100000 / 0 | Success / Paid | 205 |
| meteredCap 3 | `0xf9cc8b5b41c549dc0273b5873a5d4a1dfaef99add015919c80da5c6d417f6d1d` | 100000 / 0 | Success / Paid | 189 |
| meteredStop 1 | `0x4049766f77b3d32e250b27a043e7b9974293a4cc3d8c2f37fcd497c28c5f56f8` | 100000 / 0 | Success / Paid | 187 |
| review 1 | `0x2b6d0471764d735c7ba1a99c4e701b05133a8e5de1f2faaf1765e74a6a444838` | 200000 / 0 | Success / Paid | 121745 |
| cancel 1 | `0x677b49c06922137684f589c6e4f1590b63480af8265d1135367649b443680823` | 200000 / 0 | Failed / Cancelled | 3057 |

Native status duration is last_updated_at minus created_at. The accepted Review
includes about two minutes awaiting human acceptance/qualifier correction; it is not
an ordinary immediate-payment latency. The cancelled Review includes its funded hold.
Do not infer public-network throughput/reliability from these few samples.

Eight payments settled, totalling 1020000 shannons (0.0102 CKB), with 200 shannons
actual forwarding fees. One separately funded 200000-shannon Review was cancelled;
its payer local balance was exactly restored, its reservation released only after
sender Failed / receiver Cancelled and no unresolved TLC remained. Three metered
units exhausted the first Session's unit cap; a second Session settled one unit and
Stop released unused spending authority. Actual LiveKit provider-observed usage and
checkpoint delivery are retained, using synthetic browser audio over real local WebRTC.
This is not public media/ICE qualification or evidence of a human-market transaction.

A separate sponsored guest never connected a payment account. The earning member's
initial native off-chain balance was zero despite on-chain faucet funds. Its personal
purchase was actually rejected before reward receipt. The approved contribution reward
then increased native capacity to 200000; personal purchase left 90000, without a
community debit. The owner approved through the separate localhost authority, not a
first-party permission form. It is an operator-run native account, not a browser signer.

The status-only audit verified exact invoice currency/destination/hash/amount, sender
and independent receiver outcomes, a single exact claim per sponsored/reward dispatch,
immutable signed owner grant and a cryptographically verified fresh owner receipt.
It verified Session consumption evidence, resource/review delivery, zero remaining
programme holds and native balance conservation across treasury/provider/member.

| Native account | Before, shannons | After, shannons |
| --- | ---: | ---: |
| treasury | 90000000000 | 89999089800 |
| provider | 20000000000 | 20000820200 |
| member | 0 | 90000 |

Final programme spent is 910200 shannons including the forwarding fee; reserved and
task_reserved are zero. The member retains 90000 shannons. The router/provider earned
the nonzero 200-shannon forwarding fee on the two-hop reward; direct paths charged zero.
Routes are fresh locally peered nodes on public CKB, not external LSP/routing-market
interoperability. Liquidity was ample (initial treasury 900 CKB, provider 100 CKB on
each route); capital efficiency or general public-peer reliability is not established.

Faucet claims, public contract cells and committed live channel funding outputs are
in the [infrastructure receipt](receipts/public-testnet-pudge-infrastructure-r1.json).
Channel opening charged 710 shannons per funding transaction, separate from Fiber fees.
Member on-chain/channel reserve contributions are not counted as spending balance.

Failures remain visible: peer Init race; missing explicit official contract entries,
corrected only on fresh zero-channel nodes with unchanged keys; restricted queue
bootstrap failure; optional non-loopback closure observer rejected by its guard;
public invoice minimum mismatch; and the qualifier's wrong `accept` action corrected
to the existing `settle` action on the original held Review. No failing test or native
network guard was disabled. No historical failed payment hash/preimage was reused.
No financial liability was released from elapsed invoice/TLC time alone.

Pudge requires final invoice TLC delta >=9600000 ms in pinned RC2; the provider now
selects that network-specific minimum, retaining the accepted devnet setting. Human
Review deadlines stay <=300 seconds with safety margin. Natural TLC expiry, lost-ack
recovery, disputes/fairness, browser recovery and capital/concurrency improvements
remain active subsequent objectives, not silently completed or abandoned.

[Full sanitized journey and independent terminal audit](receipts/public-testnet-public-pudge-r1.json).
