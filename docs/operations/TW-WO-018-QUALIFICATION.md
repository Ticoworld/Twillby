# WO-018 integrated qualification

The shared baseline is Claude's 5afb37d and contains the complete WO-016 commit 7314d918d62a86ec6240f18ae020ac1825e7fad6. The WO-018 merge is 3785aba. Claude's payment status, consented diagnostics, evidence wording, browser asset slot and tests were preserved.

The verifier offers read-only `observe(requestKey)` with `outbound: {hash,status}`, `inbound: {hash,status}`, `milestoneRecorded` and `caseRequired`. `NotStarted` means the verifier has made no dispatch claim. `Unknown` means there is a claim and no observable native result yet. The verifier stores the first consented handoff summary with the issue so duplicate handoffs retain the same Twillby identity. The customer can complete the milestone without requesting an expert, after accepting the scoped Twillby case. The callback selects the hold path when Twillby reports a linked product review. There is no new ordinary reward or PostgreSQL migration.

The browser prototype uses official Fiber JS 0.11.0-rc2 and the Pudge genesis. Its signing material stays in browser storage. It uses a direct WSS peer address and passes only the public key and invoice to Receive-ready. The verified milestone covers payment of the challenge invoice and settlement to the node that signed the receiving invoice. Independent sender attribution remains unavailable from the verifier-side invoice status.

## Local HTTPS stage

The qualification harness ran at [https://localhost:19571](https://localhost:19571) using a local certificate, a disposable PostgreSQL programme and the real Twillby activation functions. It uses a small local exchange page for the scoped code. The fixture runner serves the pilot only on loopback. Browser WASM loaded with cross-origin isolation, initialized a fresh node and attempted the configured WSS connection. The peer handshake did not complete. The unassisted Chromium run reached the live verifier call and could not create the outbound challenge while the isolated FNN RPC was timing out. Native logs also showed errors reaching the configured Pudge chain RPC. The cause of the current native stall is unconfirmed.

For a repeatable local stage, migrate disposable `twillby_activation_test` and `twillby_activation_provider_test` databases. Set `TWILLBY_TEST_DATABASE=1` and `RR_STAGE_DIR` to a private directory with `key.pem`, `cert.pem`, `access.txt` and a `browser` directory. Copy the browser module there alongside `fiber.js` from the pinned official package's `dist/index.js`. Add `config.mjs` exporting the public browser settings `ckbRpc`, `verifierPubkey`, `verifierPeer`, `fundingShannons`, `maxFee` and `invoiceSeconds`. Use the existing ready peer's live node state to choose the peer address, amount and fee. The FNN JSON-RPC stays on loopback.

From `apps/twillby` build, then run `node test/receive-ready-https-stage.mjs` with the exact loopback HTTPS `RR_STAGE_ORIGIN`, `RR_STAGE_RPC`, `RR_STAGE_P2P_PORT`, and decimal shannon strings `RR_STAGE_OUTBOUND` and `RR_STAGE_INBOUND`. The separate Chromium qualification entry point reads the same settings plus `RR_STAGE_CUSTOMER_RPC`, `RR_EVIDENCE_FILE` and `TWILLBY_CHROMIUM_EXECUTABLE`.

## Evidence and outstanding gates

The Expert Desk projection ran against actual PostgreSQL fixture data. It returned null before the callback and the correct observation timestamp and request-to-verification duration after the callback. The application built and the Receive-ready and Relay regressions passed. The dispatch fence and recovery test uses a simulated lost acknowledgement. A new native process-restart result and an application SIGTERM result are still required.

The two native direct-channel cases and the native expert hold with full budget reconciliation remain WO-016 evidence. A paid review used a five-minute window in that controlled run. Channel funding and troubleshooting should precede that hold window. The window still needs timing evidence from an assisted browser session with actual media usage. [Native milestone evidence](../evidence/TW-WO-016-native-milestones.json) · [Native hold receipt](../evidence/TW-WO-016-native-hold-review.json)

Integrated WSS channel funding, both browser payments, assisted metering, unassisted verification, and a remotely reachable staging deployment are still unqualified. Prior PostgreSQL WAL replay and restoration evidence remains in the WO-016 record. [Reliability evidence](TW-WO-016-QUALIFICATION.md)
