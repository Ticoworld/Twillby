# Receive-ready: testing with independent developers

Status on 2026-12-13: **the unassisted journey has a temporary preview; the assisted session is not ready**. No person has been tested. The only funded browser round trip so far was automated desktop Chromium (`docs/evidence/TW-WO-020-browser-self-serve.json`). The preview URL changes when its tunnel restarts; the current one is in `TW-WO-020-QUALIFICATION.md`.

## Your phone, step by step (unassisted part)
Needs the preview restarted on the current build, the pilot access code (shared privately), and a browser profile you will not clear.

1. Open the preview. Note how long the **Browser Fiber node** panel takes to appear.
2. Press **Start and connect**. Expect "Connected to the verifier."
3. Copy the address, open the faucet link, request Pudge test CKB, then press **Check funds** until more than 500 CKB shows.
4. Press **Open channel** and wait for "Channel ready". Keep the tab in front; note the minutes.
5. Enter the access code and press **Start**.
6. Press **Pay with browser node**, then **Check payment status** until the verifier has received it.
7. Press **Create invoice with browser node**, then **Verify both payments**.
8. Open **Payment evidence**, press **Copy evidence** and send it back with your device, browser and anything that confused you.

Also try once: lock the phone for a minute in the middle of step 4 and record what the panel shows afterwards.

## Ready when
- [ ] Staging URL over HTTPS, separate from production and Relay, with its build commit written down.
- [ ] Customer pages served there, and the integration's return address set to them.
- [ ] Verifier node funded, with a ready channel able to pay the receiving amount for every planned session.
- [ ] A participant has got a node, testnet funds and a ready channel on that staging setup. Write down exactly what they are given.
- [ ] A sponsor programme with budget, a metered assistance offer and a conditional review offer; an expert signed in who can be reached.
- [ ] The review's payment window is longer than a real session plus verification, as confirmed in the qualification.
- [ ] One automated run on staging with real Pudge payments has passed.

## Founder-assisted physical-device run
One person as customer on a physical phone, one as expert on another device, and the founder watching the sponsor view. Label every result **operator-assisted**. It qualifies the system, not usability or demand.

| Step | Do | Keep as evidence |
|---|---|---|
| 1 | Note the sponsor's budget, spent and reserved in Outcomes | Figures, time |
| 2 | Customer opens the staging customer page on the phone and starts a check with their node | Node public key, time |
| 3 | Customer asks for help, choosing whether to share the summary | Case ID; what the expert actually sees |
| 4 | Both join the live session, grant the microphone, hear each other, reconnect once, stop | Connected time, settled blocks, each payment hash |
| 5 | Expert delivers the review; confirm it shows as not yet paid | Review status, reserved amount, window end |
| 6 | Customer pays the verifier; page shows it as received | Payment hash, both sides' status |
| 7 | Customer creates the invoice and verifies | Verification record from **Copy evidence** |
| 8 | Confirm the expert's review payment settled | Payer `Success`, expert invoice `Paid` |
| 9 | Compare sponsor spent and reserved with step 1 | Difference equals session blocks plus review plus fees |
| 10 | Open Relay and complete its normal replay | Pass or fail, time |

Stop and record a defect at the first figure that disagrees. Do not repeat a payment to make a step pass.

## Three independent developers
Arrange a separate 90-minute slot for each. Send this before the slot:

> We are testing a Fiber testnet setup task. Please bring a computer or phone you can use a browser on. Testnet funds have no monetary value. Do not send us private keys or passwords, and never paste them into our pages or a call. We record timings, errors and your comments under a code, not your name. You can stop at any time. We are testing the product, not you.

The founder does not count as one of the three, and nor does anyone who built or has watched the journey. If someone on the team sets up a node or channel for a participant, mark that run **operator-assisted** and record what was done.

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

## Exporting what the product recorded
The customer service's `events` table has each start, help request and check result with its time. With Node 22.13 or newer, on the staging host:

```sh
node -e "const {DatabaseSync}=require('node:sqlite');console.log(JSON.stringify(new DatabaseSync(process.argv[1],{readOnly:true}).prepare('SELECT * FROM events ORDER BY at').all(),null,1))" <webDatabase>
```

It does not record what happened inside the participant's node or before they opened the page. The observer records those.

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
