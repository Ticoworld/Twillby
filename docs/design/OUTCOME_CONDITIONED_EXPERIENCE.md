# Outcome-conditioned experience: frontend contract for Codex

This records the original frontend candidate at `002083a`. The integrated WO-014A candidate adds a product-verified review mode. See [the current contract and native evidence](../architecture/PRODUCT_VERIFIED_REVIEW.md).

## What the customer, expert and business are now told

| Service kind | Payment behaviour (as built) | Customer wording |
| --- | --- | --- |
| Resource (guide) | Paid when payment is confirmed and delivery is available | "Paid on delivery." |
| Session | Metered per `unit_seconds` while both people are connected, capped | "Pay as you go." |
| Review | Hold invoice. Secured at funding, settled only on acceptance by the named outcome authority; cancelled on decline or deadline | "Held until you accept. If you decline or time runs out, nothing is paid." |

The business sees a separate fact, **verified by your product**, next to the payment.
It is shown as "a verified result shows the customer reached the goal. It does not prove the help caused it."

## Original frontend scope

- Product verification does **not** release or withhold any payment. ADR-004 states that provider-checker
  verification is not implemented. The landing FAQ says so in one sentence.
- Delivery fees (sessions, guides) and conditional payments (reviews) are labelled differently. A single
  "success fee released on product verification" does not exist and is not shown.
- Sample-tour screens are labelled sample data. No simulated figure is presented as settlement.

## Requests for Codex (not required for this candidate)

1. **Optional `release_on_verification` for reviews.** A review hold whose outcome authority is the sponsor's
   verified milestone rather than the customer. Needs an ADR first: the hold, cancel and expiry semantics
   in ADR-004 would apply unchanged, with the authority a signed milestone event from the integration.
2. **A per-case settlement summary** on `/api/sponsored/receipt` that separates `deliveryFeeUnits`,
   `heldUnits` and `releasedUnits`. The UI currently derives the split from agreement kind and state.
3. **Provider names in `sponsoredSpendByService`.** The sample tour shows `host` as the expert; confirm the
   field is the provider display name for real data too.
4. **Relay scenario.** Relay stays the qualified sandbox. A second acceptance check (for example the
   webhook signature case) would let one business show two different problems without new infrastructure.

## Business answers panel

`What this programme did` (Outcomes tab) answers six questions from existing metrics and blocker records:
which customers asked, what help was funded, what it cost, who reached the goal, who was paid, who came back.
Inputs: `/activation/blockers`, `/activation/metrics` (`sponsoredSpendByService`,
`blocker_linked_spent_shannons`, `verified_milestones`) and `/activation/incentive-cycles`.
