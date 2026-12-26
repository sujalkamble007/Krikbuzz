# Krikbuzz Live implementation plan

## Acceptance remediation · Phase 19

The current acceptance baseline is [the stakeholder report](../testing/acceptance.html). Work through the supplied Phase 19 roadmap in verified increments. The first remaining chat safety increment requires AI moderation and a shared Redis rate limit to reject submissions when either dependency is unavailable. Later increments require live browser, provider, scale and bonus verification before stakeholder sign-off. Preserve the required HTTP and WebSocket contracts, the demo sequence and stored match history. Record each measured result in [progress](PROGRESS.md).

The M1 reviewer administration increment uses shared login, a dedicated operator-provisioned admin account, and a demo-only restart control. Follow the [reviewer walkthrough](../deployment/REVIEWER_ADMIN.md) for the implementation and live acceptance checklist.

Use this document for scope and acceptance criteria. The [original assignment](../ASSIGNMENT.md) takes precedence. Use [progress](PROGRESS.md) for actual results and approvals. [Requirements](../REQUIREMENTS.md) define the scoring rubric and business rules. [Contracts](../api/API_CONTRACT.md) preserve the required payloads and plan examples. [Engineering guidance](../../AGENTS.md) applies in every phase. Phase 12 implements good-to-have G1, and Phase 14 includes good-to-have G2 alongside the explicit bonus features. The remaining detailed design and verification targets come from our implementation plan.

## Delivery workflow

```mermaid
flowchart TD
    A[Read Current Phase Requirements] --> B[Inspect Existing Code]
    B --> C[Define Acceptance Tests]
    C --> D[Implement Current Phase]
    D --> E[Run Unit and Integration Tests]
    E --> F[Run Previous Regression Tests]
    F --> G[Lint Typecheck and Build]
    G --> H{All Checks Passed?}
    H -->|No| I[Fix Issues and Add Regression Tests]
    I --> E
    H -->|Yes| J[Verify Working Functionality]
    J --> K[Update Documentation]
    K --> L[Create Git Commit]
    L --> M[Report Phase Completion]
    M --> N[Wait for User Approval]
    N --> O[Start Next Phase]
```

Define acceptance tests before implementing each increment. Run applicable unit, integration, regression, lint, type and build checks. Demonstrate the result, record measured evidence, update documentation and make a focused commit. Report any missing or failed check. Each next phase requires explicit user approval. Phase 6 also requires deployed WebSocket results. Phase 14 is optional and requires the mandatory checks to pass first.

Use the [six execution waves and agent ownership rules](../AGENT_RESPONSIBILITIES.md) for each phase. Log assignments, dependencies, acceptance criteria, individual results and integration evidence in the [task board](TASK_BOARD.md). Independent specialists work concurrently within the phase, with shared contracts and package installation coordinated by the orchestrator.

## Phase 0 — Project analysis and engineering documentation

**Deliver** a read-only inventory of the starting project, Git state and supplied material. Initialize Git only when absent. Preserve all existing files. Create the root instructions and README, requirements, this 16-phase plan, progress tracker, agent responsibilities and task board, high- and low-level architecture, API and WebSocket contracts, database design, frontend design, deployment feasibility, decision records, test strategy and actual verification results. Use independent specialist agents and document their outputs. Install no application packages and write no application features.

**Verify** the [documentation checks](../testing/README.md), original input, scoring map, exact paths and payloads, database constraints and links. Review unresolved details separately. Commit as `docs: define requirements architecture and implementation roadmap`.

## Phase 1 — Monorepo and infrastructure setup

**Deliver** a pnpm workspace, Turborepo tasks, strict TypeScript, ESLint, Prettier, Next.js and NestJS. Add shared configuration as needed, environment validation, Pino logging, centralized exception handling, restricted CORS, Docker Compose for PostgreSQL and Redis and GitHub Actions. Implement exact health. Prepare the initial Vercel and backend deployments and test a minimal native upgrade through the proposed public origin.

**Verify** locally with the following commands once approved and configured. Start the services before checks that depend on them.

```sh
pnpm install
docker compose up -d
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm dev
```

Confirm both applications start, actual database and Redis operations succeed and health returns exactly `{"status":"ok"}`. Check CI independently. Record the deployed HTTPS health response, WSS handshake and origin. If routing fails, resolve the topology before advancing. Commit as `chore: initialize monorepo infrastructure and CI pipeline`.

