# TW-WO-004 — physical treasury authority checkpoint

COMPLETE for the active isolated-devnet sponsored route. Overall SPEC/TW-WO-004
remain PARTIAL. The accepted external-account checkpoint at `74ebb64` was preserved
and not replayed. This checkpoint adds the canonical treasury cutover, actual native
authorization, two fresh concurrent purchases and product refinements. It does not
qualify built-in browser receiving, new member payout routes, metered/conditional
settlement, public hosting or 20/50-participant workloads.

## Implementation and cutover

Migrations 012–016 establish a physical-account budget across programme aliases,
including sponsored holds and funded-task/unpaid-reward liabilities, a durable ledger
identity, exact payment claims and immutable binding constraints. Physical observation
locks the authority row before reading native balances and recording the spent
baseline. Stale snapshots block increases. Unknown/ambiguous payments retain holds;
confirmed failure and settlement finalize application accounting once.

Both retained product databases were fenced after confirming zero outstanding
reservations and terminal work. The old `twillby_test` writer remains fenced.
`twillby_economy_test` received additive migrations only after a protected, readable
custom-format backup. Its original 001–011 checksums, identities, receipts and
financial history were retained. Its financial controls/database/schema now belong
to the operator; application, gateway and registry-reader roles have distinct grants.
Only this ledger was admitted and reopened. No automatic admission timeout permits
takeover while payments may be ambiguous.

The payment gateway exposes constrained operations, not raw JSON-RPC forwarding.
One atomic claim binds physical identity, invoice, hash, destination, asset, amount,
fee limit and expiry before native dispatch. The product has no direct native
payment path. Its Biscuit tokens are attenuated to require the gateway audience;
native Fiber rejects them. The gateway's native observation and payment credentials
are separate; provider invoice management cannot pay or administer channels.
The product cannot mutate physical controls/claims or connect to the authority
registry. Read authority cannot retire unclaimed dispatch authorizations.

An interruption before gateway contact can atomically retire the unclaimed
authorization and release its hold without sending. After a claim, recovery checks
the original hash and never redispatches. Fencing an already-claimed request cannot
produce false no-dispatch evidence. Provider receipt verification still gates delivery
and programme finalization. Future metered/hold claims must extend this same path;
neither flow is enabled yet.

Cutover records:

- [Initial writer fences](receipts/TW-WO-004-physical-treasury-fence-r1.json).
- [Backed-up preparation and role separation](receipts/TW-WO-004-authority-prepare-r2.json).
- [Active admission and verified grants](receipts/TW-WO-004-authority-activate-r2.json).
- [Native authorization on all three retained nodes](receipts/TW-WO-004-native-rpc-isolation-r1.json).
- [Product audience restriction and post-restart inspection](receipts/TW-WO-004-authority-final-inspection-r1.json).
- [Direct HTTP payer/observer acceptance and rejection](receipts/TW-WO-004-gateway-audience-r1.json).

## Actual new payments

Network genesis: `0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19`.
Both were fresh invoices/hashes, requested concurrently through the authenticated
product with newly issued sponsored passes. The member's previously qualified
personal channels remained closed. Treasury and provider are distinct native
destinations with independent product/provider databases and invoice verification;
these are team-operated devnet fixtures, not public commercial partners.

| Payment hash | Amount | Sender | Independent provider |
| --- | --- | --- | --- |
| `0xa3597197f9766b3fde4c3158e39113a0c86a29f5315fd00e0519150139d2fac6` | 1 CKB | Success | Paid / delivered |
| `0x4faf5afd7dc38d8679b1864e9941f2258331d45a4a0b71de00be53459e06d4cb` | 1 CKB | Success | Paid / delivered |

Elapsed time for both requests to reconcile: **1,961 ms**. Routing fees: **0**.
Treasury clean-route balance: **96 → 94 CKB**. Provider balance: **4 → 6 CKB**.
Canonical programme spending: **3 → 5 CKB**, with **0 sponsored reservations** and
**0 task reservations** afterward. Exactly two new global claims are settled.
Application idempotent replay and duplicate gateway calls did not redispatch or
change balances. The historical unrelated browser TLC remained retained.

[Financial receipt with exact order/claim IDs, hashes, times and balances](receipts/TW-WO-004-authority-commerce-devnet-r1.json).
Published sender evidence is allowlisted; preimages and invoice bodies are omitted.
Raw engineering data remains only in ignored protected runtime storage.

