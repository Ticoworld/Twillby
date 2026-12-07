# ADR-007 — Remote member account (implementation in progress)

7 December 2026. Baseline `28c6014`. Implementation and qualification remain in progress.

Current public Pudge checkpoint: fresh browser member r3 establishes a native tenant
through the separate HTTPS wallet, verifies both initial recovery-signature lanes,
and submits one exact offline sponsor-approved funding transaction. Opening costs
710 shannons; the sponsor supplies 100 CKB plus 464 shannons, and the LSP supplies
200 CKB plus 246. Initial off-chain spending balance is zero. The sponsor reserve
is a withdrawal subsidy, not earned spending funds.

A product contribution and organizer approval now pay 2000000 shannons to this
browser account. The wallet verifies independent claimability before preimage
release; native sender success, recipient Paid status, LSP tenant delivery and
application liability reconciliation agree. Actual routing fee is 10000 shannons.
The enrolled LSP's trampoline consumes that authorized budget. Public receipts:
`../evidence/receipts/TW-WO-006A-remote-funding-r3.json` and
`../evidence/receipts/TW-WO-006A-remote-earning-r3.json`.

These journeys use local Chrome against public HTTPS, not an independent external
device. They do not qualify personal commerce, bounded Sessions/Reviews, state
rollback recovery, unilateral exit or watchtower coverage. Earlier unfunded r1/r2
openings and failures remain retained. RC2's five-minute external funding deadline
and 30-second durable opening RPC require explicit timeout/response recovery; the
one-time opening response recovery never applies to funding or payment dispatch.

Reuse the MIT Hosted LSP signer SDK at exact RC2 source
`b6f722f5a5459f56bc253547a713de69e4443b02`. The existing browser adapter is already
pinned to this source. Current website WASM examples use another release line;
they are not evidence of compatibility with the retained runtime. Hosted signing
is the primary candidate because channel authorization remains in the browser
while native tenant execution can stay online. This is not a second native account
assigned to a user or a replacement commerce engine.

A separate wallet origin will own signing state and approve exact service terms.
The tenant transport verifies authority-issued `tenant(...)` plus per-method scope
before forwarding a fixed upstream request. Host/operator tokens, forged tenant
facts in appended blocks, cross-tenant/expired tokens, arbitrary routing and host
administration are rejected. Native RC2 remains responsible for current token epoch,
tenant namespace and revocation. Transport code alone is not a live deployment.
Registration/funding require separate constrained application admission; no public
registration master or signer store is exposed. These paths are still pending.

Receiving uses browser-owned preimages and hold invoices. SDK
`authorize_preimage_release` must independently verify live funding and median time,
latest complete local commitment, unrevoked peer commitments and recovery window
before disclosure. The old failed invoice/channel/profile are never reused. The
current independent chain verifier does not authorize unilateral on-chain spends;
no such recovery capability is advertised.

Fresh development mode adds an independently generated browser withdrawal key,
encrypted with the existing vault and kept out of the backend. Its standard CKB
lock differs from the sponsor funding/change lock. The old helper's sponsor exit
script does not prove member-owned withdrawal. A root backup cannot recover active
channels; IndexedDB signer, nonce, revocation and recovery state must remain intact.
Web Locks and strict durable compare-and-swap serialize a browser profile. Cross-profile
rollback protection and active-channel export/import remain unqualified.

Funding is gated by the upstream SDK's verified complete local opening exit plus
recorded peer opening state. The remote opening lane normally lacks an aggregate
signature; requiring one is not the SDK contract. This does not relax incoming
claimability checks, which independently enforce all unrevoked peer commitments.
Fresh zero-spendable provisioning, actual costs, receiving, personal grants, reload,
interruptions, withdrawal and watchtower behavior still require qualification.

The 005B Pudge application, Cloud media and native-account approval fallback remain
running. No retained signer, financial database, historical hash or preimage is
replaced. A new devnet scope directory issues expiring LSP registration and read-only
observation capabilities without replacing old credentials. The initial helper
startup rejected unauthenticated node observation; adding a read-only credential
resolved startup without changing the native auth policy.

The first fresh devnet browser receive now passed with unchanged SDK claimability
checks and independent native delivery evidence. Outbound testing exposed the old
adapter's fee-inclusive ceiling being used as an exact SDK amount. The wallet now
persists approved invoice/maximum fee terms before sending, obtains the native quote,
checks its hash/fee/expiry, and registers the exact first-hop debit before allowing
the SDK's full commitment verification and manual signature review. This does not
trust the quote as a verified transaction. Incorrect previously persisted terms stay
immutable; their pending fixture is retained rather than replaced. See the 006A
evidence for exact hashes, costs, concurrent-tab and root-only recovery limits.

