# Sponsored customer session contract

A sponsor backend uses its existing campaign integration credential after authenticating the customer and checking their entitlement. Twillby stores a binding between the integration, an opaque sponsor subject and a single task case. The case captures the campaign's current milestone version at creation.

## Handoff

`POST /api/sponsor-integrations/session` takes the existing server-side Bearer credential and JSON `{requestKey, subject, issue}`. Use stable opaque ASCII identifiers of 16–128 characters from `[A-Za-z0-9_-]` for the subject and request key. Use a separate request key for each task. Keep the issue within 4,000 characters. The server supplies the sponsor name, allowance and offer terms from the campaign. Retries with the same terms keep the same case. A changed subject or issue receives 409. The response contains `{caseId, url, expiresAt}`. The URL targets `/app/sponsored#handoff=<code>` with a five-minute code. Issuing a fresh code invalidates the previous outstanding one.

Read the fragment in the browser, clear it with history replacement, then send same-origin `POST /api/sponsored/exchange` with `{code}`. Success sets a path-scoped HttpOnly cookie and returns `{caseId}`. Load `GET /api/sponsored/case` to resume, including after an external purchase. An invalid, expired or used code gets 404. A declined or interrupted exchange can be recovered through the sponsor product. Session endpoints use non-cacheable responses and same-origin mutation checks.

## Case and checkout

`GET /api/sponsored/case` returns `{caseId, programmeId, sponsorName, programmeName, returnUrl, expiresAt, blocker, allowance, offers, verifiedAt}`. The blocker and allowance use the existing activation API records. The blocker carries the immutable milestone definition, associated assistance and ordered outcomes. The allowance carries limits, reservations, settled spend and remaining permission as shannon strings. Offers use the existing commerce offer representation. Only offers covered by the allowance are returned. `verifiedAt` comes from the sponsor product's milestone observation. `returnUrl` comes from the integration's approved configuration and may be null.

Use the following existing commerce request and response shapes under `/api/sponsored/commerce`.

- `POST /agreements` takes the usual idempotency key and cap with `funding: "sponsored"`, `confirm: true` and the case's `blockerId`. Authorization reserves capacity. Continue through the existing explicit customer consent or start operation before spend.
- `GET /agreements/:id` and `POST /agreements/:id/{start,consent,stop,media-token,planner-return}` apply to the case's own agreements. `POST /units/:id/decision` applies to the case's review units.
- `POST /external-checkout/context` uses an eligible offer and the existing signed external request proof. The tool's `/checkout?mode=sponsored` redirects to `/app/sponsored` with `offerId`, `planner` and `planner_request`. Send the last two values as `challenge` and `plannerRequest` respectively. Verify the context before displaying the external app identity and use the agreement's existing `planner-return` operation after settlement.
- `POST /activation/blockers/:id/outcomes` accepts only the case's `customer_report` event.

The scoped cookie authenticates only the sponsored API. Ordinary users continue to use the existing routes and cookies. A missing, expired or revoked scoped session gets 401. Requests outside the case scope receive 404.

## Renewal and revocation

The session lasts at most eight hours and expires at the earlier allowance or integration expiry. To resume, the sponsor authenticates the customer again and uses the same subject and request key. Successful exchange replaces the previous session. `POST /api/sponsored/logout` revokes the current browser session. `POST /api/sponsor-integrations/session/revoke` with `{requestKey, subject}` permanently closes browser access for the case. This preserves agreements and payment reconciliation. Existing organizer allowance revocation controls financial authority. Integration or allowance revocation also removes scoped browser access.

The existing server-side handoff status and milestone APIs use the same request key. Status responses for a scoped case include `sponsored_session: true`. Sponsor-confirmed resolution, host verification and settled spend retain their separate meanings.
