# Low-level design

**Phase 0 proposal.** This document describes the implementation boundaries and how the modules cooperate. Preserve the required behavior in the [assignment](../ASSIGNMENT.md), exact external payloads in the [API contract](../api/API_CONTRACT.md), and transactional constraints in the [database design](../database/DATABASE_DESIGN.md). The [system design](SYSTEM_DESIGN.md) illustrates the end-to-end flows. Internal names below are proposed. Introduce interfaces and packages when their owning phases need them.

## Dependency direction

The backend domain is a modular monolith with multiple runtime entry points. HTTP controllers, WebSocket handlers, the simulator timer and worker consumers are adapters at its boundary. They invoke application use cases, which coordinate domain calculations and repository, queue or provider interfaces. PostgreSQL, Redis, BullMQ and Groq implementations sit behind those interfaces. The frontend consumes the documented wire contracts independently of backend internals.

| Boundary | Responsibilities and dependencies |
|---|---|
| `apps/web` | Page and feature composition, accessible controls, typed HTTP and socket adapters, query caches and ordered live state. Imports browser-safe wire schemas from `packages/contracts` as features arrive. |
| `apps/api` | NestJS composition root, environment validation, centralized errors, guards, HTTP DTOs, application feature modules and native WebSocket adapter. The API composes database and provider adapters through dependency injection. |
| `apps/simulator` | Persistent timer, clock and delivery-generation inputs. Invokes the same application command as the authorized simulation endpoint. |
| `apps/worker` | BullMQ consumers, provider timeouts and retries, validated commentary persistence, and notification of committed AI results. |
| `packages/contracts` | Runtime schemas and TypeScript types for shared wire payloads. Keep server-only configuration, domain storage entities and dependencies out of browser imports. |
| `packages/cricket-engine` | Pure deterministic cricket transitions, score calculations, innings boundaries and result evaluation. Receives state and an explicit delivery outcome and returns a transition. |
| `packages/database` | Prisma schema and migrations, database client lifecycle, feature-specific query and persistence implementations, and transaction adapters. |
| Shared match application code (Phase 5) | The schedule and admin entry points share the same advance-delivery use case through a small framework-independent interface. The location is a Phase 5 decision. See [ADR 0005](../decisions/0005-shared-match-use-case.md). |

Use behavior-specific repository interfaces at real I/O boundaries. Prefer entities, functions or classes where each communicates its purpose. Organize simple modules with a controller, service and repository adapter. Add internal layers when a business rule or replacement boundary warrants one. Keep dependency imports acyclic. Applications compose adapters and shared packages through explicit exports.

## Feature modules and handoffs

| Phase | Module or capability | Application boundary | Data and dependencies |
|---|---|---|---|
| 1 | Health and bootstrap | Validate environment, configure logging, return the exact health body, establish dependency readiness and test the native upgrade. | PostgreSQL and Redis connections only. The minimum socket probe checks routing feasibility. |
| 2 | Database | Transaction scope and narrowly scoped identity, match and history repository operations. | Prisma migrations, constraints, pool budget and idempotent fixtures. |
| 3 | Authentication and users | `signup`, `login`, principal verification and server-side role checks. | User repository, password hashing and JWT signer/verifier. An authenticated principal carries trusted user identity and role. |
| 4 | Cricket scoring | Pure `applyDelivery(state, outcome)` and score or result calculation. | No network dependencies. Verify complete transitions and history reconstruction with deterministic fixtures. |
| 5 | Matches and simulator | List matches, fetch balls after a cursor, and execute `advanceDelivery`. | Match transaction adapter, scoring engine, clock and outcome generation. Persist dispatch intent with the delivery. |
| 6 | Realtime | Validate upgrade, bind a match subscription, replay history, merge buffered commits, fan out in order and clean up resources. | Committed delivery reader and notification subscriber. Permission to open a socket is separate from permission to execute a write command. |
| 7 | Live frontend | Fetch a consistent match snapshot, apply ordered delivery events and render state. | HTTP and socket clients and cursor reducer. Integrate features as their APIs become available. |
| 8 | Predictions and leaderboard | Submit an eligible prediction, settle a completed over and query round rankings. | Transaction-scoped over and prediction repositories, settlement uniqueness, ranking updates and committed ranking notifications. |
| 9 | Chat | Authorize, validate, atomically rate-limit, moderate and persist a message before announcing it. | Redis rate limiter, moderation provider, chat repository and committed message notifications. |
| 10 | Commentary | Consume a delivery job, load immutable ball facts, validate commentary and publish after persistence. | BullMQ, AI provider, ball reader, commentary repository. Retries reuse the same ball identity. |
| 11 | Ask the Match | Validate a question, classify a supported intent, query facts from a consistent snapshot and format the answer. | AI intent classifier, allow-listed query handlers and fact formatter. Unknown intent or unavailable facts produce a grounded refusal using the required answer envelope. |
| 12 | Scaling | Run multiple socket hubs, restore subscriptions and publish committed events through Redis. | Per-process connection registry, shared durable history, distributed notification adapter and bounded dispatch claims. |
| 13–15 | Verification, optional features and release | Instrument hot paths, verify production evidence, integrate optional clients and ship compatible releases. | Existing public contracts, verified deployment topology and metrics. |

