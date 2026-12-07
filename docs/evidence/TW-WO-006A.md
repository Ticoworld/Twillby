# TW-WO-006A — remote member-owned economy (in progress)

Baseline `28c6014e032b2d20e6366497becf995ebb91b973`. The accepted public Pudge and
LiveKit Cloud application remain the fallback. Overall 006A is incomplete.

## First browser receiving checkpoint

Source `6595a16` adds tenant-only transport and browser-owned exit-lock derivation;
`6975f6f` pins funding qualification; actual receiving uses `d447710`. Pinned official
SDK source is `b6f722f5a5459f56bc253547a713de69e4443b02`, unchanged. See the
[sanitized read-only audit](receipts/TW-WO-006A-browser-devnet-r1.json).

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