Actual live funding-cell inspection found **300 CKB** locked in the clean sponsored
channel, versus **100 CKB** of payment balances. The 200 CKB difference is not subsidy
or routing expenditure. The separate unresolved treasury/LSP channel locks 400 CKB
and contributes no authority capacity. The two requests reused existing infrastructure
and required no new personal channels. This is not a 20/50-participant benchmark or
a claim that funding capital is a permanent per-member cost.
[Capital observation](receipts/TW-WO-004-capital-observation-r1.json).

## Regression and recovery evidence

Final source builds. Unit suite: **34 passed**. PostgreSQL reservation/API/provider/
task/reward/payment-engine/auth-migration suites passed, as did simulated end-to-end
commerce through the actual guarded gateway. The authority suite has four passing
integration scenarios: operator-owned old-writer fence; concurrent physical aliases,
spent limits and stale observation; actual independent-database rejection despite
a cloned ledger UUID; and scoped HTTP gateway interruption/restart, eight duplicate
requests, fencing, independent receipt gating, exactly-once finalization and safe
pre-contact retirement. Fixtures explicitly simulate the payment network. No real
payment was deliberately interrupted, so live interrupted-dispatch recovery remains
unqualified.

The first aggregate regression run correctly failed because its old simulated
runtime bypassed authority. The fixture was updated to use real canonical SQL claims
and the gateway; it then passed. No live financial guard was relaxed for tests.

Final inspection verified native denial of product credentials, gateway acceptance
of the attenuated payer, old-database denial in a rolled-back transaction, product
SQL permission denial, protected registry access and healthy durable reconciliation
after service restart. [Final runtime status](receipts/TW-WO-004-authority-runtime-r1.json)
also confirms the old external account remains closed and its closed payout route
is no longer advertised as enabled. Historical reward/withdrawal evidence is intact.

## Product experience

Organizer financial entry now uses decimal CKB, converted with integer arithmetic
without rounding. Members land on services; exhausted passes are summarized with
receipt access. Closed external accounts cannot start personal purchases. Funding
availability and programme allocation are distinguished, with network/custody details
expandable. Account connection, manual proof and withdrawal diagnostics are folded
into purposeful controls. Hashes/channel IDs stay in receipt details. Mobile pages
were inspected at 360 pixels, desktop at 1440, with no horizontal overflow.

- [Live member services](screenshots/TW-WO-004-authority-member-final-live.png).
- [Live member account and reward history](screenshots/TW-WO-004-authority-member-account-final-live.png).
- [Live organizer accounting](screenshots/TW-WO-004-authority-organizer-final-live.png).

## Runtime continuity and limits

During preparation, native treasury RPC refused connections. Read-only inspection
found CKB and all three original devnet FNN processes absent; CKB recorded graceful
shutdown at 12:48 UTC. They were reopened from current persisted state after checking
processes/listeners; no state was reset or restored from an old signer copy. Native
Biscuit verification was added to nodes 1/2 using the existing root; node 3's existing
configuration stayed intact. Their retained channel identities, balances and browser
TLC were verified afterward. No healthy Fiber node was restarted. The separate
external nodes and Pudge state were not reset or reopened.

[Absent-service recovery record](receipts/TW-WO-004-devnet-service-resume-r1.json).
The old native treasury/provider plaintext RPC boundary is now protected by Biscuit,
but all services still share a trusted local OS operator. Public-host credential mounts,
container/network separation, internet security and deployment remain unqualified.
See [public-testnet preparation](../operations/PUBLIC_TESTNET_READINESS.md).

New runtime: economy app 18884 / PID 27624; treasury gateway 18887 / PID 38624;
Provider A 18886 / PID 25104; original provider 18883 / PID 36356. Original product
18882 / PID 7404 is still readable and financially fenced. Provider B and the external
connector retain their existing state. Protected backup and short-lived role tokens
must remain private; do not replay one-shot preparation/activation/commerce scripts.

## Exact next engineering opportunities

Implement and qualify useful bounded metered delivery and conditional completion/
cancellation through the canonical ledger, then run real 20/50-participant workloads.
Generalize member/provider connections and account limits without reopening the
accepted closed identity. Continue fresh browser signer receiving/root-cause work
independently of sponsored commerce. Qualify a compatible independently hosted
public-testnet topology, secure production/testnet configuration, abuse protection
and restore rehearsal. Historical Pudge recovery remains a separate financial task.
Concrete contracts and reuse investigation are in
[next commerce checkpoint](../architecture/NEXT_COMMERCE_CHECKPOINT.md),
[ADR-003](../architecture/ADR-003-physical-treasury-authority.md) and
[reuse decisions](../architecture/REUSE_DECISIONS.md).
