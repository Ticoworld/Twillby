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
| `browserNodeDir` | Optional. A built browser Fiber node served at `/node/`, entry `receive-ready-node.js`. Turns on cross-origin isolation headers. |
| `browserNodeConnect` | Optional. CSP `connect-src` for that node's peer, default `wss:`. |

## Inviting a customer

Send `<publicOrigin>/#invite=<single-use token>` (hashes and expiry times in `invitationFile`). The fragment is never part of a request line; the page removes it from the address bar, posts the code once and remembers the browser. Typing the code still works. The link carries the same secret as the code, so share it the same way, and give every invited person the same limits (`maxCases`, `maxPerVisitor`).

## The guided journey

With `browserNodeDir` set, the customer sets up the node, adds faucet funds, opens the channel and presses **Run the check** once. The page reads the node key itself and creates the check only when the channel is ready, so invoice expiry does not run during faucet and channel waits. A returning browser resumes its node. **Stuck? Get free expert help** is offered from the first step when the verifier has `prepare`: the case is opened without an invoice and the later check reuses it. It needs an invitation and counts against `maxCases`.

People running their own node use **Use my own Fiber node instead**.

Set `RECEIVE_READY_CONFIG_FILE` and run `node examples/receive-ready/web.mjs` (port `PORT`, default 19040, loopback only; put it behind the usual HTTPS ingress). Set the Twillby integration's return address to `publicOrigin`.

Node files are sent brotli-compressed with an ETag, so a returning browser downloads them only when they change.

A browser node stops when its page unloads. A node module that sets `data-keep-node="yes"` on `<html>` gets in-place updates instead: forms and status checks no longer navigate, the case opens in a new tab, and `receive-ready:updated` fires after each update. The module must then look up page elements when they are used, not once at load. The pilot module keeps unencrypted testnet keys in the browser's local storage; clearing it loses the channel.

The page uses `verifier.observe`, `verifier.acceptsDetails` and `handoff(requestKey, {details})` when the verifier has them. With `observe`, the receiving invoice is requested only after the verifier reports the first invoice paid.

The `events` table of the web database records each start, help request and verification result with its time, for the testing protocol in `docs/evidence/EVIDENCE.mdHUMAN_TESTING_WO017.md`. It holds no invoices or case credentials.

Tests: `node --test examples/receive-ready/web.test.mjs` uses a stand-in verifier. `node apps/twillby/test/receive-ready-guided.mjs` (from the repository root, after `npm ci` in `apps/twillby`) drives the guided journey in Chrome with the real web and verifier code and a simulated Fiber network. Neither makes a real payment.

