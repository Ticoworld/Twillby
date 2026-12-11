# Resuming a paid service after reload or reconnection

Proposal from the frontend for Codex to implement. The UI already consumes it as optional.

## Observed today
Starting a service from an unlocked benefit creates a commerce agreement and opens the sponsored case. Opening the benefit again and choosing "Use" (a fresh `handoff`) already restores the running session on the case page, so the server side of resume works. What the customer cannot do is discover that a service is open: `/app/benefit/<cycle>` offers "Choose a service" even while a session is live.

## Contract
`GET /api/commerce/merchant-benefits/:cycle` (and the same shape per item in `GET /api/commerce/merchant-benefits`) gains an optional field:

```json
"active": {"agreementId": "uuid", "title": "SUSD live training", "kind": "session|review|resource", "state": "authorized|active|stopping"} | null
```

Rules: the customer's own non-terminal agreement (`authorized`, `active`, `stopping`) funded from this pass's sponsorship; at most one, the most recent; `null` or absent when none. No amounts are needed, the case page shows them. A terminal agreement (`finished`, `failed`) is never reported.

## UI behaviour (implemented)
- Unlocked pass with `active`: shows "<title> is still open", the primary action becomes "Rejoin <title>" (sessions) or "Open <title>", and it uses the existing `handoff` so the case page restores the running service. Without `active` nothing changes.
- Reconnection inside a live room is already handled by "Reconnect audio" on the case page.

## Test
`ui-flows` flow `resume-session` (fixture `?resume=1`). On the real stack: start a SUSD live service, reload the pass page, expect "Rejoin".
