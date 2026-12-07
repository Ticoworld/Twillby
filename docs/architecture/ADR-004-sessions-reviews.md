# ADR-004: programme-integrated Sessions and Reviews

Accepted for isolated-devnet qualification, 6–7 December 2026. SPEC v2 remains the
product contract; these are reusable commercial experiences inside the community
economy, not a product pivot or feature ceiling.

Use pinned native RC2 invoice/payment adapters, canonical PostgreSQL financial
authority, exact protected dispatch claims, pg-boss and independently verified
provider receipts. No Fiber Pay SDK is needed for native invoice operations.
LiveKit carries media; it does not own financial consent, billing state or balances.

An organizer publishes a host's control-verified offer and issues a specific member
sponsorship. Authorization atomically reserves the entire cap, including bounded
fees, against programme and physical treasury. Each agreement/usage sequence has a
durable unit. The provider measures two consecutive authoritative room snapshots
with both participants active and a host track published. Gaps over three seconds
receive no credit. Authenticated, deduplicated webhooks invalidate continuity only;
missed events are reconciled with RoomService. This is observed participation,
not proof of intellectual quality or continuous human attention.

Member consent renews a five-second server lease. Stop first ends local consent
and media, then serializes the financial stop against unit creation. Uncommitted
budget is released; committed units retain their full fee allowance until terminal
reconciliation. Reload preserves identifiers and conservatively stops authorization;
it does not silently buy another session. Provider Stop retires the room, denies
new tokens and repeats cleanup during the old token's remaining join window.
Thirty-second room/identity tokens have no create/admin/recording grants. Live
qualification verified rejection of a prior token after Stop with room auto-create
disabled. No assumption that participant removal universally revokes tokens is made.

Reviews bind a short deliverable, deadline, responsible host and named requester or
organizer outcome authority before funding. Human acceptance is explicitly trusted.
Deterministic provider-checker verification is not implemented or exposed in the UI.
A unique hash is persisted before invoice creation; the hold invoice node receives
no preimage. AES-256-GCM from Node's standard crypto library seals each preimage
under a distinct protected provider vault key, with unit/hash authenticated data.
The independent provider database is unavailable to the product database role.
Only Received funding permits review delivery. A persisted immutable decision
precedes native settle/cancel. Finalization requires independent terminal outcomes;
settlement additionally requires the agreed delivery. Cancellation releases no
secret and retries safely for the original hash. Settlement never dispatches a new
payment to recover an ambiguous result.

The final TLC minimum is not the maximum: native RC2 adds privacy padding, potentially
days. App deadlines explicitly cancel; natural funded-TLC expiry remains unqualified.
Recognize exact `RemoveAckConfirmed` records using the pinned commitment implementation,
while retaining every unknown/intermediate state. Inspect actual sender/receiver and
available balances before concluding capacity is restored. Never apply these rules
to justify replaying the historical browser payment or releasing its preimage.

Provider endpoints/destinations are operator approved, not arbitrary browser RPC
URLs. Current transport accepts loopback only. Product runtime uses scoped native
observation and attenuated treasury-gateway capabilities; payment and invoice
capabilities remain in separate services. Windows identity/file protection is a
local engineering boundary, not qualified OS/container tenant isolation. Hosted
deployment requires separate service identities, protected mounts, HTTPS and
authenticated private service networks.

Owned-account funding requires an owner-operated bounded authorization broker and
independent sender/fee evidence. Existing budget-permission scaffolding does not
provide that authority; new service personal payments are guarded off. This preserves
the qualified external-account fallback without pretending its closed routes are ready.

Reused dependencies are exactly locked: LiveKit server 1.13.11, server SDK 2.20.1,
client 2.20.1, React components 2.9.26 and styles 1.2.0 (Apache-2.0); react-markdown
10.1.0 and remark-gfm 4.0.1 (MIT). SDK/server source and installed types were checked.
Client 2.26.2 was not adopted because its dependency required a newer Node minor
than the existing 22.14 runtime; 2.20.1 satisfies the installed React component peer
range. Earlier ecosystem rejection decisions remain intact; no broad research was
restarted. The media feature loads separately from the main application.

Qualification: [commerce checkpoint](../evidence/TW-WO-004-COMMERCE.md).


## Public Pudge qualification and network-specific invoice policy

On 7 December 2026, real public Pudge Sessions settled three capped metered units
and a repeated Session stopped after one. A funded conditional Review delivered,
accepted and settled; another cancelled and restored payer capacity. Actual LiveKit
consumption used local WebRTC with synthetic browser audio, not public Cloud media.
Exact evidence/source versions are in `../evidence/TW-WO-005B-PUBLIC-PUDGE.md`.

Pinned RC2 public Pudge rejects final invoice deltas below 9600000 ms, unlike the
accepted devnet setting. Invoice policy is now explicitly currency/network-specific.
Human review deadlines remain at most 300 seconds with the same safety margin; a
long TLC never extends acceptance or permits releasing an ambiguous liability. Native
terminal state and independent peer confirmation still govern financial finalization.
Natural funded-TLC expiry and review fairness/dispute policy remain unqualified active
objectives. Initial policy mismatch and the qualifier's wrong decision value remain
preserved in evidence. No historical hash/preimage was replayed or released.

B3 now additionally qualifies two actual LiveKit Cloud rooms through public HTTPS,
with live remote audio in both browsers (synthetic microphones), provider-observed
consumption, three capped native Pudge units and one Stop unit. Twenty verified
Cloud callback records include room/participant/track lifecycle events; both retired
rooms deny future media tokens. The Cloud deployment retains the same Sessions
engine and independent native payment reconciliation. Temporary ingress, one local
client network and synthetic audio remain qualification limits; see the B3 evidence.
