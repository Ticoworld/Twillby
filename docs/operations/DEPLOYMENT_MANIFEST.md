# WO-028 deployment manifest

Verified 16 December 2026 through IAP with strict host-key checking. Each surface retains its own runtime and private configuration. SHA-256 values identify the files observed on the host.

| Surface | Running identity and verification |
| --- | --- |
| Twillby and founder static frontend | Session-total build `f1f7c6e`. Public entry bundle SHA-256 `c871e28e44e6b132d8936b8945478a95fec17a7ca9df537ad497dde57a7dc5d2` on both origins. |
| Main Twillby API and ingress | API `1e14ed2` with PostgreSQL migration 050. Ingress `cecc0d2`. |
| Founder API | Build directory `823daeb` and isolated PostgreSQL migration 051. The existing wrapper routes sponsor calls over loopback. |
| Public and founder Relay | Both run the Relay archive from `bbbf027adb3d57a437cab1d1ad628762da5cd4e3`. Server SHA-256 `814c157f07f1923db18e0b3a62abb0c4e7006f4e49959a1ec95b6c16411951a1`. Both passed public health and authorization checks. Rebuild the payload with `git archive bbbf027 examples/sponsor-relay`. The former entrypoints are retained beside the live links with suffix `.wo028-before`. |
| Receive-ready staging | Version-controlled `examples/receive-ready/web.mjs` and `apps/twillby/test/receive-ready-https-stage.mjs` match the host after line-ending normalization. The deployed browser module is captured in source. PostgreSQL migration 051. Stage health returned 200. |
| Planner | Retained build `b6aa334`. Planner entrypoint SHA-256 `11e94a91e86119d0fb6583cb9a8de33dc11c0a0b3560dda5f7ddbb3e5fa1a931`. |
| Wallet | All 18 compiled modules in the local import graph matched the retained `b6aa334` artifact, among other equivalent retained artifacts. The entrypoint compiles byte-for-byte from source last updated at `8d3d14420ca910cd5deaaf730a475554bdb87f30`. Entrypoint SHA-256 `033ea4907b1ba8ecf1fb1835de07792bf40a34eb750731d1925740fa4d2a61fb`. The live lockfile SHA-256 is `53579231d09bb2a4b3b38865f7b22a73a0cb966a2352fb21d17bbdb562547c76`. |
| Qualification Relay | Separate retained process and campaign for internal testing. Its user service still runs the host wrapper `claude-relay.mjs`, SHA-256 `2eebe92632e245e3c3d7540cf54ad4e1fcbb2563af534b933bd7065e774d0a43`. |

Exact build provenance for the complete set of older host wrappers and services remains open. The judge release uses the observed, qualified runtime combination. Its versioned Relay payload can be rebuilt and rolled back independently.

## Judge and testnet boundaries

The live conditional review completed with a private, bounded invitation and a separate expert login. The guide campaign remained usable. Both scoped downloads passed in Chrome, including anonymous denial and receipt selection by the signed Relay session. [Judge instructions](../JUDGE_PATH.md) · [Conditional review evidence](../evidence/TW-WO-028-relay-conditional-review.json)

To run assisted Receive-ready from a clean physical device, schedule the expert and provide a separate staging admission link and a funded disposable Pudge wallet with sufficient channel capacity. Test metered paired attendance, verify sponsor accounting, and interrupt only the disposable browser during a pending native send. The hosted self-serve evidence and simulated pending reconnect already exist. The historical `19ca` and `b9fb2b` payment liabilities and stores remain preserved.

## Remote branch retirement

All branches below are ancestors of the consolidated source. Candidates for deletion after checking open reviews and confirming owners no longer use their worktrees are:

- `codex/asset-api-followthrough`, `codex/asset-commerce-modes`, `codex/independent-admission`, `codex/recurring-incentives`, `codex/reward-payer`
- `codex/wo-014a`, `codex/wo-018`, `codex/wo-020`, `feat/consumer-ui-craft`

Keep the candidate branch, checked-out branches and the CKB fallback, founder verifier, WO-022 recovery, WO-023 and session-total references until the relevant runtime or recovery owner releases them. The clean WO-016, WO-018 and WO-020 worktrees were retired without force. No remote branches were deleted.
