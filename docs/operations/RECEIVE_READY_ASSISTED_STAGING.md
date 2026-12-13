# Assisted Receive-ready staging

This pilot uses the existing isolated founder host for expert and sponsor access. It reuses that host's admitted Pudge SUSD payment route, Expert Desk provider and ledger, with a dedicated Receive-ready programme. The Receive-ready site keeps its own persistent verifier, self-serve ledger and browser state. When a customer requests help, the stage records the assisted route for that case so milestone callbacks continue to reach the same founder ledger after restart.

- [Customer entry](https://twillby-receive-staging.getmatterkeep.com/)
- [Sponsor Outcomes](https://twillby-founder.getmatterkeep.com/app/organizer?tab=outcomes)
- [Expert Desk](https://twillby-founder.getmatterkeep.com/app/provider)

Use the pilot entry code and the existing founder business and expert credentials from the private access pack. The programme name is **Receive-ready assisted pilot**. Its allocation is 0.06 SUSD, capped at 0.02 SUSD per case. The live session offers one 60-second unit for 0.01 SUSD. The separate verification review offers 0.01 SUSD for delivered work and a verified outcome within its five-minute review window.

## Physical-device run

1. On the customer's physical phone, open the customer entry in a dedicated browser profile with microphone permission and Pudge testnet funds available. Start the node, wait for WSS and open the direct channel. Keep the Receive-ready tab open while switching to the hosted case. Record browser/OS, whether WSS connects, and the first and second bundle load times.
2. Select **Get expert help**, opt in to share the diagnostic summary, and open the sponsored case. On a separate device or profile, sign in to Expert Desk as the expert. Start **Live Fiber setup help**, allow microphone access on both sides, complete the full metered minute and confirm that the case displays the settled session unit.
3. Start **Receive-ready verification review** once the channel and invoices are ready for the five-minute window. The expert records readiness findings and the customer verification steps and accepts the displayed fee terms before publishing.
4. Return to the original Receive-ready tab. Pay the challenge, create the receiving invoice and verify both payments. Reopen the customer receipt to confirm the outcome and conditional review settlement. On the sponsor device, select the assisted pilot in Outcomes and reconcile actual spent, reserved and verified outcomes against the receipt. Record the native payment hashes and any delay, without copying private credentials into the evidence.

## Deployment smoke

The deployed frontend includes Claude's compressed browser assets, ETag revalidation, loading state, guided steps and updated Outcomes wording. HTTPS returned Brotli encoding for the Fiber bundle and HTTP 304 on ETag revalidation. Founder served the built Outcomes asset. Both staff accounts signed in and opened their role URLs. The customer handoff returned the hosted sponsored case, the scoped case API returned both published offers, and the consented diagnostic reached the linked blocker. Provider profile reported native Pudge session and review support with LiveKit ready. The smoke case authorized no paid service. The ledger recorded zero spend and zero reservations at the checkpoint.

Previous durable staging checks and payment recovery are recorded in [WO-022 staging](TW-WO-022-STAGING.md). The first complete paid assisted journey is the human qualification run.
