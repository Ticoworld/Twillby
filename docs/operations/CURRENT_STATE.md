# Twillby current state

## Public deployment

| Component | Public SHA | Schema |
| --- | --- | --- |
| Twillby | 8bf30cd | 048 |
| Relay | 551cb47 | Uses the public scoped trial integration |

The public asset registry and Relay home both returned HTTP 200 on December 11. Public CKB and direct SUSD commerce use distinct signer routes. The retained CKB recovery baseline is cecc0d2. The canonical ledger and signer archives are the basis for recovery. Earlier qualification and public Pudge evidence are in [release history](RELEASE_HISTORY_THROUGH_WO010B.md).

## WO-010C release candidate

The candidate integrates Claude's 054f7f7 into the f516334 checkpoint and requires migration 050. Outcomes aggregates the complete sponsored agreement history on the server and groups spend by offer and settlement asset. PostgreSQL qualification covered 130 agreements each in CKB and a test-token programme.

Migration 050 records first LiveKit entry on the existing agreement. The customer can reload before the first charge and receive the Rejoin action for the same agreement. Only explicit consent can renew a lapsed lease within the 90-second reconnect window. Scoped HTTP and PostgreSQL checks covered first entry, heartbeat rejection after consent lapses, fresh consent, and reconnect expiry.

- Build and TypeScript checks passed. The application unit suite passed 86 tests, and the Relay unit suite passed one.
- All 76 browser fixture flows passed against fixed source. The accessibility scan reported zero findings and zero incomplete scans.
- The integration-database run passed 37 tests and skipped 14 requiring other named harnesses or credentials. The dedicated legacy provider integration also passed on its own migrated database. The simulated reward payout fixture now supplies the required receiver-side invoice confirmation.
- In an isolated restore of the public backup, the migration runner applied 049 and 050 with prior checksum verification. The production application role executed the resource-only enrollment statement after 049. The restored application and candidate Relay issued and exchanged a registration-free handoff using real sponsor endpoints and isolated trial state. Rolling both processes back to Twillby 8bf30cd and Relay 551cb47 on schema 050 reopened the same case. Financial transports were disabled for this rehearsal.

## Outstanding release gates

Fresh browser-driven business funding and provider admission, paired LiveKit reconnect through actual Pudge settlement, and post-deployment settlement and accounting verification remain open. The existing public releases are still serving traffic. WO-010A proved direct Pudge resource and review settlement with the funded pair through application domain functions, and earlier browser checks covered permission denial before a charge. Full paired browser continuity on the merged candidate still needs qualification.

The original natural expiry payment ending b9fb2b was queried by hash on December 11. The payer reported Inflight and both ends of the original channel reported committed TLCs. The direct qualification pair still carries that hold. The separate fee-bearing SUSD route ending 1c43ea remains native qualification evidence. The candidate continues to use direct commercial settlement.
