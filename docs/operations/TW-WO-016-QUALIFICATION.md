# WO-016 qualification and operations

## December 13 checkpoint

Go for isolated Pudge qualification using independently operated native Fiber nodes. Hold commercial release pending customer-facing onboarding, outbound payer attribution, and a real sponsored metered session in the same customer journey. Ordinary verifier-triggered success rewards remain open.

Two freshly initialized customer nodes used separate funded private channels to the verifier. Both directions reported native payer Success and recipient Paid at 10,000,000 shannons principal with zero routing fee. The dedicated verifier made the inbound payments. The test harness exchanged the scoped session, ran the real Twillby activation functions against PostgreSQL and verified two case-scoped milestones. It rejected an unrelated invoice and a callback that changed the recorded evidence. Concurrent duplicate callbacks returned the same observation.

- [First channel native checks](../evidence/TW-WO-016-native-pudge-ae512c98.json)
- [Second channel native checks](../evidence/TW-WO-016-native-pudge-9fe75e21.json)
- [Two integrated milestones](../evidence/TW-WO-016-native-milestones.json)
- [Native expert hold and reconciliation](../evidence/TW-WO-016-native-hold-review.json)

The hold qualification used the existing verifier-controlled hold, a dedicated test programme and an expert on another signer. Before the milestone the expert's invoice was Received and the reservation stayed held after delivery. After verification the payer reported Success and the recipient Paid. The scoped receipt and programme budget agreed on 1,000,000 shannons spent, 1,000,000 provider principal, zero fees and zero remaining reservation. The qualification used a fixture programme and a loopback HTTP adapter around Twillby's actual activation functions. Expert delivery and case exchange ran through the production domain functions. No live LiveKit metered session was measured.

### Network observations

Pudge's chain and indexer answered live requests. The three nodes reported the same Pudge genesis and Fiber 0.11.0-rc2. Each node was funded from its own confirmed 10,000 CKB faucet output. The verifier advertised a 100 CKB auto-accept threshold and a 100 CKB acceptor contribution. Funding of 500 CKB per customer channel yielded 400 CKB spendable customer outbound liquidity at ChannelReady. The verifier began with zero spendable outbound on each channel and used the liquidity created by the customer's outbound payment for the return. These are observations for the qualification peers. Each deployment must check its own settings, peer balances, fees and chain capacity.

The simultaneous openings competed for the verifier's funding capacity, and its native log recorded a 100 CKB capacity shortfall during funding construction. The second attempt was made after the first funding transaction confirmed and the verifier had 989,999,999,754 shannons of spendable chain capacity. Both channels reached ChannelReady. Neither public routing nor browser-node inbound routing was measured in these runs.

## Production reliability

The historical release record confirms WAL replay after an unclean stop. Retained cloud PostgreSQL logs sampled on December 13 showed a fast shutdown at 07:59:41 WAT and a restart from a clean shutdown at 07:59:47 WAT. No retained evidence identified the cause of the earlier stop. The exact historical cause remains undetermined. [Historical recovery record](RELAY-EXTERNAL-TESTERS.md)

The VM had 1,778 MiB available RAM and 17 GB free disk at the read-only check. PostgreSQL accepted connections, reported zero automatic restarts for the current service lifetime, and used SIGINT fast shutdown with a 60-second stop timeout and restart-on-failure. Six Fiber units, the app and ingress, Relay, wallet, Planner, provider, gateways, and tunnel were active. The December 13 backup timer ran successfully. The public baseline and Relay fallback were preserved.

The new isolated rehearsal uses two PostgreSQL clusters with private Unix sockets. It commits a pending row after a checkpoint, forces an immediate stop, observes automatic WAL replay and confirms the committed row survived. It then updates the row, performs a fast shutdown, and restores an archive into the second cluster. The restored row had the original key and settled state. This rehearsal used a test row. The retained production backup process independently has a recorded restore of a protected production archive and canonical counts. [Cloud backup and recovery procedure](GOOGLE-CLOUD-MIGRATION.md)

This candidate orders retained services after the actual retained PostgreSQL unit and gives the application time to drain HTTP connections and stop reconciliation workers before closing the pool. The deployment has not been changed.

## Repeat qualification

Build Twillby from `apps/twillby` and run the application tests. Run the Relay HTTP regression and verifier restart test using `node --test examples/sponsor-relay/server.test.mjs examples/receive-ready/verifier.test.mjs` at the repository root.

Use a disposable PostgreSQL cluster with `twillby_activation_test` and `twillby_activation_provider_test`. Opt in with `TWILLBY_TEST_DATABASE=1` and apply the existing test migrations. Set `RR_VERIFIER_RPC`, a comma-separated `RR_CUSTOMER_RPC`, `RR_PROBE_AMOUNT` in shannons, and a new `RR_EVIDENCE_FILE`. Run `node test/receive-ready-pudge.mjs` from `apps/twillby`. For a funded hold qualification set `RR_EXPERT_RPC` to a distinct expert node with a dedicated direct channel to the verifier, and set `RR_REVIEW_RATE` in shannons. In that mode the verifier also serves as the fixture sponsor's treasury signer. The harness may rebalance the dedicated expert channel using a native Pudge payment before the test.

Run the PostgreSQL rehearsal with the PostgreSQL 16 client and server binaries on PATH using `bash scripts/rehearse-postgres-recovery.sh`. For the customer and Claude handoff use the [integration contract](../../examples/receive-ready/README.md).
