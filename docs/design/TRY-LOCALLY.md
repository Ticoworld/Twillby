# Try Twillby locally

Open [the local review application](http://127.0.0.1:18962). To launch a fresh set of review accounts and invitations, run this from `apps/twillby`.

```powershell
npm run try
```

The command uses the Windows WSL PostgreSQL qualification cluster on loopback port 55440. It creates dedicated review and provider databases on first use, applies the product migrations, and prints four accounts, a shared local password, and a new-customer link for each campaign. Each launch adds a new set of review accounts without resetting old cases. Stop the app with Ctrl+C. If the review app is already running, reuse it or stop its launcher before running it again.

| Role | Where to start | What to inspect |
| --- | --- | --- |
| Northwind API founder | `/app/organizer` | Shared grant of 1,000 CKB for one campaign. Inspect budget, customers, outcomes and integrations. |
| Harbor Webhooks founder | `/app/organizer` | Independently accounted treasury with 5,000 CKB of starting capacity and a 2,500 CKB campaign. Inspect the funding address, live-reading time and balance after settlement. |
| Expert | `/app/provider` | Look for the Paid by breakdown for both sponsors. Open a customer review and publish the delivery. |
| Customer | `/app` or a printed invitation | Use the seeded account to see both campaigns or use a new customer account to redeem one of the links. Describe a blocker, request a 15 CKB review, accept the delivery and report whether it resolved the problem. |

Use separate browser profiles for simultaneous roles. The launcher exercises the real authentication, grants, treasury enrollment, allowances, authorization, dispatch claims, reconciliation and receipt APIs. It initializes each campaign with one settled guide purchase, priced at 5 CKB and 8 CKB respectively, plus a simulated fee of two shannons per purchase. The customer starts with a 75 CKB allowance in each campaign.

The payment network is simulated and the displayed local deposit address is a placeholder. LiveKit media, public Relay return and Workshop Planner's public origin require separate integration qualification. The local review run leaves production reservations, provider balances and Pudge payments untouched.

## Local runtime ownership

For the separate frontend product review stack, build from `apps/twillby` and run `node test/try-local.mjs --frontend`. It serves `http://127.0.0.1:18963`, uses simulator ports 19995 and 19994, and creates `twillby_frontend_review_test` and `twillby_frontend_review_provider_test`. The existing backend review stack can run concurrently.

The product review stack owns ports 18962, 19996 and 19997. The frontend qualification stack uses 18961 and 19998. Both use the WSL PostgreSQL cluster on 55440 with separate databases. Coordinate with the backend owner before stopping the review process or clearing its active runtime files. Keep the WSL qualification cluster available to both stacks.

After an interruption, check the review ledger for pending commerce units. With terminal units only, set `REAL_API_INFO` to the original review run's `runtime.json` and `TWILLBY_RESUME_PRODUCT_REVIEW` to the matching simulator directory containing `routes.json` and `transport`. Run `node test/real-api-local.mjs` with the same disposable review database and fixture environment as the launcher. This reuses the existing accounts, campaigns and routes. Sign in again after recovery if your browser session expired.
