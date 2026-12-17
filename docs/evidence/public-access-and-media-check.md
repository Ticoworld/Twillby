# Earnings and public testnet check — public access and Cloud media

7 December 2026. Qualified using temporary HTTPS ingress, retained local Windows/WSL
services and actual public Pudge. Source: `afc5d14` (financial engine `01fece4`).
The [sanitized status-only audit](receipts/public-testnet-public-access-r1.json) contains
exact source references, balances, liabilities, native outcomes, immutable terms,
dispatch claims, delivery and provider observations. No preimages or credentials are
published. The [B2 report](public-testnet-payments-check.md) retains reward/personal/Review
journeys and their nonzero forwarding fee evidence.

## Actual public journeys

External HTTPS signup and authenticated resource checkout passed with a fresh member
having no native account/channel. Production Better Auth set Secure/HttpOnly/SameSite
cookies. Cross-origin mutations, unauthenticated access and forged/unsigned callbacks
were rejected. Public native RPC, wallet administration and private readiness paths
were unavailable. The ingress redirects HTTP reads and rejects HTTP mutations; it
does not manufacture HTTPS by overwriting an HTTP request's scheme. Authenticated
responses are not cached. Browser certificate validation remained enabled.

Two distinct Cloud rooms carried live remote audio in both browsers using synthetic
microphones. Authenticated RoomService observations confirmed two participants and
published tracks. Three capped units settled in the first Session. Stop after one
settled unit ended a repeated Session. Both rooms retired, future media tokens returned
409, programme reservations returned to zero, and twenty actual signed Cloud callback
records were independently observed in the provider ledger. All callbacks passed the
existing signature/body verification before insertion. No permissive webhook bypass
or replacement payment engine was introduced.

| Journey | Native payment hash | Shannons | Fee | Native latency ms |
| --- | --- | ---: | ---: | ---: |
| HTTPS resource | `0xab516af3b9e86f77d40230f587c528078ade86e4136a2a057bace850ac94403a` | 110000 | 0 | 369 |
| Cloud cap 1 | `0xf24f4daa1132dd88f2ec4c10ca582f9f371eac4daeed671daa5250dc05cb35ed` | 100000 | 0 | 202 |
| Cloud cap 2 | `0x3be7e7e1ed5287780136812ba53777cf02cf56afe6d8e88b0b9dd25d53850d0f` | 100000 | 0 | 193 |
| Cloud cap 3 | `0xdf223f220c674f55251e36bc4a92b45b40bf558627b9f6bf7320092cf9571a3c` | 100000 | 0 | 182 |
| Cloud Stop | `0x91fdcbee6e347a0f0abad8a4438e19ac9bc89b6268bbdf6c2c0de60021057ae3` | 100000 | 0 | 175 |

Every sender returned Success and independent receiver Paid, with exact Fibt amount,
destination and one canonical dispatch claim. These direct routes charged zero fees;
B2's two-hop reward charged 200 shannons. Latencies are native created/updated timestamp
differences, not complete browser/media journey times.

Treasury spendable balance decreased from 89999089800 to 89998579800 shannons across
these five payments; provider aggregate increased by 510000, member remained 90000.
Programme total spent increased from 910200 to 1420200. Reserved/task_reserved and
all observed offered/received TLC balances ended at zero. No existing historical
financial state was reset. Liquidity is explicitly prefunded; this does not establish
capital-efficient onboarding or arbitrary public route availability.

## Deployment boundary and remaining limits

The temporary preview is
[Twillby Pudge preview](https://ltd-strip-reports-expenditure.trycloudflare.com).
Cloudflare forwards only to the allowlisted ingress at 127.0.0.1:18917; the production
application is 18914 and the authenticated private provider 18906. Native RPC,
PostgreSQL, treasury gateway and owner authority remain private. LiveKit Cloud Build
was owner-authorized, showed a $0 next invoice, and has a protected provider key and
signed webhook endpoint. Agent observability is disabled; no paid plan/card was added.

Remote browsers cannot use the operator's localhost owner authority. The public app
returns no such endpoint and does not offer personal authorization through an exposed
master permission. Independent approval/personal settlement is qualified locally by
B1/B2; remote personal approval and browser-owned receiving/recovery are unqualified.
The native-account fallback remains accurately labelled as operator-run infrastructure.

Quick Tunnel is temporary. No persistent ngrok or named Cloudflare account/domain is
configured; stable ingress is unqualified. If the tunnel changes, its exact auth origin
and signed webhook destination must change together. Both test browsers ran on the
operator machine through real external HTTPS/Cloud services: diverse remote networks,
human content quality, broad public reliability and market validation are not claimed.
Temporary tunnel, local services and scoped capabilities must remain running/unexpired.

Browser-owned recovery, live lost-dispatch acknowledgement, natural funded-TLC expiry,
known-liability concurrency/capital efficiency, shared routing/one-way channels,
Review fairness/disputes, external provider connectivity and stronger consumer UX
remain active subsequent objectives before the hackathon. The devnet fallback and all
failures/evidence remain preserved. No further historical payments were replayed.
