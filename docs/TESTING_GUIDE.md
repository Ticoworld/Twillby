# Testing guide

Twillby is a business-funded customer-success product on Fiber. A business pays only when a verified outcome happens. Three people take part: a **customer** who is stuck, an **expert** who fixes it, and the **business** that funds the help.

Three separate accounts are needed. The product has no role switcher, so use three browser profiles (or one normal window and two private windows).

Placeholders in `<angle brackets>` come from the hosted candidate and the submission notes. Invitation codes are never published.

## Founder walkthrough (about 15 minutes)

Do this once on a laptop and once on a phone.

**1. Customer (profile A)**
1. Open the Relay sandbox at `<relay-url>` and enter the invitation code.
2. Press **Replay and verify**. It should fail several checks. That is the broken state.
3. Press **Open sponsored expert help in Twillby**. It should show a zero price for you, a clear problem title and your replay failures.
4. Press **Request**, then **Send to the expert**. It should say the request is waiting for an expert.

**2. Expert (profile B, a different account)**
1. Sign in at `<twillby-url>` as the expert, open **Expert desk** and open the new case.
2. Check that the problem, the customer's configuration and the replay results are visible.
3. Write the cause and the fix, accept the terms and publish the review.

**3. Back to the customer**
1. The delivery appears without a reload.
2. Copy the fix into Relay and press **Replay and verify**.
3. The Relay status line should change to "Twillby reports a settled payment" on its own. Nothing was paid before verification passed.

**4. Business (profile C)**
1. Sign in as the business and open **Business**, then **Outcomes**.
2. Check that the verified outcome, the spend and the cost per resolution match what you saw above.

**Also try**
- Submit a configuration that still fails: the status should stay unpaid.
- After delivery, press **Cancel the review** before verifying: nothing is paid.
- Close the tab midway and come back: the case should still be where you left it.

## Independent tester instructions

You are being asked to use the product, not to be kind to it. Please do not share the invitation code. Each code allows limited trial places, so do not repeat the journey more than needed.

1. Follow steps 1 to 3 above with two accounts you create yourself (customer and expert). Use real email addresses you control.
2. Note the time each step takes and anything that made you stop and wonder what to do.
3. Try one failure path (a fix that does not pass).
4. Report:
   - the page and device (browser, desktop or phone)
   - what you expected and what happened
   - a screenshot if possible

Out of scope: load testing, attempting to bypass payment, and anything touching other people's accounts.

## What counts as a defect

- A control that does nothing, a page that needs a manual refresh to show new state, or text that contradicts what happened (for example claiming a payment before verification).
- Text cut off or unreachable on a phone screen.

Layout opinions and new feature ideas are welcome but belong in a separate list.
