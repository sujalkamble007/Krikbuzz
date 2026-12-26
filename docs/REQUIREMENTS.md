# Requirements and evaluation

Krikbuzz Live is a mobile-first match centre for a simulated cricket match. A fan should see the same score after a reconnect as a fan who stayed online. AI delays must never hold up a ball.

The [original assignment](ASSIGNMENT.md), supplied after the initial baseline, is the primary source of truth. The [API reference](api/API_CONTRACT.md) now includes its confirmed login body, ball-history envelope and answer envelope. The [decision records](decisions/README.md) distinguish design choices from required behavior.

The assignment permits any stack. Next.js, NestJS, PostgreSQL, Prisma, Redis, BullMQ and Groq remain the implementation plan's choices. The plan also supplies the detailed schema, coverage targets, 12 question intents, 100-delivery test window and deployment providers. These are project decisions. G1 and G2 are good-to-have features. The explicit bonus features are offline scorecard PWA, wicket push notifications and voice questions.

The subsequent engineering workflow also specifies strict TypeScript, Tailwind, shadcn/ui, Zustand, TanStack Query, React Hook Form, Zod, Jest, Supertest, Testcontainers, Playwright, k6, Pino, OpenTelemetry and Sentry. Adopt each where its owning phase needs it and verify compatible stable versions before dependency changes. The [agent responsibilities](AGENT_RESPONSIBILITIES.md) and [task board](archive/TASK_BOARD.md) define how the specialists coordinate implementation and independent review.

## Evaluation map

| Area | Points | Phases | Evidence |
|---|---:|---|---|
| M1 · Authentication | 10 | 3 | Contract, guard and browser tests for fans and admins |
| M2 · Live feed and data model | 12 | 2, 4, 5 | Durable history, reconstructed scores, uptime, cadence and loop tests |
| M3 · Real-time infrastructure | 20 | 6 | Deployed delivery timings and reconnect replay |
| M4 · Predictions and leaderboard | 15 | 8 | All nine scoring cases, racing writes, cutoff, settlement and rankings |
| M5 · Fan chat | 10 | 9 | Rate-window, abuse, isolation and persistence tests |
| M6(a) and M6(b) · AI | 18 combined | 10, 11 | Grounding, refusal, retry and provider-outage tests |
| Engineering quality | 15 | All, consolidated in 13 | Repeatable CI, test results, security checks and measured performance |
| **Mandatory total** | **100** | 0–15 | Verified on the submitted origin in Phase 15 |
| Bonus | Up to 30 | 14 | Independent demonstrations after mandatory checks pass |

The stated maximum is **130**. M7 product quality belongs to Phase 7 and G1 distributed reliability to Phase 12. The supplied table assigns neither a separate point value. M3, M4 and M6 together account for 53 mandatory points.

## M1 · Identity and access

- Support signup, login, logout and token expiry in the UI. Validate DTOs, enforce unique email, hash passwords with Argon2id, issue JWTs and rate-limit login.
- Assign roles on the server. Public registration cannot grant admin. Provision admins through a protected path. Check authorization on every privileged operation, including manual simulation.
- Use the shared login for both roles. Provision a distinct admin account with the operator-only secret and reject an existing email without changing its role or credentials.
- Test malformed input, duplicate signup, incorrect credentials, forged or expired credentials, attempted role escalation, valid admin access and responses free of sensitive fields.

## M2 · Match history and cricket rules

- Keep `demo` live even with no fans connected. Target one delivery about every two seconds and allow **no gap above three seconds** during the agreed window. Coordinate scheduled and manual writes. Recover from persisted state after restart.
- Each committed delivery has a database-assigned, increasing match sequence. Persist all deliveries, including wides and no-balls. Start a new round after the result without resetting the sequence. Track innings, overs, batters, bowlers, wickets, extras, partnerships, target and result.
- The pure scoring engine handles dots, singles, doubles, triples, fours, sixes, wickets, wides, no-balls, byes, leg-byes, strike rotation and free hits. An illegal delivery does not advance the legal count. A wide following a no-ball retains the free hit. Cover odd runs and a change of ends after six legal deliveries.
- End the innings at its limit, ten wickets or a successful chase as applicable. Derive a target from the first innings, recognize a tie after a completed level chase and reject deliveries after completion. Replaying history must reconstruct the same score.

| Display or statistic | Rule | Boundary test |
|---|---|---|
| Overs | Whole groups of six legal deliveries followed by a dot and the remainder | 47 legal balls → `7.5`, five plus a wide → `0.5`, six → `1.0` |
| Current run rate | Total runs × 6 / legal balls | Avoid division by zero before the first legal ball |
| Required run rate | Runs required × 6 / legal balls remaining | Handle the end of a chase without dividing by zero |
| Over total | All runs awarded in that over, including extras | Include the opening wide even at zero legal balls |

## M3 and G1 · Fan-out and recovery

One public origin must serve HTTP and accept native WebSocket upgrades. Subscribe to the match first, buffer notifications, read the committed high-water mark, replay in ascending sequence, deduplicate and fill gaps before releasing live traffic. Store the last processed sequence on the client. Reconnect with exponential backoff and jitter.

