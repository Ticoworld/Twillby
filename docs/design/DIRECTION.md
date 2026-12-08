# Twillby design direction — "Loom"

## Idea
A twill is a woven cloth. A community economy is also woven: organizers, members and providers
are separate threads that become useful only when they cross. Twillby's identity is that weave.

- **Three threads, three meanings, used everywhere**
  - Violet — the service / provider side (what you can do)
  - Marigold — *community-paid* (sponsored access; never your personal money)
  - Mint — *yours* (earnings you own after real settlement)
  Colour is functional. A user can tell, at a glance and without reading, whose money an
  amount is. Approved-but-unpaid rewards use a dashed marigold-to-mint outline: promised, not
  yet yours.
- **Mark**: a 3×3 over-under weave. It is also the loading indicator (threads draw in) and the
  success flourish (the weave closes).
- **Art**: every offer, community and empty state gets original SVG artwork built from woven
  strands with real over/under occlusion, generated deterministically from the record id, so
  nothing is stock and nothing repeats identically. No invented people, balances or activity.
- **Shape language**: big radii, one "ticket" shape (notched edge) reserved for rewards you can
  earn, a rounded "pass" shape for sponsored access, circular meters for live Sessions.
  Home is a bento of different-weight tiles rather than a column of identical cards.
- **Type**: Bricolage Grotesque (numerals + headings, modest sizes) and Figtree (text), both
  self-hosted variable fonts. No oversized editorial headlines.
- **Light + dark** follow the system, with a manual override.

## Motion (communicates state, never delays)
- Shared-element morph from a card's artwork to the detail page (View Transitions API, with
  graceful fallback). Page change is a short cross-fade + rise.
- Spring easing (CSS `linear()` springs) on press, sheets and the sliding nav / filter pills.
- Money changes count to the new value; a settled payment pulses its thread.
- Optimistic, honest pending: buttons enter a "weaving" state immediately; financial status shown
  is only ever what the backend reported. Nothing is marked paid client-side.
- `prefers-reduced-motion` removes transforms/transitions and keeps state changes.

## Journey changes
- Browse and join first. No task or wallet is required to discover value; sponsored access works
  with no personal account. "No personal account yet" is a normal, optional state.
- Checkout is a sheet over the detail page: choose who pays (community / you), see the exact cap
  including fees, confirm. Session limit uses a stepper with a live cost readout.
- A persistent live-session capsule (above the nav) shows running spend vs cap and a Stop button
  from anywhere in the app.
- Home is personalised from real records: continue what is in progress, what the community pays
  for, ways to earn, money at a glance.
- Discovery de-duplicates identical listings across programmes and moves test-like fixtures
  behind an explicit toggle.
- Organizer and provider workspaces have their own sub-navigation and correct active states,
  and empty states that say what is actually missing.
- Recovery states (checking payment, payment not completed, retry) are first-class screens, not
  inline strings.
