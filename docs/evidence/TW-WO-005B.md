# TW-WO-005B — generalized earnings and public Pudge

7 December 2026. Baseline `46abc5fb20e90e84c92f4c37a8aa9da4815cc159`.
This focused work order supersedes the old broader 005B queue; overall status is
IN PROGRESS. No fresh financial PASS has yet been claimed.

## Implemented candidate

Programme-specific reward adapters and stored-identity resolution now serve payout
authorization, exact dispatch and durable status reconciliation. Legacy order recovery
also resolves its programme treasury. The native gateway chooses a ready first hop
for the exact reward destination and fee cap using the existing reward adapter; it
tries another route only after definitive pre-dispatch rejection. No ambiguous send
is retried. The canonical physical ledger, aggregate liabilities and exact claims
remain unchanged.

Sender Success alone no longer finalizes an application reward. A private configured
receiver observer verifies node identity/genesis, exact Paid invoice hash, amount,
destination/currency and absence of unresolved matching TLCs. Missing or inconsistent
receiver evidence retains the liability. The independent receiver never sends a
payment. Existing unpaid/pending/paid reward separation is retained.

Explicit devnet/Pudge selection is introduced across gateways, owner authorities and
providers. Public production mode additionally requires explicit Pudge opt-in and an
exact HTTPS product origin. Mainnet and implicit network defaults remain rejected.
Network configuration is implemented, not public-Pudge-qualified.

Validation so far: build/typecheck and 47 unit tests pass; existing reward PostgreSQL
integration passes with simulated network outcomes. New tests cover receiver outage,
wrong chain/identity/hash/amount/currency, unresolved TLCs, independent Paid confirmation
and retained sender fees. No native flow has yet run under this candidate.

## Public-access prerequisites

Owner confirmed no LiveKit Cloud, ngrok or named Cloudflare account is set up. LiveKit
Cloud Build account/project creation and its protected service credentials are missing.
Persistent ingress also needs owner account setup. Temporary Cloudflare Quick Tunnel
qualification remains independent of these prerequisites. No subscription or purchase
is authorized. Remote browsers cannot use the operator's localhost owner authority;
independent approval must remain explicit and isolated rather than being weakened.

## Qualification plan and preserved state

Qualify fresh contribution/review/reward and cross-community purchase with a fresh
native account whose initial off-chain spendable balance is zero. Channel reserves
and initial inbound capacity must be disclosed separately. A post-reward purchase
must be impossible before receipt, rather than merely drawing on a large bootstrap
balance. Retain all existing identities/channels and historical failed hashes.

Pudge qualification will use fresh compatible RC2 routes on the actual public chain,
not relabelled devnet results. All five assigned financial journeys, actual fee/latency
observations, HTTPS/auth/media/webhook boundaries and failures remain to qualify.

Preserve the subsequent objectives: browser-owned receiving/recovery; live lost-send
acknowledgement recovery; natural funded-TLC expiry; known-liability accounting and
concurrency; shared routing/one-way channels; capital-efficient onboarding; review
fairness/disputes; external connectivity; substantially stronger consumer experience.
They are active objectives, not automatically post-hackathon work.

## Fresh earning-account infrastructure progress

A distinct native devnet identity was created under a new protected root; no retained
signer was replaced. Its 500 CKB on-chain bootstrap pays channel reserves/change,
not off-chain purchases. A 100 CKB local funding contribution yields exactly zero
initial off-chain balance. Explicit provider acceptance contributes funded inbound
capacity. Both peers confirmed zero member balance and 100 CKB provider balance.

A read-only route check failed because the private recipient channel was invisible
to the treasury graph; no payment was sent. A separate public devnet channel was then
opened with the same zero-member-balance allocation. The native router now constructs
a two-hop reward route for 200000 shannons with 200 shannons forwarding fee. This is a
route observation, not a settled reward or a public-Pudge result. The first private
channel remains preserved at zero member balance; all extra locked capital must be
disclosed, not presented as capital-efficient onboarding. Exact private one-shot
receipts are under `/home/timot/twillby-work/tw-wo005b-earned`.

The fresh owner has a distinct admitted canonical ledger and restricted PostgreSQL
role. Product login/account connection, contribution, payout and purchase qualification
remain pending. A follow-up safety check also retains liabilities when sender failure
conflicts with receiver Paid/Received; unconfirmed receiver failure cannot release
an ambiguous reward. Superseded accounts are excluded from new reward selection.
Latest unit regression: 48 pass; build/typecheck pass.
