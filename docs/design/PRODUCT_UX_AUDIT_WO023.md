# TW-WO-023: independent product and UX audit

Audited 14 December 2026 against `codex/wo-022` `ff99e999`. Deadline: 18 December 23:59 UTC.

**Method and limits.** Deployed hosts in a real browser (desktop, and 375x812 for the mobile items), the public sample tour, signed-in screens on the built-in fixtures, and the source. No account was created on any hosted site, no invitation code was used, and no hosted payment was made. No person other than the authoring agent has tried these journeys, so there is **no independent human validation**.

## Verdict

**Possible finalist, not winner-competitive** as audited. The mechanisms are deeper than most entries (funded programme, conditional expert settlement, product-verified outcomes, recovery). The first ten minutes are not: the public entry differs by hostname, the sample tour a judge is sent to is partly unreadable in dark mode, and the one real self-serve product asks the customer to operate a payment node by hand. A simpler entrant with one clean browser-payment journey can beat this on user flow and user friendliness, two of the nine judging criteria.

## Prioritized defects

Severity: **S** structural, **C** cosmetic. Effort: S < half a day, M about a day, L more.

| # | Sev | User and goal | Observed | Why it hurts | Source / root cause | Correction | Effort |
|---|---|---|---|---|---|---|---|
| 1 | S, P0 | Customer: pass the Receive-ready check | "Start" asks for a 66-character node public key and an access code before the node is funded. It creates an invoice that lives 30 minutes, then the customer waits for a faucet and a channel. | The clock runs out during unavoidable waits and each retry uses up one of 3 checks. | `web.mjs` start form; `receive-ready-https-stage.mjs` `invoiceSeconds:1800`. Built for external nodes first. | Node first, funds, channel; create the check only when the channel is ready, with the key read from the node. | M |
| 2 | S, P0 | Same | After the check starts: press "Pay with browser node", press "Check payment status", press "Create invoice with browser node", press "Verify both payments". Manual invoice and description fields are shown to browser-node users. | Four presses and two technical artefacts for one decision (send a test payment). | `receive-ready-node.js`, `web.mjs` steps 3 and 4. | One authorization that states the amounts, then automatic. Keep the manual path for external nodes, folded away. | M |
| 3 | S, P0 | Invited customer | A second secret is typed into a password field. | The invitation and the eligibility check are separate chores. | `web.mjs` `begin()`. | Invitation link carries the code in the URL fragment (never sent in a request line); the server admits the browser. Code entry stays as a fallback. | S |
| 4 | S, P1 | Customer with trouble funding or opening a channel | Help exists only after a check is started, at the bottom of the page. | No help where the difficulty actually is. | `/help` requires `request_key`. | Help link beside the node steps once a check exists; before that the page cannot open a case without creating a 30-minute invoice. **Backend dependency**: case without an invoice. | S + backend |
| 5 | S, P1 | Customer returning after a reload or closed tab | The node is stopped and the panel says "Start and connect" as if new. | Looks like lost funds. | `receive-ready-node.js`. | Remember that a node was started and resume it. | S |
| 6 | C, P0 | Judge: take the sample tour | In dark mode the tour header is light with light text; the current chapter, its title, "Back" and "See" copy are invisible. | It is the first link a visitor without an account follows. | `ui.css` `.tour-guide` uses `--paper`, which is never defined, so it falls back to a light colour in both themes; `.tour-steps a.on` and `.tour-live` assume light. | Use theme tokens. | S |
| 7 | S, P0 | Anyone | `twillby.getmatterkeep.com` and `twillby-founder.getmatterkeep.com` serve different builds with different headlines and primary actions ("Start a campaign" / "Fund customer help"; different tour order). | A judge comparing links sees two products. | Deployment, not source (`index-h4KDR0kv.js` vs `index-BBotK2KK.js`). | Deploy one build to both. **Codex.** | S |
| 8 | S, P1 | Sponsored customer on a phone | The services (the action) start about 650 px down on an 812 px screen, with the first button below it. The problem text is shown twice, open by default. | Time to first useful action. | `sponsored.tsx` `<details open={!c.verifiedAt}>`. | Keep it closed until asked; tighten the card. | S |
| 9 | C, P1 | Business on a phone | Seven tabs in the bottom bar; labels touch each other. | Looks unfinished, small targets. | `ORG_NAV` in `workspaces.tsx`, `.dock .nav a`. | Scrollable bar with a minimum tab width. | S |
| 10 | C, P2 | Receive-ready visitor | "paid for by the programme sponsor". | No identified payer, which the product exists to show. | Stage script passes no `programme`. | Pass the programme name from configuration. **Codex, one line.** | S |
| 11 | S, P2 | New expert | Must connect a Fiber account and sign a test invoice, then wait for an approved "service connection", before describing a service. | Likely drop-off; no time estimate or progress. | `workspaces.tsx` onboarding; provider route approval. | Needs backend work to draft a service before the account is verified. Not changed. | L |
| 12 | S, P2 | New business | The budget step depends on a shared testnet grant; once used or exhausted, the only path is connecting a dedicated funded account. | A judge can hit a wall. | `campaign-wizard.tsx`. | Confirm grant capacity before judging. **Operator.** | S |