## Phase 2 — Database design and persistence

**Deliver** the [15-table design](../database/DATABASE_DESIGN.md) in Prisma with forward migrations, indexes, repositories, pooling and transactions. Seed `demo`, teams and players idempotently.

**Verify** migration on a blank database, repeat seed, foreign keys, rollback, concurrent duplicate rejection for match sequences and predictions, and the remaining uniqueness rules against PostgreSQL. Commit as `feat: implement database schema migrations and persistence layer`.

## Phase 3 — Authentication and authorization

**Deliver** signup and login, Argon2id, bearer JWTs, server-assigned roles, fan and admin guards, protected admin provisioning and login throttling. Build auth screens, logout and expiry handling.

**Verify** the [authentication contract](../api/API_CONTRACT.md) and browser flow. Check invalid email, duplicate signup, wrong password, invalid or expired token, attempted self-promotion, denied fan and permitted admin operations. Inspect stored hashes and public responses for accidental disclosure.

## Phase 4 — Cricket scoring engine

**Deliver** a pure TypeScript package for [delivery rules and rates](../REQUIREMENTS.md). Model strike, legal count, free hits, extras, wickets, partnerships, player totals, innings transitions, chase and results. Establish match format in fixtures.

**Verify** dots through boundaries, a wide after five legal balls, no-ball then wide, odd runs at over end, ten wickets, chase, tie, zero denominators, completed-innings rejection and identical reconstruction from history. Reach 95% or higher branch coverage without network or database access.

## Phase 5 — Always-live ball simulator

**Deliver** match listing, cursor-based ball reads returning `{ "balls": [...] }` with every ball after the cursor, and admin-only simulation. Coordinate a persistent scheduler and manual writes using a match lock, shared due time, durable sequence, score and outbox transaction. Run with no connected clients. Start a new round without resetting `seq`.

**Verify** every generated delivery is stored, target spacing is about two seconds and no interval exceeds three seconds in the agreed test window. Race competing schedulers, restart mid-innings, roll into another round and compare history, scores and sequence continuity. Check fan rejection and admin success.

## Phase 6 — Real-time WebSocket infrastructure

**Deliver** the native `ws` endpoint, room subscriptions, ordered catch-up and buffered transition to live traffic. Implement duplicate and gap handling, heartbeat, exponential reconnect with jitter, bounded backpressure, disconnect cleanup and graceful shutdown.

**Verify** the [deployed protocol](../testing/README.md) with 50 concurrent clients and 100 deliveries each. Require all 5,000 receipts, maximum latency below one second and zero missing, repeated or reordered processed deliveries. Exercise offline replay, overlapping events, slow clients and connection cleanup. **Stop until the deployed tests pass.**

## Phase 7 — Frontend live match centre

**Deliver** responsive match cards, live header, score, player statistics, recent balls, scorecard, match navigation and connection status. Integrate auth. Add the remaining panels as their respective APIs arrive. Use the [client state boundaries](../architecture/SYSTEM_DESIGN.md) to persist the cursor and avoid duplicate rendering.

**Verify** continuous updates without refresh, reconnection, skeletons, retry and empty states. Test keyboard, screen reader and reduced motion at 320px, 375px, 768px and desktop widths. Avoid showing invented live content for future features.

## Phase 8 — Predictions and leaderboard

**Deliver** authenticated next-over predictions, database-coordinated closure on the first delivery, idempotent scoring and live round rankings. Confirm tie-breaking and shortened-over rules from the [decision record](../decisions/0003-predictions.md). Integrate both screens.

**Verify** simultaneous submissions, a prediction racing an opening wide or no-ball, all bucket boundaries and all nine point combinations. Retry settlement and confirm one award. Exercise incomplete overs, ties, live ranking changes, stale submissions and round isolation.

## Phase 9 — Fan chat and AI moderation

**Deliver** authenticated, match-specific chat, input validation, atomic per-user Redis sliding windows, AI moderation, safe rendering, persistence, duplicate protection and reconnect history. Withhold unmoderated messages on timeout or failure.

**Verify** five valid messages in ten seconds, HTTP 429 for the sixth and recovery as timestamps expire. Require HTTP 422 for abuse. Test concurrent sends, provider outage, cross-room isolation, blocked-content absence and reconnect persistence.

