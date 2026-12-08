# External workshop planner

The standalone planner builds an agenda for a chosen outcome and duration and
downloads it as a text file. The checkout link points to the existing published
Workshop Commons kit. Twillby resolves eligibility and handles payment on its
own origin. The link carries no payment credentials or private member data.

The planner runs on a separate public HTTPS origin via a temporary Quick Tunnel.
Members can choose the receipt download after checkout. The planner sends the
filename only. Its read-only provider ledger view restricts delivery to the
published planning kit, and the server checks the receiving node's original
invoice for the exact hash, amount and currency, along with an empty unresolved
TLC set. The planner then renders the purchased kit on its own origin. The
receipt filename acts as a bearer credential for this one product.

Public HTTPS redemption released the kit for a previously settled sponsored
Pudge receipt and rejected an unknown receipt. A fresh sponsored checkout from
the planner returned 503 during Twillby agreement creation. The treasury's
native route still carried an unresolved transfer. Fresh sponsored checkout
and personally funded checkout remain pending. The temporary planner uses its
own connector and does not require a change to the stable application tunnel.

An ordinary CKB transfer can move plain capacity to a dedicated address whose
key the member controls independently of Twillby. The member can recover and
spend that on-chain output with the address's key. A subsequent Fiber opening
requires a separate authorization for the exact input, channel output, member
change and maximum fee. The wallet must verify both opening commitments and
the member's withdrawal lock before it signs only its input. The LSP signs
its own inputs and submits the exact transaction once. A failed opening leaves
the transfer output at the member address if the funding transaction has not
consumed it. A funded channel still requires current signer state for supported
cooperative withdrawal. Neither an ordinary transfer nor funding-key recovery
restores that state. The local Pudge run qualifies partial signing with a local
test key. A consumer transfer and signing journey remains unqualified.

## Live purchase-bound return

The planner starts checkout with a random browser challenge in a secure host-only cookie. After settlement, Twillby checks agreement ownership and signs a 90-second return grant for the exact offer, resource, payment hash and provider unit. The planner requires the matching browser cookie and checks the original provider invoice before delivering the kit. The candidate removes the receipt upload.

The purchase-bound build is live on the existing planner HTTPS origin. The
previous Twillby frontend is retained as a rollback artifact. A 390-pixel
Chrome profile started a fresh sponsored checkout from the planner, settled
150,000 shannons with zero routing fee, and returned automatically to the
planner where the kit opened. The button click to rendered delivery took
6.8 seconds. Twillby's agreement finalized with zero reserved. The treasury
reported Success and the independent provider reported Paid. The funding
test used local protected member and organizer accounts.

The payment hash is
`0xa75e87d58b75377d710a2aa877a49a7c69ccb440b2b5c57d7eb3ff84e0759b65`.
The deployed planner rejected filename redemption with HTTP 403. Personally
funded external checkout remains pending while the recoverable wallet has
zero spendable balance and an unresolved inbound TLC.
