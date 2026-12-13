# WO-022 durable Receive-ready staging

The named Cloudflare Tunnel serves [Receive-ready staging](https://twillby-receive-staging.getmatterkeep.com/) from the existing Twillby VM. Chromium validated public HTTPS, cross-origin isolation, official Fiber WASM and a direct WSS handshake with the dedicated Pudge verifier. The loopback origin runs the existing isolated qualification adapter. The adapter uses PostgreSQL and real Twillby milestone recording. The founder application and Relay have separate deployments.

## Runtime and recovery

- Four dedicated systemd units supervise PostgreSQL, Fiber, the Receive-ready origin and its tunnel. The unit names share the prefix `twillby-receive-stage-`. All four use restart-on-failure and start at boot. Fiber runs the pinned RC2 binary with its dedicated signer and state on ext4.
- PostgreSQL uses a Unix socket in the private staging directory. This avoids the transient TCP bind conflict observed during installation. The origin readiness probe queries the database and calls the private verifier. The Fiber JSON-RPC, peer listener and web origin bind to loopback. The tunnel routes HTTPS and WSS through the web origin. Pilot admission requires the private access code and uses the existing bounded case counters.
- The application persists the integration identity and handoff signing key privately alongside verifier and browser records. Mode 0600 was verified on the signing configuration and connector credential. A controlled SIGKILL of the web unit incremented the automatic restart counter and readiness recovered. Linux SIGTERM exited with status zero and the listener recovered on start.
- A custom-format PostgreSQL backup restored into a detached database and retained the sponsor integration record. A separate Linux SIGTERM probe started the real PostgreSQL-backed commerce worker against that restore and confirmed zero exit status from its shutdown. The probe had no active financial agreements or outbound dispatch.

## Assisted qualification and payment evidence

The existing LiveKit Cloud project accepted two isolated Chromium participants, each with an active audio track. The track inputs were synthetic. This qualifies transport for the probe room. A metered Receive-ready service, linked conditional hold, expert settlement and sponsor reconciliation have yet to be demonstrated together in the named environment. The named origin currently serves the self-serve qualification adapter. It has no hosted Expert Desk for this campaign.

The accepted browser payment and the unsuccessful but deduplicated restart case remain the latest native payment evidence. A successful terminal payment across application restart is still required. [WO-020 browser payments](../evidence/TW-WO-020-browser-self-serve.json) · [WO-020 native recovery](../evidence/TW-WO-020-native-restart.json)

Claude's customer flow remains the deployed browser implementation. The named HTTPS endpoint is available for physical-device WSS checks. Use the private access code for case creation. Wait for an isolated, funded assisted programme and native route before booking a paid expert session.