The target API layout groups `health`, `auth`, `users`, `matches`, `realtime`, `predictions`, `leaderboard`, `chat` and `ai` in `apps/api/src/modules/`. Shared configuration and transport plumbing live beside the feature modules. Agree on the location of shared match application code, delivery contracts and persistence adapters before the corresponding agents begin implementation. Move provisional infrastructure into the target layout when warranted during Phase 1 review.

## Critical use-case details

### Advancing play

The scheduler passes a match ID and a trusted clock reading to the shared command. The HTTP endpoint performs the admin check before invoking that command through its authorized entry point. Authorization stays independent of the simulator process, which has no public endpoint of its own. Represent the command result explicitly as a committed ball or an ineligible tick. The transport layer translates the result into the response decided in Phase 5.

Begin one transaction and lock the match row. Read the current round, score, last sequence and next due time from the transaction. A competing scheduler obtains the lock only after the first writer commits, and must evaluate due time again. When eligible, lock the next over, obtain a valid outcome, run the engine and persist the updated round, score, next due time, next sequence and immutable ball together. The first delivery establishes the over cutoff even when it is illegal. Record the necessary outbox destinations before committing. A match rollover creates its next round under the same match lock and continues the existing sequence. Dispatch happens from committed rows outside the delivery transaction.

The application service owns atomicity. A repository called within the service receives the active transaction context, so its writes cannot escape the transaction. Retrying a rolled-back database operation re-reads the current state inside the lock. The legal-ball display notation is a derived score value and never identifies the immutable delivery.

### Realtime event handling

One socket session tracks `matchId`, its contiguous delivery cursor and a bounded queue. Its states are connecting, replaying, live and closing. The replaying state subscribes and buffers before reading the highest committed sequence. The durable history reader returns an ascending interval through that sequence. Incoming notifications and replay rows pass through one ordering function. Forward contiguous sequences, discard IDs already forwarded, and repair a gap from the committed history. If a socket cannot keep up within its configured bound, close it and let the client reconnect from its last applied sequence.

The client applies its own sequence check because a server send callback cannot confirm that the browser reducer ran. Persist a cursor only with the matching local state, or fetch the snapshot again. Commentary, chat and ranking updates are independent event types and may be repeated or delayed. They reconcile by their own stable identity without advancing the ball cursor. Verify the socket protocol and event payload changes in Phase 6.

### Predictions and chat

The prediction service uses the same lock order as advancing play and validates the active round and next over while holding the database lock. In Phase 8, the owning agents choose precisely how a prediction window opens at the first over and during innings transitions. The settlement consumer derives points from stored over totals, inserts the settlement and adds points only if a new settlement is inserted. Settlement and ranking changes share an atomic commit. Tie-breaking, voided overs and shortened final overs follow the explicitly approved policy in [ADR 0003](../decisions/0003-predictions.md).