The wallet now verifies signed invoice currency, recovered payee, fixed native CKB
amount, hash and expiry locally through the already pinned `fiber_types::CkbInvoice`.
The transport's parse-invoice response is no longer a spending authority. Currency
does not establish genesis; the pinned chain manifest check remains mandatory.
Fresh r3 receive/spend/cooperative exit are isolated-devnet SDK qualifications only.
Its historical profile lacks the new persisted funding anchor; qualification-side
exit observation does not establish self-service remote recovery. Private signing
material remains outside the product backend, including receipt-signing requests.

The product admission issuer and native-registration broker use different keys.
Only the broker's Ed25519 registration receipt connects `hosted_browser` identity;
the product receives no tenant execution credential. Registration reservations are
durable and unique per member/network/root. An ambiguous native reply is not retried
automatically. Explicit fresh-proof recovery is still to be implemented. Product
connection starts provisioning with zero independently verified inbound capacity.

New `twillby-wallet-v2-*` stores encrypt every signer value with AES-GCM and a local
PBKDF2 unlock key. Metadata is separate from the SDK key namespace; exact ciphertext
CAS inside strict IDB transactions preserves concurrency checks. Reload requires
unlock. Existing funded qualification stores are not converted or overwritten;
their encrypted root vault did not encrypt all channel-state bytes. At-rest
encryption is not rollback protection, cross-device recovery or live-origin trust.
The new enrollment routes are disabled unless an explicit wallet configuration is
provided. No public remote onboarding PASS is implied by database/unit tests.

Enrollment additionally requires the member's receipt key to sign the exact broker
receipt with a distinct enrollment-approval domain. The product compares its
persisted admission JSON before inserting the financial identity. A broker-created
admission or substituted native destination cannot replace this approval. The
separate wallet gateway serves only wallet assets, tenant-verified RPC and bounded
chain reads; its native administrative endpoint is never exposed. Local consumer
UI creation/reload tests use the real WASM signer and encrypted store, but simulated
configuration and no native calls. Public Pudge onboarding was qualified in the later r3 run below.

The actual public HTTPS connection stage now passes for one fresh member/root,
with zero channels and spending balance and a stable encrypted identity after
reload. This is local Chrome over external HTTPS, not external-device qualification.
The channel setup candidate confines external funding to the enrolled LSP, native
CKB, exact sponsor lock/contribution and member-approved exit lock. Durable claims
prevent duplicate opening/funding dispatch; ambiguous attempts remain reserved.
Before operator signing, the member signs an endorsement of the SDK-verified
initial exit state. The gateway has no CKB signer. Provisioning and payment through this path were subsequently qualified in r3. The existing sponsor signing helper now has
a standalone build pinned to clean official RC2; no native daemon/fork is replaced.

## Public Pudge qualification

The r3 wallet took a member from zero off-chain spending to a verified 0.02 CKB
contribution reward, then paid for cross-community content, Sessions and Reviews.
Shared workers use the origin verified from the immutable member grant for
wallet service calls. Interactive consent still requires the current application
origin. Browser status signatures run independently of channel reconciliation.
The service retains short leases, exact dispatch and independently verified receipts.

Cancellation of a funded Review can require the browser to approve the exact
transfer return before RC2 reports sender failure. The pinned SDK validates the
refund commitment. The ledger waits for terminal sender, provider and browser
evidence. An acknowledged removal record can remain visible in RC2 after the
liability is resolved.

Cooperative withdrawal checks the original funding outpoint, destination and
fee before signing. It verifies a committed, live CKB output through chain RPC.
The member can download its distinct on-chain key after confirmation. That key
only recovers the on-chain destination. Retain the current encrypted signer
store for an active channel. Root-only restore, stale snapshot restore,
cross-profile active-channel restore, unilateral exit and watchtower operations
have no qualified procedure.

Onboarding required zero member funding in r3. The sponsor funded a 100 CKB
member reserve and 464 shannons in opening fees. The LSP supplied 200 CKB,
including its reserve and 100 CKB of inbound capacity, and paid the remaining
246 shannons. Confirmation took 66,736 ms after submission. Separately, the
shared LSP to provider route locked 700 CKB. The cooperative close returned the
member reserve and remaining earnings less the 528-shannon close fee.
