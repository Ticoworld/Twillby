# Twillby current state

Updated December 11, 2026 WAT.

## Release and recovery

- The public Twillby application runs `ee7c12b` and main is `ed367e9`. The protected `ee7c12b` and `b6aa334` recovery bundles are retained. Relay separately serves the bounded public trial.
- The incentive branch includes Claude's `94eb9a9` at merge `f9f6f76`. The merchant activity implementation is on the same branch for frontend integration. See the repository for the current head.
- Local founder launcher is available on port 18966. On December 11 the live handoff returned HTTP 303 and Relay health returned HTTP 200. The earlier launcher 503 was traced to a PostgreSQL timestamp type error when reissuing an expired invitation. The fix is in the public build. The recorded Cloudflare 530 coincided with an eight-second interruption to the named tunnel. The service journal records four subsequent connection registrations. An unauthenticated sponsor POST is denied with 403. The separate Python client 403 was Cloudflare browser-signature rule 1010. A public Chromium session authenticated successfully. A server request with the configured integration credential must omit browser Origin and cookies.
- On December 11 the original sender reported `Inflight` for the original payment ending `49ca` via `get_payment`. The reference remains status-only. See the [public qualification evidence](PUBLIC-SPONSORED-QUALIFICATION.md).

## Code-free public trial

[Open Relay](https://twillby-relay.getmatterkeep.com/) and choose **Start a sponsored testnet trial**. The dedicated integration allows one recovery guide and at most 110,000 shannons per case. Relay issues five places in total, or four after the qualification use, for a maximum combined permission of 550,000 shannons. It requires no separate customer account or wallet. It limits new claims to one per source connection address, so a shared network can use a private fallback pass if its public place is already claimed. Existing private judge passes remain available. Trial claims persist across restarts in the protected Relay state directory. New claims end December 19 at 01:00 WAT.

The controlled Chromium run checked the scoped identity against the ordinary identity endpoint, approved the guide, returned to Relay and recorded successful inventory verification. The harness initially closed the browser after the click. The same authorization was resumed through its existing start endpoint and settled for 100,000 shannons with zero fee and zero remaining reservation. The native sender and recipient reported Success and Paid for payment ending `b04e87e6`. Case `13cbd830-20d6-43ed-b50a-b240b9e7f1e5`. The automated Relay test separately covers cross-origin denial, distinct case identity, capacity exhaustion and restart.

## Frontend handoff

Merchant confirmation reuses the incentive cycle and allowance. The cycle owner publishes with `confirmationMode: "merchant"` in the existing creation endpoint. Return the join route from the product using the cycle ID. The customer signs in and keeps a pass in their Twillby account. The merchant can copy or scan the customer's pass ID and enter an activity reference.

All routes below use the ordinary authenticated account and the existing same-origin mutation policy.

| Method and path under /api/commerce | Behavior |
| --- | --- |
| GET /merchant-benefits | Return the signed-in customer's passes across cycles. Each includes passId, cycleId, label, progress, threshold and redeemBy. |
| POST /merchant-benefits/:cycle/join | Join an open cycle. Repeat calls return the original pass. |
| GET /merchant-benefits/:cycle | Return progress and state to the pass owner. |
| POST /merchant-benefits/:cycle/confirm | Organizer submits `{passId, reference}`. Reference is an order, receipt or visit identifier. Whitespace and case variants count once. The response is progress for that pass. |
| POST /merchant-benefits/:cycle/handoff | The pass owner obtains `{caseId, path, expiresAt, passId}` for the existing scoped sponsored page. |

Show **Merchant confirmed** when the cycle or case has `confirmationMode: "merchant"`. The organizer confirms the activity against their records. The person showing a pass cannot mark activity or spend a benefit on another customer's account. Existing close, repeat, reservation and reconciliation semantics apply. Automated integrations use the existing bearer-authenticated reporting API.

## Evidence and priorities

The first local merchant test covered account-bound returning access, unauthorized confirmation, a conflicting reference across customers, concurrent retries, one unlock and simulated provider settlement. Actual Pudge settlements for the existing sponsored and automated incentive journeys are documented separately. Independent human usage has not been recorded here.

A first-time expert registered in public Chromium and proved control of a newly provisioned Pudge signer. Account `16cdb26e-7e1c-4886-9ab8-ed267da48fca` reached `provisioning` with `controlVerified=true` and `receivingReady=false`. Admission still pins the provider endpoint and signer. The fresh key is now peer-connected to the second sponsor's node. Its isolated provider transport passed the authenticated profile check, reported LiveKit readiness, and issued a signed enrollment invoice. The provider admission configuration is staged. The retained Fiber runtime rejected the first receive-only opening at zero receiver contribution. The receiver later confirmed the temporary ID was absent. The sender abandoned its unfunded record after both peers showed no funding outpoint. The original claim and response are archived.

The fresh signer received faucet funding on Pudge in transaction ending `827c4d20`. A new bidirectional channel ending `a198d8b4` committed funding transaction ending `ed5dd38c` and both peers report `ChannelReady`. The existing treasury adapter observed 100 testnet CKB of sender-side capacity to the new signer. The second sponsor gateway now supports an explicit list of additional channel IDs on the feature branch. The gateway can keep its original pinned channel alongside the new expert route. Public provider enrollment and first-time Twillby settlement and withdrawal remain open. [Fiber channel lifecycle](https://www.fiber.world/docs/concept/channels/channel-lifecycle)

The build, 74 unit tests, 27 PostgreSQL integration checks and Relay slot test passed. The merchant cycle settled in the simulator and the founder review backend runs migration 045. The cloud ledger backup after the public trial settled completed successfully. The release priorities are connecting Claude's merchant screens, qualifying first-time provider settlement and rehearsing LiveKit on the latest integrated build. The local founder launcher still opens the reviewed public LiveKit path. The official criteria emphasize functional completeness, user experience, practical usefulness and Fiber relevance. Square already offers merchant-led customer enrollment and rewards in its POS. The commercial question for Twillby is whether sponsors value funding a useful service delivered by a separate provider, with recorded spend and progress. Testnet runs establish payment behavior. For revenue, evaluate a disclosed business subscription before introducing a transaction fee. A future fee would need explicit terms and its own reconciled accounting. [Official judging criteria](https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371) · [Square Loyalty](https://squareup.com/help/us/en/article/3952-create-a-loyalty-program-with-square)
