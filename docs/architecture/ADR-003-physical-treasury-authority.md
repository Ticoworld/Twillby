# ADR-003 — Physical treasury authority and cutover

Status: accepted and qualified for the active isolated-devnet sponsored route.
Two fresh concurrent product requests settled through the guarded path. The
accepted external-account evidence at `74ebb64` remains preserved. Built-in
browser receiving, generalized routes, metered/hold commerce and public deployment
are not qualified by this authority checkpoint.

Use one authoritative PostgreSQL financial ledger per physical node/network/asset
identity. Programme, reward, sponsored, metered and conditional reservations all
consume that ledger. Do not introduce independently writable financial mirrors
or a distributed application/ledger dual-write protocol.

A physical-account row serializes all programme aliases. A database trigger
checks their aggregate sponsored/session and task/reward holds. Existing
programme allocation, pass restrictions, dispatch claims and pg-boss status-only
reconciliation remain in force. Channel-specific route checks supplement the
physical-account limit; summed node liquidity does not imply route liquidity.

A separate operator-owned authority registry binds the actual connected database identity
to a physical treasury before a runtime may reserve or dispatch. Authority does
not expire automatically: ambiguous payments and orphaned workers forbid lease
takeover based on time alone. Registry mutation is an operator capability; normal
apps only read their admission. Observation, payment, invoice and administration
must use distinct RPC capabilities.

The older app's `twillby_test` ledger is fenced by operator-owned compatibility
triggers. Both old and candidate ledgers were fenced first, with zero outstanding
liabilities. A protected custom-format backup preceded additive migrations
012–016 on `twillby_economy_test`; no existing migration checksum, balance or
historical receipt changed. The economy database/schema and financial controls
are now operator-owned. Only its guard was reopened after scoped gateway startup,
permission checks and admission. Authentication and reads in the old app remain
available. Configuration changes alone would not have fenced that old binary.

The gateway has no raw JSON-RPC forwarder. Payment terms must match a durable
claim created in the application's dispatch/queue transaction: physical identity,
invoice, hash, destination, amount, fee cap and millisecond-normalized expiry.
The gateway atomically consumes one claim before native dispatch. Duplicate or
already-claimed requests remain ambiguous; fencing cannot turn them into a
no-dispatch release. A crash before gateway contact is recovered by atomically
retiring the still-unclaimed authorization with the payment capability. A crash
after claiming is reconciled by hash, never resent. Read credentials cannot
retire an authorization. Confirmed failed claims remain definitive after restart.

The separate gateway role can update claim state and observation fields, but
cannot create orders or enable physical authority. The product role cannot mutate
claims, observations or the registry. Budget triggers execute under a protected
operator role and lock the physical row across all programme aliases. Snapshot
refresh locks that row before reading native capacity and recording its spent
baseline. Channels with unresolved TLCs contribute no observed physical capacity.

Native RPC 18314/18315 now verifies Biscuit signatures/scopes, using the existing
root. Their former processes were absent, with a graceful CKB shutdown recorded;
current persisted state was reopened, not rolled back. Node 3's existing auth was
preserved. The product receives attenuated tokens requiring the gateway audience;
native RPC does not satisfy that audience. Full native observer/payer credentials
belong only to the gateway configuration. Invoice management and administration
are separate capabilities. All remain private local test infrastructure: the OS
user/operator can access protected files, and public container/network isolation
has not been qualified. Do not distribute native payer credentials to apps or
start a second gateway against another writable ledger.

PostgreSQL integration covers concurrent aliases, actual independent-database
rejection even with a cloned ledger UUID, stale observation, application/gateway
interruption, ambiguous holds, duplicate requests, fencing and exactly-once
finalization. Native allow/deny inspection and two new actual settlements provide
separate live evidence; no real payment was deliberately interrupted. Future
metered/conditional liabilities must use these same canonical programme holds and
extend the protected claim types; they have no bypass or live feature flag today.

Evidence: `../evidence/TW-WO-004-AUTHORITY.md` and its linked receipts. Public-testnet
constraints and the next commerce implementation are in
`../operations/PUBLIC_TESTNET_READINESS.md` and `NEXT_COMMERCE_CHECKPOINT.md`.
