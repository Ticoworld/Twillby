# Hosted qualification, frontend review (build e50eed8)

Screens: `docs/evidence/screenshots/hosted/` (`h-home-*` public Relay, `funded-*` funded customer run, `business-outcomes-*` business view).

## Funded run (desktop customer, operator as expert)
Hold started 0 s. Delivery visible 13 s. Passing replay submitted 17.3 s. Relay showed the settled payment 22.3 s (5.5 s after the replay). Hold is five minutes. No browser errors.

## Business outcomes (programme "Claude qualification")
- Customers 2, funded services 2, settled spend 0.02 SUSD, product-verified 2 of 2, one expert paid 0.02 SUSD.
- Each case is 0.01 SUSD (1,000,000 base units in Codex's recorded receipt, zero routing fee, zero remaining reservation). 2 x 0.01 = 0.02, so spend, compensation and verified results agree with the receipt.

## Limitations observed
1. The Outcomes page took about 25 s to load (nine endpoints, 1.5-3.5 s each, refreshed every ~3 s while open).
2. "Time to activation: 55 minutes, from request to verified" is measured from when the invitation was issued, not from the help request. This case took 22 s from request to settlement. The label overstates it.
3. The case list shows "no answer yet / Your call" on cases the product already verified; the headline says 2 of 2 confirmed.
4. Relay does not keep the verified configuration. A revisited case shows a dated historical outcome (`73df9f7`, not yet deployed), not the fix.
5. The funded customer run was desktop only; Twillby's mobile request, waiting and delivery screens were checked locally, not on the hosted site.
