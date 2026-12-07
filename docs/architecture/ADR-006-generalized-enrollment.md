# ADR-006 — Generalized enrollment and independent owner approval

7 December 2026. Implementation candidate; live integrated qualification pending.

Retain one admitted ledger per native node/network/asset and all existing aggregate
budget and dispatch guards. Infrastructure operators admit physical accounts and
configure private gateway transports, credential files, organizer email delegation,
one-way enrollment code hashes and custody disclosures. Product users cannot choose
arbitrary RPC URLs. An authenticated gateway returns its actual physical identity;
enrollment compares it with the admitted local row before creating an immutable
community binding. Ordinary organizers enroll and create programme bindings through
HTTP/UI, without application database inserts. Sharing requires explicit configured
authorization; every alias draws against the same physical aggregate. Planned
allocation is not represented as deposited funds. Programme identity stays immutable.

Commerce resolves treasury from the actual programme on each worker tick. Native
sponsored routes select a ready clean channel to the exact provider in the durable
claim. Aggregate node liquidity does not promise destination route capacity. Current
routes are direct and conservatively exclude unresolved TLC channels; routed payments
and capital-efficiency work remain TW-WO-005B. Legacy configured flows are retained.

Providers choose an operator-approved authenticated transport, never a free-form URL.
Enrollment checks its profile and obtains a fresh never-paid native signed invoice
binding a random challenge and user to the destination, then matches a verified owned
account. Profile identity and enrollment bindings are immutable. Sessions and Reviews
retain variable prices and immutable published terms. Digital resources extend this
same unit/invoice/receipt/reconciliation engine: provider-owned immutable Markdown
content is disclosed only after the independent provider observes Paid. Revised
content requires a new resource and offer; publishing does not change old purchases.
Transport approval remains an explicit operator step. Remote enrollment is 005B.

Broad owner permission is removed from the first-party UI and old sessionStorage
entries are deleted. The independently served owner origin shows exact request terms
and accepts root permission only from its own origin. Host checking prevents DNS
rebinding; CSP blocks framing and remote code. Cross-origin messages bind opener,
origin and nonce. A service-specific consent capability joins the existing distinct
dispatch and observation capabilities; it cannot approve another agreement. The root
permission stays in the owner window's password input until the operation completes,
then clears. Twillby may renew the approved bounded agreement, never create another
using its consent capability. Direct owner Stop works independently of product API.

The authority remains an operator-run native account on loopback, not a browser-owned
signer. Owner origin integrity and OS/file controls remain trusted. Public HTTPS,
remote provider transport, browser receiving/recovery, lost dispatch acknowledgement,
funded-TLC natural expiry, conditional-review fairness/disputes, concurrency/capital
improvements and shared/one-way routing remain in TW-WO-005B.


## 005B reward and public-network extension (candidate)

Reward payout and durable reconciliation resolve the immutable programme treasury,
including enrolled reward capabilities. Receiver Paid confirmation supplements sender
Success before reward finalization. Configured read-only receivers are identified by
native destination and genesis; browser input cannot select RPC endpoints. Unknown
receivers retain liabilities. Explicit Pudge configuration extends existing native
adapters and services without changing the accepted devnet fallback. Public ingress
must preserve a separately controlled owner approval surface; remote localhost is
not an account connection. Qualification is tracked in `../evidence/TW-WO-005B.md`.

B1 earning/portability is now isolated-devnet qualified at `a9fbd0a`, with independent
Paid reward invoices, exact physical claims and a fresh zero-spendable account. Real
forwarding fees remain in programme spend. A fresh follow-up proves native peer deltas
and preservation of unrelated historical holds. Manual HTTP order reconciliation also
resolves its stored programme treasury rather than a global payer.

Public ingress is a separate fixed-destination loopback process for product routes
and named signed LiveKit webhooks. It never forwards generic RPC, owner authority or
qualification endpoints. Exact HTTPS host/origin checks and verified Pudge capacity/
admission plus durable recovery queues are required before listening. Public mode
disables operator-local owner enrollment and reports remote independent approval
unavailable. Existing local owner grants must retain their original origin/network
reconciliation runtime; use separate Pudge application state. These public boundaries
are implemented/mock-tested, not live public-qualified. The focused 005B supersedes
the older broad queue; preserved receiving/recovery, expiry, review fairness,
capital/routing/concurrency and consumer objectives remain active.

B2 now has actual Pudge settlement evidence: eight paid invoices and one cancelled
funded Review, with independent peer observations, exact claims, signed owner receipt,
real forwarding fees and balance conservation. Fresh Pudge database roles cannot
modify canonical authority or connect from the product into the owner's database.
Native identities are retained; the official contract configuration is explicit.
See `../evidence/TW-WO-005B-PUBLIC-PUDGE.md` for exact source versions and scope.

For B3, public Session authorization/media-token issuance fails closed unless the
approved authenticated provider reports a selected LiveKit Cloud WSS endpoint with
successful credential observation. Local/unapproved endpoints are rejected before
credential use. This readiness check is not public media/ICE qualification. The public
preview marks unavailable Sessions while allowing independently fulfilled resources
and Reviews; it never treats an operator's localhost authority as a remote wallet.

The subsequent B3 checkpoint qualifies actual HTTPS application access and Cloud
WebRTC at `afc5d14`. The tunnel forwards only to the allowlisted ingress; that ingress
requires the tunnel's HTTPS indication and rejects HTTP mutations. No-store headers
protect authenticated responses. Production auth requires the exact public origin.
The Cloud key is confined to protected local provider configuration, used for media
API and verified webhook JWTs; no native financial capability is public. Remote
owner endpoints remain empty. Independent financial approval is not replaced by an
application modal or an exposed operator localhost authority. Stable ingress is still
unqualified. See `../evidence/TW-WO-005B-PUBLIC-ACCESS.md`.
