# Incentive cycle contract

An integration can run one activity period at a time. After an activity period closes, publish a new cycle with the same integration ID and new dates. Customers can still redeem awards from earlier cycles until their original deadline. Its published campaign, eligible offers, per-award cap and approved return URL become the cycle’s terms. The organizer sets the qualifying activity, threshold, award count and dates. Each person can earn one benefit in the cycle.

## Organizer

`POST /api/commerce/programmes/:programmeId/activation/incentive-cycles` takes `{integrationId, activity, threshold, maxAwards, closesAt?, redeemBy}`. Use the existing organizer session. `activity` is a stable event type. `threshold` and `maxAwards` are positive integers. Dates are ISO timestamps. Omit `closesAt` to allow activity through `redeemBy`. `redeemBy` must be in the next 60 days. The integration must remain valid through that date. New integrations expire after 30 days. The campaign commits the full award capacity at publication. Unused slots release at the activity deadline and unused award permission releases at redemption expiry.

The same endpoint also accepts `integration: {name, spendingLimit, offers, returnUrl?}` in place of `integrationId`. This creates the integration and publishes the cycle in one transaction. That response also includes the server key in `secret`.

`GET /api/commerce/programmes/:programmeId/activation/incentive-cycles` lists the organizer’s persistent cycles with their terms and metrics. `label` is a human-readable optional creation field. `unlocked` counts completed awards. `redeemed` counts awards with settled spend. `reserved` and `spent` are checkout reservation and settlement totals in shannons. `unallocatedShannons` is the active capacity for future unlocks. `POST` to that path followed by `/:cycleId/close` ends new activity and releases unallocated capacity. Existing awards retain their redemption deadlines. Event IDs cannot be reused across cycles of the same integration.

The response contains `{id, integrationId, activity, threshold, maxAwards, closesAt, redeemBy, awardShannons}`. Amounts are decimal shannon strings.

## Sponsor product

Use the existing integration bearer token from the sponsor's server. The sponsor must authenticate the customer and independently verify qualifying activity against its own product records before submitting. Keep the same opaque subject for that customer. The browser must never receive the credential or supply unverified event IDs.

- `POST /api/sponsor-integrations/incentives/events` accepts `{cycleId, subject, eventId, activity}`. A distinct event counts once. Repeated delivery for the same subject and activity returns current progress. Reusing an event ID with a different subject returns 409. The threshold event converts one reserved slot into a benefit within the same transaction.
- `POST /api/sponsor-integrations/incentives/status` accepts `{cycleId, subject}`. Both status and event responses return `{cycleId, activity, progress, threshold, state, redeemBy, awardShannons}`. State is `earning`, `unlocked`, `capacity_exhausted` or `expired`. Awarded customers remain unlocked through redemption expiry even after the activity deadline.
- `POST /api/sponsor-integrations/incentives/handoff` accepts `{cycleId, subject}`. An unlocked benefit returns `{caseId, url, expiresAt}` for the existing sponsored page. Reopening the case preserves the same customer, award, agreements and spend. A fresh link replaces the prior outstanding code.

## Redemption

Use the existing scoped sponsored session and checkout. Its case response includes the benefit name, verified count, threshold, and redemption deadline in `incentive`. Customers view pre-unlock progress in the sponsor’s signed-in product. For an example, Relay can report one verified replay to a configured benefit cycle. The unlocked allowance covers the integration's eligible services under a common ceiling. The customer explicitly approves the service. Checkout reserves the cap and settlement uses the original commerce agreement and payment identity. Qualifying activity unlocks permission to spend and causes no payment by itself.
