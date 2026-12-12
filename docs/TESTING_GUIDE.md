# Testing guide

Twillby is a business-funded customer-success product on Fiber. A business pays only when a verified outcome happens. Three people take part: a **customer** who is stuck, an **expert** who helps, and the **business** that funds the help.

Hosted candidate (build 34faa78):
- Twillby: https://twillby-founder.getmatterkeep.com/
- Relay, the demo product the customer is stuck in: https://twillby-founder-relay.getmatterkeep.com/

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
1. Open the Relay link and press **Replay deliveries**. It should say "Not yet" with several failing checks.
2. In **Stuck? Get expert help**, start the free trial (enter the invitation code if asked) and open Twillby from Relay.
3. Twillby should show "You pay 0 CKB", the problem and the services the business approved. Choose **Request** for the replay review, then wait for the expert.

**2. Expert (provisioned account, second profile)**
1. Sign in at Twillby and open the **Expert desk**. The expert should be available before the customer asks.
2. Open the case, read the problem and write the cause and fix. Accept the terms and publish within the time shown on the request.

**3. Back to the customer**
1. The delivery appears without a reload.
2. Apply it in Relay and press **Replay deliveries**. Every check should pass.
3. Relay's status line moves to a settled payment on its own. Nothing is paid before Relay's check passes.

**4. Business (provisioned account, third profile)**
1. Sign in and open **Business**, then **Outcomes**.
2. Check that the verified outcome, the spend and the cost per resolution match what you saw.

**Also try**
- A fix that still fails: nothing is paid.
- **Cancel the review** after delivery: nothing is paid.
- Close the tab midway and return: the case is where you left it.

Reviews have a short delivery and verification window (up to five minutes), so have the expert ready before you start. If it runs out, the review ends unpaid and the trial place is used.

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
