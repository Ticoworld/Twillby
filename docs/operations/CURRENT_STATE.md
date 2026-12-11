# Twillby current state

Updated December 11, 2026 WAT.

## Release and recovery

- Public release `ee7c12b`, with `ed367e9` as the last qualified main reference when this work began. The protected `ee7c12b` and `b6aa334` recovery bundles are retained.
- The incentive branch includes Claude's `94eb9a9` at merge `f9f6f76`. The merchant activity implementation is on the same branch for frontend integration. See the repository for the current head.
- Local founder launcher is available on port 18966. On December 11 the live handoff returned HTTP 303 and Relay health returned HTTP 200. The earlier launcher 503 was traced to a PostgreSQL timestamp type error when reissuing an expired invitation. The fix is in the public build. The earlier Cloudflare 530 coincided with the named tunnel being stopped. The service journal records its subsequent connection registrations. An unauthenticated sponsor POST is expected to receive 403 at public ingress. A server request with the configured integration credential must omit browser Origin and cookies.
- The original payment ending `49ca` remains status-only. Keep the original signer and hash with the ledger. See the [public qualification evidence](PUBLIC-SPONSORED-QUALIFICATION.md).

## Frontend handoff

Merchant confirmation reuses the incentive cycle and allowance. The cycle owner publishes with `confirmationMode: "merchant"` in the existing creation endpoint. Return the join route from the product using the cycle ID. The customer signs in and keeps a pass in their Twillby account. The merchant can copy or scan the customer's pass ID and enter an activity reference.

All routes below use the ordinary authenticated account and the existing same-origin mutation policy.

| Method and path under /api/commerce | Behavior |
| --- | --- |
| GET /merchant-benefits | Return the signed-in customer's passes across cycles. Each includes passId, cycleId, label, progress, threshold and redeemBy. |
| POST /merchant-benefits/:cycle/join | Join an open cycle. Repeat calls return the original pass. |
| GET /merchant-benefits/:cycle | Return progress and state to the pass owner. |
| POST /merchant-benefits/:cycle/confirm | Organizer submits `{passId, reference}`. Reference is an order, receipt or visit identifier. Whitespace and case variants count once. The response is progress for that pass. |
| POST /merchant-benefits/:cycle/handoff | The pass owner obtains `{caseId, path, expiresAt, passId}` for the existing scoped sponsored page. |

Show **Merchant confirmed** when the cycle or case has `confirmationMode: "merchant"`. The organizer confirms the activity against their records. The person showing a pass cannot mark activity or spend a benefit on another customer's account. Existing close, repeat, reservation and reconciliation semantics apply. Automated integrations use the existing bearer-authenticated reporting API.

## Evidence and priorities

The first local merchant test covered account-bound returning access, unauthorized confirmation, a conflicting reference across customers, concurrent retries, one unlock and simulated provider settlement. Actual Pudge settlements for the existing sponsored and automated incentive journeys are documented separately. Independent human usage has not been recorded here.

Provider registration and verified receiving control still need a qualification on a distinct operator-admitted Fiber signer with receiving liquidity. Current production transport admission pins the endpoint and signer and verifies a signed invoice. An onboarding route can keep operator endpoint admission while letting verified owners reuse one receiving identity across sponsor offers. Preserve this route boundary during qualification.

The compact merchant flow, independent provider qualification and bounded public trial have higher release value than another API façade or packaging pass. The official criteria emphasize functional completeness, user experience, practical usefulness and Fiber relevance. Square already offers merchant-led customer enrollment and rewards in its POS. The commercial question for Twillby is whether sponsors value funding a useful service delivered by a separate provider, with recorded spend and progress. Testnet runs establish payment behavior. For revenue, evaluate a disclosed business subscription before introducing a transaction fee. A future fee would need explicit terms and its own reconciled accounting. [Official judging criteria](https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371) · [Square Loyalty](https://squareup.com/help/us/en/article/3952-create-a-loyalty-program-with-square)
