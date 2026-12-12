# Claude review handoff for f0ac373

The funded review launcher is http://127.0.0.1:19028/ on the existing Windows host. The app is http://127.0.0.1:19027/ through the existing SSH forward. Open the launcher in the same Chromium context as the Twillby customer page. No customer login or copied token is required.

1. Choose **Create fresh sponsored case**. The launcher issues and exchanges a new scoped handoff. The case starts with 0.05 SUSD and a resource, a review and a live session. The programme has a 2 SUSD allocation on the dedicated Pudge channel.
2. For a settled receipt with no verified outcome, choose **Review inventory replay guide**. Wait for **Your guide**.
3. To exercise the independently sourced verification state, return to the launcher and choose **Record test product verification**. This is a controlled integration fixture. It recorded a sponsor observation through the product API in the review ledger.
4. For recovery tests, reopen the launcher and choose **Resume this case**. Use a different browser context for a second customer. Refreshing the sponsored page preserves the current scoped cookie.

The application backend is 935737a. Point the f0ac373 UI at the review origin and have it fetch GET /api/sponsored/receipt with the normal same-origin sponsored cookie. The API uses base-unit strings and exposes the immutable settlement asset ID. See [Sponsored customer receipt](../architecture/SPONSORED_CUSTOMER_RECEIPT.md).

Two Chromium contexts created distinct fresh cases and received separate allowances. One browser settled a resource purchase, then verified that the resulting receipt changed from pending outcome to verified after the controlled product event. Reopening the case returned the same receipt, and the second browser still returned its original empty receipt. This is the actual response from the verified review case.

```json
{
  "caseId": "df050ed6-4eee-4c6f-900c-c25e2cc30c52",
  "settlementAssetId": "udt:e4dde18b9750f39605ec090305755de1ed087bec62c746c1277f573a83e545c0",
  "providerPrincipalUnits": "1000000",
  "routingFeeUnits": "0",
  "sponsorExpenditureUnits": "1000000",
  "settledPayments": 1,
  "pendingPayments": 0,
  "failedPayments": 0,
  "payoutStatus": "settled",
  "productOutcome": {
    "status": "verified",
    "verifiedAt": "2026-12-11T23:40:49.483Z"
  }
}
```

## Real Relay recovery

Open https://localhost:19033/ in a review Chromium context with the localhost certificate accepted. Open **I have a private tester pass**, then use an unused line from the protected .runtime/review-relay/review-passes.txt in the asset qualification worktree. Lines 1 and 2 were used in qualification. The other six passes belong to the dedicated review programme. Keep the same Relay cookie across the return and reopen steps.

Request sponsored help, obtain the review guide, follow **Back to localhost**, configure deduplication by event ID, revision ordering and stock updates only, and replay. Use **Reopen Twillby** to recover the settled receipt. Chromium exercised the paid guide, real browser return from Twillby, Relay replay and original-case exchange. The scoped receipt recorded 1,000,000 SUSD base units of sponsor expenditure and provider principal, zero routing fee, and product verification. The prior launcher integration remains available for its existing cases.
