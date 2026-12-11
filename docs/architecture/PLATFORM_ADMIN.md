# Twillby platform administration

The API is mounted under `/api/platform-admin` when `TWILLBY_PLATFORM_ADMIN_ALLOWLIST_FILE` points to an operator-managed JSON array of Better Auth user UUIDs. Use separate named operator accounts. A current server-validated Better Auth session and a listed UUID are both required. Business roles confer zero platform permissions. Replacing the allowlist revokes access on the next request. Set `TWILLBY_PLATFORM_ADMIN_TRIAL_CONFIG_FILE` to the active protected Relay configuration if the same host can read its claim directory.

| GET path | Response |
| --- | --- |
| /overview | `auditId`, observation time, business count, sponsored customer count, merchant passholder count, enabled provider profiles, published programmes, programme ledger totals, settled commercial principal and fees, and number of open dispatch claims. Customer counts can overlap. |
| /businesses | A page of `{id,name,programmes,allocated,reserved,spent}` items. |
| /exceptions | A page of prepared and claimed dispatches with claim ID, source kind, state, amount, maximum fee, timestamps and payment suffix. |
| /health | Application network, worker startup readiness and the Relay trial capacity state. Trial capacity includes claimed and remaining places, aggregate cap and cutoff, when configured. |

List responses include `auditId`, `items` and `nextCursor`. Send the cursor as `?after=...`. Each authorized read that proceeds writes a durable audit row before returning data. A missing session returns 401, an unlisted identity 403, an invalid cursor 400 and unavailable audit or data 503. Treat a disabled deployment as unavailable. Amounts are decimal shannon strings. Customer and provider details are aggregate. The UI should never expose a repair or payment action using these endpoints.

## Operator console

The application serves the Operator workspace at `/app/operator`. The same identity policy guards `GET /api/operator/access` and `GET /api/operator/overview`. Overview returns one audited snapshot with build, health, totals, and bounded business, provider, incentive and reconciliation lists. The public trial section reads the production claim state, and spend comes from the trial integration ledger. Observations without a live probe display as not measured. Programme budget totals include drafts. Unused programme budget is remaining allocation after current reservations and spend. Customer numbers count account identities and scoped customer sessions.

## Merchant handoff

`GET /api/commerce/merchant-benefits` now returns `businessName` from the owning community. Organizer-only `GET /api/commerce/programmes/:id/activation/incentive-cycles/:cycle/passes` returns an opaque pass ID, join time, progress and unlock state for each holder without customer contact details. Results use a 50-row UUID cursor with `?after=...`. Merchant confirmation returns `eventStatus` with `counted`, `duplicate`, `closed` or `complete`, alongside `alreadyCounted` for exact replays. A receipt used for another pass is a conflict.

Provider enrollment can omit `transportId` when exactly one admitted transport matches the verified `accountId`. Discovery returns only transports matched to the caller's verified accounts and includes the matching `accountId`. An explicit transport ID still works for accounts with multiple matches. An operator admits the network endpoint once. The provider discovers and claims that assignment independently.

## Owner recovery handoff

An external Pudge account operator can run `build/pudge-recovery-connector.js` on loopback port 18416 with `TWILLBY_OWNER_RECOVERY_CONFIG_FILE`. Configuration holds the exact HTTPS application `origin`, verified `destination` public key, explicit `channels` allowlist, a durable private claim `directory`, a loopback `fiberEndpoint`, and paths to `browserTokenFile`, `observerTokenFile` and `operatorTokenFile`. The browser token contains 32 random bytes in base64url. The separate native credentials are scoped to observation and cooperative closure.

Use tab-scoped owner authorization with the existing external wallet client. `POST /channels` lists eligible channels and current balances. After the owner confirms a specific channel, call `POST /close` with `{channelId,confirm:true}`. HTTP 202 means check the original channel, including after a timeout. When it is closed, the signed-in owner can call `POST /api/member/account/verify-channel-closure` for the committed CKB receipt. The connector uses the signer's configured CKB funding key and supports cooperative closure only. Test coverage includes lost replies and restart. The authenticated connector completed a cooperative Pudge close in transaction ending `58d2a489`. Two requests used one durable claim. The owner verified 24,999,999,472 shannons returned to the CKB funding key through the signed-in Twillby API. The connector was exercised over loopback HTTP and the receipt through Chromium. The recovery screen can review the local connector and verify the committed receipt. Chrome requires the Twillby origin's Loopback network permission. The production application database role needs SELECT on twillby_schema_migrations for the console's migration count.

