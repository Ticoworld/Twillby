# Relay: three concepts and the choice

Relay is the demo product a customer is stuck inside. It has to answer six questions at a glance: what went wrong, why it matters, what I can investigate myself, why sponsored help exists, what changes when an expert resolves it, and how Relay checks the result.

## What I looked at

Real product behaviour, not marketing pages:

- **Sentry's issue page:** the headline states the problem and its impact. Suggested help sits inside the issue, not in a separate panel.
- **PagerDuty incidents:** an incident is a state (triggered, acknowledged, resolved) with a timeline. Responders are added in place.
- **Stripe's webhook event log:** each delivery is a row with a plain result and a reason.
- **Session-replay tools:** you scrub a timeline and the state changes with it. That is the strongest way to show a bug that depends on order.
- **Vercel deployments:** a process shown as stages with a clear gate at the end.

## Concepts (prototypes in `docs/design/relay-concepts/`)

| | Idea | Strength | Weakness |
|---|---|---|---|
| A. Pipeline | Warehouse, Relay sync and Storefront as three stations joined by a wire | Instantly spatial | Static. The order problem cannot be shown, and there is nothing to investigate |
| B. Replay | Warehouse truth beside the storefront, with a scrubbable timeline of deliveries that changes the shelf as you move | Shows what happened and what it costs. Before and after are visible by scrubbing | Needs a narrative frame around it |
| C. Case file | A vertical incident page: detected, why it matters, fix, expert, verified | Clear story, naturally mobile | Visually generic and nothing to play with |

## Choice

**B as the centrepiece, with C's order for everything around it.** The replay answers "what went wrong" and "why it matters" by showing it. Under it, three numbered steps follow the incident: fix it yourself, bring in an expert, what Relay checks. A's warehouse to storefront link is kept as the wire between the two panes.

Built decisions:

- One component serves both the public inventory sandbox and the warehouse cutover journey.
- The preview is live. Changing a setting replays the deliveries in the browser, using the same step function as the server. A test proves that function agrees with Relay's real verifiers for every policy.
- The preview is only a preview. Relay's own verification is unchanged and checks more than the preview shows (out-of-order and repeated batches).
- Expert help appears once, as step 2. Its live review status sits inside it.
- Nothing is decorative: no navigation for features that do not exist, and the illustrations are SVG with a purpose (warehouse, storefront, the sync link).
