# 005B operator prerequisites

**Progress update:** The owner completed both native provisioning steps. Do not run
them again. All three addresses have since received committed faucet claims, and two
public Pudge channels are ready. The missing official contract entries were corrected
only on these fresh nodes without replacing keys or retained infrastructure. Use the
005B evidence for current state; the original instructions below remain historical.

7 December 2026. These are preparation instructions, not successful runtime evidence.
Automatic approval review rejected the combined private Pudge relay startup and fresh
native-node provisioning action with only `blocked by policy`. Engineering did not
execute that action through another tool. An operator must perform the following
steps before public-Pudge funding/channel qualification can continue.

## Fresh Pudge runtime

Use a PowerShell window in the repository. Confirm the WSL adapter still owns
`172.23.32.1` and port 18116 is free. If another listener exists, inspect it; do not
terminate or replace it. This relay is private chain infrastructure, never a tunnel
target. Keep the window open:

```powershell
$env:TWILLBY_RELAY_HOST = '172.23.32.1'
$env:TWILLBY_RELAY_PORT = '18116'
node scripts/pudge-rpc-relay.mjs
```

In a second PowerShell window in the repository:

```powershell
wsl.exe -d Ubuntu -- env TWILLBY_PUDGE_CHAIN_RELAY=http://172.23.32.1:18116/ python3 /mnt/c/Users/timot/Desktop/2026/CKB/Twillby/scripts/prepare-public-pudge-nodes.py --create-fresh-public-pudge-nodes
```

The script verifies actual public genesis and the retained official RC2 binary hash
before generating fresh encrypted keys. It refuses any existing qualification root
and occupied ports. It creates only
`/home/timot/twillby-work/tw-wo005b-pudge`, with private RPC ports 18514–18516 and
P2P ports 18544–18546. Existing signers/databases/channels are untouched. A partial
failure must be inspected, never resolved by deleting the root and rerunning.

The resulting `prepare-r1.json` reports process startup only. It does **not** prove
readiness, funding, channel compatibility, payment success or watchtower safety.
Return control for read-only node/genesis checks and restricted capability setup.
Do not paste unlock files, native keys or broad Biscuit credentials into chat.

After actual node readiness, obtain fresh testnet addresses from those exact nodes
and use the official [CKB faucet](https://faucet.nervos.org/). No claim has been made
for these uncreated nodes. Channel funding remains a separate recorded testnet action.
Historical failed hashes and retained held preimages must never be reused/released.

## Public application and media

The owner confirmed no LiveKit Cloud or persistent ingress account is available.
Create a LiveKit Cloud Build project when available. Supply its WSS URL, API key and
secret through protected local configuration, not chat or source. No paid plan is
authorized. Actual public media, signed webhooks and ICE connectivity remain untested.

Cloudflared 2026.12.0 is downloaded and SHA256 verified under `.runtime/tools`.
A Quick Tunnel needs no persistent ingress account, but has not been started.
Prepare a separate Pudge application/database and exact HTTPS origin first; do not
relabel or overwrite accepted devnet financial databases. Do not migrate an active
owner grant to another origin/network. Keep its existing reconciliation runtime.

The restricted ingress entry point is `apps/twillby/build/public-ingress-server.js`.
It requires `TWILLBY_INGRESS_NETWORK=explicit-pudge-only`,
`TWILLBY_PUBLIC_ACCESS=explicit-testnet-only`, an exact HTTPS `TWILLBY_ORIGIN`, an
explicit private `TWILLBY_INGRESS_PORT`, and `TWILLBY_INGRESS_APPLICATION` pointing
to a fixed loopback application. It refuses startup unless the upstream reports
verified live treasury admission/capacity and both durable reconciliation queues.
Optional `TWILLBY_INGRESS_WEBHOOKS_FILE` maps provider names to exact private
`http://127.0.0.1:<port>/webhooks/livekit` endpoints. The provider must verify the
original LiveKit signature; presence of an Authorization header is not verification.

Only this restricted ingress may become a tunnel target. Never tunnel PostgreSQL,
native administrative RPC, the chain relay, treasury gateways, owner approval or
signer administration. Quick Tunnel origin discovery requires restarting the separate
public application with the newly assigned exact HTTPS origin before enabling ingress.

Remote personal approval is intentionally unavailable: a remote browser's localhost
does not identify the operator's authority. Publishing the native owner's root UI
through this tunnel is forbidden. Local independently served approval remains the
fallback for local Pudge personal journeys; remote personal commerce needs a separately
controlled reachable approval boundary and is not qualified by this checkpoint.

Persistent ingress can use the selected ngrok free domain or a named Cloudflare
Tunnel once the owner creates an account. Do not purchase a domain/subscription.
These prerequisites do not establish any public Fiber payment, HTTPS session,
webhook, media or external consumer-workflow PASS.
