# System design

**Phase 0 design** · [Low-level design](LOW_LEVEL_DESIGN.md) · [Decisions](../decisions/README.md) · [Wire contracts](../api/API_CONTRACT.md) · [Entity diagram](../database/DATABASE_DESIGN.md)

The modular monolith owns the domain model. The web client, API, simulator and worker can run as separate processes. They share versioned contracts and business logic. PostgreSQL owns durable facts. Redis distributes notifications and coordinates throttling and jobs. A lost notification must be recoverable from history.

## Components and ownership

```mermaid
flowchart TD
    Fans[Mobile and desktop fans] --> Origin[Public origin]
    Origin --> Web[Next.js frontend]
    Origin -->|/api| HTTP[REST controllers]
    Origin <-->|/ws| WS[Native WebSocket gateway]
    subgraph Backend
        HTTP --> Services[Application services]
        WS --> Services
        Services --> Domain[Domain and cricket rules]
        Services --> Ports[Repository interfaces]
    end
    Sim[Ball simulator] --> Services
    Ports --> Prisma[Prisma adapters]
    Prisma --> PG[(PostgreSQL)]
    Services --> Redis[(Redis)]
    PG --> Publisher[Outbox publisher]
    Publisher --> Redis
    Redis --> WS
    Publisher --> Jobs[BullMQ on Redis]
    Jobs --> Workers[AI workers]
    Workers --> Groq[Groq API]
    Workers --> PG
    Workers --> Redis
```

| Planned location | Responsibility |
|---|---|
| `apps/web/src` | Next.js App Router, TypeScript, Tailwind CSS and shadcn/ui. Organize features by auth, scoreboard, commentary, predictions, leaderboard, chat and Ask the Match. Keep hooks, services, stores, components, utilities and types outside route files. |
| `apps/api/src` | NestJS modules for health, users, auth, matches, balls, realtime, predictions, leaderboard, chat and AI. Shared configuration, error handling and infrastructure adapters live outside individual controllers. |
| `apps/simulator` | Persistent scheduler calling the delivery use case independently of web traffic |
| `apps/worker` | BullMQ consumers, provider adapters, bounded retries and validation |
| `packages/cricket-engine`, `packages/contracts` | Pure scoring transitions and shared payload validation respectively |
| `packages/database` | Prisma schema, migrations, seed and repository adapters |
| `packages/config`, `packages/logger`, `packages/eslint-config`, `packages/typescript-config` | Validated configuration, Pino and shared tooling |
| `tests`, `infrastructure/docker`, `.github/workflows` | Cross-application contract, integration, browser and load tests, local containers and CI |

Create directories incrementally. Use pnpm and Turborepo for workspace tasks. Place module-level tests beside their owners. Controllers and gateways validate and translate input. Application services authorize commands, coordinate transactions and invoke domain rules. The scoring engine receives state and a delivery and returns a deterministic transition without I/O.

## Authentication

```mermaid
flowchart TD
    A[Request] --> B[DTO Validation]
    B --> C[Auth Controller]
    C --> D[Auth Service]
    D --> E[User Repository]
    E --> F[(PostgreSQL)]
    D --> G[Password Hasher]
    D --> H[JWT Service]
    H --> I[Authentication Response]
```

Validate DTOs with NestJS validation and Zod where shared. The auth service controls roles and delegates Argon2id and JWT operations. Guards enforce permissions before protected use cases. Issue credentials only after successful persistence or verification. Logs must omit credentials, tokens and hashes.

## One delivery from scheduler to durable history

```mermaid
flowchart TD
    A[Scheduler or authorized manual request] --> B[Begin transaction and lock match]
    B --> C{Still eligible?}
    C -->|No| D[Release lock without a new ball]
    C -->|Yes| E[Read current round and lock over]
    E --> F[Generate delivery and apply cricket rules]
    F --> G[Allocate next match sequence]
    G --> H[Write ball, score and next due time]
    H --> I[Insert outbox event]
    I --> J{Match complete?}
    J -->|Yes| K[Finalize result and prepare next round]
    K --> L[Commit]
    J -->|No| L
    L --> M[Publish committed outbox entries]
    L --> N[Wait for next due time]
    N --> A
```

A second scheduler must recheck the due time after obtaining the lock. Otherwise two serialized schedulers could produce two different deliveries for one tick. Opening any over and closing predictions share the same row lock. A rollback leaves neither a visible ball nor a notification. A crash after commit leaves work for the outbox publisher. The next delivery does not wait for publication or Groq.

## Reconnect without losing a ball

```mermaid
sequenceDiagram
    participant C as Client
    participant W as WebSocket Hub
    participant D as PostgreSQL
    participant R as Redis

    C->>W: Connect with since=145
    W->>R: Subscribe and buffer events
    W->>D: Read latest committed sequence
    D-->>W: Latest sequence 150
    W->>D: Fetch 146 through 150
    D-->>W: Ordered missed deliveries
    W-->>C: Replay 146 through 150
    R-->>W: Buffered deliveries 151 and 152
    W-->>C: Send 151 and 152
    W-->>C: Continue live stream
```

Wait for the subscription to be active before reading the high-water mark. Replay the interval `(since, highWater]` from durable storage. Merge buffered messages through the same sequence check used in live mode. Advance the cursor only when the next contiguous ball is applied. Discard repeats and load missing ranges from PostgreSQL.

