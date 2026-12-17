# Remote accounts check — remote member-owned economy

Accepted within the public Pudge boundary using local Chrome over external HTTPS.
The r3 journey qualified member funding, receipt of earnings, cross-community
spending, bounded Sessions, accepted and cancelled Reviews, and cooperative
withdrawal. Device independence, cross-device active-channel restoration,
rollback protection, unilateral exit and watchtower coverage remain open.

Historical implementation baseline `28c6014e032b2d20e6366497becf995ebb91b973`.
Each checkpoint below retains its original source and evidence.

## First browser receiving checkpoint

Source `6595a16` adds tenant-only transport and browser-owned exit-lock derivation;
`6975f6f` pins funding qualification; actual receiving uses `d447710`. Pinned official
SDK source is `b6f722f5a5459f56bc253547a713de69e4443b02`, unchanged. See the
[sanitized read-only audit](receipts/remote-accounts-browser-devnet-r1.json).

A fresh Chrome profile created root identity
`02097ff24bc37318f2c653f2cf259438a76c485567fd595efe35ca1ab0773acab0` and tenant
`9beb41727922e39a868834305b19ea143ab5d6ea33f3571183a382d5a5d536b1`.
It retained the browser channel signer and separately generated withdrawal key.
The latter differs from the sponsor funding/change key. Root/exit keys and incoming
preimage stayed in the browser; the root backup is encrypted locally. Strict SDK
storage and exclusive Web Lock remained enabled. No active-channel recovery from
a root backup alone is claimed.

Funding transaction
`0x05a56288cb3baccae1a78267247e89c14dd58e3de6c76548dd1937037b491da0`
committed on isolated devnet genesis
`0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19`.
Channel `0x10b344cda38e0b34a4e944d758018a8468212b64ad33e5bde2ce6f87f4801efc`
was ready with exactly zero member off-chain balance and 100 CKB inbound liquidity.
Sponsor supplied 100 CKB, LSP 200 CKB; the 300 CKB funding output includes two
100 CKB reserves. Opening fee was 710 shannons. These are locked test-capital
contributions, not member spending money or a capital-efficiency claim.

Payment `0xd03651117df3cda9e7f466de2c9fc392e2769606a70ad84c30b00f6e76a109af`
transferred 2000000 shannons (0.02 CKB), with 10000 shannons actual forwarding fee.
The unchanged SDK verified live funding, independent chain median time and protected
local/peer commitments before release. Local protection reference is version 2,
transaction `0x723200357009195627b8e72bad3c67cec6238787b1e2b112d361509ef08239e4`.
Sender Success, tenant invoice Paid and independent native LSP delivery `succeeded`
agree. The member balance became 2000000 and the receiving TLC cleared. Peer snapshots
and native timing fields are in the receipt; native latency was 6926 ms including
the automated manual-review clicks. This was an operator-authorized native
qualification transfer, not a product-approved contribution/reward payout or service
fulfillment. It does not qualify the principal remote economy journey.

Reload retained identity/channel state. A second browser tab could not acquire the
live signer; after the first tab closed it acquired the lock with the same identity.
A root-only attempt against an empty store failed with `signer store is not initialized`.
These are local-browser tests, not cross-device or rollback/recovery qualification.

## Preserved failures and current work

The LSP automatic acceptance minimum rejected the intended 100 CKB contribution from
automatic acceptance. Its exact pending peer/tenant was verified and privately
accepted with 200 CKB, then the original SDK opening intent resumed. No second opening
was created. One harness attempt clicked an already-disabled registration button;
that timeout made no new registration/funding request. The default sponsor binary
lacked the devnet flag; the retained devnet signer binary matched tracked source and
signed only after independent input/debit checks. Initial funding readiness timed out
while the local development chain was idle. Eight ordinary development blocks committed
and confirmed the existing transaction without resubmission or clock modification.
An already-broadcast historical close also progressed with ordinary block production;
no historical close/recovery request, signer reset or retained preimage release occurred.

Outbound fixture at `a02ebae` failed route discovery without a TLC. Source `0392db5`
adds explicit enrolled-LSP trampoline routing and compatible provider invoices.
The first failed hash `0x855de30d979b45432490b324fe95c98aaaf434ec905b417886388ad8ee0e0a82`
was not replayed; only its new unpaid fixture invoice was cancelled. The fresh routed
hash `0x92f63c13052d8d573d65317ea8ed361443cf9f4deba732441f3b0a4a669bc7c5`
then exposed a pre-existing client error: an authorization for 2000000 (invoice plus
maximum fee) did not match the actual first-hop TLC of 1005000 (invoice plus 5000
quoted fee). The SDK rejected it. That authorization cannot safely be replaced.
Its unresolved TLC, profile and state are retained; no outgoing settlement/exit PASS
is claimed and no blind retry, state rollback or authorization weakening is used.

