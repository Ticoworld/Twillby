# Relay API integration example

Relay is a runnable sample sponsor application. Its sandbox API returns 401 until the customer sends the correct Authorization header. A tester can request sponsored help, use Twillby, return to Relay, and retry the original setup step. Relay reads support status server to server.

1. Publish a funded Twillby campaign with a milestone and approved offers.
2. Create an integration using `POST /api/commerce/programmes/:id/activation/integrations`. Set `returnUrl` to your Relay HTTPS origin plus `/resume`. Save the returned secret once.
3. Create a private JSON configuration with `origin`, `twillby`, `sponsorSecret`, `cookieKey`, `accessCodes`, and optional `port`. Generate random independent values for `cookieKey` and each access code with `crypto.randomBytes(32).toString('base64url')`.
4. Run `node examples/sponsor-relay/server.mjs /path/to/private.json` and route HTTPS to its loopback port, 18964 by default.
5. Send the test request with an empty Authorization header. Unlock help with a tester code, follow the Twillby invitation, then return to Relay to retry.

In your own product, use your existing customer session and authorization check in place of Relay's tester codes. Persist one request key per support case and reuse it on retries. Keep the integration secret server-side. See the [activation API contract](../../docs/architecture/CUSTOMER_ACTIVATION_API.md).
