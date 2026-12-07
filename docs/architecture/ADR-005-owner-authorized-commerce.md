# ADR-005 — Owner-authorized personal Sessions and Reviews

**7 December 2026. Status: implemented and qualified on isolated devnet.**

Extend the qualified commerce engine rather than create a second metering or
conditional-delivery engine. Sponsored agreements retain their canonical community
treasury. Personal agreements bind a control-verified account to an independently
operated native wallet authority with its own admitted physical ledger. Provider
invoice verification, delivery, pg-boss jobs, outcome decisions and finalization are
shared across both funding modes.

## Control and permission

A fresh, never-paid native signed invoice binds the member, origin, network, native
public key, authority endpoint, Ed25519 receipt key and random challenge. Possession
of a login or an arbitrary invoice cannot bind the authority. A closed account may
be superseded as the current selection; its financial identity and history remain.
Connection and grant bindings become immutable in PostgreSQL. Revocation prevents
new grants without destroying observation of already committed payments.

The owner explicitly approves the provider, service, integer rate, fee allowance,
total cap, unit count, unit duration, origin and expiry. A grant starts inactive;
fresh owner consent enables a five-second lease. Dispatch and observation have
distinct per-agreement capabilities. The product server receives those capabilities,
not the wallet master permission, native RPC payment token or signing material.
Ed25519 signatures use Node's standard crypto implementation; separate HMAC
capabilities use HKDF-derived key material. This is an application receipt protocol,
not a new CKB signer or a claim of protocol-level service verification.

**Trust limit:** this qualification uses an operator-run external native signer.
The first-party browser application temporarily holds a broad owner permission in
sessionStorage to request grants directly. The browser code and local operator are
trusted; a compromised first-party frontend could request other grants. This is
not an independently isolated wallet approval window, a hardware wallet, browser-held
signing, production custody qualification or safe arbitrary-site wallet access.
Do not expose this operator-permission connection as a public wallet service. A
separate wallet approval surface and constrained owner policy are the stronger next
step. Master permission never enters product HTTP requests or evidence receipts.

## Accounting and dispatch

The whole fee-inclusive cap reserves against the owner's canonical physical account.
The same PostgreSQL aggregate guard includes every programme/task/commerce liability
and every owner authorization drawing on that account. Registry admission binds
the actual ledger/database fingerprint to the network, native key and asset. A
second database cannot allocate the same physical identity. Owner and community
balances remain distinct; personal service charges do not update programme spending.

Each immutable unit requires the next sequence, active lease, exact rate and fees,
unique hash, exact signed invoice description, destination, asset and expiry. SQL
creates the global dispatch claim before native send. Only one caller consumes it.
Ambiguous results use status reconciliation, never another send. A prepared claim
can be retired only after its dispatch window; a concurrent duplicate cannot retire
the ordinary first caller's claim.

Native terminal settlement can precede source-ledger finalization. Capture already
confirmed, unfinalized native debits before observing balances and retain their
backing until source finalization. Include the actual fee, and never credit a
settlement that occurred after the observation snapshot. This prevents double
counting the debit and stalling an exactly funded account. Fencing prohibits new
liabilities and dispatch but permits unused holds to be released and confirmed
outcomes to finalize conservatively against existing backing.

## Stop, recovery and fulfillment

Stop disables new client consent immediately. The browser asks the local owner
authority to stop directly, concurrently with the product Stop operation; a product
connection failure cannot force it to keep renewing payment authority. Durable SQL
serialization rejects new owner units after Stop. Previously committed native
payments retain their holds and reconcile honestly. Page closure and broken
connections also rely on short leases; no claim of instantaneous cancellation of
network messages or in-flight payments is made.

The existing product pg-boss worker recovers agreements and verifies independent
provider Paid/delivery evidence. The owner service scans durable outstanding units
for status-only recovery after restart; it cannot redispatch them. A provider outage
retains that unit's liability while other owner receipts can progress. A native
Failed status and receiver-side pending-TLC clearance are required before product
failure finalization. The provider independently retains its hold decision and
encrypted preimage; owner payment permission does not release the preimage.

Native routes are selected from clean, enabled, ready CKB channels to the exact
approved provider, rather than a fixed qualification channel or fixed charge amount.
Endpoints remain operator-approved private connectors. General provider onboarding,
remote authenticated transport, route forwarding and concurrent known-TLC liquidity
optimization remain separate work; this is not universal wallet connectivity.

## Qualification and exclusions

Five actual personal payments settled; a sixth funded hold cancelled, with the payer
balance and capacity restored. Tests cover the shared engine, real media observation,
cap, Stop before cap, reload, owner-service interruption during a funded hold, signed
receipts and unchanged programme spending. A zero-charge test independently stopped
owner authority while the product Stop endpoint deliberately returned 503.

The account was newly bootstrapped, not funded by a new reward in this checkpoint.
The accepted earlier earned-fund/withdrawal evidence remains its own qualification.
No new receiving or withdrawal claim is made for this identity. Native Node payment
timings are not end-to-end user latency. Natural funded-TLC expiry and actual lost
dispatch acknowledgement remain unqualified. RC2 adds at least four hours of random
privacy expiry padding; requested final expiry is not a protocol maximum. No clock
change, stale-state restoration, historical hash replay or expired preimage release
was used to bypass that limit.

See [financial and product evidence](../evidence/TW-WO-004-PERSONAL-COMMERCE.md).