Kept on purpose: the test-key custody warning, the funding requirement, explicit authorization before any payment or channel funding, payment evidence, and the statement that a result does not prove who paid.

## Where automated tests passed over a bad experience

- `web.test.mjs` posts `/start` with a key and a code and asserts the invoice appears. It never asks whether the node could pay yet, so the ordering defect (1) passes.
- The browser qualification scripts click every button in order, so four presses (2) look like success.
- `tour-a11y.mjs` and the tour screenshots did not catch (6); whether they run in dark mode was not checked.

## Journeys reviewed

| Journey | State |
|---|---|
| Public homepage | Clear on desktop. Split across two builds (7). |
| Sample tour | Good content; unreadable header in dark mode (6). The open explanation takes about 40% of a 600 px high window. |
| Sponsored, walletless customer (fixture) | Clear "You pay 0" and receipt. Action below the fold on phones (8). |
| Invitation and arrival (source) | Sound: one screen from accept to request. Not run live. |
| Receive-ready | Weakest journey (1 to 5, 10). |
| Live session, review, guide (source and fixture) | States for pending, late, cancelled and failed are handled. Not run live in this audit. |
| External service checkout (source) | Single approve card with verified requester. Not run. |
| Business onboarding and programme creation (fixture and source) | Three steps, resumable. Funding dependency (12). |
| Expert onboarding and Expert Desk (fixture) | Desk is clear. Onboarding is heavy (11). |
| Outcomes (fixture) | Strong: separates reported, confirmed and product-verified. Dense: the budget is broken down seven ways. |
| Relay (live, first screen) | Plain sandbox; needs the invitation code for the real path. Not run. |
| Loading, expiry, recovery (source) | Sponsored link expiry and session end are well worded. Receive-ready reload is not (5). |

## Competitors and rubric

Judging criteria (announcement, unweighted): functional completeness, user flow and experience, relevance to Fiber and CKB, technical soundness, user friendliness, market viability, documentation, practical usefulness, potential.

