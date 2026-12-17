# Sponsor Relay

This example shows a sponsor product replaying inventory events, opening a scoped Twillby support case and verifying the returned fix.


Relay is a runnable sample sponsor application. Its inventory sandbox lets a tester reproduce bad stock updates, request sponsored help, apply expert guidance and replay the deliveries. Relay checks the outcome and reads support status from Twillby server to server.

1. Publish a funded Twillby campaign with a milestone and approved offers.
2. Create an integration using `POST /api/commerce/programmes/:id/activation/integrations`. Set `returnUrl` to your Relay HTTPS origin plus `/resume`. Save the returned secret once.
3. Create a private JSON configuration with `origin`, `twillby`, `sponsorSecret`, `cookieKey`, `accessCodes`, and optional `port`. Generate random independent values for `cookieKey` and each access code with `crypto.randomBytes(32).toString('base64url')`.
4. Run `node examples/sponsor-relay/server.mjs /path/to/private.json` and route HTTPS to its loopback port, 18964 by default.
5. Replay the deliveries. Open the available sponsored trial or use a private tester pass, then follow the Twillby handoff. Set `sponsoredSessions` to `true` for a scoped wallet-free guest session. An existing legacy invitation can still require a Twillby sign-in.

In your own product, use your existing customer session and authorization check in place of Relay's tester codes. Persist one request key per support case and reuse it on retries. Keep the integration secret server-side. See the [activation API contract](../../docs/ARCHITECTURE.md).

## Warehouse cutover exercise

The optional cutover exercise reproduces a consumer bug across warehouses and shops. Relay is a sandbox. The trace and stock records are synthetic. Relay runs the submitted configuration through its own fixed replay cases and reports the successful result using the case’s server-side integration credential. The browser submits JSON configuration only.

Use a candidate integration with a funded, product-verified Review offer. Set its return URL to Relay’s HTTPS origin plus `/resume`. Set `sponsoredSessions` to `true` and configure `qualification` with its own `code`, integration `secret` and `repair: true`. Enter the code under **I have a private tester pass** on the Relay homepage. Open the sponsored request and request the review in Twillby. The expert can use the diagnostic and patch below as a starting point for delivery in the actual Review.

### Example expert delivery

The customer trace shows three separate problems. North and South share a SKU, but their inventory records are independent. Both warehouses legitimately emit delivery ID `105`. North’s revision `4` arrived after revision `5`, and the later catalog update carried a number the inventory consumer should ignore.

Scope stock by shop, warehouse and SKU. Scope delivery deduplication by shop, warehouse and delivery ID. Filter for inventory snapshots before recording the delivery ID, then only write snapshots with increasing revisions.

```json
{
  "inventoryKey": ["shop", "warehouse", "sku"],
  "receiptKey": ["shop", "warehouse", "id"],
  "eventTypes": ["inventory.snapshot"],
  "revision": "increasing"
}
```

Paste the patch into Relay and replay. The incident should finish at North 12 and South 25. The cutover replay also checks an independent shop, reordered snapshots and retries. Relay sends one stable event ID per scoped case. If Twillby is still awaiting the expert’s delivery, run the same replay again after delivery. The reported result and the settled payout are shown separately.

