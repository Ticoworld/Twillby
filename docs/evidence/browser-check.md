# Browser check check in the browser

The compiled Relay and Twillby customer interfaces ran in Chromium against a disposable PostgreSQL ledger with real Fiber invoices, payer dispatch and provider RPC. The customer reproduced a failing warehouse replay, opened sponsored help, submitted the configuration, returned with the delivered patch, and verified the repair. A second delivery demonstrated customer cancellation. The expert delivery and provider earnings checks used authenticated HTTP requests from a separate browser context with a local fixture identity. Sponsor programme setup used fixture code.

## Isolated CKB devnet

| Path | Agreement | Payment hash | Payer and provider | Spend and reserved |
| --- | --- | --- | --- | --- |
| Verified cutover | `f342c43a-c9ba-4128-ab56-f27aae42d858` | `0x2f35b6709a0a83c7cdd4141ddea36a866b49fa99028ac9e7b8d26601f25e1dd1` | Success and Paid | 100,000 shannons spent, zero reserved |
| Customer cancellation | `8d74c0b6-0f30-4e73-9387-b82c79cd4017` | `0x5b8a1daca37db9087e9702d4dc0866def4b63be343e986160332055149c12653` | Failed and Cancelled | Zero spent and reserved |

The two passing reports returned the same observation. The qualification adapter simulated loss of the native settlement acknowledgement after Fiber processed it. Before worker reconciliation the receipt showed the verified result and a pending payout, with the original payment still reserved. After reconciliation the customer recovered the terminal receipt in a new tab and after reload. The campaign showed one verified milestone, 100,000 shannons of settled expenditure, and zero reserved. The provider earnings endpoint showed one settled unit, 100,000 shannons principal and zero routing fee.

## Public Pudge network and private test fixture

The local candidate used a pinned direct SUSD channel assigned to private review qualification. The network route was separate from public trial and natural-expiry routes. Application servers, roles and ledger were local fixtures.

| Path | Agreement | Payment hash | Native terminal statuses |
| --- | --- | --- | --- |
| Verified cutover | `00ade42c-f69a-4874-b37d-7a28d771ee5a` | `0x4d3922b34716609730848c235f7f8f07db1c240fb759894a65693e4b812e3aa8` | Success and Paid |
| Customer cancellation | `0a8fa108-6b4f-4012-8a00-a5383ba70e25` | `0x339f9eaca25342cd9dcb7ad5a7a924b0105dcc1d6bd8e141e3506e27faf250f9` | Failed and Cancelled |

The success branch passed the failing and corrected browser replays, duplicate reporting, the simulated lost acknowledgement, receipt recovery, and Relay's settled-status check. The recovered receipt matched 1,000,000 base units principal and spend, zero routing fees and zero reservation. The combined run later timed out opening a separate cancellation request before its agreement was created, so its campaign-wide and provider-earnings assertions did not run. A prior diagnostic attempt also moved 1,000,000 base units on the isolated channel before failing at fixture teardown, which removed the diagnostic agreement rows. Both debits explain the observed payer balance of 973,000,000 and provider balance of 27,000,000, from 975,000,000 and 25,000,000 respectively.

The cancellation was rerun as a standalone case. It passed the receipt, campaign budget, provider earnings and native status assertions with zero expenditure, principal, fee and reserved funds. The nodes retained acknowledged removal entries with no unresolved TLCs for the cancelled hash. [Cancellation receipt](browser-check-browser-pudge-cancellation.json)

## Reproduction

Run from `apps/twillby` after building the candidate and migrating the disposable ledger. The harness expects repository-local test capacity and checks the pinned native channel and network. Set `TWILLBY_WO014A_BROWSER=1`, `TWILLBY_TEST_DATABASE=1`, `PGHOST=127.0.0.1`, `PGPORT=55449`, and the disposable PostgreSQL user. For devnet use `PGDATABASE=twillby_activation_test`. For Pudge use `TWILLBY_WO014A_BROWSER_NETWORK=pudge-testnet` and `PGDATABASE=twillby_asset_candidate_test`, with the pinned private review route forwarded to the configured local endpoints. The test uses `TWILLBY_WO014A_TEST_CERT` and `TWILLBY_WO014A_TEST_KEY` for loopback HTTPS. Point `NODE_EXTRA_CA_CERTS` at the local test certificate before launching Node. Set `TWILLBY_CHROMIUM_EXECUTABLE` when needed. Use `TWILLBY_WO014A_BROWSER_CANCELLATION_ONLY=1` for a cancellation-only run.

```sh
node --test test/wo014a-browser.integration.mjs
```
