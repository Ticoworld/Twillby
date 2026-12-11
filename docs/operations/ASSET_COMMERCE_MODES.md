# Isolated Pudge commerce mode qualification

The qualification used a second Pudge channel with separate merchant and provider signers and two scratch PostgreSQL databases. The channel funding transaction was 0xfd01b20974a3d9f417c50430e5b748f68ff3fb67edea5329c893ec260c074912. Each paid unit was 1,000,000 base units, or 0.01 SUSD. The direct route charged no routing fee.

| Case | Native payment hash | Result |
| --- | --- | --- |
| Accept a delivered review | 0x6425efdd5056e21143fa81500d83acee807d48d0619903198aebff6a6742d90c | Provider invoice Paid and sender Success |
| Cancel a held review | 0x5aef91f003a15118162a90f8c347dc9b0c0d9f5e66630e8945233376f42cddec | Provider invoice Cancelled and sender Failed |
| Allow the review deadline to pass | 0x733f26e11298388abd82cb7f468d0bdc48f307280015459b4c1373edf8249be3 | Worker cancelled the native hold, sender Failed |
| Meter two browsers in a LiveKit room | 0xc18bc8fab053c4664644a92a01eba20530ed6d15585822253f0e7b7cda824361 | One paid unit, zero reserved |

Every terminal case released its reservation. The accepted review persisted the provider decision before an injected failure at the native settlement call. A recreated provider service loaded the same durable decision and vault key and settled the original hold. An earlier timed-out run separately released its original reservation when the provider cancelled after the application deadline. The expiry exercise covers the review deadline and explicit cancellation by the worker. Native expiry of a received TLC remains unqualified.

The LiveKit test used two independent Chromium contexts with synthetic microphone input and a loopback-only LiveKit instance. The provider measured participants via LiveKit and the commerce worker settled through the native Pudge route. This qualifies the media and financial path in the harness. Interactive review access, process-level provider restart, and a fresh browser-initiated owner recovery connector are separate checks.

Migration 048 defaults the new modes to disabled per provider and asset. The provider must declare the corresponding mode and advertise media readiness before a metered offer appears available. Current dispatch remains pinned to one verified peer and channel. Fiber exposes explicit multi-hop route construction with UDT identity. A two-hop Pudge settlement, hop-by-hop asset and liquidity verification, and independent fee reconciliation are required to qualify a routed fee policy. [Fiber payment RPC](https://www.fiber.world/docs/api-reference/payments/payment) · [Multi-hop routing](https://www.fiber.world/docs/concept/routing/multi-hop)

