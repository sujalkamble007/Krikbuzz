# Twelfthman match centre redesign

Proposal for review · Baseline `387122a` · 26 December 2026

## Before changing the UI

| Checkpoint                   | Evidence to collect                                                                                                                         | Current status                                                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Follow a live game        | Enter as a guest, find the batting side, runs, wickets, overs and chase, then follow consecutive balls                                      | Observed on [Krickbizz](https://krickbizz.duckdns.org/) in Brave                                                                         |
| 2. Find every action         | Open Live, Scorecard, Predict, Chat and Ask. Check what a guest can read and what requires login                                            | All five opened. Saw Predict close at the end of cycle 1547 and reopen for over 2 in 1548. No account, submissions or permission changes |
| 3. Compare phone and desktop | Capture the same first innings and chase states at 390×844 and 1440×900. Count taps and scrolling to reach the latest delivery and rankings | Reference desktop inspected and compact Scorecard tried at increased zoom. Exact-width comparison and physical phone review pending      |
| 4. Check data and safety     | Map UI fields to Twelfthman records, confirm role boundaries and inventory tests                                                            | Local component and test review complete. Verify player-level fields before promising batting or bowling tables                          |
| 5. Check recovery            | Disconnect during an over, reconnect across a wicket, then repeat across a round change. Compare displayed sequence with history            | Pending browser checks. Historical socket timings do not measure screen updates                                                          |

## What to adopt

The [reference shell](https://github.com/alexsolomathew/krikbuzz/blob/main/apps/web/src/App.tsx) opens on the match and keeps a narrow reading column. Twelfthman also serves fixtures. Keep the home page, promote the live demo above the banner and keep Live, Upcoming and Recent filters. Direct match links should still open immediately.

The [reference scoreboard](https://github.com/alexsolomathew/krikbuzz/blob/main/apps/web/src/components/ScoreboardHeader.tsx) puts the batting team beside the score, keeps CRR separate and limits recent balls to a strip. Use our shield, navy surfaces, subtle pitch texture, red selected state and green live indicator. Keep both themes. Use tabular digits, explicit text for status and a single line for the chase wherever space allows. Preserve the required rate and balls remaining.

The [reference prediction panel](https://github.com/alexsolomathew/krikbuzz/blob/main/apps/web/src/components/PredictionsTab.tsx) shows choices and rankings together. Merge these views while retaining a visible “View leaderboard” jump link and existing navigation targets. Preserve the ability to read rankings as a guest.

### Proposed phone layout

Illustrative chase using the supplied Round 94 screenshot.

```text
12 Twelfthman              Log in   Sign up
← Matches                         Alerts
IND v AUS · T20 · Innings 2         Live
AUS   41/2     6.3 ov          CRR 6.31
Need 114 from 81              RRR 8.44
Recent      2   W   2   2   1   2
Live    Scorecard    Predict    Chat    Ask
Over 7                      4 runs · 1 wkt
6.3    2 runs                        41/2
6.2    Wicket · hit wicket            39/2
```

Desktop uses the same order, with score and chase beside each other and recent balls below. Start with a centred 960px match column. Keep the wider fixture grid. At narrow widths show the newest six balls with access to the previous six. Keep theme and sound reachable in an accessible settings menu if space runs out.

## Implementation order and review gates

Stop after each checkpoint for owner review. Paths below are relative to `apps/web/src`.

| Step                          | Work and ownership                                                                                                                                                                                                 | Pass condition                                                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Baseline and prototype     | Design and QA capture the two viewport pairs above. Compare the proposed five tabs with the current six, including a guest trying to find rankings                                                                 | Owner approves phone and desktop layouts, tab labels and brand treatment before application changes                                                                                                  |
| B. Match shell and live score | UI engineer updates `app/globals.css`, `components/auth-nav.tsx`, `scoreboard-header.tsx` and the layout in `match-centre.tsx`. Keep current data subscriptions                                                    | At 390×844 a guest can see the score, chase, navigation and latest delivery without scrolling. At 320px both auth actions remain available. Score changes cause no layout jumps                      |
| C. Navigation and predictions | Integrator owns `match-centre.tsx`. Combine `predictions-panel.tsx` and `leaderboard-panel.tsx` in one panel. Give each bucket a short description and show over state beside the title                            | Five named tabs with matching panels, no hidden destination. Rankings reachable in two actions. Test guest, open, locked, duplicate, settlement, first over and round rollover                       |
| D. Live and Scorecard         | Feed owner simplifies `ball-feed.tsx` rows. Keep over grouping, align cumulative scores and show commentary without repeating the score. Preserve the last three rounds and three highlights per completed innings | Delayed commentary updates its own delivery. Wides and no-balls display correctly. Summaries stack on phones and pair on desktop. Use recorded data only                                             |
| E. Chat and Ask               | Panel owners compact `chat-panel.tsx` and `ask-panel.tsx`. Keep prompts, voice, typed entry and clear guest actions                                                                                                | Keyboard leaves submit visible. Tabs keep drafts and answers. Test chat 422/429/503, denied mic and quota. AI runs first. Only a Fact-Based click requests a deterministic answer. Retry requests AI |
| F. Home and account flows     | UI owner aligns `home-banner.tsx`, `match-list.tsx`, login and signup with the approved match shell                                                                                                                | One action from home to the demo. Filters and sign-in return paths work. Fan and operator permissions unchanged                                                                                      |
| G. Release review             | QA compares screenshots and behavior with baseline. Integrator reviews diff, tests and performance evidence                                                                                                        | Owner signs off on the checks below before any release                                                                                                                                               |

## Release checks

- Inspect 320, 360, 390, 768 and 1440 CSS pixels, light and dark themes, 200% zoom and reduced motion. Check actual clipping inside containers because the body hides horizontal overflow. Aim for 44×44px touch targets. Keep normal text contrast at least 4.5 to 1.
- Check keyboard Tab, arrows, Home and End, visible focus, accessible labels and VoiceOver on iPhone. Announce important changes once. New balls must leave focus and reading position intact.
- Exercise loading, empty, failure, offline scorecard, reconnect, notification opt-in and denied permissions. Confirm a single match subscription, ordered replay, accurate live status and no duplicated messages. Compare the displayed score with stored deliveries after reconnection.
- Run `node --test apps/web/test/*.test.mjs`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, workspace tests and production build. Add browser coverage for tab navigation, first-screen visibility, draft retention and rendered recovery. Record device, build, evidence and failures separately.
- Keep the existing API, database, simulator, auth rules and WebSocket protocol. If a needed statistic is missing, plan it separately. For release, check the 50-client × 100-ball target with every receipt under one second and measure browser paint separately. The [previous 978 ms maximum](PROGRESS.md) is historical evidence only.

## Implementation checkpoint 1

Implemented locally on 26 December 2026.

- Added an additive `ashes-demo` fixture with England and Australia catalogue data. The existing India–Australia `demo` match and its history remain unchanged.
- Added `GET /api/matches/:id/scorecard`. It derives batter rows, bowling figures, fall of wickets and current partnership from persisted innings state and balls.
- Added a responsive scorecard panel with innings headers, totals, batter columns, fall of wickets, partnership and bowling tables.
- Added a visible `The Ashes` label for the fixture and stronger accessible row treatment for fours, sixes and wickets. Existing sound, toast and replay guards remain in place.

Evidence from this checkpoint is local only. `pnpm lint`, `pnpm typecheck` and the 30 web regression tests pass. The standard Turbopack build is blocked by the sandbox's process-binding restriction, while the same production build completed successfully with Next's webpack builder. A database-backed scorecard endpoint walkthrough still requires a running PostgreSQL instance and seeded data.