Public entries found by search (READMEs only; their demos were not opened, claims are theirs): [Fiber PayLink](https://github.com/masboyalexandria/fiber-paylink) (browser node, faucet, channel, payment link, buyer needs no account, hosted), [ZeroBreak](https://github.com/nghiadang391/ZeroBreak) (venue tab with a 30-second judge tour), [a pay-per-use power outlet](https://github.com/toastmanAu/hack-dec-26) (scan, pay, it switches on), [Arisan](https://github.com/Angklers/arisan-fiber) (savings circle, early). The [previous Fiber hackathon](https://talk.nervos.org/t/gone-in-60ms-fiber-network-infrastructure-hackathon-results/10671) praised completeness, demonstrability and hidden node complexity.

| Criterion | Twillby against the strongest of these |
|---|---|
| Functional completeness, technical soundness | Ahead: budgets, three service types, holds, verification, reconciliation. |
| Fiber/CKB relevance | Strong, including a browser node and hold invoices. |
| User flow, friendliness | **Behind PayLink** before this work order: same browser-node chores with more manual steps. |
| Market viability, usefulness | Plausible business story, unvalidated by any real business or customer. PayLink's merchant story is easier to grasp. |
| Documentation | Plentiful but internal; a judge needs one page. |

Is it better than a much simpler competitor with better flow? Only if a judge reaches the depth. Receive-ready and the tour are where they would give up first.

## Not done by this audit

Physical phone, screen reader, live LiveKit session, hosted sign-up, Relay end to end, and any hosted payment.

## Implemented on `feat/wo-023-experience`

| Defect | Change | Checked by |
|---|---|---|
| 1, 2 | One **Run the check** press after the channel is ready: the page reads the node key, creates the check, sends, waits, creates the receiving invoice and verifies. Manual steps are folded away for external nodes. | `receive-ready-guided.mjs` (real web and verifier code, simulated network) |
| 3 | `/#invite=<code>` admits the browser; code entry remains. | `web.test.mjs` |
| 4 | Partly: help link beside the node once a check exists. | Guided run |
| 5 | A returning browser resumes its node. | Guided run (reload) |
| 6 | Tour header uses theme colours; explanation starts folded on phones and short windows. | Chrome screenshots, dark and light |
| 8 | Problem text folded; services move from about 650 to 517 px on a 375x812 screen. | Chrome screenshot (fixture) |
| 9 | Bottom bar with more than five places scrolls and keeps the current one in view. | Chrome screenshots (fixture) |

The security boundaries are unchanged: the server still decides success, a payment is still sent at most once per hash, opening a channel and running the check are each explicit presses that state the amounts.

### Receive-ready, before and after (browser node)

| | Before | After |
|---|---|---|
| Values typed or pasted into the page | node key, access code, receiving invoice | none with an invitation link |
| Presses after the channel is ready | Start, Pay, Check payment status, Create invoice, Verify | Run the check |
| Invoice clock runs during faucet and channel waits | yes | no |
| Funds and channel status | manual "Check" buttons | checked every 10 seconds |

Screenshots: `docs/evidence/screenshots/wo023/before` and `after`. The "after" Receive-ready images come from the simulated network.

## Remaining dependencies (Codex or operator)

1. Deploy this branch to Receive-ready staging (copy the new `receive-ready-node.js` into the stage `browser` directory and restart), and one common build to the main and founder hosts. **Nothing here is live yet.**
2. Run one real Pudge journey on staging with the new page. The guided path has only run against a simulated network.
3. Pass `programme` to `createApp` in `receive-ready-https-stage.mjs`.
4. Let `verifier` open a case before any invoice exists, or reissue an expired unpaid invoice for the same request key, so help can be offered during funding and channel opening.
5. Draft a service before the payout account is verified (expert onboarding).
6. Confirm shared testnet grant capacity before judging.

## Other notes

- `tour-transition.mjs` failed on the baseline because it looked for a chapter name that had been renamed; its chapter list is corrected.
- `tour-a11y.mjs` was not run (it needs an axe-core file that is not in the repository).

## Assessment after these changes

Still **possible finalist, not winner-competitive** until items 1 and 2 are done: a judge sees the old pages. If they are done and pass, Receive-ready is comparable to PayLink on effort and ahead on what happens when a customer gets stuck. What would still hold Twillby back: no evidence from any real business or customer, expert availability for live help, and a story that takes longer to grasp than a payment link.

## Design pass (14 December, after review)
The first pass fixed flow defects but left the visual design largely alone. This pass changed it. Screenshots: `docs/evidence/screenshots/wo023/design/` (1440x810 and 375x812, sample data).

| Screen | Problem seen | Change |
|---|---|---|
| Homepage | About 10 screens, four explanations of the same loop, an invented "38 verified activations" chart | One idea (the stuck customer), five sections, one labelled sample case; about 5.6 desktop screens |
| Invitation, first request | One narrow centred column | Offer and amount on the left, action on the right |
| Sponsored help | 760px column on any screen | Problem and who pays stay in view; choices beside them |
| Expert desk | Earnings above the work | Work first, money after |
| Business overview | Result hidden among banners and four equal boxes | Verified result is the largest item; setup terms folded |
| Outcomes | Question-and-answer report repeating the same numbers three times | Result, then who/cost/paid, then cases; money detail folded |
| Business onboarding | Long list, feature cards and paragraphs | Headline and three steps, one button |
| Customer home | Open task below collected benefits | Open task first |
| Receive-ready | Narrow cards, jargon | Two-sided layout, four named steps, plain words |

Customers can now ask for an expert before the check exists (wallet, funding, channel). The verifier change is Codex's area and awaits review and a real staging run.

Positioning chosen here, for the owner to confirm: lead with rescuing stuck customers; welcome and retention benefits are secondary.

Not covered: benefits, product integration, experts and customers tabs, payouts and expert enrolment keep their previous layouts. Light theme was not reviewed on the redesigned screens. No human testing.

## TW-WO-024: final design pass

- **Customer help:** each service is one row (what, who, how long, who pays, action). Full terms open on demand. The receipt is three statuses: delivered, payment, result. A funding problem shared by several services is stated once.
- **Business:** overview is numbers, items needing attention and latest cases. Outcomes is metric cards, a progress chart and a filterable case table; how each number is calculated sits behind its info button. Customers and Experts are tables.
- **Expert:** waiting, active, finished and earned come first. "Earned" now reads the settlement ledger (what reached the expert), not case totals that include routing fees.
- **Phones:** numbers sit two to a row, all seven business destinations fit the bottom bar, tables become labelled cards.
- **Renamed:** "Time to activation" is "Time to verified result", "Cost per activation" is "Cost per verified result", "Open for new customers" is "Available budget", "What counts as success" is "Goal".
- **Chart rule:** "Delivered" counts cases with a handover or settled paid work, the same rule the case table uses.

Checks on fixture data: typecheck, 90 unit tests, 13 Receive-ready tests, build, 78 browser journeys, tour transition and tour accessibility, and an axe WCAG A/AA scan of every captured screen in dark and light at desktop and phone width (the test-only fixture banner is excluded). Not run here: the real-API and real-Fiber scripts. No independent human validation.

Before and after images: `docs/evidence/screenshots/wo024/`.