## Phase 10 — AI commentary

**Deliver** one deterministic BullMQ job per committed ball, bounded worker concurrency, retry and rate-limit handling, validated Groq output, durable commentary and live replacement of temporary factual text.

**Verify** duplicate and delayed jobs, transient failures and invalid provider output. Assert one stored line per delivery, no invented observations and uninterrupted live scores during provider delays.

## Phase 11 — Ask the Match

**Deliver** validated questions, structured intent classification, the [12 allowed intents](../REQUIREMENTS.md), approved query handlers, consistent snapshots, deterministic answer formatting and a grounded refusal. Return the required `{ "answer": "..." }` envelope for answers and refusals. Integrate the questions panel.

**Verify** against seeded fixtures for every intent, including ties, empty data, prior rounds, unsupported questions, instruction overrides and provider failures. Ensure no model-generated SQL executes and no statistic is generated without supporting data.

## Phase 12 — Distributed scalability and reliability

**Deliver** at least two API and WebSocket instances behind a load balancer. Coordinate the outbox publisher, Redis Pub/Sub, distributed throttling, pooling, retry, deduplication, bounded buffers and lifecycle handling. Reuse earlier reliability mechanisms.

**Verify** equivalent sequences on clients attached to different instances. Interrupt Redis, restart one instance and exercise a reconnect burst. Measure latency, recovery, duplicates, resource limits and pool utilization. Document measured capacity separately from the 100,000-user estimate.

## Phase 13 — Testing, security and observability

**Deliver** consolidated [coverage and test evidence](../testing/README.md). Review password storage, authorization, schema and input validation, parameterized queries, XSS prevention, restricted CORS, socket origins, payload limits, rate limits, secret handling, log redaction, dependency scanning and safe errors.

Instrument connected clients, fan-out latency, delivery spacing, replay duration, sequence gaps, API latency, database duration, queue depth, AI failures and latency, memory and event-loop lag with structured logs, OpenTelemetry and Sentry.

**Verify** current and previous tests, contract and security checks, accessibility, coverage, load and failure recovery. Demonstrate useful metrics and redacted error reports during an induced failure.

## Phase 14 — Bonus features

**Deliver** only after mandatory tests pass, in priority order.

1. Offline PWA with manifest, service worker, cached assets, IndexedDB scorecard, last synchronized time, offline indicator and automatic catch-up.
2. G2 persisted innings summary drawn from verified totals with exactly three validated highlights.
3. Voice input to Ask the Match, optional spoken output and a text fallback.
4. Web Push wicket notifications with VAPID configuration, consent, match subscriptions, preferences and deduplication.

**Verify** offline restore and reconnection, factual highlights, unavailable microphone or voice support, denied notification permission and duplicate wicket events. Repeat mandatory regressions.

## Phase 15 — Production deployment and submission

**Deliver** the GitHub repository, configured production secrets, Neon PostgreSQL and managed Redis, migrations, demo seed, persistent simulator and workers, deployed backend and Vercel frontend. Document reproducible setup, release and rollback.

**Verify** evaluator access without deployment protection, shared HTTPS and WSS origin, continuously running simulation, all deployed contract tests, the 50-client test, mobile experience and rollback procedure. Record exact revision, URLs and measured results.

Consolidate the README and provide the submission references under `docs/`. Keep links to the maintained documents so there is one authoritative version of each contract.

| Audience | Final reference files |
|---|---|
| Engineering review | `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `API_REFERENCE.md`, `DATABASE_DESIGN.md` |
| Reliability review | `WEBSOCKET_PROTOCOL.md`, `AI_GUARDRAILS.md`, `SCALABILITY.md` |
| Evaluator | `TESTING.md`, `LOAD_TEST_RESULTS.md`, `DEPLOYMENT.md` |
| Interview preparation | `TRADEOFFS.md`, `INTERVIEW_PREPARATION.md` |

## Twelfthman extension · Phase 18

Build on the Phase 16–17 fixture feed and rebrand. Prioritize compact score comparisons, a direct demo entry point, responsive navigation and consistent fan controls. Preserve the API, replay order, authentication and scoring rules. Verify the four routes, the workspace checks and the visual scenarios in [test results](../testing/TEST_RESULTS.md) before release.
