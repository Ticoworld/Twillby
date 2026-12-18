# Scripts

Helpers for running Twillby against real services. None of them is needed for the sample-data app: use the npm commands in the [README](../README.md#run-locally) for that. Scripts that touch the testnet read credentials from protected files or stdin and never print them.

**Local test environment**
- `Provision-TwillbyTestPostgres.ps1`: a disposable PostgreSQL 16 cluster on loopback for the payment sandbox.
- `Invoke-TwillbyTest.ps1`: runs the test suite against that cluster, and starts the Pudge services through `Twillby-PudgeActions.ps1`.
- `Invoke-TwillbyNamedTunnel.ps1`: opens a named tunnel to a local service.
- `Start-TwillbyPersistentWallet.ps1`: starts a browser wallet profile that survives restarts.
- `pudge-rpc-relay.mjs`, `fiber-browser-qualification-server.py`: local relays to the Pudge and Fiber RPCs for browser tests.

**Recovery tests**: each one deliberately interrupts a running part to prove a held payment survives.
- `Restart-TwillbyCommerceApp.ps1`: stops and restarts the app during a held payment.
- `Restart-TwillbyOwnerAuthority.ps1`: stops only the owner signing service during a held payment.

**Checks on the testnet**: each one only reads, and saves a receipt to `docs/evidence/receipts`.
- `verify-funded-channel-state.py`: a Fiber channel is funded as recorded.
- `verify-invalid-payment-authorization.py`: a payment with a bad authorization is refused.
- `verify-pudge-watchtower-rpc.ps1`: the watchtower RPC answers.
- `verify-tenant-isolation.py`: one account cannot reach another's data.
- `sign-browser-opening.py`: signs a channel opening from a browser-held key.

**Channel funding**
- `sponsor-funding-signer.rs`: signs a sponsor's channel-funding transaction. Built by `packages/fiber-funding-helper`.

**Backups before database changes**
- `backup-*.py`: a protected copy of the ledger before each migration. Credentials enter on stdin, never on the command line or in logs.