The corrected adapter persists user-approved invoice/fee bounds before dispatch,
checks the native quote against them, then authorizes the exact fee-inclusive debit.
SDK transaction/nonce/commitment verification and manual confirmation still apply.
Fresh qualification state is being used to test that correction independently.
Admission tickets separately bind authenticated member, product/wallet origins,
network, root, request nonce, receipt key and exit script. They do not authorize
funding or payments; live authenticated registration/provisioning remains pending.

Remote HTTPS/WSS onboarding, actual contribution rewards, cross-community purchases,
personal Sessions/Reviews, scoped signed receipts, safe withdrawal, public Pudge and
external-device acceptance remain unqualified. Root backup alone, active-channel
rollback/cross-profile recovery, unilateral exit and watchtower guarantees are not
advertised. Existing subsequent objectives remain active before the hackathon.

The next isolated fixture received into zero spending balance at `aa1032b`, but its
outbound TLC expiry was 2026-12-16 22:31:58.258 UTC (about 9.3 days). The unchanged
SDK rejected that as outside the locally approved seven-day bound. Pinned RC2's
`MAX_PAYMENT_TLC_EXPIRY_LIMIT` is fourteen days and its route planner honors an explicit
`tlc_expiry_limit`. The corrected request now sends a 24-hour limit and the wallet
checks the same ceiling; it does not increase authorization to match an unsafe quote.
The second fixture's hash/state remain preserved without resending. No outbound PASS.

A fresh official RC2 Hosted LSP is now running privately on Pudge RPC 18614/P2P 18644,
using the same verified official contract manifest as 005B. Existing Pudge services,
LiveKit, native identities and databases were not restarted. Native LSP identity is
`030e75698408ab65f7c8746d82f7e36be470ab1a46110afcfae76ee425783a51a8`.
Registration/observer/channel roles are private and expire after twelve hours; tenant
signing keys are still created only by browsers. The official faucet supplied 10000
Pudge CKB once to
`ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqvlvl9ch8nksgv4t627md83v702t02kl2ckadjs4`.
Transaction `0xc55d58f4cd7608fba8b8fd959a1c387242769fc8155810a1b2e5826049ff7bdd`
is independently committed with the exact owned live output. This is LSP on-chain
bootstrap capital, not a funded member balance or a public account journey. No real
money was spent and no new Pudge channel has yet been funded. The old prefix-fallback
runtime is retained; no experimental fork was integrated.

## Fresh r3 receive, spend and cooperative exit

Read-only audit: `receipts/remote-accounts-browser-devnet-r3.json`. Runtime is official
RC2 on isolated devnet with the exact pinned SDK. Initial member spending balance
was zero; sponsor/LSP supplied 100/200 CKB, including two 100 CKB reserves and
100 CKB initial inbound capacity. Opening fee: 710 shannons.

- Receive `0xeeed15cf0269a1b426d63d87e927ef6d8d17e83f1290c4b999f74680223eb511`:
  2000000 shannons, sender Success, receiver Paid, LSP delivery succeeded. SDK
  independent claimability preceded preimage release. Actual forwarding fee: 10000.
- Spend `0x2544d3df5e795b7e62a538585def0fbb3d4e5ca0b9c1cb59fbb3fb0495ed2edb`:
  1000000 shannons plus 5000 fee, sender Success and receiver Paid. The final SDK
  channel has 995000 shannons and zero pending TLCs. Dispatch source `ad66e7b`;
  fulfillment reconciliation source `185d38e` resumed that hash without resending.
- Close `0x49b3b3bef00303f06196301ac3b28cef8052f1430ff425b38473cd047bcc1285`:
  committed, exact funding input consumed; a live member-owned output contains
  10000994472 shannons (100 CKB reserve + 995000 earnings remainder - 528 close fee).
  Close request source `cde6dd7`; read-only exit verifier source `4a604b9`.

This is a local browser SDK/native-invoice qualification. There was no contribution
approval or independent digital fulfillment, so this does not qualify the principal
product journey. Native balance snapshots and SDK claimability evidence are included
in the receipt; this candidate has no application reward liability. The r1/r2 pending
TLCs and protected profiles remain unchanged and are excluded from r3 capital totals.

