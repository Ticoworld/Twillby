# Payout safety check — sponsored Sessions and Reviews checkpoint

**Completed 7 December 2026 (Africa/Lagos), isolated devnet only.** This extends
`63cd82d` and preserves the accepted `74ebb64` earn/spend/withdraw fallback.
Overall SPEC and Payout safety check remain partial. No historical successful qualifier was
replayed; no healthy Fiber node, existing database or existing signer was reset.

## Actual product and financial results

The new Community collaboration lab uses the existing canonical physical treasury.
A control-verified host published offers; an organizer approved and sponsored a
member. The member participated through the programme's Sessions & reviews tab.
LiveKit carried actual media from disposable automated Chrome participants using
synthetic microphones. RoomService independently observed participation. This is
engineering qualification, not evidence of human mentoring quality or a real pilot.

| Capability | Actual result |
| --- | --- |
| Bounded session | Three distinct 0.001 CKB Fiber payments; hard total cap 0.003 CKB; all sender Success / provider Paid |
| Stop, host disconnect, reload | Three additional sessions, one settled 0.001 CKB block each; unused reserves released; no later charge units; original agreement/receipts retained |
| Conditional review | Actual hold invoice Received, structured code review delivered, requester accepted through UI, native Success / Paid; 0.002 CKB |
| Explicit cancellation | Actual Received to Cancelled; payer Failed, zero spending, restored native liquidity |
| Live interrupted payment | Product/worker process stopped while a new payment was Inflight / Received; restarted against persisted state; same hash; explicit cancellation finalized with no redispatch |
| Missed outcome deadline | Two actual funded reviews cancelled after skipped delivery, including a 30-second review created, approved, sponsored and submitted through UI |
| Invoice expiry | Separate fresh **unfunded** native hold invoice Open to Expired, no TLC or dispatch. This does not qualify natural expiry of a funded TLC |
| Media access | Human participant names, mobile controls contained at 390px; stopped room rejected its prior short-lived join token with automatic room creation disabled |
| Boundaries | Guest denied; member cannot publish host notes; host cannot accept requester-authority review; product cannot edit provider approval or connect to provider's vault database |

The commercial ledger contains **seven settled units and four failed/cancelled
units**, each with a unique hash and one terminal physical dispatch claim. Six
metered payments settled in **154–190 ms native elapsed time** each. The accepted
review took **8,055 ms**, including its held/outcome interval; these are not HTTP
checkout latency or participant throughput measurements. All eleven charged/held
attempts reported zero routing fee.

| Account | Before | Final |
| --- | ---: | ---: |
| Treasury clean-route payment balance | 94 CKB | 93.992 CKB |
| Independent Provider A balance | 6 CKB | 6.008 CKB |
| New programme allocation | 1 CKB | 1 CKB |
| New programme spent | 0 | 0.008 CKB |
| New programme reserved / task reserved | 0 / 0 | 0 / 0 |

Both peers report zero active offered/received TLC balance on the qualified route.
One acknowledged removal record remains in its RPC history. The unrelated historical
browser TLC remains unresolved on its separate route and contributes no capacity.
The original programme remains 5 CKB spent, zero reserved; total canonical programme
spending is therefore 5.008 CKB. Channel funding capital remains 300 CKB for the
100 CKB combined payment balances. This is reusable locked capital, not subsidy.

## Evidence

- [Complete financial receipt](receipts/payout-safety-commerce-devnet-r1.json): exact
  hashes, claim IDs, sender/receiver states, before/after balances, usage evidence,
  deadlines, fees, timings, role checks and retained recovery failures.
- [Member session receipt](screenshots/payout-safety-commerce-member-final.png),
  [accepted review](screenshots/payout-safety-commerce-review-final.png),
  [organizer](screenshots/payout-safety-commerce-organizer-final.png).
- [Actual mobile media](screenshots/payout-safety-commerce-host-media-mobile-final.png),
  [host publishing](screenshots/payout-safety-commerce-host-publishing.png),
  [organizer sponsorship](screenshots/payout-safety-commerce-organizer-sponsorship.png),
  [deadline cancellation](screenshots/payout-safety-commerce-review-deadline-refund-mobile.png),
  [worker recovery](screenshots/payout-safety-commerce-worker-recovered-cancellation-mobile.png).

The historical qualification snapshots retain earlier UI states. The final images
show current disclosures: personal funding for these new services is unavailable.

