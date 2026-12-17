# Payout safety check — Personal Sessions and Reviews checkpoint

**Completed 7 December 2026, Africa/Lagos. Isolated devnet only.** Extends the
provisionally accepted `db1528e` sponsored-commerce fallback. SPEC and the overall
work order remain partial. Historical earn/spend/withdraw and sponsored payment
qualifications were not replayed.

## Integrated results

An existing engineering member connected a fresh native account through the actual
member interface. A never-paid, signed control challenge bound the native identity
and receipt authority; neither login nor invoice possession was treated as ownership.
The old closed account remains in history with its original identity and closure
evidence. The new account is accurately shown as not independently receiving-qualified.

The member chose personal funding, authorized a service-specific fee-inclusive cap,
joined a real LiveKit working session and received independently generated provider
notes. Three 0.001 CKB units settled, then the 0.003 CKB cap stopped the session. A
second session stopped after one 0.001 CKB unit, before its three-unit cap. Reload
produced no new units. Synthetic Chrome microphones were used: this is engineering
qualification, not evidence of real human participation or a community pilot.

A personal structured code review reached native **Received**, received a useful
review containing findings, strengths, actions and verification criteria, and settled
only after the member's explicit acceptance. It paid 0.002 CKB. A separate 0.002 CKB
hold remained bound to the same hash across owner-authority interruption/restart and
member reload, then cancelled before its application outcome deadline. The payer
reported Failed, the receiver Cancelled, both peers cleared active TLCs, and the
payer's pre-hold balance returned exactly. No duplicate native dispatch occurred.

A further zero-payment authorization test deliberately made the product Stop endpoint
return HTTP 503. Direct browser-to-owner Stop still revoked the grant; owner consent
was rejected, no unit existed and native balances did not change. The product's
unused authorization was then cleaned up through its normal Stop endpoint. An earlier
version of this check timed out on a notice-text locator; its zero-charge grant was
preserved, not recycled. The final corrected check activated a fresh grant (HTTP 200), intercepted the product Stop request, and observed owner consent rejection (HTTP 409) before that active lease could expire. An intermediate retry had reused the already-stopped grant and was insufficient proof of a new revocation.

## Financial evidence

| Item | Actual result |
| --- | --- |
| Successful personal payments | Four metered blocks + one accepted review |
| Total personal expenditure | 600,000 shannons = **0.006 CKB** |
| Routing fees | **0** for every successful payment |
| Cancelled held review | 200,000 shannons; zero expense; full capacity restored |
| Owner channel balance | 100 → **99.994 CKB** |
| Provider counterpart balance | 0 → **0.006 CKB** |
| Owner/provider active offered/received TLC value | **0 / 0**, no unresolved TLCs on this route |
| Community collaboration programme | 1 CKB allocation / 0.008 spent / 0 reserved / 0 task-reserved, unchanged |
| All community programme spending | **5.008 CKB**, unchanged by personal purchases |
| Native metered-payment status elapsed time | **169, 154, 211, 193 ms** |
| Native accepted-review payment elapsed time | **7,877 ms**, including the held interval |

These timings derive from native created/last-updated timestamps. They exclude
application polling, service consumption and browser interaction; they are not
end-to-end checkout latency claims.

All exact hashes, terms, independent provider receipts, native statuses, signed owner
receipts, before/after balances and screenshots are retained in:

- [Journey receipt](receipts/payout-safety-personal-commerce-devnet-r1.json)
- [Independent status/accounting audit](receipts/payout-safety-personal-commerce-audit-r1.json)

The audit independently reconciled four paid/cancelled agreements and six native
units: five Success/Paid and one Failed/Cancelled. Zero-charge Stop experiments are
recorded separately and are not counted as payments.

Fresh owner identity:
`03102a92c2376eff7e9c9bfef6ce25c2a62b1f673604d6caf4b2ad07af2d2940bc`.
Private channel:
`0x376e51db6ea157c0e226b76ae55dcd03d109895247acb8eda910893b6c618dc0`.
Independent Provider A retains its existing native identity; a new HTTP port is not
claimed as another independent business. The separate Provider B fallback remains
historically qualified and closed as previously documented.

## Capital and infrastructure

The fresh owner received 500 CKB of devnet bootstrap funding. The one private
bidirectional owner/provider channel's committed output locks **300 CKB**, of which
**100 CKB** is represented by combined off-chain payment balances. The other 200 CKB
is not spendable channel liquidity and is not a subsidy or routing fee. Channel
opening consumed **710 shannons**; bootstrap transfer consumed **464 shannons**.
Funding transaction:
`0xb80bef8c52c847122579fe69df695c94d00891f1cf47e81f3061a3681bd9f613`.
Bootstrap transaction:
`0x0af6e6afbba6c6e91623bd1de22ef1d6a32afc4bd575220ea4456b3339925489`.

