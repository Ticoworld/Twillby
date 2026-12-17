# Architecture

Twillby connects a business, a customer and an expert around a bounded support case.

## Main parts

- `apps/twillby/src/ui` contains the React customer, expert, business and operator screens.
- `apps/twillby/src` contains the Express API, Better Auth, commerce routes and workers.
- PostgreSQL stores businesses, campaigns, cases, allowances, agreements and payment history.
- Fiber carries CKB and test-token payments through an admitted treasury route.
- LiveKit supplies attendance evidence for metered sessions.
- `examples/sponsor-relay` shows a sponsor product handing a customer to Twillby.
- `examples/webhook-inspector` shows a product checking a purchase-bound result.

## Money flow

A sponsor grants a customer a bounded allowance for approved help. Twillby checks the sponsor, customer, offer and remaining cap before reserving funds. The worker prepares the expert invoice, verifies it against the authorization, sends through Fiber, and reconciles the sender and recipient states. An uncertain send keeps its reservation and is observed by payment hash. Twillby never sends a replacement for an uncertain payment.

A review hold is released only after the configured product check and delivery rules pass. A cancelled, failed or expired case releases unused reserved funds. A metered session charges only while both participants are connected and the session has not reached its cap. A customer may rejoin within the 90-second grace period without being charged for the gap.

## Trust boundaries

Better Auth protects signed-in accounts. Sponsor links and integration keys are scoped to one sponsor and campaign. State-changing routes check the authenticated role and resource ownership. Product verification is accepted only from the configured sponsor integration. Payment records and evidence remain in the database and evidence folder.

## Data and testing

Migrations live in `apps/twillby/sql`. Database and browser tests live in `apps/twillby/test`. Sample fixtures run without a database and display a sample-data banner. Testnet records are operator-run test evidence and have no monetary value.
