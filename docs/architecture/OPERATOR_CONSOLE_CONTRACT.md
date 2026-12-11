# Operator console — frontend/backend reconciliation

The authoritative contract is `docs/architecture/PLATFORM_ADMIN.md` (`/api/platform-admin/{overview,businesses,exceptions,health}`). The earlier frontend proposal is withdrawn. The console (`apps/twillby/src/ui/operator.tsx`) reads only those four endpoints.

| Screen | Source | Notes |
| --- | --- | --- |
| Overview | `/overview`, `/health`, `/exceptions` | Needs-attention list is derived only from reported fields: unstarted workers, dispatches open more than 15 minutes, trial capacity. |
| Businesses | `/businesses` (cursor `?after=`) | "Show more" follows `nextCursor`. |
| Payments | `/overview` settled totals, `/exceptions` | Read-only list of prepared/claimed dispatches. No repair or retry control exists. |
| Health | `/health` | Worker flags are "started in this process", not recent success; the screen says so. Trial capacity shows `unconfigured`/`unavailable`/`ended`/`open` honestly. |

Access: there is no access probe, so the Operator workspace appears after one successful `/overview` read, remembered per browser session (a 403 is remembered as "no"). Each such read is audited, as designed. Freshness: every screen shows the observation time and audit ID; a failed refresh keeps the last data and says it may be out of date.

Dropped from the proposal because the backend does not provide them: per-provider readiness table, per-programme benefit table, reconciliation "ambiguous" classification, build/migration info. Candidates for later, read-only and aggregate: provider readiness counts by state, incentive cycle totals, last successful settlement time, LiveKit health.