If the buffer reaches its limit, disconnect the slow consumer and allow replay. A silent last-message loss can evade gap detection until a later ball arrives. Reconcile the high-water mark after resubscription and during heartbeat checks. Keep non-ball messages separate from the delivery cursor.

## Match centre

```mermaid
flowchart TD
    A[Match Centre] --> B[Match Header]
    A --> C[Live Scoreboard]
    A --> D[Match Navigation]
    A --> E[Connection Status]

    C --> F[Batter Statistics]
    C --> G[Bowler Statistics]
    C --> H[Recent Deliveries]

    D --> I[Commentary]
    D --> J[Scorecard]
    D --> K[Predictions]
    D --> L[Fan Chat]
    D --> M[Ask the Match]
    D --> N[Leaderboard]
```

Use TanStack Query for HTTP snapshots and Zustand for auth and live event state. Reconcile snapshots with the sequence already applied. Never replace a newer score with an older HTTP response. Persist a cursor only alongside matching state or fetch a fresh snapshot on reload. Use React Hook Form and Zod for forms and local React state for presentation.

## Predictions and settlement

```mermaid
flowchart TD
    A[Submit Prediction] --> B[Authenticate Fan]
    B --> C[Lock Over Record]
    C --> D{Over Started?}
    D -->|Yes| E[Reject Prediction]
    D -->|No| F{Already Predicted?}
    F -->|Yes| G[Reject Duplicate]
    F -->|No| H[Save Prediction]
    H --> S[Commit prediction]
    I[Over closes] --> J[Calculate Actual Bucket]
    J --> K[Settle Predictions]
    K --> L[Update Leaderboard]
    L --> N[Commit and publish]
    N --> M[Broadcast Rankings]
```

Submission and settlement occur in different transactions. The opening delivery and a submission contend on the same over. A uniqueness constraint rejects concurrent duplicates. At completion, update totals only for newly inserted settlement rows. Publish rankings after commit. See [prediction policy](../decisions/0003-predictions.md).

## Chat and moderation

```mermaid
flowchart TD
    A[Chat Message] --> B[Authentication]
    B --> C[Validation]
    C --> D[Redis Rate Limiter]
    D --> E{Limit Exceeded?}
    E -->|Yes| F[HTTP 429]
    E -->|No| G[AI Moderation]
    G -->|Unavailable| L[Withhold message]
    G -->|Decision received| H{Abusive?}
    H -->|Yes| I[HTTP 422]
    H -->|No| J[Persist Message]
    J --> K[Broadcast Message]
```

Treat the user as the rate-limit key across instances. Use an atomic Redis sliding window. Keep unapproved content out of persisted public history, logs and room broadcasts. Validation and moderation are separate checks. Escape output even after moderation.

## Commentary

```mermaid
flowchart TD
    A[Ball Persisted] --> B[Outbox Event]
    B --> C[WebSocket Broadcast]
    B --> D[BullMQ Commentary Job]
    D --> E[AI Worker]
    E --> F[Groq API]
    F --> G[Validate Commentary]
    G --> H[Store Commentary]
    H --> I[Broadcast Commentary]
```

The delivery path and commentary worker operate independently. Track dispatch for each outbox destination. Use a deterministic job identity, bounded retries and a unique database record per ball. Validate player names and numerical claims against the delivery before replacing the temporary line. Late results attach to their original ball.

## Ask the Match

```mermaid
flowchart TD
    A[User Question] --> B[Question Validation]
    B --> C[AI Intent Classification]
    C --> D{Supported Intent?}
    D -->|No| E[Grounded Refusal]
    D -->|Yes| F[Approved Query Handler]
    F --> G[(PostgreSQL)]
    G --> H[Verified Match Facts]
    H --> I[Deterministic Answer Formatter]
    I --> J[Response]
```

The model selects a supported intent. Application code owns parameterized queries, tie handling, numerical calculations and final text. A failed classification cannot trigger arbitrary database access. Use the [supplied refusal](../api/API_CONTRACT.md) for unsupported questions.

## Deployment and scale

```mermaid
flowchart TD
    A[Connected Fans] --> B[Load Balancer]
    B --> C[API and WebSocket Instance 1]
    B --> D[API and WebSocket Instance 2]

    C <--> E[(Redis Pub/Sub)]
    D <--> E

    F[Simulator] --> G[(PostgreSQL)]
    C --> G
    D --> G
    G --> H[Outbox Publisher]
    H --> E

    I[AI Workers] --> E
    I --> G
```

Proposed hosting uses Vercel for Next.js, Railway for persistent API, socket, simulator and worker processes, Neon for PostgreSQL and managed Redis for coordination. Prove the single-origin routing path in Phase 1. The diagrams describe logical routing. No provider behavior or deployment has been verified here.

At 100,000 connected fans and one 500-byte ball every two seconds, the average is 50,000 client messages per second, 25 MB/s or 200 Mbps of payload. A synchronized delivery creates a burst. These estimates exclude protocol overhead, chat, commentary, replays and leaderboard updates. Measure socket memory, event-loop lag, bandwidth, pool pressure, reconnect storms and provider limits before claiming capacity.
