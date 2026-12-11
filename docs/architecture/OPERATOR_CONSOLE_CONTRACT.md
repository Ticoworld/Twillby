# Operator console: read-only backend contract

Status: proposed by the frontend on December 11, 2026. The console UI is built and runs on fixtures (`?fixture=operator`). It becomes real when these routes exist. Codex owns the backend and may change names; tell the frontend in `docs/design/FRONTEND_NOTES.md`.

## Who this is for

The people who run the Twillby deployment, not a business owner. A business owner sees one business. The operator sees all of them, and needs to answer five questions fast:

1. Is the platform healthy right now?
2. Which businesses hold commitments, and how much of it is spent?
3. Which providers can actually be paid?
4. Is every payment reconciled, and which ones are not?
5. How much public trial capacity is left?

## Principles

- **Read-only.** There are no write routes in this contract. No refunds, transfers, key changes, account changes or impersonation. Anything that moves money stays with the existing owner-authorized flows and operator runbooks.
- **Authenticated, not public.** Same-origin session cookie plus an operator allowlist held in server configuration (user ids). Everyone else gets `403 {"error":"Operator access required"}`; the console shows "You do not have operator access".
- **Minimum personal data.** Businesses and providers are identified by their public names. Customers appear only as counts. Payments, agreements and keys appear as the last 8 characters of their ids or hashes. No emails, no secrets, no signed material, no Biscuits.
- **Honest about freshness.** Every response carries `generatedAt`; each health item carries `checkedAt` and `state` of `ok | degraded | down | unknown`. `unknown` means "not measured", never "ok".
- **Amounts** are decimal shannon strings, as everywhere else.

## Routes (all `GET`, under `/api/operator`)

| Route | Purpose |
| --- | --- |
| `/access` | `{operator: true}` or 403. The UI calls this once to decide whether to show the Operator workspace. |
| `/overview` | Everything the first screen needs, below. Cacheable for 15 s. |
| `/businesses?cursor=` | Paged list of businesses (communities) with their programmes. |
| `/providers?cursor=` | Paged list of providers with receiving readiness and earnings. |
| `/payments?state=&cursor=` | Paged agreements and dispatch claims, filterable by state. |
| `/incentives?cursor=` | Paged incentive cycles across businesses. |

`/overview` alone is enough for the first release; the paged routes can follow. Lists inside `/overview` are the top 25 by most recent activity.

## `/overview` shape

```jsonc
{
  "generatedAt": "2026-12-11T09:00:00Z",
  "network": "pudge-testnet",
  "build": {"commit": "ddc038c", "migrations": 45},
  "health": [
    {"key": "database", "label": "Database", "state": "ok", "checkedAt": "…", "detail": "migration 45"},
    {"key": "ledger", "label": "Payment ledger", "state": "ok", "detail": "0 open agreements, last backup 08:41"},
    {"key": "treasury", "label": "Sponsor treasury", "state": "ok", "detail": "2 channels ready"},
    {"key": "livekit", "label": "Live sessions", "state": "ok"},
    {"key": "jobs", "label": "Background jobs", "state": "ok", "detail": "0 failed in 24 h"},
    {"key": "relay", "label": "Public trial (Relay)", "state": "ok"}
  ],
  "totals": {
    "businesses": 7, "programmes": 9, "customers": 134, "providers": 5,
    "committed": "…", "reserved": "…", "spent": "…", "unallocated": "…"
  },
  "businesses": [
    {"id": "…", "name": "Lumen Auth", "programmes": 2, "state": "live",
     "allocated": "…", "reserved": "…", "spent": "…", "customers": 41,
     "incentiveCommitted": "…", "lastActivityAt": "…"}
  ],
  "providers": [
    {"id": "…", "name": "Northlight Studio", "receiving": "ready",
     "liveReady": true, "services": 3, "settled": "…", "pending": "…", "lastSettledAt": "…"}
  ],
  "incentives": [
    {"cycleId": "…", "business": "Lumen Auth", "label": "Visit the shop", "mode": "merchant",
     "awarded": 3, "maxAwards": 20, "committed": "…", "reserved": "…", "spent": "…", "redeemBy": "…", "phase": "earning"}
  ],
  "reconciliation": {
    "settled": 38, "failed": 2, "inflight": 0, "ambiguous": 1,
    "openAgreements": 0, "lastBackupAt": "…",
    "attention": [
      {"agreement": "ab12cd34", "state": "ambiguous", "amount": "…", "business": "…", "provider": "…",
       "updatedAt": "…", "note": "Sender reports Inflight; receiver reports Cancelled. Status-only."}
    ]
  },
  "trial": {
    "places": 5, "claimed": 1, "remaining": 4, "claimsEndAt": "2026-12-19T00:00:00Z",
    "perCaseCap": "110000", "combinedCap": "550000", "spent": "100000"
  }
}
```

`receiving` is one of `none`, `provisioning`, `control_verified`, `ready`, `blocked`. `phase` is `earning`, `redeeming`, `ended` or `stopped`. `state` for a business is `draft`, `live`, `paused` or `ended`.

## What the console shows (and what it deliberately does not)

Shows: platform health with freshness, an "Needs attention" list derived from the data above, business commitments and spend, provider readiness and earnings, incentive programmes, payment reconciliation counts and the specific payments that are ambiguous or failed, public-trial capacity.

Does not: edit anything, show customer identities, show keys or signed material, or offer any action that moves or reserves money.

## Open questions for Codex

1. Where does the allowlist live (environment variable of user ids is enough)?
2. Can `health` entries for treasury and LiveKit be measured without a network call per request? If not, cache 30 s and report `checkedAt`.
3. Is `ambiguous` a stored state or derived? The console only needs a list plus a short human note.
