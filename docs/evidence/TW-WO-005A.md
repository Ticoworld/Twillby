# TW-WO-005A — implementation progress

7 December 2026 (Africa/Lagos). Baseline: `65baab5a42b8220858d403a10a09248f4bd1b588`.

## Sponsorship lifecycle milestone

Implemented continuing sponsorship checks at consent, new unit commitment and the
transaction that claims dispatch. Sponsorship row locks serialize those operations
with organizer revocation. Authorization also rechecks wall-clock expiry after
waiting for the sponsorship lock. An already-claimed dispatch can complete after
revocation; the dispatch transaction is the commitment boundary.

Organizer-only listing and idempotent revocation endpoints are exposed in the
Sessions/Reviews workspace. Revocation queues durable recovery. Worker ticks stop
expired/revoked agreements, release unused authorization and retain all nonterminal
unit liabilities. An invoice bound but never claimed cannot dispatch after revocation.
Ambiguous/held units continue through the existing reconciliation/outcome engine.
Existing aggregate constraints, fees and exact physical dispatch protections remain.

Validation: build/typecheck, 41 unit tests, and 10 PostgreSQL commerce integration
tests pass. Four new cases cover expiry, revocation, ambiguous hold reconciliation,
and row-lock fencing of concurrent dispatch/commitment. PostgreSQL tests use fresh
disposable identities and simulated Fiber/provider/media outcomes. They do not
qualify actual native settlement. UI controls are compiled; browser interaction has
not yet been qualified. Existing bundle-size warning remains.

Only named disposable integration databases were exercised; no retained financial
ledger, native process, signer, channel or historical payment was changed or replayed.
No new financial PASS, payment hash or live balance claim is made.

## Remaining assignment

005A is incomplete. Dynamic organizer treasury enrollment/routing (A1), verified
provider enrollment and generalized resource commerce (A2), independent owner
approval (A3), integrated fresh-identity devnet acceptance, and live sponsorship
revocation qualification remain outstanding. Current live application has not been
restarted with this change. This is an implementation milestone, not PM acceptance
or the integrated checkpoint. Preserve every TW-WO-005B item in the handoff.