Chat validates the authenticated message first. The limiter uses the authenticated user identity and performs an atomic sliding-window operation shared by all instances. The moderation adapter evaluates only the submitted text through a bounded call. The service withholds any content without a successful approval and translates a moderation rejection into HTTP 422. Publish an approved message after its record commits. Stable message identities prevent a repeated event from creating a duplicate in the room.

### AI integration

Use a small provider interface for structured classification, moderation and commentary only as their phases introduce callers. Do not insert provider network calls into a match transaction or the live-ball delivery path. The commentary worker obtains exact immutable delivery facts from storage, checks returned claims and persists one verified commentary per ball. An asynchronous failure receives a bounded retry and leaves the factual temporary display available.

Ask the Match executes an approved statistical query selected by a validated intent. Numeric values and tied players come from deterministic queries in one consistent match and round snapshot. Format the response from those values and return `{ "answer": "..." }`. Refuse unsupported questions and avoid taking instructions embedded in user questions as database commands.

## SOLID, patterns and trade-offs

| Principle or pattern | Application and engineering trade-off |
|---|---|
| Single responsibility | Keep transport, use-case coordination, cricket calculations, persistence and provider work separate. Pure scoring makes delivery-rule regressions easy to reproduce. |
| Open/closed | Add a scoring outcome, an approved question intent or provider adapter through its explicit extension point and fixtures. Review the contract before expanding behavior. |
| Liskov substitution | A repository or provider replacement must preserve documented results, error classification and atomicity expectations. Adapter contract tests matter as much as matching method signatures. |
| Interface segregation | Depend on focused ports such as delivery history reader, prediction transaction and intent classifier. Broad generic repositories obscure invariants and encourage unnecessary reads. |
| Dependency inversion | Services consume domain-owned interfaces, and composition roots supply Prisma, Redis, Groq and clock implementations. Tests inject focused fakes for business-rule cases and exercise real adapters through integration suites. |
| Repository and Adapter | Concentrate query behavior, serialization and provider-specific conventions at I/O boundaries. Use explicit range reads and transactions where required. |
| Transactional outbox | Commit the event intent with the ball. A reliable publisher can retry after a crash, so consumers must deduplicate. The extra storage and retry bookkeeping protect live and AI event delivery. |
| Observer and Pub/Sub | Socket hubs observe committed match notifications, and Redis broadcasts to multiple instances for G1. Delivery history provides recovery from missing notifications. Each hub owns bounded buffers and connection cleanup. |
| Strategy | An outcome generator and approved statistical query handlers have genuine replaceable behavior. Keep deterministic scoring and point calculation as ordinary functions unless variation requires a strategy. |
| KISS, DRY and YAGNI | Share command logic and wire schemas at the first real second caller. Avoid one package, class or process for every small feature. Grow the architecture within each approved phase. |

The [architecture decisions](../decisions/README.md) record deeper trade-offs for process boundaries, replay, transactional fairness and AI. Phase 1 owns the public routing probe and Phase 6 owns deployed native-socket fan-out and replay measurements. The capacity estimate in the system design is a planning estimate. At 100,000 simultaneous fans, synchronized socket fan-out and reconnect bursts are likely pressure points, along with database replay reads. Collect event-loop lag, network throughput, buffered bytes, pool queue length and end-to-end receipt timing before claiming scale.

## Review and implementation handoff

- Confirm each module's interface and file owner with the orchestrator before parallel edits.
- Add only the capabilities approved for the current phase. Introduce packages and adapters when a caller needs them.
- Translate the assignment scenarios described in the testing strategy into executable acceptance tests before behavior changes.
- Retain evidence for transaction races, restart recovery, replay ordering, AI delays and failure policies in the owning phases.
- For Phase 1, treat the existing untracked application work as provisional. The API draft includes `apps/api/src/app.ts` and `main.ts` for composition and startup, `config/environment.ts` for environment validation, `health/health.controller.ts` for health and readiness, `http/exception.filter.ts` for safe errors, `infrastructure/dependencies.ts` for dependency probes and `realtime/socket-probe.ts` for upgrade feasibility. Draft tests live under `apps/api/test/`. These describe the starting implementation state. Phase 1 must review their correctness, module placement, dependency compatibility and deployment feasibility before counting them as verified.
