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
