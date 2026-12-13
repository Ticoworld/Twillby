# Hosted Relay redesign qualification

The isolated founder and Claude qualification environments serve the Relay redesign from Claude's `c2acb55`, integrated with the landing layout corrections at `758d8d6`. Both Relay services include the transient status recovery fix at `e50eed8`. The founder app backend and verifier-controlled settlement continued on the qualified runtime.

Desktop Chromium followed the founder landing link, ran the anonymous Relay replay, and reopened the redesigned invitation screen using the original smoke invitation. A separate Claude qualification case used the rendered Expert Desk to deliver a patch and the redesigned Relay screen to apply it and verify the result. The six human invitations were withheld from these checks.

## Timed desktop payment

The browser submitted the passing replay and recorded observations from the two Fiber peers, the Twillby receipt endpoint, and the Relay DOM on the same clock. Status sampling used a 200 ms interval plus request latency. These values describe one run and are measured from submitting the replay.

| Observation | Elapsed |
| --- | ---: |
| Fiber payer reported Success | 2.008 s |
| Fiber receiver reported Paid | 2.021 s |
| Twillby receipt reported the reconciled payment | 4.259 s |
| Relay displayed the settled result | 4.640 s |

The verifier decision and the provider's decision claim were about 0.871 s apart in the hosted databases. The receipt appeared about 2.238 s after both native peers were observed terminal. The worker keeps the provider receipt it read before releasing the secret, so the next reconciliation pass may be needed to observe Paid and finalize the ledger. Relay reflected receipt settlement within 0.381 s in this run.

The payment hash was `0xfd58d2bad4d3aa1678cc070d33e74295f1f16b6245385b7535538a50ee59596a`. The receipt showed 1,000,000 SUSD base units for provider principal and sponsor spend, with zero routing fee and zero remaining reservation. The held review's recorded deadline was 300 seconds after receipt of the hold.

## Corrections verified

The isolated ledger already used the proper SUSD asset for settlement, but its SUSD registry row was disabled. Enabling that exact row made the registry and the hosted customer quote show 0.01 SUSD. A second browser check confirmed the five-minute terms and stopped at the quote.

Relay previously stopped polling after a non-success HTTP response. The updated browser check injected one 503 response and confirmed the browser recovered on the next request. The earlier desktop delay was not reproduced. A single normal payment and a controlled 503 test do not establish its historical cause or bound tail latency.

