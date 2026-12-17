# Development check development checkpoint

8 December 2026. Baseline private main and checkout matched
`e2b9a436d61988e3b0eff87fc1c1daa8ae588515`. The local Fiber source was
`b6f722f5a5459f56bc253547a713de69e4443b02` (v0.11.0-rc2).

## Initial observations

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
  [committed withdrawal evidence](receipts/remote-accounts-remote-services-withdrawal-r3.json).
  The signed r1 approval and every signer profile remain preserved.
- No new native funding, payment, closure or signer recovery occurred during
  this checkpoint.

## Persistent ingress

The dedicated `twillby` Named Tunnel serves
[the Twillby product](https://twillby.getmatterkeep.com/) and
[the independent wallet](https://twillby-wallet.getmatterkeep.com/account).
Cloudflare inventory returned no active named tunnels before creation. Both
target DNS names returned NXDOMAIN. Cloudflare created only the two requested
CNAMEs with overwrite disabled. Matterkeep apex and www returned HTTP 200 after
publication. The account certificate and tunnel-specific credential have local
ACLs limited to the Windows owner and SYSTEM. The connector uses its own
credential file with metrics on loopback.

The persistent product, restricted ingress, wallet and private owner listener
use loopback ports 18934–18937. The legacy listeners and temporary connectors
remain in place. The new wallet checks both stored enrollment origin bindings
for tenant transport and private operation admission. New sponsor requests start
with a closed subsidy policy. The shared durable worker uses the bound grant
origin for personal reconciliation. The account database and existing wallet
stores were retained. Startup recovered expired Pudge service tokens with
unchanged scopes. No native node was restarted.

Use `scripts/Start-TwillbyPersistentWallet.ps1` for the wallet, then
`scripts/Invoke-TwillbyTest.ps1` with `start-pudge-persistent-app` and
`start-pudge-persistent-ingress` for missing product listeners. Use
`scripts/Invoke-TwillbyNamedTunnel.ps1 -Action Health` for status and `-Action Run`
with the dedicated tunnel UUID for the connector. The controlled restart of the
connector recovered both public HTTPS origins with their original stable names.
The application and wallet still depend on this host and private WSL services.

Local Chrome over external HTTPS verified registration, a Secure HttpOnly
host-only session cookie, cross-origin mutation denial and private path
exclusion. Chrome used a resolver mapping to a public Cloudflare DNS answer
after the host resolver cached a negative answer. TLS verification remained
enabled. Fresh local wallet creation took 3,986 ms. Warm unlock took 256 ms
end to end and 125 ms within the wallet's unlock measure. The browser's
initial module response carried 1,756,592 encoded bytes in 3,721 ms. The
public browser run observed gzip on this route. Public Brotli delivery and
repeat performance comparisons remain open.

The LiveKit Cloud project lists both the legacy destination and the stable
destination at `https://twillby.getmatterkeep.com/webhooks/livekit/pudge-provider`.
Both use the existing provider signing key. A LiveKit Cloud dashboard
`room_started` test addressed to the stable destination reached the provider
on 8 December 2026 at 06:14:28.697 UTC. The provider recorded
`EV_eugWmGhovZmm` after verifying the signature and body. The test event is
Cloud-generated. Participant and paid media events on the stable route
remain a separate qualification. The unsigned request was rejected.

A fresh member joined an existing programme and bought a sponsored resource
over the persistent product origin without a payment account. The first attempt
was rejected before dispatch because the cap omitted part of the configured fee
allowance. The second used a 120,000-shannon cap. Actual settlement was 110,000
shannons with zero fee. Native sender Success, provider Paid, delivered resource
and zero remaining programme reservation agreed. Native sender duration was
156 ms. Application unit creation to finalization was about 7 seconds.
Payment hash `0xd174458f9f1e8aa3ea434560ce1172d3009cccc8bf39ad67d3a4204034987e75`.
Qualification used deployed application code from `54f869b`.

An independent browser profile on the same workstation also enrolled a fresh
unfunded wallet via the persistent product and wallet origins. Product account
binding, native tenant registration, scoped channel listing and same-profile
reload passed. Native listed zero channels. The legacy product and wallet each
recovered with renewed scoped credentials at their original URLs. This run
did not activate a second funded browser channel.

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

Member-funded opening is implemented behind protected per-enrollment
`memberFundingLocks`. The approved external lock supplies 100 CKB plus its
share of the opening fee. The independently verified exit lock still belongs
to the browser. After both opening recovery signatures are verified, the
wallet exports the original transaction and accepts an externally signed JSON
with identical transaction terms. The broker verifies that only witnesses
changed and claims submission once. Native funds and witness validation
remain to be qualified. The test used PostgreSQL with simulated native RPC.

The pinned SDK can allocate a fresh pending signer and retains previous
channel bindings. The product still has one immutable provisioning row per
enrollment. Repeat opening requires durable generation binding and verified
terminal evidence before enabling another opening. Batched redemption and
safe retirement of an opening with an approved signed transaction remain open. The current policy counts ambiguous,
expired and closed attempts conservatively toward lifetime exposure.

The first public member-funded retry preserved the enrollment and archived the
previous unfunded opening after Fiber accepted abandonment. The replacement
verified both initial commitments. UTXO Global opened its approval prompt but
reported that it required two sealing contents and received one. The two
inputs use locks controlled separately by the member and LSP. The signing
handoff received no signed transaction. Independent Pudge RPC showed both
inputs live and no funding transaction.

### Faucet-funded qualification

An independently controlled local CKB signer received a 10,000 CKB Pudge
faucet output. The funding transaction used only that plain member input and
one LSP input. The local signer verified the member witness before the broker
accepted the exact transaction. The member contributed 100 CKB and paid
464 shannons. The channel locked 300 CKB and the total opening fee was
710 shannons. The original UTXO Global attempts remain archived.

Pudge committed funding transaction
`0x088dd86e6b51fd63ad59a27255742cad0418a168ba5085cb72b9026ec5502a1c`.
The channel reached ChannelReady with zero initial spendable balance. The
treasury then paid an independent receiving invoice for 0.02 CKB, with a
10,000-shannon sender fee. The wallet reported Paid, 0.02 CKB in spendable
balance and zero in-flight transfers. The payment hash was
`0xbff6da0627d3a2c3f74d32125dd4517b9e4ac6493a8c0797c7ac3f9c5249df1b`.

The browser automation reset lost the test wallet's unlock phrase. Opening the
wallet from the released consumer app then required that phrase. The encrypted
profile and funded channel are retained. Personal spending, cooperative
withdrawal and a replacement after funded closure remain unqualified for this
account. The local funding signer controls its on-chain change separately.

For consumer onboarding, sponsored access is available on the public release
before account activation. A candidate self-funded path is a wallet transfer to
a dedicated member-controlled CKB address with single-lock inputs, followed by
exact partial signing of the reviewed Fiber opening under that member's control.
The member would still pay the channel reserve and opening fee. The transfer
would add a chain confirmation and its own fee. Browser control of the funding
address and safe recovery need qualification before release of that flow.

The original encrypted signer was retained. The local qualification artifacts
contain no matching persisted unlock phrase. The new qualification harness
stores its credential under Windows DPAPI before opening Chrome. Two separate
processes verified that the test member, root public key and tenant were
unchanged after closing and reopening the isolated profile. A subsequent
member-funded opening reached ChannelReady using the faucet wallet's change.

The new receiving attempt remains under reconciliation. Fiber recorded the
original payment as in flight while the browser signer refused an inbound TLC
expiring December 19, 2026 at 04:31:53 UTC, beyond the seven-day authorization
window. The original invoice was cancelled and its TLC remained pending.
The payment hash was preserved and the client resumed observation without
redispatching. The qualification sender now requests a six-day route cap for
fresh invoices. Personal spending,
withdrawal, repeat opening after funded closure and end-to-end timing for
this profile remain pending.

A subsequent scoped observation found both funded channels in ChannelReady.
The original invoice remained Cancelled and the payer remained Inflight.
The recoverable test channel still carried the original RemoteAnnounced TLC.
The pinned runtime exposes manual TLC removal through its development RPC,
which is excluded from tenant transport. No terminal reconciliation was recorded.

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
financial data or recording request bodies. The wallet skips native lookups for terminal
payments after verifying and persisting the exact outcome, fee and TLC removal.
A public personal-payment latency comparison remains open. The linked Fiber issue reports
history-dependent signing overhead on RC2. Pinned source has repeated full
signing-state loads, so the mechanism applies, while its share of Twillby's
observed latency is still unmeasured. See [Fiber issue 1834](https://github.com/nervosnetwork/fiber/issues/1834).

Pinned external funding initializes a bidirectional channel. The ordinary
one-way open RPC does not establish compatibility with the browser external
funding path. FiberContinuity's published scope is whole-node cold restoration
with zero active channels. Twillby's remote signer requires separate active
state continuity guarantees. See [FiberContinuity's project scope](https://talk.nervos.org/t/spark-program-fibercontinuity-browser-based-fiber-node-backup-and-recovery/11396).

Independent-device participation, persistent-origin personal financial qualification,
member-funded opening, funded-channel restoration, rollback detection,
unilateral exit, watchtower and live lost dispatch remain open. Use protected
fresh state for financial resilience testing.

## Persistent paid Session

A new sponsored Session completed on the stable product origin using two
local Chrome profiles with synthetic audio and LiveKit Cloud. The provider
and member each observed a live remote audio track. Pudge settled one unit
for 100,000 shannons with zero fee under a 330,000-shannon cap. Native sender
Success and provider Paid agreed for
`0xde101182c3159515224d78fbd72f37e0863b0fa788a510e599ea20b77bd25426`.
Stop returned the agreement to zero reserved, retired the Cloud room, and
blocked a new media token with HTTP 409. The full qualification record
remains in protected runtime storage. This test exercised sponsored
metering and does not measure personal payment speed or independent-device use.

## Repeat opening candidate

PostgreSQL migration 034 retains each funding claim and its channel
generation. A replacement requires a scoped Fiber confirmation of the
original cooperative closure and an independently committed CKB
transaction spending the original funding output to the enrolled
withdrawal lock. A replacement uses member funding and fresh signing
material. The wallet retains withdrawal history and existing signer
state. The PostgreSQL integration suite exercised refusal before chain
commitment, refusal of a second subsidy and rejection of funding replay
against the retired generation with simulated native RPC.
The migration and replacement flow await live Pudge qualification.

JoyID uses its own CKB lock and CCC preparation can add cell dependencies.
Current member funding admits the standard CKB secp256k1 lock and only
allows witness changes. The manual signing route remains available for
an eligible owner-controlled testnet funding address.

## Sponsored route isolation

The candidate caps sponsored checkout by the existing physical ledger balance and the largest verified CKB channel to the selected provider. Pending transfers disqualify their channel from new sends. A second eligible route may be examined only after a definitive pre-dispatch rejection. An ambiguous result stops selection and retains the original claim for reconciliation.

Live observation found one channel at the admitted treasury, with an unresolved transfer. Clean channels on the provider and member nodes belong to different payment accounts. No alternate liquidity path has been qualified for this treasury on Pudge.


### Dedicated Pudge commerce channel

The admitted treasury and provider opened one additional channel with
200 CKB each. Its funding transaction
`0x6b8f2e741a5e5ba47a8d254dbed49bb41e0eaab9f919b90e55b7793c38a6463d`
committed with 400 CKB locked and 710 shannons in fees. Each side initially
had 100 CKB spendable. The original treasury channel retained its unresolved
TLC and the new channel became ready on both peers. The live gateway pins
direct commerce to the new channel under the same physical treasury and
canonical reservation ledger.

Reward route selection excludes the dedicated commerce channel. New hosted
trampoline rewards remain unavailable in this deployment because the pinned
runtime cannot constrain that API to a specific first hop. Original reward
claims remain observable through reconciliation. The new commerce channel
settled the fresh Planner purchase while the original transfer remained
Inflight and its invoice Cancelled.

### Explicit reward route investigation

On December 8, 2026, a read-only `build_router` call on the pinned Pudge
treasury built the two hops on the original route to the Hosted LSP.
Appending the recoverable wallet's enrolled invoice key returned
`PathFind error: no path found`, both with its exact funding outpoint and
with only its key. The provider's view gave the same result from one hop
closer. These calls did not dispatch a payment. The original treasury and
provider-to-LSP channels still showed pending TLCs.

At Fiber commit `b6f722f5a5459f56bc253547a713de69e4443b02`,
`NetworkGraph::build_path` selects each hop from the sender's channel graph,
and `validate_explicit_route` requires an enabled graph entry for every
outpoint and direction. Supplying the tenant outpoint cannot add its private
channel to another node's graph. `SendPaymentWithRouterCommand` clears
trampoline hops when it installs the explicit route. The trampoline RPC
accepts a list of trampoline nodes and optional hop hints, but has no
mandatory first-channel parameter. A route ending at the LSP only does
not pay the member's invoice.

An isolated reward payer with a sole first hop to the Hosted LSP could
constrain trampoline channel selection by topology. That candidate would
require separate admitted liquidity, canonical reservations and a fresh
invoice with settlement inside the existing signer expiry window. It has
no demonstrated effect on an existing in-flight transfer and remains
unqualified. The commerce channel is excluded from reward dispatch.

The original transfer `0x1919d13a1bae0fcc87a636f3398be94dc74a08070c85fdf545518142ccaf19ca`
still showed Inflight at the sender, Cancelled at the receiver invoice,
and RemoteAnnounced on the receiver channel. The native TLC's displayed
expiry was December 19, 2026 at 04:31:53 UTC. Expiry alone is insufficient
to establish terminal reconciliation. The protected browser profile
reopened over the persistent wallet origin with the same enrolled
identity and zero spendable CKB. The other funded profile still had
0.02 CKB and requires its original unlock phrase. Both signer stores
and funding transactions were retained.

This checkpoint verifies route construction, account reopening and the
unresolved state on public Pudge. Reward receipt, personal Planner
settlement, cooperative withdrawal and repeat activation for the
recoverable profile still require live qualification.

### Dedicated reward payer on isolated devnet

[Fiber issue #1696](https://github.com/nervosnetwork/fiber/issues/1696)
remains open. The report describes the graph validation observed on Pudge.
In the pinned source, explicit routes require a graph entry for every edge.
The Hosted LSP adds its public-node trampoline hint to a hosted invoice.
The payer routes to the LSP, and the LSP reaches the tenant over its local
private channel. The first-channel constraint in this candidate comes from
the payer having exactly one channel.

The candidate uses a separate physical treasury identity and the existing
canonical PostgreSQL ledger and authority registry. A fresh programme can
enroll the payer under its own physical account with `rewardOnly: true` in
the protected enrolled-route configuration. Each payout still requires
its exact durable claim, and programme allocations, holds and settled fees
use the existing ledger. The gateway advertises zero sponsored capacity
for this identity. It refuses new reward sends when the payer identity or
network differs, any other active channel or opening is visible, or the
configured channel has an unresolved TLC or insufficient capacity. Native
channel administration is separate from the gateway. Operating this payer
requires keeping channel acceptance and opening under exclusive operator
control. Existing programmes and claims stay bound to their original
physical accounts.

The retained RC2 devnet executable settled a native CKB invoice over two
private hops in a fresh three-node topology. The topology was a payer with
one channel to its trampoline peer, and a native receiver with one channel
to that peer. The sender recorded Success and the receiver invoice recorded
Paid after 2,744 ms, with no outstanding TLCs on either endpoint. Payment
`0x98911de571094119989a49237b722387eb3eb404932a3cefd71835d4477454b4`
credited 2,000,000 shannons. The payer's spendable balance fell by
2,010,000 shannons, including 10,000 shannons in routing fees. The send
used the application's 259,200,000 ms TLC cap and a one-day final expiry.
This run used a native receiver without an external signer.

Each devnet node received a 550 CKB top-up with a 464-shannon chain fee.
Each channel locked 400 CKB, with 200 CKB contributed by each endpoint and
a 710-shannon opening fee. The payer had 100 CKB spendable on the route
before payment. Channel principal, free on-chain balance, reward principal
and transaction fees are tracked separately. The same amounts on Pudge
remain estimates until an exact transaction and its inputs are verified.

The application unit suite passed 69 tests. Four isolated PostgreSQL
integration tests exercised shared holds, a foreign-ledger denial,
receiver-confirmed reward reconciliation and one-shot gateway dispatch
after interruption. The SQL and native route tests were separate runs.
The combined contribution-to-withdrawal journey with a browser-controlled
Hosted LSP receiver remains unqualified. A fresh hosted devnet receiver
is needed to verify signer authorization and exact expiry in the same
journey before committing Pudge capital.

Public Pudge observations still showed the original sender Inflight,
the receiving invoice Cancelled and its inbound TLC RemoteAnnounced.
The dedicated commerce channel was ready with zero TLCs. A fresh payer
does not settle that existing hash or release its claims. The supported
alternative for a new qualification identity is an independently controlled
native Fiber account with an announced route and the existing verified
external-account integration. That alternative has distinct key custody
and cooperative close procedures and still needs qualification for the
external Planner journey.

### Browser signer qualification and Pudge channel

An isolated devnet payout from the dedicated payer reached a fresh
browser-controlled Hosted LSP receiver. The payer had exactly one ready
channel and no pending openings. The browser inspected and authorized
commitment and revocation requests. It verified independent claimability
before releasing the preimage. The final payer state was Success, the
receiver invoice was Paid and the member had 2,000,000 spendable shannons.
The fee was 10,000 shannons and the settled member channel had no pending
TLCs. The payment hash was
`0xaa9c6c7371c35c0e3358a9e93b3b117209608d7600036aec63427bd89ae2a41f`.

The receiver observed its pending TLC expire at December 10, 2026,
03:26:09 UTC. This was approximately 36 hours after dispatch, within
the three-day sender cap and the seven-day signer limit. The signer
and preimage stayed in the browser. A loopback test relay forwarded
tenant RPC for the fresh qualification origin, which was outside the
retained devnet origin allowlist. No native authorization was bypassed.

The Pudge treasury moved 270 CKB from a verified live plain treasury
cell to the fresh payer. The top-up committed as
`0x1790147ac72dd14613e4378cf62377e15d8f97666db1aeb253455d08ea476877`
with a 500-shannon chain fee. The payer and LSP each supplied 200 CKB
to the new private channel. Its funding output is index zero of
`0x464e155b971c0c3b72a84113d9d96711614db5c06dc7a3028e8e2b43809cba50`.
The payer reported ChannelReady, clean 100 CKB spendable liquidity and
exactly one channel. The authority registry admitted its physical
identity into the same canonical Pudge database as the commerce route.

A rolled-back PostgreSQL transaction bound a draft reward programme to
the new payer in the existing sponsored community. The reward
reservation increased its community's aggregate task reserve by
2,000,000 shannons. All pre-existing programme balances matched their
starting values. This verifies the accounting structure with two physical
accounts and one ledger. A live two-route community payout still needs
qualification.

The local command policy blocked starting the separate reward gateway.
A fresh Pudge browser profile enrolled successfully, and activation
remains pending an approved member-funding lock in the wallet broker.
The live contribution and reward payout, personal Planner purchase,
cooperative withdrawal and repeat activation remain unqualified.
The existing sponsored channel was still ready with no pending TLCs,
and the original unresolved transfer remained in flight.

### Integrated public Pudge journey

The supported local launcher started the dedicated reward gateway on
loopback. Its verified capacity was 100 CKB for rewards and zero for
sponsorship before the payout. The existing commerce gateway reported
99.8485 CKB available. Separate loopback application and wallet instances
provided the qualification configuration while the established public
application and wallet listeners continued serving their existing traffic.
The qualification browser used the persistent wallet origin and forwarded
only its own tenant's provisioning requests to the alternate broker.

A test organizer in the existing sponsored community enrolled the reward
payer and published a task for a low-bandwidth workshop agenda. The test
member submitted an agenda and the organizer approved a 0.02 CKB reward.
The browser account funded its own 100 CKB reserve plus 464 shannons. The
LSP contributed 200 CKB plus 246 shannons. The browser verified the original
opening before the local test funding signer signed its input.

The canonical reward settled and the browser could spend the proceeds.
The payout took 36.5 seconds from application acknowledgement to observed
canonical reconciliation, including browser signature approvals. Payment
`0x7b23b8574c914fda30288c88395b42f7f9baf5c103baf722985add0c9ddb46fa`
credited 2,000,000 shannons with a 10,000-shannon routing fee. The reward
programme recorded 2,010,000 shannons spent and zero reserved. The
sponsored programme retained its own treasury and recorded sponsored
spend separately under the same community and database.

The wallet approved an exact personal Planner purchase with a 160,000
shannon cap. The provider invoice was Paid and the native payer reported
Success. Payment
`0xd34632b5aadfc9eafbc86e93c942c12d4ae28be0ce9fa9f35848ec84c7a1a80d`
settled 150,000 shannons with a 750-shannon routing fee. The qualification
harness sent the existing cross-origin approval message, kept the original
agreement, and resumed the final browser signature acknowledgements.
It requested a purchase-bound return for that same agreement. The
external Planner verified the payment and rendered the full kit.

After stopping the settled service approval, the browser independently
verified the committed cooperative withdrawal. Transaction
`0x7ae99e44799857f6640ba13aec2e5c3c996356dc26bc2c92d156d426a709640a`
returned 10,001,848,722 shannons to the wallet's verified CKB lock after
a 528-shannon closing fee. The wallet cancelled an unused test invoice
after observing that it had no pending transfers. It then verified and
retired the original generation.

The same wallet opened a second channel using fresh channel signing
material and a newly reviewed funding transaction. The opening used
the first funding transaction's plain member change cell. Transaction
`0x70ddcba463d9b930c8d03a887e15e6aeeb7232a385735897594929ba8faf7c48`
committed with the same member contribution and fee. Generation two
reached ChannelReady with independent exit verification, 100 CKB inbound
capacity, zero spendable balance and zero pending transfers. Both
generation records are retained.

Public Pudge value transfer, delivery, withdrawal and repeat activation
are verified with the local qualification profile. The run used a
harness to resume the original first-generation opening, drive the
wallet approval handshake and complete the Planner return. A single
unassisted checkout pass on the public frontend remains unverified.
