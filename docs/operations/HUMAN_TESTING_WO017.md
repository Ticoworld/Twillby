# Receive-ready: testing with independent developers

Status on 2026-12-13: **not ready to run**. The Receive-ready customer experience depends on the TW-WO-016 contract and qualification. No participant has been tested and no results exist yet.

## What this can and cannot show
A few sessions show whether real people can finish, where they stop and what they say. They do not show market demand or a statistically meaningful difference between assisted and unassisted work. The Twillby team runs the pilot sponsor programme; no other organization is a customer or partner.

## Before each session
- Participant is a developer who did not build Twillby and has not watched the journey.
- Testnet only. Tell them it has no monetary value, and that they must never paste keys or unlock phrases anywhere we can see.
- Get consent to record timings, their words and their public payment hashes. Ask separately before any screen recording.
- Give the objective only: "Get a Fiber node able to send and receive a payment." Do not coach.
- Assign a participant code (P1, P2). Keep names and contacts outside this repository.

## Order
1. **Unassisted first.** The participant uses whatever Fiber documentation and tools already exist. Do not offer Twillby help yet. Allow 45 minutes.
2. **Assisted only if they are stuck** (no progress for 15 minutes) or ask. They request help through Receive-ready.
3. If they succeed alone, record that and stop. Do not create a problem so they need help.

A participant who has already tried unassisted is not a fresh unassisted participant again.

## Record per session
| Field | Notes |
|---|---|
| Participant code, date, build commit | |
| Device, OS, browser | Say whether it was a physical phone or desktop |
| Starting conditions | Existing node? funds? channel? prior Fiber experience |
| Actions attempted, in order | With clock times |
| Actual blockers | Their words, then ours, kept separate |
| Unassisted duration and result | |
| Assistance requested | Time, service type, case ID |
| Assisted duration and result | |
| Diagnostic evidence | Error codes and node states shown to them |
| Verified outcome | From the product verifier only, with timestamp |
| Payment receipts | Payment hashes and both sides' status; sponsor spend and fee from Outcomes |
| Feedback | Verbatim. What confused them, what they would not do again |
| Defects | Link each to a fix or mark it open |

Do not record an outcome as verified from a screenshot or the participant's say-so.

## Expert side, same session
- Time from request to expert opening the case.
- Whether the case gave enough context without asking the participant to repeat themselves.
- Whether the expert understood when they would be paid.
- For a live session: join on both sides, two-way audio heard by both, reconnect once, stop. Check the settled blocks against the time both were connected.

## Device matrix (physical devices, not browser emulation)
| Check | Desktop | Phone |
|---|---|---|
| Open help from the product link | | |
| Submit diagnostics and request help | | |
| LiveKit two-way audio and microphone permission | | |
| Return to the original task | | |
| Create invoice and receive payment | | |
| Receipt shows the same figures as Outcomes | | |
| No clipped text, no sideways scrolling | | |

Leave a cell empty until someone has actually done it.

## After the sessions
Report counts as counts ("2 of 3 finished unaided"), list every abandonment, and keep quotes with participant codes only.
