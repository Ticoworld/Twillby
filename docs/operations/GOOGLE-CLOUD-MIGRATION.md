# Google Cloud migration rehearsal

The authoritative deployment remains on the retained Windows host. Project `prism-qa-489113` is linked to the authorized billing account. The project-scoped Twillby budget alerts at 25%, 50%, 75%, and 100% of $5 gross spend. It excludes credits so that the alerts reveal underlying usage. Budget alerts do not cap charges. The account also pays for three other projects, so a reported credit balance cannot be assigned to Twillby by that alert.

## Rehearsal evidence

- One Ubuntu 24.04 x86-64 E2 medium in Iowa had 3,908 MiB of guest memory and a 30 GB standard persistent boot disk. SSH was restricted to Identity-Aware Proxy and the SSH host key was verified against GCE serial output. Instance OS Login rejected the key during setup. An expiring instance-specific SSH key worked. Project keys remained blocked and the VM had no service account.
- Four current PostgreSQL 16 dumps restored into an isolated cluster without ownership or grants. The app ledger held 42 commerce agreements and 33 dispatch claims. The guest reported 3,324 MiB available after restore, with 25 GB free. These measurements cover the restored database.
- After adding `Restart=on-failure` to `postgresql@16-main`, a forced stop caused one automatic restart. The database was active again and the two ledger counts matched. The rehearsed copies carried no signing processes or dispatch authority.
- The VM used a six-hour delete deadline with boot disk auto-deletion. A rehearsal copy cannot become the authoritative ledger after deployment.

## Cutover requirements

1. Fund the proposed operating window, including IPv4, disk, transfer and backup storage. Record budget alerts and a funded end date before attaching the live workload.
2. Stage the current application on Linux with its supported Node version, the pinned Fiber release, Postgres 16, and the existing Cloudflare connector. Port Windows-specific paths and service environment files and verify access and expiry for each scoped credential. Restore PostgreSQL roles and grants separately from schema and data. Keep restored rehearsal queues offline.
3. Pause the local supervisor. Fence public mutations and disable workers. Acquire consistent final database and offline native-store backups. Compare database claims and the original payment hashes, signer identities, channel IDs, balances and pending TLCs at the destination. Preserve the protected original snapshots. No signer may run on two hosts.
4. Bring up private services and verify connectivity, including LiveKit and the status-only path for `49ca`. Move ingress only after the old connector is stopped. Verify public health and funded flows. Turn on bounded backups and verify restore of the database and stopped signer stores.
5. If a cutover accepts writes, fence the cloud host and transfer its latest ledger and stopped signer state before local recovery. Starting the pre-cutover copy would omit any intervening claims or changes to channels.
