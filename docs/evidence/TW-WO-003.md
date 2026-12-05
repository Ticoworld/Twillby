# TW-WO-003 checkpoint — 2026-12-05

Result: PARTIAL. This checkpoint does not establish a product journey or successful Fiber payment.

Direct Pudge `get_live_cell` confirmed output 0 of close transaction `0x5c4bd2c23b67e1d62ece2609adc68f1a3de0cf9f3270cfe83c8375f7fb137268` remains live at 39999999543 shannons. The Hosted LSP tenant query reports the original consumer channel `Closed`, `UNCOOPERATIVE_REMOTE|WAITING_ONCHAIN_SETTLEMENT`, with one pending TLC. Do not reuse the failed payment hash. The safe recovery transaction, required signatures, external fee funding and exact applicable timelocks have not been established; preserve all state and do not attempt a speculative sweep.

Provider B tenant query reports channel `0x76e19afa4255e390c9bba5aeae4c5277ae2f5e4f5eb485e9c679864d3959fbfa` ChannelReady with 100 CKB reported in each direction and zero pending TLCs. This does not prove an end-to-end route or payment. The sponsor node was not running at the preceding audit; no new payment was attempted.

A fresh `scripts/verify-pudge-watchtower-rpc.ps1` check at direct tip `0x1636191` confirmed direct header and median-time reads and relay median-time read, but relay `get_header_by_number` still returned HTTP 403. Watchtower recovery is unqualified. No service was restarted and no existing state was changed.

Product work: `apps/twillby` contains an initial isolated PostgreSQL schema, transaction-based reservation function and fail-closed treasury contract. No schema was applied. No application authentication, frontend, provider service, live adapter, settlement or delivery is implemented. The schema and reservation concurrency remain untested against PostgreSQL because neither a PostgreSQL server/client nor a running Docker engine was available. This checkpoint does not certify financial safety.
