# Integrate sponsored customer rescue

When a customer of yours gets stuck, your server asks Twillby for a private link. The customer opens it, picks an approved expert and gets help that **you** pay for; they need no wallet. When your own product confirms the customer reached the goal, your server reports it, and Twillby shows you what was spent and what it achieved. Twillby runs on a test network today: the funds involved have no monetary value. Payment works like this: your customer pays nothing and needs no wallet, your budget and per-customer allowance cap everything that can be spent, and an expert is paid from your budget, to their own payout account, once the work is delivered or accepted (a live session is paid in short blocks, only while both people are connected). Whether the customer's problem was solved is reported separately by your product.

**Before you start.** Sign up with an email address and a password of at least 12 characters (no email verification is required). Then you need a published campaign with an activation goal and at least one approved expert, and a server that can make HTTPS requests; no SDK is required.

**How long it takes.** About ten minutes of your time for the steps below, *if an expert has already published a service you can approve*. Creating the campaign is quick. Funding it is the second dependency: Twillby offers a one-time shared test grant per organizer, capped in size and drawn from a limited pool, so it can run out; otherwise you connect your own funded treasury with an enrollment code or a Fiber account you control. A brand-new expert is the slow part: they must first prove they control a Fiber test payout account, so allow longer the first time, or invite an expert who is already set up. A scoped customer link works once and expires within five minutes. Its expiry is separate from the customer’s funding and session expiry.

In Twillby, publish a funded campaign, set a measurable activation goal, and approve the offers customers can use. Open the **Product** tab, set a per-customer allowance and the HTTPS URL where customers should resume their original task, then create a key. Save the displayed key in your server's secrets store. The Integration page lists existing keys across browsers and lets campaign organizers rotate or revoke them.

## Quickstart

1. In Twillby, publish a campaign, set the activation goal and approve at least one expert.
2. Open the **Product** tab, name a key, set the per-request allowance and your return address, then copy the key once. It is shown a single time; rotate it if lost.
3. Run the `curl` below from your server (set `TWILLBY_KEY` to the key you copied) with a new opaque request key and a stable opaque subject for your test customer. You get back a `url`. Open it in a private window to see exactly what your customer sees.
4. Redirect real customers to the `url` when they get stuck. When your product verifies the task, send the milestone call.

Keep the key on your server only. Never put it in browser code, a mobile app or a support macro.

## Start a case

Authenticate your customer in your own application. Store a random, stable request key under that customer's support ticket. Send a short, sanitized technical description. Keep the returned case ID with your support record and redirect only that customer to the returned invitation URL.

```sh
export TWILLBY_ORIGIN=https://twillby.getmatterkeep.com
export TWILLBY_KEY=...   # the key shown once in the Product tab
curl --fail-with-body "$TWILLBY_ORIGIN/api/sponsor-integrations/session" \
  -H "Authorization: Bearer $TWILLBY_KEY" \
  -H "Content-Type: application/json" \
  --data '{"requestKey":"ticket-f35044b6-017b-4dac","subject":"customer-2af8d127-ab77","issue":"Stock webhook retries overwrite current inventory."}'
```

The response includes `caseId`, `url`, and `expiresAt`. The single-use link, valid for up to five minutes, opens the scoped help page without Twillby sign-in or a wallet. To recover the same case, authenticate the customer in your own product and request a new link with the identical subject, request key and issue. Use a new request key for a distinct case. The legacy `/handoff` endpoint issues an account-based invitation and has separate repeat-case terms. Once help is approved, reviews and guides have 15 minutes to start. Live sessions have 2 minutes to start. The offer sets the separate delivery and verification deadline for reviews.

Keep the request key and payload identical across retries. The invitation URL is a credential. Keep it out of logs and send it only to the intended customer. A sponsor integration has access to its own cases. It cannot record customer reports or organizer confirmations.

## Report a milestone

Your product server checks the real task. Derive a stable event ID for the first successful observation and save it before sending. In Relay, the verifier replays the stock updates and checks final stock, duplicate suppression, stale revisions and inventory writes. Use a durable outbox in your product if returning a result to a customer and retrying the observation are independent operations.

