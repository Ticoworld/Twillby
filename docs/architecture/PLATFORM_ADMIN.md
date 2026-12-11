# Twillby platform administration

The API is mounted under `/api/platform-admin` when `TWILLBY_PLATFORM_ADMIN_ALLOWLIST_FILE` points to an operator-managed JSON array of Better Auth user UUIDs. Use separate named operator accounts. A current server-validated Better Auth session and a listed UUID are both required. Business roles confer zero platform permissions. Replacing the allowlist revokes access on the next request. Set `TWILLBY_PLATFORM_ADMIN_TRIAL_CONFIG_FILE` to the active protected Relay configuration if the same host can read its claim directory.

| GET path | Response |
| --- | --- |
| /overview | `auditId`, observation time, business count, sponsored customer count, merchant passholder count, enabled provider profiles, published programmes, programme ledger totals, settled commercial principal and fees, and number of open dispatch claims. Customer counts can overlap. |
| /businesses | A page of `{id,name,programmes,allocated,reserved,spent}` items. |
| /exceptions | A page of prepared and claimed dispatches with claim ID, source kind, state, amount, maximum fee, timestamps and payment suffix. |
| /health | Application network, worker startup readiness and the Relay trial capacity state. Trial capacity includes claimed and remaining places, aggregate cap and cutoff, when configured. |

List responses include `auditId`, `items` and `nextCursor`. Send the cursor as `?after=...`. Each authorized read that proceeds writes a durable audit row before returning data. A missing session returns 401, an unlisted identity 403, an invalid cursor 400 and unavailable audit or data 503. Treat a disabled deployment as unavailable. Amounts are decimal shannon strings. Customer and provider details are aggregate. The UI should never expose a repair or payment action using these endpoints.

## Merchant handoff

`GET /api/commerce/merchant-benefits` now returns `businessName` from the owning community. Organizer-only `GET /api/commerce/programmes/:id/activation/incentive-cycles/:cycle/passes` returns an opaque pass ID, join time, progress and unlock state for each holder without customer contact details. Results use a 50-row UUID cursor with `?after=...`. Merchant confirmation returns `eventStatus` with `counted`, `duplicate`, `closed` or `complete`, alongside `alreadyCounted` for exact replays. A receipt used for another pass is a conflict.

Provider enrollment can omit `transportId` when exactly one admitted transport matches the verified `accountId`. Discovery returns only transports matched to the caller's verified accounts and includes the matching `accountId`. An explicit transport ID still works for accounts with multiple matches. An operator admits the network endpoint once. The provider discovers and claims that assignment independently.

