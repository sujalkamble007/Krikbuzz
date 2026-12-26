# Architecture — Twelfthman (Krikbuzz Live)

Twelfthman is a **modular monolith** in a pnpm + Turborepo workspace. Next.js renders the match centre. NestJS owns match writes, REST endpoints, WebSocket rooms and background work. PostgreSQL stores match history so a client can recover missed deliveries even after a socket disconnects.

Start with the [HTTP contract](api/API_CONTRACT.md) and [WebSocket protocol](api/WEBSOCKET_PROTOCOL.md) for payloads, or see the [system design](architecture/SYSTEM_DESIGN.md) and [database design](database/DATABASE_DESIGN.md) for diagrams.

## Repository Structure

```text
apps/
  api/                  NestJS 11 REST + WebSocket API
    src/
      config/           Environment validation
      health/           /api/health, /api/ready, /api/metrics
      http/             Safe centralized exception filter
      infrastructure/   DB, Redis failover, DI tokens
      modules/
        auth/           Signup, login, JWT guards, roles, admin provisioning
        matches/        Match list, balls replay, scorecard, simulator, outbox
        predictions/    Prediction locking, submission, settlement, leaderboard
        chat/           Moderated fan chat + Redis sliding-window rate limiter
        ai/             Commentary queue/generator, Ask classifier/answers, innings summaries
        feed/           Optional external CricAPI / Sportmonks live feed adapter
        push/           Authenticated Web Push (VAPID) subscriptions & alerts
        realtime/       WebSocket hub, Redis Pub/Sub bus, outbox relay
  web/                  Next.js 16 App Router frontend
    public/             PWA manifest, service worker, offline scorecard, font, portraits
    src/
      app/              Routes (/, /login, /signup, /matches/[id], /operator/provision, robots, sitemap)
      components/       Scoreboard, match feed, teams, predictions, chat, Ask, nav, theme
      lib/              Typed API/WS clients, FX audio, offline IndexedDB helpers
packages/
  cricket-engine/       Pure TypeScript cricket rules, scoring & formatting
  database/             Prisma schema, migrations, seed script, repository helpers
infrastructure/
  gateway/              Optional Caddy dual-process reverse proxy & start script
docs/
  api/                  HTTP & WebSocket contracts
  decisions/            Architecture Decision Records (ADRs 0001–0006)
  deployment/           Deployment, gateway, and operator provisioning guides
  testing/              Test strategy, results, and acceptance artifacts
  archive/              Historical Phase 0–19 planning and progress logs
```

## Core Data Flow

1. **Delivery write path:** A simulated or admin-triggered ball runs inside a database transaction via `matches.service.ts` using pure state transitions from `@krikbuzz/cricket-engine`. It persists the delivery with a monotonic sequence (`seq`) and writes an outbox event atomically.
2. **Real-time broadcast:** Committed balls are pushed immediately through `realtime-hub.service.ts` (and across processes via Redis Pub/Sub when `API_DUAL_PROCESS=true`). `outbox-relay.service.ts` handles durable retries for downstream consumers.
3. **Reconnect & replay:** Clients track the last accepted `seq`, fetch missed balls via ordered REST replay (`GET /api/matches/:id/balls?since=...`), deduplicate by `seq`, and only advance the cursor after validation succeeds. A stall watchdog detects silent feeds and triggers recovery.
4. **Scorecard & squads:** `GET /api/matches/:id/scorecard` aggregates the active/latest round plus persisted squad data in bounded queries to stay safe within tight memory limits (512 MB).

### Ordering and prediction rules

- Connect to `/ws?matchId=demo&since=<seq>` with the last accepted sequence. The hub buffers live events during replay. Preserve this order when changing either transport. A new round of `demo` continues the match sequence.
- The server closes predictions on the first delivery of the over, including wides and no-balls. A client countdown is only a display aid. Retries must preserve the original prediction and avoid awarding points twice.

## AI Architecture & Guardrails

- **Asynchronous commentary:** Generated off the simulator's critical path with provider pacing, cooldowns, and deterministic fallback. Generated text is validated against recorded ball facts (runs, wickets, overs, extras) before persistence.
- **Ask the Match:** Uses allow-listed intents (no model-generated SQL), injection/out-of-scope refusals, and a single consistent DB snapshot. Returns `source: "ai"` for AI-worded responses and `source: "db_grounded"` for deterministic conversational fallback.
- **Innings summaries:** Automatically triggered at innings completion to persist three verified highlights per innings.
- **Chat moderation:** Messages are moderated before persistence and broadcast; the user's draft is preserved on failure, and a shared Redis sliding window enforces per-user rate limits.

## Key Design Decisions

See [`docs/decisions/README.md`](decisions/README.md) for full ADRs:
- `0001` — Modular monolith boundaries
- `0002` — Transactional outbox & replayable delivery history
- `0003` — Server-authoritative prediction windows & settlement
- `0004` — Grounded, non-blocking AI boundaries
- `0005` — Shared match application command
- `0006` — Operator-only admin provisioning
