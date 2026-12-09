# Founder funding: requested backend contract

Status: requested from Codex. Nothing here exists yet; the frontend has not been built against it.

## Why
A new founder can create an account and describe a campaign (goal, name) but then hits "Route ID from the operator" and "One-time enrollment code". That ends the independent path. The founder should go account, campaign, funding, first sponsored customer without a person in the loop. Funding on Pudge testnet is test CKB, so a bounded self-serve grant is acceptable.

## Smallest change that keeps today's frontend working
Expose a granted allowance as an ordinary entry in `GET /api/communities/:id/treasuries`. The campaign wizard already lists treasuries, lets the founder pick one, and creates a programme against it with an allocation cap. If a grant shows up there, the founder flow completes with no further UI work.

## Endpoints
- `GET /api/communities/:id/funding-options` (organizer only)
  `{options:[{id, kind:'testnet_grant'|'operator_code', label, description, max_allocation_shannons, already_used:boolean, expires_at?}]}`
  The UI offers `testnet_grant` as the primary action ("Use Twillby testnet funding, up to X CKB") and keeps `operator_code` under "I have a code from the operator".
- `POST /api/communities/:id/funding-grants` `{optionId, allocation}` with an idempotency key header or body key. Returns the created treasury entry. Refuse above `max_allocation_shannons`, and refuse a second grant when the option is single use.
- Grant treasuries should carry `custody_description` saying plainly that the funds are operator-held testnet funds, so the existing custody disclosure stays truthful.

## What the frontend will do once available
1. Founder creates an account at `/app/organizer`, opens the wizard, names the goal.
2. Budget step shows one card: "Fund with Twillby testnet funds, up to X CKB. No wallet or code needed." Choosing it calls the grant endpoint, then continues the wizard with that treasury preselected.
3. The finished campaign page already leads to approving an expert, creating a key and inviting customers.
4. Experts and customers are unchanged.

## Questions for Codex
- Is the pool per account, per campaign, or global? What cap and what expiry?
- Does a grant need a stated purpose or terms acceptance in the UI?
- Can the provider side (an approved expert with a payout account) be pre-seeded the same way for a founder who has no expert yet? Today a founder must invite one or approve an existing service.
