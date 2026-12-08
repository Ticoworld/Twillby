# External workshop planner

The standalone planner builds an agenda for a chosen outcome and duration and
downloads it as a text file. The checkout link points to the existing published
Workshop Commons kit. Twillby resolves eligibility and handles payment on its
own origin. The link carries no payment credentials or private member data.

The planner is a separately deployable static application. The link is a
checkout handoff, and paid output is still delivered through the original
provider's Twillby receipt. Public independent hosting, provider-side release on
the external service, and both external payment journeys remain unqualified.
An isolated 390-pixel Chrome run verified agenda generation, duration totals,
the download, and the live checkout link from a separate loopback origin.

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