## Safety findings and corrections

The first media run disconnected before authorizing a unit: zero expense and full
reserve release. Audio-first joining succeeded. Desktop Chrome devices are disposable
fixtures; the owner's signer and manual credentials were never used.

A terminal review initially retained its accounting reservation because a background
liquidity observation excluded the whole channel while its payment was held. Gateway
terminal reconciliation now refreshes native liquidity before accounting finalization.
A PostgreSQL regression reproduces the zero-liquidity snapshot and verifies recovery.
Creating a new funded programme also now requests a fresh authoritative observation.
Final worker hardening retains cancellation receipts and refuses failed-payment
finalization while the receiver still reports unresolved TLCs. Six PostgreSQL
commerce tests passed after this change. Historical terminal rows were preserved;
their native cancellation receipts remain in the evidence JSON.

Pinned RC2 `list_channels.pending_tlcs` serializes **all retained TLC records**.
Both peer records for a cancelled payment reached `RemoveAckConfirmed`; pinned
`fiber-types/src/channel.rs::commitment_signed_tlcs_v2` excludes this exact state
from both commitments. Twillby excludes only this exact acknowledged-removal state;
unknown/intermediate states still retain holds. Independent terminal sender and
receiver status remains mandatory. Actual offered/received balances of zero and
unchanged native funds verified cancellation recovery; no elapsed-time assumption
or unsafe preimage release was used.

RC2 adds privacy padding in four-hour increments under its default fourteen-day
payment timelock limit. Requesting a ten-minute final delta does **not** bound the
actual TLC to ten minutes. Received hold invoices ignore the short MPP hold timer;
invoice expiry alone does not release them. The app uses at most five-minute review
windows, derives a conservative deadline from observed invoice/TLC expiry, and
explicitly cancels skipped work. Actual review cancellation restored capacity.
Natural expiry of a funded TLC, force-close/watchtower recovery and offline outcome
authority loss remain unqualified. Long engagements must not be advertised using
these short-window hold workflows.

Cancellation decisions are immutable and cancellation can safely retry the same hash
after a lost acknowledgement. Preimage release is claimed once before native settle;
ambiguous settlement is inspected rather than issuing another payment. A failed
settlement call before native receipt can retain funds until a safely established
terminal outcome; this is a remaining operational limitation, not permission to
release a reservation early.

Published offers cannot return to draft or change financial/outcome terms. Closed
offers cannot reopen. Authorized work, consumption evidence, idempotency identity
and active provider bindings are immutable. Migration 020 closes the draft-state
escape discovered during review. All migrations were additive and checksummed;
protected backups preceded both retained-ledger migrations.

One synchronous restart helper left its caller blocked after the app restarted.
The caller alone was stopped; independent provider deadline cancellation protected
the held payment. The asynchronous helper and its missing-exit-code handling were
corrected. A **fresh** subsequent live in-flight restart/cancellation passed using
the corrected runtime and exact original hash. Neither case restarted Fiber.

## Validation and limitations

Build and typecheck pass. **39 unit tests, six real-PostgreSQL commerce integration
tests and four authority/gateway integration tests pass.** Existing provider, task,
reward/payment and authentication-migration regressions passed. Payment/media fakes
in disposable integration databases are explicitly separate from the live receipt.
All commercial pg-boss jobs were completed at inspection (41, before final media
presentation cleanup); there were no remaining active financial liabilities.

Personal session/review funding is guarded off at the API and UI. The generic budget
and invoice interfaces are not an owner-operated payment authorization mechanism or
a verified personal balance. The previously accepted external account remains closed,
its consumed connector allowance unchanged. Built-in browser receipt/recovery,
general wallet/provider connectivity and deterministic outcome checkers remain open.
These services currently reuse the existing independent team-operated Provider A;
a new port is not represented as a newly independent business.

Public testnet, production custody, a real user pilot, 20/50-participant workloads,
loss of the review vault, natural funded-TLC expiry and dispatcher death precisely
after native send but before acknowledgement remain unqualified. The live restart
test interrupts an **already Inflight held payment**; it is distinct from a lost
dispatch-acknowledgement test. Sessions' large optional media bundle also needs
further loading optimization. See [deployment preparation](../evidence/EVIDENCE.md)
and [architecture](../ARCHITECTURE.md).

