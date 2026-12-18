# Twillby

Twillby helps software businesses pay for bounded expert help when a customer gets stuck.

- [Live Twillby site](https://twillby.getmatterkeep.com/)
- [Sample tour](https://twillby.getmatterkeep.com/app/sponsored?tour=sponsored)
- [Relay trial](https://twillby-relay.getmatterkeep.com/)

Twillby runs on the CKB Pudge testnet. Fiber carries the expert payment over an admitted route. A sponsor sets the cap, and the ledger records reservations, payments and delivery evidence. Test funds have no monetary value, and usage so far is the team's own testing.

## Try it

Follow the [judge path](docs/JUDGE_PATH.md) for a five-minute tour. The [testing guide](docs/TESTING_GUIDE.md) covers customer, expert and business journeys.

## Run locally

The sample-data app needs Node.js 22.14 or newer and npm.

```powershell
cd apps/twillby
npm ci
npm run build
npm test
npm run dev:fixtures
```

Open `http://127.0.0.1:5199/app?fixture=member` for the customer, `/app/provider?fixture=provider` for the expert or `/app/organizer?fixture=organizer` for the business. The banner marks made-up data. Stop the server with Ctrl+C.

The simulated payment sandbox needs a disposable PostgreSQL 16 instance. See [the app guide](apps/twillby/README.md) for the database setup and `npm run try:portable` command.

## Test

From `apps/twillby`:

```powershell
npm run build
npm test
npm run test:journeys
```

The browser journeys exercise desktop and 375px fixture screens. The integration tests cover caps, cancellation, expiry, reconciliation, role boundaries and the external Webhook Delivery Inspector flow.

## Repository map

| Path | Purpose |
| --- | --- |
| `apps/twillby/src` | Express API, React app, authentication, commerce and workers |
| `apps/twillby/sql` | PostgreSQL migrations and constraints |
| `apps/twillby/test` | Unit, database, integration and browser tests |
| `examples/sponsor-relay` | Sponsor-side inventory replay and Twillby link transfer |
| `examples/webhook-inspector` | External product checkout and delivery check |
| `examples/receive-ready` | Receive-ready integration fixture and verifier |
| `examples/workshop-planner` | A second example product, a workshop planner, that hands its users to Twillby |
| `packages/fiber-browser` | Browser wallet runtime assets used by staging |
| `packages/fiber-funding-helper` | Rust tools that sign a sponsor's channel-funding transaction and compute CKB transaction hashes |
| `patches` | Changes we applied to Fiber and its LSP test agent: Pudge support, cancellation and chain timeouts |
| `scripts` | Local setup, test, evidence and recovery helpers |
| `docs/evidence` | Public evidence index, receipts and screenshots |

## Design and limits

Read [architecture](docs/ARCHITECTURE.md), [security](docs/SECURITY.md), [known limitations](docs/KNOWN_LIMITATIONS.md), [roadmap](docs/ROADMAP.md) and [evidence](docs/evidence/EVIDENCE.md). The public evidence page is [live here](https://twillby.getmatterkeep.com/?evidence). Independent adoption has not happened yet. Production custody and mainnet operation are outside this release.

## License

MIT. See [LICENSE](LICENSE).
