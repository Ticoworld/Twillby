# Testing guide

Twillby is a business-funded customer-success product on Fiber. A business pays only when a verified outcome happens. Three people take part: a **customer** who is stuck, an **expert** who helps, and the **business** that funds the help.

Hosted candidate (build e50eed8, the Relay redesign):
- Twillby: https://twillby-founder.getmatterkeep.com/
- Relay, the demo product the customer is stuck in: https://twillby-founder-relay.getmatterkeep.com/ (the funded cutover case opens its repair page)

All payments use Pudge test CKB, which has no monetary value.

## Who needs what

| Role | Account | Wallet |
|---|---|---|
| Customer | None. No sign-up and no email address. | None |
| Expert | Provisioned separately for each tester. Sign in at Twillby. | Provided with the account |
| Business | Provisioned separately for each tester. Sign in at Twillby. | Provided with the account |

Use separate browser profiles (or a private window) for each role so the identities stay separate. There is no role switcher.

Invitation codes and expert and business logins are given out separately and are never written in this repository.

## Founder walkthrough (about 15 minutes, once on a laptop and once on a phone)

**1. Customer (no sign-in)**
1. Open the Relay link. The top of the page is a replay: the warehouse's real stock on the left, what shoppers see on the right, and a timeline of the deliveries. It should play on its own and end with a wrong count, with the page saying what that costs.
2. Under **1 Fix it yourself**, change a setting. The storefront in the replay should change straight away. Press **Replay deliveries**; **3 What Relay checks** should say "Not yet" with several failing checks.
3. Under **2 Stuck? Get expert help, paid for by Relay**, start the free trial (enter the invitation code if asked) and open Twillby from Relay.
4. Twillby should show "You pay 0 CKB", the problem and the services the business approved. Choose **Request** for the review, then wait for the expert.

**2. Expert (provisioned account, second profile)**
1. Sign in at Twillby and open the **Expert desk**. The expert should be available before the customer asks.
2. Open the case, read the problem and write the cause and fix. Accept the terms and publish within the time shown on the request.

**3. Back to the customer**
1. The delivery appears in Twillby without a reload.
2. The funded warehouse-cutover case opens Relay's repair page (the same replay, with the full cutover problem). Choose the settings with the buttons, or paste the expert's configuration into the box, then press **Replay and verify**. The replay should end with every shelf in sync and every check should pass.
3. Under **Or bring in an expert**, Relay's status moves to a settled payment on its own. Nothing is paid before Relay's check passes.

**4. Business (provisioned account, third profile)**
1. Sign in and open **Business**, then **Outcomes**.
2. Check that the verified outcome, the spend and the cost per resolution match what you saw.

**Also try**
- A fix that still fails: nothing is paid.
- **Cancel the review** after delivery: nothing is paid.
- Close the tab midway and return: the case is where you left it.

**The review window.** The expert has exactly **five minutes (300 seconds)** from the moment the review is requested to deliver, and Relay's check must pass inside that window for the expert to be paid. The request screen says "5 minutes" before you ask, and the waiting screen counts down. Have the expert ready before you press **Request**. If the time runs out, the review ends unpaid and the trial place is used. In the hosted qualification run the expert delivered in 13 seconds and Relay showed the settled payment 5.5 seconds after the passing replay, so the window is comfortable when the expert is ready; please tell us if it felt too short or too long.

## Independent tester instructions

Please do not share the invitation code or login details. Trial places are limited, so do not repeat the journey more than you need to.

1. Take the customer role first. You need no account.
2. Use the expert or business login you were given for the other roles.
3. Note how long each step takes and anywhere you were unsure what to do.
4. Try one failure path.
5. Report the page and device, what you expected, what happened, and a screenshot if possible.

Out of scope: load testing, attempting to bypass payment, anything touching other people's accounts.

## What counts as a defect

- A control that does nothing, a page that needs a refresh to show new state, or text that contradicts what happened (for example claiming a payment before verification).
- Text cut off or unreachable on a phone.

Opinions on layout and ideas for new features are welcome, but keep them in a separate list.
