# Retention incentives in Twillby: how they fit

Status: design proposal for the frontend. Nothing here is implemented. No screen may show progress, benefits or unlocks until Codex's contract exists and returns real records.

## Principle
A retention incentive is the same idea Twillby already has, pointed forward: a sponsor funds what a customer needs to reach an objective. Today the objective is getting unstuck (one case, one goal, help paid from an allowance). Retention extends it to staying successful: the customer keeps completing qualifying activities in the sponsor's product, sees how far along they are, and unlocks more sponsored help or tools. It is not a points shop and not a second wallet.

## One model, no new concept for the customer
- **Qualifying activity** is a sponsor-verified product event, the same kind of fact as a verified milestone today. The sponsor's server reports it; the customer's own claim never counts.
- **Progress** is "n of m activities toward a benefit", shown as one line on the customer's existing task or sponsor card.
- **Benefit** is more of what already exists: an allowance top-up or a newly covered service, redeemed through the normal sponsored service flow. The customer never handles a coupon, a balance or a token.
- **Redemption** is the usual "Get help" with "You pay 0 CKB", so every payment fact stays where it is.

## Where it appears
- **Customer Home:** under the task hero, a quiet "Your progress with {sponsor}" card in the side column: activity count, the next benefit, expiry. If the sponsor defines none, the card does not exist. When a benefit unlocks, the covering line changes ("{sponsor} now covers a live session") and the service list marks it as newly available. No separate Rewards destination.
- **Sponsored page (`/app/sponsored`):** one progress line in the task card and an unlock notice when a benefit arrives. Nothing else is added to a case-scoped session.
- **Founder workspace:** a single "Retention" section under Campaigns beside Outcomes, written as an objective: "Customers who keep using {product}". Define activities and thresholds, set the benefit and a hard budget, see cost per retained customer next to cost per activated customer. It reuses the Goal and Product integration screens; it does not add a new navigation concept. It stays separate from the existing Rewards tab, which pays members CKB for contributions.
- **Expert desk:** unchanged. Benefits only create more eligible work.

## Wording rules that keep the claims true
- Say "unlocks" and "covers", never "earn" or "points"; reward payouts to members stay under Rewards.
- State that the sponsor verifies activity and that benefits are funded from the sponsor's campaign budget and can run out or expire.
- Testnet and simulated funding are labelled as today.

## What the frontend needs from Codex's contract
1. Read: for a customer and sponsor, the list of activities with verified counts, the benefit definition, thresholds, unlocked state, expiry and remaining benefit budget.
2. Write (sponsor server): report a qualifying activity, idempotent per customer and event key, using the existing integration credential.
3. Unlock: server-side and atomic; a benefit becomes an allowance adjustment or a new covered offer, reserved against the campaign budget before it is shown.
4. Errors the UI must explain: benefit budget exhausted, benefit expired, customer ineligible, sponsor withdrew the program.
5. Founder metrics: retained customers, benefits unlocked, benefit spend, cost per retained customer.

## Build order once the contract exists
Customer progress card (read only), unlock moment on Home and the sponsored page, founder definition screen, founder metrics. Fixture scenarios for progress, unlocked, exhausted and expired, clearly marked as fixtures.
