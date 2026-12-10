# Connect a customer benefit

Publish a benefit from your Twillby campaign. Save the cycle ID and keep the server key in your product's secret store.

Your product verifies the activity it already records. For example, an order system can report a fulfilled order, a studio can report attendance, or an appointment system can report a completed visit. Use the permanent record ID as the event ID and a stable opaque identifier for your signed-in customer.

Send your requests from your server with the integration bearer token and a JSON body. Keep the key on your server.

| POST path under /api/sponsor-integrations/incentives | JSON body |
| --- | --- |
| /events | cycleId, subject, eventId, activity |
| /status | cycleId, subject |
| /handoff | cycleId, subject |

The activity value must match the event type entered when publishing the benefit. Reuse the same event ID on retries. Show the status response's verified count, threshold, and redemption deadline in your product. Show the redemption button when the state is unlocked.

On redemption, call /handoff and redirect the signed-in customer to the returned URL. Twillby opens the approved services with the funded allowance. The customer chooses which service to use.
