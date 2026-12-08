# TW-WO-008 integration handoff

The backend candidate includes main at `2af05fa` and Claude’s published activation UI at `bef24a4`. The loopback environment on port 18960 serves the merged UI, Better Auth, activation routes and PostgreSQL-backed workers. The disposable database is `twillby_activation_test`. Provider and payment transports are simulated. Keep the UI fixture mode off when testing API wiring.

## Frontend qualification

Use [the activation API contract](../architecture/CUSTOMER_ACTIVATION_API.md). Keep frontend edits on the frontend branch so the next merge can incorporate them without parallel changes to those files.

- Wire campaign creation and restricted invitation issuance to the persisted milestone and invitation endpoints. The draft stored in the browser does not grant spending permission.
- Create the blocker through the programme endpoint, then submit its ID as `blockerId` when authorizing a Session, Review or external offer. For an existing eligible sponsored agreement, use the agreement link endpoint. The server returns issue and ticket fields in `agreement.blocker`. Map these to the frontend brief display.
- Use the blocker outcome endpoints for customer reports and sponsor verification. Read sponsor metrics from the campaign endpoint. The frontend’s prototype agreement-level outcome call has no matching backend route.
- Keep Planner’s original challenge and agreement through return. Checkout spends the shared allowance through the same resource agreement path. Attribution requires a blocker link. The local transport can validate resource spend and attribution. An actual separate-origin, purchase-bound Planner return still needs qualification.

## Database rehearsal

A protected dump of the retained Pudge application ledger was restored to `twillby_wo008_rehearsal_test`. Migration 036 ran transactionally on the copy. The existing 31 agreements, 15 grants, 30 units and 21 dispatch claims matched the retained ledger row for row after excluding the new nullable columns. Programme totals and all 30 recorded migration entries matched. Migrations 031–035 also ran together on the copy in a separate rolled-back transaction.

The historical runner still stops on `003_fees.sql`. The stored digest `06cbb93b10d1bd67e92f4eed7d1adc561117af22a9a4ca373b4a33b9fb0d527c` is present in both the older integration ledger and the retained Pudge ledger. Its original bytes were not recovered. The deployed fee columns have the expected types, defaults and nullability. Eleven other retained migration digests match exact line-ending variants. Cutover needs an approved migration procedure against the retained ledger with the original history preserved.

The worker restart test stops reconciliation while the original resource payment is ambiguous. The full 105 shannons stay reserved. A restarted worker recovers the same unit and settles 102 shannons with one simulated send. Live payment state is outside this rehearsal.
