# Receive-ready customer pages

`web.mjs` is the customer-facing service in front of `verifier.mjs` (see `README.md` for the verifier contract).

Add to the verifier's private configuration file:

| Setting | Meaning |
| --- | --- |
| `accessCodeFile` | File holding the pilot access code, at least 12 characters. Required. |
| `publicOrigin` | The exact origin customers use. Form posts from any other origin are refused. |
| `webDatabase` | Optional; defaults to `<database>.web`. |
| `maxCases`, `maxPerVisitor` | Issuance limits, default 20 and 3. Each passing check costs the verifier one inbound payment. |
| `programmeName` | Who the page says is paying for help. |

Set `RECEIVE_READY_CONFIG_FILE` and run `node examples/receive-ready/web.mjs` (port `PORT`, default 19040, loopback only; put it behind the usual HTTPS ingress). Set the Twillby integration's return address to `publicOrigin`.

The `events` table of the web database records each start, help request and verification result with its time, for the testing protocol in `docs/operations/HUMAN_TESTING_WO017.md`. It holds no invoices or case credentials.

Tests: `node --test examples/receive-ready/web.test.mjs`. They use a stand-in verifier and no real payment.
