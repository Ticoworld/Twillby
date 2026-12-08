# TW-WO-006B development checkpoint

8 December 2026. Baseline private main and checkout matched
`e2b9a436d61988e3b0eff87fc1c1daa8ae588515`. The local Fiber source was
`b6f722f5a5459f56bc253547a713de69e4443b02` (v0.11.0-rc2).

## Live observations

- The retained product root and wallet configuration both returned HTTP 200 over
  public HTTPS. Product readiness returned 404 through the restricted ingress.
  The persistent hostnames did not resolve to a working HTTPS service.
- PostgreSQL, the Pudge native listeners, product, provider, treasury gateway,
  restricted ingress, wallet and separate coordination listeners were present.
  The retained Pudge product DB reported two paid rewards totaling 2,200,000
  shannons, 19 finished commerce agreements with zero reserved, 18 settled units,
  five failed units, and 13 settled and one failed treasury dispatch claim.
- All three registered browser enrollments point to the original temporary wallet
  origin. Scoped native listing found no channel for either r1 or r2. r1 retained
  a signed funding approval whose chain status was unknown. r3's funding
  transaction remained committed and scoped native listing showed cooperative
  closure. The closed record still returned a historical TLC entry. See the
  [committed withdrawal evidence](receipts/TW-WO-006A-remote-services-withdrawal-r3.json).
  The signed r1 approval and every signer profile remain preserved.
- No new native funding, payment, closure or signer recovery occurred during
  this checkpoint.

## Persistent ingress

`scripts/Invoke-TwillbyNamedTunnel.ps1` validates the two exact routes with the
installed cloudflared binary, rejects other hostnames through its catch-all,
and checks local product readiness, ingress, wallet identity and public HTTPS.
It starts the named connector in the foreground after both origin bindings
are ready, with metrics on loopback. Validation exercised both routes and the
catch-all with a fixture UUID. Stable hosts, DNS and connector restart are open.

The host has no Cloudflare management certificate. Owner sign-in is pending.
After sign-in, inventory tunnels and the two target DNS names before creating
the dedicated tunnel and DNS records. Use a separate protected config candidate
for the product and wallet. The product must set both the Better Auth base URL
and Twillby origin to the stable product origin. The product admission config
and wallet gateway must agree on the two new origins. Preserve the legacy
signer origin and test denial of cross-origin mutations even though the two
stable hosts share a parent. Keep the existing provider-side signature check
when switching the LiveKit Cloud destination to
`https://twillby.getmatterkeep.com/webhooks/livekit/pudge-provider`. Verify an
actual signed Cloud event at the provider before accepting the cutover.

## Subsidy and current lifecycle

New sponsored openings require a broker-side protected `sponsorAdmission`
object with an explicit `approvedEnrollments` UUID list and
`lifetimeBudgetShannons` string. Missing policy closes new subsidy admissions.
Existing openings remain readable and retain their funding and recovery claims.
The broker reserves 100.01 CKB of exposure per recorded intent for the configured
LSP, including historical rows. The reserve covers the 100 CKB contribution
and the upper bound imposed by the existing offline approval fee check. Native
root and member uniqueness and the single durable intent per enrollment
continue to constrain repeated claims. The operator still signs the exact
funding transaction independently. The budget scope is one broker ledger
and enrolled LSP and requires explicit oversight if those are replaced.

The full PostgreSQL migration chain through 033 accepted the one-time
ambiguous-to-acknowledged transition introduced in 032. Integration also
confirmed that a recovery claim cannot be cleared and that funding cannot be
claimed twice. In the disposable DB with simulated native RPC, a first
20-member burst admitted 3 new attempts against 2 already reserved.
A subsequent 50-member burst admitted zero because all five slots remained
reserved. Unapproved requests made no native calls in either burst.

| Modeled workload | Channel capital | Shared route | Principal required | Member CKB paid in | Sponsor principal subsidy |
| --- | ---: | ---: | ---: | ---: | ---: |
| 20 browser activations at 006A terms | 6,000 | 700 | 6,700 | 0 | 2,000 |
| 50 browser activations at 006A terms | 15,000 | 700 | 15,700 | 0 | 5,000 |
| 20 participants, 5 browser activations | 1,500 | 700 | 2,200 | 0 | 500 |
| 50 participants, 5 browser activations | 1,500 | 700 | 2,200 | 0 | 500 |

These are scenario calculations in CKB. The five-account scenarios assume
sponsored-only participation for other members and reuse of the observed
700 CKB route. Route bandwidth and sponsored-demand funding require workload
qualification. Each activated member starts with 0 CKB spendable and 100 CKB
peer-side inbound capacity before route constraints. The LSP has 200 CKB
principal per member channel under the modeled arrangement. Its actual capital
recovery depends on final channel balances and fees. The sponsor's reserve
can exit to the member and must be treated as subsidy exposure. Observed r3
fees were 710 shannons to open, 10,000 to route the earning payout and 528
for cooperative closure. New 20/50-member native payment, fee and capital
recovery measurements are open.

Member-funded activation, batched redemption, repeat channel generation and
safe retirement of an opening with an approved signed transaction require
further implementation or qualification. The current policy counts ambiguous,
expired and closed attempts conservatively toward lifetime exposure.

## Performance and recovery

The retained public wallet module took 1,980 ms to download and initialize in
one fresh local Chrome profile over external HTTPS. Two same-profile reloads
took 20 and 16 ms with zero WASM transfer. The measured gzip body was 1,756,592
bytes. The candidate Brotli payload for the same 3,669,840-byte module is
1,637,998 bytes, a 6.75% reduction relative to gzip. Unit tests verify both
encodings decode to identical bytes. Public cold/warm before-and-after
checkout, unlock, metering and Stop timing remains pending.

The candidate starts verified module initialization while a returning member
enters their phrase. Browser Performance entries expose module, vault unlock,
vault read, signer reopen, and wallet transport timings without transmitting
financial data or recording request bodies. The linked Fiber issue reports
history-dependent signing overhead on RC2. Pinned source has repeated full
signing-state loads, so the mechanism applies, while its share of Twillby's
observed latency is still unmeasured. See [Fiber issue 1834](https://github.com/nervosnetwork/fiber/issues/1834).

Pinned external funding initializes a bidirectional channel. The ordinary
one-way open RPC does not establish compatibility with the browser external
funding path. FiberContinuity's published scope is whole-node cold restoration
with zero active channels. Twillby's remote signer requires separate active
state continuity guarantees. See [FiberContinuity's project scope](https://talk.nervos.org/t/spark-program-fibercontinuity-browser-based-fiber-node-backup-and-recovery/11396).

Independent-device participation, persistent-origin financial qualification,
member-funded opening, funded-channel restoration, rollback detection,
unilateral exit, watchtower and live lost dispatch remain open. Use protected
fresh state for financial resilience testing.
