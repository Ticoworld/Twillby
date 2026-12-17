# Testing Twillby

These steps were checked on the main site on 17 December 2026. The main Relay trial uses CKB on Pudge testnet. Test funds have no monetary value. The older founder walkthrough is a separate environment.

## Public Relay trial and verified review

Allow about 5â€"10 minutes of active testing. Review turnaround depends on expert availability. A sponsored guide remains available when no expert is online.

1. Open [Relay](https://twillby-relay.getmatterkeep.com/) and run the inventory replay. The storefront stock should disagree with the warehouse stock.
2. Select **Start the free sponsored trial**. The public trial needs no invitation code, Twillby account, or wallet. Places are limited. Reopening it on the same internet connection shows **You already have a trial** and **Continue your trial**. When all places are used, it shows **All trial places are taken**. Neither state charges the customer.
3. Follow the link to Twillby. If no expert is online, choose the sponsored guide. Otherwise request the review and use the displayed window when coordinating with the expert. The customer help page puts **Did this get you unstuck?** directly under delivered help, describes each option, and does not offer a guide the customer already has.
4. Once the review arrives, follow its instructions, return to Relay, and run the verification. Twillby shows the verified result and reports the payment separately.
5. Check that Relay paid for the review and the customer paid zero. If the trial is full, use the sample tour. An unavailable expert can still be bypassed with the sponsored guide.

## Password reset

1. On the sign-in form, click **Forgot password?**, enter the personâ€™s email and click **Request reset link**.
2. The person sees **Request sent**. No automatic email is sent.
3. In **Operator â†' Password resets**, open the request and copy its one-time link. Send it to the person through your normal private channel.
4. The person opens the link, chooses a new password and saves it. The link works once and expires after one hour. Other sessions are signed out.

## Expert

Use the expert account from the access pack the team provides. Open it in a separate browser profile.

1. Open [Twillby](https://twillby.getmatterkeep.com/) and go to **Expert desk**.
2. Set **Accepting requests** on when you want new cases. The desk shows **Away** after five minutes without activity or when the switch is off.
3. Open the incoming review and read what the customer sent.
4. Submit the review within the time shown, with the cause, the change to make and how to check it.
4. After Relay confirms the fix, check the payment in your earnings.

## Business

Use the business account from the access pack the team provides. Allow about five minutes with a funded campaign already set up.

1. Open **Business** and select the campaign named in the access pack.
2. Check **Overview** for the goal and budget and **Experts** for the approved service.
3. Open **Results** after the review. Compare the verified result and spend with what Relay and the expert saw.

## Sample tour and additional journeys

1. Start the Business, Expert or Customer path from the [sample tour](https://twillby.getmatterkeep.com/app/sponsored?tour=sponsored). The banner identifies made-up data and no real funds.
2. For a coordinated live session, confirm the service is approved, then have the customer and expert join in separate profiles. Billing runs only while both are connected and the expertâ€™s mic or camera is on. To test a drop, close the customer tab and reopen it within 90 seconds, then press Rejoin. Nothing is charged while the customer is away. Check the time cap and end the session.
3. For a benefit or Webhook Delivery Inspector checkout, use the campaign or checkout link in the access pack if the team has prepared one. The Inspector's **Open with Twillby sponsorship** button needs an open sponsored help session. Without one, Twillby says **Start from the business that sponsors you**. Check who pays before approving, then follow the return path.
4. If you want to exercise cancellation or expiry, coordinate a separate test case with the team. Record the displayed deadline, charge and whether the sponsorâ€™s hold was released.

## Observed on 17 December 2026

- The main-site Relay review paid the expert 0.002 CKB once after Relay verified the fix.
- In a metered call, four half-minute payments completed in about three seconds each. The call stopped at the cap with no funds left held.
- A separate one-minute call used 0.0002 CKB. The unused fee allowance returned to the campaign.
- In the reconnect check, the customer reopened the tab after about 20 seconds. The customer rejoined within the 90-second window. No time was charged during the gap, and two half-minute payments completed after the customer returned.

These were operator-led Pudge testnet checks.

See [known limitations](KNOWN_LIMITATIONS.md) and [payment evidence](https://twillby.getmatterkeep.com/?evidence).