This reuses the existing provider topology without a second personal channel. It
does **not** establish normalized capital savings against the historical two-route
fixture, qualify one-way/external funding, demonstrate routed reward receipt on this
identity or measure a 20/50-participant workload. Distinguish locked reusable capital,
actual chain fees and permanent subsidy expense.

The retained CKB node lacked its embedded indexer, preventing fresh funding. A
controlled CKB-only restart enabled it against the same genesis/tip after an offline
database copy. Fiber nodes and signers stayed running. An initial funding failure
and initial channel-opening ambiguity were preserved. A retry was made only after
indexer/transaction-pool/history and both peer-side channel checks proved absence;
the acknowledged new channel was then independently confirmed ready. Private
one-shot receipts and the stopped-chain backup remain under the owner fixture root.

Only expired devnet scoped RPC tokens were renewed under the owner's authorization;
the issuer/root key, permissions and gateway audience were preserved. New owner DB,
receipt and service credentials use the existing Windows DPAPI wrapper, with no
replacement of existing passwords or signer identities.

## Product and engineering

The shared engine now supports owner-authorized personal agreements as well as
sponsored treasury payments. Separate admitted owner ledger, private capabilities,
exact invoice binding, atomic fee-inclusive reservations and one native dispatch
claim protect sending. PostgreSQL migrations 021–023 were applied additively after
readable backups and zero-liability fences, never over the original qualification DB.
The final hardening backups are 477,066 bytes (economy), 320,325 (owner) and 10,955
(registry), verified with pg_restore --list. Native terminal debits and actual fees
are counted once even when a wallet has exactly enough funds for its reserved unit.

Build/typecheck and **41 unit tests** pass. PostgreSQL tests cover **3 owner authority,
6 commerce and 4 physical authority/gateway cases**. The owner tests include restart,
ambiguous holds, Stop while fenced, capability separation, concurrent duplicate
requests, aggregate budget rejection and exact-funding finalization. Live interruption
of an already funded hold is qualified separately from mocked interruption; actual
lost-send-acknowledgement interruption is still unqualified.

Programme home now polls exact allocation/expenditure/reservation data, distinguishes
personal from treasury spending, shows recent work/receipts and offers direct actions
for sponsored services, earning and expert help. Unrelated programmes' sponsored
requests no longer appear in the selected programme. Historical service receipts can
be expanded; hashes remain in receipt details. Screenshots were inspected at 390 px
with no horizontal overflow:

- [Programme allocation and actions](screenshots/payout-safety-personal-programme-budget-mobile.png)
- [Metered personal service](screenshots/payout-safety-personal-metered-mobile.png)
- [Accepted personal review](screenshots/payout-safety-personal-review-mobile.png)
- [Cancelled review](screenshots/payout-safety-personal-cancelled-mobile.png)
- [Stopped personal session](screenshots/payout-safety-personal-stopped-session-mobile.png)

## Public preparation and remaining limits

Fresh Pudge transport checks found direct WSL HTTPS failures and the retained relay's
stale runtime allowlist rejecting get_header_by_number. Reloading only that private
Windows relay loaded the already-reviewed source. WSL then independently verified
Pudge genesis, exact header-by-number, median time and indexed tip. No Pudge Fiber
node, signer, channel or old close output was changed. Hosted LSP RPC still timed out
in the initial preflight; transport qualification does not qualify its recovery.
See [before](receipts/payout-safety-pudge-transport-r1.json),
[after](receipts/payout-safety-pudge-transport-after-relay-reload-r1.json), and
[runtime preflight](receipts/payout-safety-public-testnet-preflight-r1.json).

No public application, tunnel, paid host, mainnet runtime or testnet payment was
published or qualified. A free-host/private-runtime topology still needs actual
HTTPS/origin/auth integration, Linux media/RTC networking and independent Pudge
payment routes. The latest PM instruction authorizes suitable free hosting/tunnelling;
old deployment notes saying no publication was authorized describe earlier history.

The owner account is an operator-run native fixture, funded by bootstrap capital.
The first-party browser temporarily holds broad owner permission for direct grant
approval. That browser/operator trust boundary is explicit; this is not a separately
isolated wallet approval UI or production custody qualification. Built-in browser
receiving/recovery, a new receiving/withdrawal journey for this identity, generic
provider enrollment/remote connectivity, natural funded-TLC expiry, actual lost-send
ack recovery, scalable capital/throughput and a real pilot remain incomplete.

The pinned native router reserves at least four hours of random expiry padding;
short invoice expiry or the application's review deadline does not shorten an
already-funded TLC. No financial safety check or historical expired payment was
bypassed to claim natural expiry.

Next: isolated owner approval and exit policy; generalized provider enrollment and
verified remote transport; concurrent known-liability liquidity accounting; compatible
public Pudge nodes/free interface; browser root-cause work and separately bounded
natural-expiry qualification. Preserve this checkpoint before further live flows.