The assignment tests 50 concurrent clients on the live link and requires every ball within one second, with ordered reconnect replay. Our implementation plan chooses **100 deliveries per client = 5,000 receipts** and a strict under-one-second target. Allow zero missing, duplicate processed or out-of-order processed balls. The plan's Phase 6 gate requires deployed evidence before advancing.

Use bounded queues, heartbeat, cleanup, slow-client isolation and graceful shutdown. In Phase 12, verify two instances, Redis interruption, recovery after a restart and convergence to durable history. Follow the [test protocol](testing/README.md).

## M7 · Product experience

Provide home and match cards, login and signup, match header, live score, batting and bowling statistics, recent balls, commentary timeline, scorecard, predictions, leaderboard, chat and Ask the Match. Integrate each capability in its own phase. Show loading, empty, offline or reconnecting, error and retry states. Keep updates readable without refresh or double rendering.

Use a dark navy or charcoal sports dashboard, emerald accents, high contrast, compact scorecards and restrained wicket and boundary motion. Test at 320, 375 and 768 pixels and desktop widths. Include keyboard navigation, screen-reader output and reduced motion.

## M4 · Predictions and rankings

An authenticated fan can predict once for the next over in the current round. Reject predictions for more distant overs. Serialize submission against the first delivery on the same over record. Even an opening wide or no-ball closes the window. Reject late and duplicate entries. Classify the actual total including extras, settle once, update round totals and publish rankings. Keep previous rounds isolated. The plan interprets the assignment's three points for the next bucket as either immediately adjacent bucket in the ordered list below.

| Predicted ↓ / Actual → | `0-5` | `6-10` | `11+` |
|---|---:|---:|---:|
| `0-5` | 10 | 3 | 0 |
| `6-10` | 3 | 10 | 3 |
| `11+` | 0 | 3 | 10 |

Test totals 0, 5, 6, 10 and 11. The plan calls for a deterministic tie-breaker and a shortened-over policy. The assignment leaves those choices unspecified. The [prediction decision](decisions/0003-predictions.md) records proposed defaults for review.

## M5 · Chat

Authenticate, validate and rate-limit each user across instances with an atomic Redis sliding window. Accept the first five valid messages in ten seconds. Return HTTP 429 for the sixth in that window. Moderate before persistence and broadcast. Abusive content receives HTTP 422. Withhold unmoderated content during provider failures. Prevent duplicate sends, isolate rooms, persist approved history across reconnects and render text safely.

## M6 · Grounded AI

**Commentary.** Schedule one asynchronous job per committed ball with a deterministic identity, bounded concurrency, provider rate-limit handling and retry for transient failures. Display a factual temporary line during delays and replace it with the verified line. Do not infer shot direction, field placement, crowd activity or milestones from missing information.

**Ask the Match.** Validate the question and structured intent. Choose only an approved query handler. Read a consistent snapshot for the correct match and round. Compute facts in code or SQL, include tied results and format the answer deterministically. Prohibit generated SQL. Reject instruction overrides and unsupported requests. Test empty data, injection attempts, unsupported questions and provider failures.

| Supported intents | Facts needed |
|---|---|
| `TOP_SCORER`, `BEST_BOWLER` | Player statistics, including ties |
| `CURRENT_SCORE`, `RUN_RATE`, `REQUIRED_RATE` | Innings totals, legal deliveries, target and remaining balls |
| `LAST_OVER`, `LAST_WICKET` | Ordered over and dismissal history |
| `TOTAL_SIXES`, `TOTAL_FOURS` | Recorded boundaries |
| `PARTNERSHIP`, `TARGET`, `MATCH_RESULT` | Batting pair, innings progression and confirmed result |

## Engineering, release and bonus scope

Use strict typing, input validation, structured redacted logs, safe errors, migrations, transactional writes and idempotent consumers. Test throughout the project. Phase 13 consolidates coverage, security and observability. Phase 15 must demonstrate a publicly accessible submission, working HTTPS and WSS, reproducible deployment and rollback, full contract checks and measured load results.

Only pursue Phase 14 after mandatory checks pass. Its planned priority is offline PWA, then the good-to-have G2 innings summary with exactly three highlights, voice questions with text fallback and opt-in wicket notifications without duplicates. Phase 12 retains G1 scaling as planned additional scope. Neither G1 nor G2 is an M1–M7 acceptance requirement.

## Unresolved details from the supplied material

| Resolve by | Detail | Why it matters |
|---|---|---|
| Phase 1 | Public routing topology and actual provider capabilities | Test HTTP and a native upgrade on the same deployed origin before committing to routing |
| Phases 3–11 | Matches and leaderboard response shapes, success codes, error envelopes and operational edge cases in the [contract](api/API_CONTRACT.md) | Login input, ball-history wrapper and answer wrapper are now confirmed |
| Phase 4 | Innings length, playing conditions and exceptional dismissal rules | Define fixture boundaries before implementing scoring |
| Phases 5–6 | Agreed cadence window, latency measurement origin and clock method | Make timing claims repeatable |
| Phase 8 | First-over and innings-transition windows, stale requests after rollover, tie-breaker and partial over policy | The target is confirmed as the next over. Resolve boundary behavior without changing the request shape. |
| Phase 11 | Definition of best bowler and scope of aggregate questions | Keep answers consistent with fixtures and the assignment |