```sh
curl --fail-with-body "$TWILLBY_ORIGIN/api/sponsor-integrations/handoff/milestone" \
  -H "Authorization: Bearer $TWILLBY_KEY" \
  -H "Content-Type: application/json" \
  --data '{"caseId":"CASE_UUID_FROM_HANDOFF","requestKey":"ticket-f35044b6-017b-4dac","eventId":"inventory-replay-7460b1f2","evidence":"Replay passed. Inventory A=9 and B=3 after eight deliveries and three writes."}'
```

The response contains `observed_at` and `time_to_milestone_seconds`. This legacy duration starts at invitation issuance and ends at the first accepted observation. Handoff status also reports `invitation_issued_at`, `assistance_requested_at`, `verified_at`, `payment_reconciled_at` and `request_to_verification_seconds` when the corresponding events exist. Retry the identical event after a timeout. An identical retry returns the existing receipt, including its original timestamp. A reused event ID, changed evidence, or second event for the same milestone returns 409. An unaccepted case returns 409. Unknown requests and cases outside the caller's integration return 404. Browser Origin headers and cookies are rejected. Request and event keys use 16–128 ASCII letters, numbers, underscores or hyphens.

POST `/api/sponsor-integrations/handoff/status` with the request key to check acceptance, the two resolution reports, verification time, and attributed settled expenditure. Amounts are in the smallest unit of the campaign's asset (shannons for CKB), and the campaign's asset is shown in your Results tab; amounts in different assets are never added together. Cost per verified milestone includes reconciled expenditure from sponsored agreements attached to verified cases, including actual fees. Unresolved commitments are excluded until settlement. The sponsor's product attests to the task result. Review payment status and product verification are reported separately.

### Product-verified review (WO-014A candidate)

Use a review offer whose acceptance authority is **The sponsor’s product verifies the result**. Publish explicit requirements and a narrow, objective check. The provider agrees to the fixed fee, acceptance condition and deadline when submitting the review. Use an ordinary paid review for substantial work or checks the expert cannot reasonably influence.

Send the milestone payload above with `"purpose":"product_review"`. Relay waits for the held review and its delivery before the product submits a passing check. A premature report returns 409 and can be retried with the same event ID. Status exposes `product_review_status` for this agreement, including `settling`, `settled`, `cancelling`, and `unpaid`. `paid_without_verification` flags a native settlement without a recorded release decision for this review. Late verification can be recorded after the payment window closes. The originating product controls the check and sends the scoped report. Twillby holds the release key and sends the preimage to the independent provider only after recording the passing check and the settlement decision. The provider prepares a hash-only invoice. Fiber checks the hash and enforces the hold until the matching secret is disclosed.

Keys work for 30 days. Rotation replaces the old key immediately and preserves case IDs, new-style handoff links and observations. Invitation links issued by older releases still redeem during their original validity. For pre-case integrations, use original credentials to read legacy status before rotating. Revocation blocks subsequent partner calls. Existing invitations and allowances retain their issued terms.

## What you see afterwards

In Twillby, **Results** lists every sponsored payment, the expert paid and the customers your product verified, so cost per verified result comes from your own confirmation, never from a Twillby estimate.

[Relay sandbox](https://twillby-relay.getmatterkeep.com/) · [Reference server](https://github.com/Ticoworld/Twillby/blob/main/examples/sponsor-relay/server.mjs)

## Troubleshooting

- **401**: the key is unknown, revoked or older than 30 days. Rotate it in the **Product** tab and update your server.
- **400**: check that `requestKey` and `eventId` are 16 to 128 characters from `A-Z a-z 0-9 _ -`, and that `issue` is present for a handoff.
- **Customer sees an expired or exhausted allowance**: the sponsor can add budget or renew it from the campaign's **Customers** tab.
- **Request retried**. The same `requestKey`, `subject` and `issue` refer to the same scoped case. A fresh response can replace its previous unused link. Redirect to the URL from the latest response.
- **Repeat customer**. For `/session`, use the same `subject` and a new `requestKey` for a distinct case. The legacy `/handoff` has its own `previousRequestKey` field.
