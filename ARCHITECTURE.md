# Architecture — Twelfthman (Krikbuzz Live)

High-level overview of Twelfthman's modular monolith architecture, core data model, and engineering trade-offs. For module-level paths and API/WS contracts, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/api/API_CONTRACT.md`](docs/api/API_CONTRACT.md), and [`docs/api/WEBSOCKET_PROTOCOL.md`](docs/api/WEBSOCKET_PROTOCOL.md).

## System Diagram

```mermaid
flowchart LR
  User["Browser / PWA (Next.js 16 on Vercel)"]
  API["NestJS 11 API + WebSocket Hub (Fly.io)"]
  Engine["@krikbuzz/cricket-engine (Pure TS)"]
  DB["PostgreSQL 17 (Neon + Prisma)"]
  Redis["Redis 7 (Upstash: Pub/Sub, Rate Limit, Cache)"]
  AI["AI Providers (Groq / Gemini / OpenRouter)"]
  Feed["External Cricket Feeds (CricAPI / Sportmonks)"]
  Push["Web Push (VAPID)"]

  User -->|"HTTPS REST + WSS /ws"| API
  API --> Engine
  API -->|"Transactions + Outbox (seq)"| DB
  API -->|"Pub/Sub, Sliding Window, Cache"| Redis
  API -->|"Async Commentary / Ask / Moderation"| AI
  API -->|"Optional Live Fixtures"| Feed
  API -->|"Opt-in Wicket Alerts"| Push
```

## Core Data Model (PostgreSQL / Prisma)

Defined in [`packages/database/prisma/schema.prisma`](packages/database/prisma/schema.prisma):

- **Accounts & alerts:** `User` (`fan` / `admin`), `PushSubscription` (VAPID device subscriptions, deduplicated per match and delivery sequence).
- **Match hierarchy:** `Team`, `Player`, `Match` (`demo` continuous match), `MatchRound`, `Innings`, `Over`, `Ball` (monotonic `seq` per match for ordered replay and idempotency).
- **Fan engagement:** `Prediction` (locked on opening delivery of the over), `PredictionSettlement` (idempotent payout tracking), `LeaderboardEntry`, `ChatMessage` (moderated before write/broadcast).
- **AI & reliability:** `Commentary` (with generation provenance and retry status), `InningsSummary` (3 verified highlights per completed innings), `OutboxEvent` (transactional outbox for durable async delivery).

## Key Data Flow Guarantees

1. **Atomic delivery writes:** Ball state transitions are computed via `@krikbuzz/cricket-engine`, persisted with a monotonic `seq`, and paired with an `OutboxEvent` inside a single DB transaction.
2. **Replay-before-live WebSockets:** Clients connect to `/ws?matchId=demo&since=<seq>`. The server replays missed balls in order before streaming live events, and clients advance their cursor only after validation succeeds.
3. **Non-blocking, grounded AI:** Commentary, innings summaries, and moderation never block ball scoring. `Ask` uses allow-listed intents against one DB snapshot and falls back to deterministic `db_grounded` responses when AI providers are rate-limited.

## Key Engineering Trade-Offs

| Decision | Trade-off Chosen | Why |
|---|---|---|
| **Modular monolith** (`apps/api` + `apps/web` + `packages/*`) | Simpler ops & shared types over independent microservices | Fast iteration and clean module boundaries without distributed deployment overhead |
| **PostgreSQL + transactional outbox** | Extra write row per delivery vs fire-and-forget Pub/Sub | Guarantees replayable delivery history and zero lost events across reconnects |
| **Direct Neon endpoint for migrations** (`fly.toml`) | Derives non-pooled URL for `prisma migrate deploy` | Avoids PgBouncer `-pooler` advisory lock timeouts (`P1002`) while keeping runtime pooled |
| **`localStorage` JWT auth** | Cross-origin simplicity vs `HttpOnly` cookie CSRF/XSS isolation | Avoids cookie domain friction between Vercel and Fly.io; same-site proxy migration is planned |
| **Deterministic AI fallback (`db_grounded`)** | Less creative wording during provider `429` limits | Keeps Ask and commentary accurate, fast, and grounded without `503` outages |
| **Single 512 MB Fly machine** | Lower cost/headroom vs multi-machine HA | Bounded scorecard queries and Redis Pub/Sub wiring keep it ready to scale to dual-process/multi-node |
