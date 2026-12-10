# Twillby on Google Cloud

The public tunnel now terminates on `twillby-runtime` in `prism-qa-489113`, zone `us-central1-a`. Twillby, Relay, Workshop Planner, the wallet origin, the provider and treasury gateways, PostgreSQL and all six Pudge signer stores run under supervision. LiveKit continues to use the existing cloud project. The Windows recovery task and local financial workers are disabled.

## Release and recovery evidence

- Public application assets are from `c4a82a7`. The backend treasury enrollment authorization was built and deployed independently of the frontend assets. The prior backend files and frozen Windows release remain available for release rollback.
- The cloud stack passed external health workflows [after cutover](https://github.com/Ticoworld/Twillby/actions/runs/48288700728) and [after a full VM stop and start](https://github.com/Ticoworld/Twillby/actions/runs/48290279773). Public checkout settled on the migrated signer. A separate admitted signer later settled through the same provider. See [Founder funding](../design/FUNDING_CONTRACT.md).
- PostgreSQL retained all existing roles and its original database identity on `127.0.0.1:55433`. The post-settlement ledger contained 45 agreements and 36 physical dispatch claims. The retained databases and original signer stores were copied together while stopped.
- Daily ledger archives are compressed, validated with `gzip -t` and retained for seven days on the VM. Protected off-host copies include the original stopped native stores, the new dedicated signer snapshot and a post-settlement logical dump. The post-settlement archive restored into an isolated PostgreSQL 16 cluster with a private Unix socket, no TCP listener and no payment processes. It reproduced all 45 agreements and 36 dispatch claims.
- A ten-minute timer renews the original scoped Biscuit policies using the migrated issuer and restarts consumers when refreshed credentials require it.
- To move financial authority, first fence public writes, the connector and all signing and dispatch workers. Transfer the current cloud ledger and stopped signer stores to the recovery host. Verify ledger admission, pending claims and payment hashes before resuming. Keep the pre-cutover copies for history. Resume unresolved payments using their original hashes and status queries.

## Operating window and access

The host uses an E2 medium with 4 GB RAM and 30 GB of persistent storage. The six-signer stack reported 2,765 MiB available after qualification. The VM retains its disk when stopped. SSH uses Identity-Aware Proxy with a verified host key and an expiring instance-specific key. The VM has no service account.

The Twillby project alerts at 25%, 50%, 75% and 100% of a $5 gross spend budget. The billing account shares credits with other projects. Use the Billing console to verify remaining credits. The VM has no Compute Engine runtime deadline. Park it between public integration tests before December 15, 2026. Begin continuous public operation on December 15 and keep it online through judging.

Before parking the VM, stop the public tunnel. Check for unfinished agreements, commerce units, orders, reward attempts and dispatch claims. Keep the workers up if a live commitment needs reconciliation. Take a fresh ledger backup before stopping the instance. Run public health checks after bringing the VM back up. Pause scheduled public probes during intentional downtime and re-enable them when continuous operation starts.

Install the retained systemd units and deployment scripts under `scripts/`. Keep private service definitions and credentials under `~/twillby-private` and signer stores under `~/twillby-native`. The ledger backup service uses the protected `ledger-backup.pgpass`. Enable the Linux workers only after fencing the source and creating the host's activation marker at `/etc/twillby/live-enabled`.

## December 10 recovery qualification

The retained app, Relay and Planner responded with HTTP 200 after the VM boot. The served app entry was `index-COaF858O.js` with SHA-256 `30e3d6820af90261af3063b19828310884922484a97b19c656589c9a44375613`. The protected bundle under `twillby-backups/qualification-20261210.v5ZxL7Fb` contains the served app and backend, app and integration configuration, the current PostgreSQL archive, and a fresh snapshot of the stopped native stores. Off-host copies of all three archives match their recorded SHA-256 digests.

The PostgreSQL archive restored with a private Unix socket and no TCP listener. The canonical database restored all 41 applied migrations, 45 agreements and 36 dispatch claims. Before the tunnel closed for parking, the live ledger showed no open commerce agreements or nonterminal dispatch claims. The backup service raced PostgreSQL readiness at boot. The deployed backup script now waits for PostgreSQL and the backup unit depends on that service. The backup service returned success after the change.

Existing independent-sponsor payments ending `00526e4d` and `c63753a5` each still returned sender Success and provider Paid. This was a read-only check of historical settlements. The historical `49ca` reference was absent from the cloud payment tables searched. The source ledger or full original payment hash and signer identity remain necessary to query that transfer directly. Its status remains unresolved.

Rollback uses the preserved binaries and runtime configuration against the current ledger and original signers. A database or native archive restore belongs in disaster recovery and requires reconciliation of writes after the snapshot before payment services resume.
