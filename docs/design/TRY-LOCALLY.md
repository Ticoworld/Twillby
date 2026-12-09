# Try Twillby locally

From `apps/twillby`:

```powershell
npm run try
```

This builds the app, starts the local database and server, seeds a campaign and prints three accounts, a customer invitation link and a suggested run. Everything is test funds on a simulated payment network, so nothing needs a wallet, a code or any understanding of the infrastructure. Press Ctrl+C to stop. Each run starts fresh.

The three roles use three separate browser windows. Use a private window for the customer so the sessions do not mix.

| Role | Where | What to try |
| --- | --- | --- |
| Customer | the printed invitation link | Create an account, describe a problem, pick the sponsored review or session, see the receipt |
| Expert | `/app/provider` as the expert account | Open the case, deliver the review or run the session |
| Founder | `/app/organizer` as the founder account | Funding, budget, Outcomes, Recipients, Your product |

Amounts are tiny (the seeded budget is 0.00001 CKB) because the fixture is small. The funding panel there shows a shared grant style source. To see the other funding states (dedicated account with live balance, balance unavailable, claiming the shared grant in the new-campaign wizard) without a backend, run `npm run dev:fixtures` and open:

- `/app/organizer?fixture=organizer&funding=dedicated`
- `/app/organizer?fixture=organizer&funding=unavailable`
- `/app/organizer?fixture=campaign&grant=1` then New campaign

The local database is the WSL PostgreSQL cluster used for qualification. If `npm run try` reports that the server did not start, check that WSL is running.