The first r3 opening ran out of LSP capital and failed before funding. After an exact
500 CKB isolated-devnet LSP capital top-up, the SDK retired only the rejected unbound
opening and retained the same root with a new channel signer. This extra experimental
capital is not a per-member onboarding requirement. The close harness exposed a
concurrent mutable WASM borrow; actor serialization at `4c51f8f` fixes it. The already
signed close was observed in the mempool, then committed with ordinary devnet blocks;
no second shutdown was dispatched. An output check initially compared JSON property
order and falsely rejected the committed output; semantic script comparison fixed it.

Reload and exclusive same-profile tab handoff passed; root-only restore failed as
required. The older r3 wallet lacks the newly persisted funding descriptor, so its
exit used the qualification-side funding/mempool proof. Self-service remote exit,
cross-device restoration, rollback protection, unilateral exit and watchtower
guarantees remain unqualified. Local signed-invoice WASM checks pass for a real
retained invoice and reject wrong currency, expiry, future timestamp, invalid clock
and altered encoding without native RPC or a payment.

## Public HTTPS account connection stage

Receipt: `receipts/remote-accounts-remote-onboarding-r1.json`. This is actual product
signup, invitation join and account connection through public HTTPS, with the
separate wallet origin `https://thru-rescue-emphasis-dust.trycloudflare.com`.
The registered browser root is
`02a322403a79674589b0b7b72043dc7ee6a376d2ffb928648416be6d4bb3cb77b5`, tenant
`a9b6dd20d7d9479385da16ddde0b170f11372ae3521af2e639e4f35980cbe87e`, native
invoice destination `0244765d17d2d12e8b319254b04f3373db7c54b0fb691187bb140342c5ea791171`.
Initial channel count and off-chain spending balance are zero. The product labels
receiving as provisioning; no funds or financial payments were dispatched here.
Reload/unlock retains the same root and tenant. Browser keys stay in the encrypted
wallet-origin store. The product receives only public enrollment receipts and the
member's signature over the approved identity; it receives no tenant capability.

Sources progress from `5fec171` through the RC2 proof correction `3efddf0` and final
readiness/reload check `e1a2c15`. Two test-selector races are retained in the receipt.
The first actual proof was rejected before native dispatch because RC2 serializes
its timestamp as a hex string. The corrected validator preserves the exact signed
proof and bounds its normalized time; the same root resumed with a fresh nonce.
The product's existing financial rows were unchanged by additive migrations 028–030.
Application DDL remained prohibited: migration used the separate operator role and
granted only SELECT/INSERT on the two new product enrollment tables.

The relay was observed down; the owner restarted it manually, and its Pudge genesis
was reverified. Only the failed new wallet gateway and the idle Express app were
reloaded. Existing native nodes, identities, funded channels, LiveKit and historical
liabilities were retained. The wallet gateway rejects administrative/secret paths;
its service ledger and ingress are separate. This stage used local Chrome over
external HTTPS, not an independent external device. At this stage channel provisioning, earnings, personal commerce and exit had yet
to be tested. The r3 results follow.

The public Pudge browser funded a cross-community resource from its contribution
earnings. The member channel went from 2,000,000 to 1,869,350 shannons. The
provider received 130,000 shannons and the routing fee was 650 shannons.
Both programme budgets and treasury capacity were unchanged. The independent
provider reported Paid and delivered the published resource. The original
purchase expired before dispatch. The browser signed a receipt only after
checking the original hash against its local state and native tenant RPC.
See [the purchase receipt](receipts/remote-accounts-remote-personal-purchase-r3.json).

The same public Pudge wallet paid three capped Session units for 301,500 shannons
and stopped a separate Session after one 100,500-shannon charge. LiveKit Cloud
independently observed both participants and the host's published synthetic audio.
The final capped charge reconciled after reopening the same wallet profile.
The accepted Review debited 201,000 shannons. The cancelled Review had a funded
hold and restored the payer's capacity with zero fee. RC2 requested a signed
refund commitment before reporting terminal sender failure. The wallet required
explicit approval for the exact return and retained the liability until both
native sides and the member receipt confirmed it.

The member then cooperatively withdrew 10,001,265,822 shannons to the CKB lock
derived from its local key. The opening reserve contributed 10,000,000,000
shannons to that output and the close fee was 528 shannons. An independent Pudge
RPC confirmed the committed spend of the original funding cell and the live
member output. Reload, exclusive same-profile tab handoff and local export of
the matching on-chain key passed. A root key alone cannot restore a funded
channel. Active-channel backup restoration, rollback protection, unilateral
exit, watchtower coverage and independent external-device testing remain open.
See [service and withdrawal receipts](receipts/remote-accounts-remote-services-withdrawal-r3.json).
