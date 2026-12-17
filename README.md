# Twillby

Twillby helps software teams recover customers who get stuck during onboarding. A sponsor funds a bounded case, an independent expert delivers help, and the sponsor's own product can verify that the fix worked. The customer can use sponsored help without a Fiber wallet.

Fiber settles the expert's payment on CKB Pudge. For outcome-conditioned reviews, Twillby ties settlement to an authenticated product verification for the delivered review. The PostgreSQL ledger records reservations, provider principal and routing fees. If a native send loses its acknowledgement, recovery observes the original payment hash.

## Try the hosted product

- [Twillby and the public sample tour](https://twillby.getmatterkeep.com/)
- [Public Relay review](https://twillby-relay.getmatterkeep.com/) and [founder Relay](https://twillby-founder-relay.getmatterkeep.com/) with the [judge starting path](docs/JUDGE_PATH.md)
- [Receive-ready browser wallet staging](https://twillby-receive-staging.getmatterkeep.com/)
- [Pudge qualification evidence](https://twillby.getmatterkeep.com/?evidence) and [downloadable receipts](https://twillby.getmatterkeep.com/assets/qualification-evidence.json)

The main Relay offers a free public trial for a product-verified review, subject to available places and expert availability. The customer needs no invitation, account or wallet. The separate founder walkthrough uses the access pack the team provides. Receive-ready staging requires its own invitation and a Pudge-funded browser channel. The public sample tour uses fixtures. The demonstration video is distributed with the submission. See [known limitations](docs/KNOWN_LIMITATIONS.md).

## Run locally

### Sample data, no database

Use Node.js 22.14 or newer in the 22.x line and npm. From a fresh checkout, run:

```powershell
cd apps/twillby
npm ci
npm run build
npm test
npm run dev:fixtures
```

Open the sample [customer](http://127.0.0.1:5199/app?fixture=member), [expert](http://127.0.0.1:5199/app/provider?fixture=provider) or [business](http://127.0.0.1:5199/app/organizer?fixture=organizer) screen. All data is sample data. Stop the server with Ctrl+C.

### Simulated payment sandbox

Use Node.js 22.14 or newer in the 22.x line, npm and a fresh PostgreSQL 16 instance listening on loopback port 55446. Create two empty databases as the instance's local `postgres` user. These commands run in PowerShell with PostgreSQL's `createdb` on PATH. Enter the disposable instance password when prompted. The sandbox reads the environment variable listed in the [example](apps/twillby/.env.example).

```powershell
createdb -h 127.0.0.1 -p 55446 -U postgres twillby_submission_review_test
createdb -h 127.0.0.1 -p 55446 -U postgres twillby_submission_review_provider_test
$env:TWILLBY_REVIEW_PG_PASSWORD = Read-Host 'Disposable PostgreSQL password'
cd apps/twillby
npm ci
npm run try:portable
```

Open the local origin printed by the launcher at [127.0.0.1:18966](http://127.0.0.1:18966). In separate browser profiles, use the printed sample customer and expert accounts. Open the sponsored case, request a review, deliver it from Expert Desk and accept the delivery from the customer tab. The sandbox seeds both a shared and a dedicated sponsor. It stores application data in the two local databases and simulates Fiber transport and media usage. Stop the launcher with Ctrl+C.

For real Pudge operation, see the [operations index](docs/operations/CURRENT_STATE.md) and the [Receive-ready deployment record](docs/operations/TW-WO-022-STAGING.md). Pudge requires admitted funded routes and provider identities, scoped RPC credentials, PostgreSQL, private configuration and HTTPS/WSS for browser use. Paired sessions additionally require LiveKit. Mainnet and production custody are outside this release.

## Verify the checkout

From `apps/twillby`:

```powershell
npm run build
npm test
```

From the repository root:

```powershell
node --test examples/sponsor-relay/server.test.mjs examples/receive-ready/web.test.mjs examples/receive-ready/verifier.test.mjs
```

For the simulated checkout, apply the application migrations to its disposable database and `apps/twillby/sql/provider_001.sql` to the separate disposable provider database. Set `PROVIDER_PGDATABASE` before running `npm run test:e2e`.

See the [acceptance results](docs/operations/TW-WO-026-AUDIT.md) for isolated PostgreSQL commands, historical native receipts and remaining qualification work.

## Repository map

| Path | Responsibility |
| --- | --- |
| `apps/twillby/src` | Express API, React UI, Better Auth, authorization, accounting and payment workers |
| `apps/twillby/sql` | Additive PostgreSQL migrations and constraints |
| `apps/twillby/test` | Disposable database fixtures, simulations and qualification harnesses |
| `examples/sponsor-relay` | Sponsor application and independent inventory replay verifier |
| `examples/receive-ready` and `packages/fiber-browser` | Browser wallet staging adapter and Fiber browser runtime assets |
| `scripts` and `docs/operations` | Operator tooling, deployment and recovery records |
| `docs/evidence` and `docs/security` | Qualification receipts and operational risk records |

Start with the [verified review contract](docs/architecture/PRODUCT_VERIFIED_REVIEW.md) and [current evidence by capability](docs/operations/CURRENT_STATE.md).
