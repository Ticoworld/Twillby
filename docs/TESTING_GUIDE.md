# Testing Twillby

These steps were checked on the main site on 17 December 2026. The main Relay trial uses CKB on Pudge testnet. Test funds have no monetary value. The older invite-only Relay demo is a separate environment.

## Public Relay trial and verified review

Allow about 5—10 minutes of active testing. The sponsored guide opens at once. The expert review depends on an expert replying.

1. Open [Relay](https://twillby-relay.getmatterkeep.com/) and run the inventory replay. The storefront stock should disagree with the warehouse stock.
2. Select **Start the free sponsored trial**. The public trial needs no invitation code, Twillby account, or wallet. Places are limited. Reopening it on the same internet connection shows **You already have a trial** and **Continue your trial**. When all places are used, it shows **All trial places are taken**. Neither state charges the customer.
3. Follow the link to Twillby and choose the **Inventory Webhook Recovery Guide**. It opens at once. To try the expert review instead, request it and use the displayed window when coordinating with the expert. The customer help page puts **Did this get you unstuck?** directly under delivered help, describes each option, and does not offer a guide the customer already has.
4. Follow the guide (or the review, once it arrives), return to Relay, and run the verification. Twillby shows the verified result and reports the payment separately.
5. Check that Relay paid for the help and the customer paid zero. If the trial is full, use the sample tour. An unavailable expert can still be bypassed with the sponsored guide.

## Password reset

1. On the sign-in form, click **Forgot password?**, enter the person’s email and click **Request reset link**.
2. The person sees **Request sent**. No automatic email is sent.
3. In **Operator → Password resets**, open the request and copy its one-time link. Send it to the person through your normal private channel.
4. The person opens the link, chooses a new password and saves it. The link works once and expires after one hour. Other sessions are signed out.

## Expert and business

Use the [sample tour](https://twillby.getmatterkeep.com/app/sponsored?tour=sponsored) and open step 2, **Expert and payment**, or step 3, **What the business sees**. The banner marks made-up data and no real funds.

- **Expert:** the desk shows incoming cases, the **Accepting requests** switch (the desk shows **Away** after five minutes without activity) and earnings for delivered work.
- **Business:** **Overview** shows the goal and budget, **Experts** the approved services, and **Results** each verified outcome next to what it cost.

Going live needs setup: an expert needs a Fiber payout node that we admit, and a business needs testnet funds in its budget. To try either live, contact us through the details in our submission.

## Other checks

1. **Live session:** the customer and expert join in separate browsers. Billing runs only while both are connected and the expert’s mic or camera is on. Close the customer tab and reopen it within 90 seconds, then press **Rejoin**: nothing is charged while the customer is away.
2. **Webhook Delivery Inspector:** its **Open with Twillby sponsorship** button needs an open sponsored help session. Without one, Twillby says **Start from the business that sponsors you**. Check who pays before approving.
3. **Cancellation or expiry:** cancel a requested review before it is delivered, or let its window pass. The sponsor’s hold is released and nothing is paid.

## Observed on 17 December 2026

- The main-site Relay review paid the expert 0.002 CKB once after Relay verified the fix.
- In a metered call, four half-minute payments completed in about three seconds each. The call stopped at the cap with no funds left held.
- A separate one-minute call used 0.0002 CKB. The unused fee allowance returned to the campaign.
- In the reconnect check, the customer reopened the tab after about 20 seconds. The customer rejoined within the 90-second window. No time was charged during the gap, and two half-minute payments completed after the customer returned.

These were operator-led Pudge testnet checks.

See [known limitations](KNOWN_LIMITATIONS.md) and [payment evidence](https://twillby.getmatterkeep.com/?evidence).
