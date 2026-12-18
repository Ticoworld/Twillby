# Twillby app

The Twillby web app and API. A software business funds expert help for its stuck customers, and experts are paid over Fiber. It runs publicly on the Pudge test network at https://twillby.getmatterkeep.com. Test funds have no monetary value. It is not ready for mainnet, production custody or real money.

## What it does

- **Businesses** create campaigns, fund them, approve experts and their services, set spending limits and see each result next to its cost.
- **Customers** get sponsored help without a wallet: a guide, a written review or a live call. A business's own product can hand a customer to Twillby and report when they succeed, through two API calls: Start a case and Report a milestone. See [the integration guide](public/sponsor-integration.md).
- **Experts** publish services, answer requests and see their earnings. To be paid, an expert needs a Fiber payout node that the operator has admitted.

How each service is paid:

- **Guide:** paid once, on delivery.
- **Written review:** paid with a hold invoice. The payment is held while the review is pending, then settled or cancelled. When the business's product reports the fix as verified, that report decides it. A review that expires or is cancelled releases the hold and pays nothing.
- **Live call:** paid per time unit, only while both people are connected and the expert's microphone or camera is on, and never past the customer's limit. Media runs on LiveKit.

Payments settle in CKB or a UDT token (for example the test SUSD token) through the operator's Fiber nodes. Amounts are stored as integers in the asset's base units. pg-boss workers, restartable at any time, reconcile payment status. Campaigns, contribution tasks and member rewards are also supported.

## Run it

Node.js 22.14 or newer.

```sh
npm ci
npm run build
npm test
npm run dev:fixtures
```

`dev:fixtures` serves the app with made-up sample data at `http://127.0.0.1:5199`, with no database and no Fiber. `npm run try:portable` runs the simulated payment sandbox against a disposable PostgreSQL 16 instance.

## Database and configuration

Use a fresh, isolated PostgreSQL 16 database. Never point it at Fiber node state or a live product database.

- Apply migrations with `TWILLBY_TEST_DATABASE=1 npm run migrate:test`. The runner accepts only a database whose name contains a delimited `test` segment, serializes concurrent runs, records a SHA-256 hash for each migration and refuses to rerun a migration whose contents changed.
- The simulated provider uses a separate database: `TWILLBY_TEST_DATABASE=1 npm run migrate:provider:test`.
- Configure PostgreSQL with the `PG*` variables. Set `TWILLBY_ORIGIN` and `BETTER_AUTH_URL` to the exact origin, and supply `BETTER_AUTH_SECRET` (at least 32 random bytes) from a secret store, never from Git.
- Sign-in uses Better Auth 1.7.29 with sessions and rate limits stored in PostgreSQL. The IP resolver ignores client forwarding headers unless a trusted proxy is configured.
- Live payments stay off until the operator configures and verifies the test network, the exact chain genesis, separate treasury and provider identities, and server-side credentials. There is no endpoint that pays an arbitrary invoice.

## Tests

- `npm test`: unit tests, no database needed.
- `npm run test:journeys`: desktop and 375 px browser journeys on sample data.
- Database tests (`test:db`, `test:api`, `test:e2e`, `test:provider`, `test:tasks`, `test:auth:migration`, and `node --test test/payment-engine.integration.mjs`): need isolated PostgreSQL databases, `TWILLBY_TEST_DATABASE=1` and migrations applied first. `test:api` also needs a loopback `TWILLBY_TEST_ORIGIN`.
- `npm run qualify:sponsored:devnet -- --execute-isolated-devnet-sponsored-payment`: one real payment on an isolated devnet. It runs only after channel, route, database and receipt checks, and never overwrites a receipt.

None of these use live Fiber payments unless that is stated.

## Limits

- Testnet only. Mainnet, production custody and a security review come later.
- The operator admits expert payout nodes by hand.
- Email verification is not configured. Password reset links are copied by an operator from **Operator → Password resets**; each works once and expires after one hour.
- The installable app shell caches only static assets. Accounts, activity and payment state are never cached.

See [known limitations](../../docs/KNOWN_LIMITATIONS.md) for what was observed and when.
