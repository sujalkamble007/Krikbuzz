# Deployment architecture and platform guide

**Status:** Phase 15 verification is in progress. The project now uses Vercel for the frontend and Fly.io for the persistent API, simulator and WebSocket host. The current live URLs and measured results are in the [Phase 15 audit](PHASE_15_AUDIT.md). The topology options below preserve the original Phase 0 design analysis.

This document separates **assignment requirements** from the [original assignment](../ASSIGNMENT.md) and **project design choices/proposals** from the [implementation plan](../IMPLEMENTATION_PLAN.md), [system design](../architecture/SYSTEM_DESIGN.md), and [decision 0001](../decisions/0001-boundaries.md).

## 1. Proposed status vs verified deployment

> The following options were originally evaluated in Phase 0. Current deployment evidence and remaining same-origin verification are in the Phase 15 audit.
>
> - **Assignment requirements:** A single public HTTPS/WSS origin serving the web client, all ten HTTP contract routes under `/api/*`, and a native WebSocket hub at `/ws?matchId=<id>&since=<seq>`; an always-live `demo` match producing at least one ball every 3 seconds; 50 concurrent WebSocket clients receiving every ball within 1 second; persistent storage; and an LLM for commentary, Q&A, and moderation.
> - **Project choices/proposals:** Vercel (Next.js), Railway/Render/Fly.io (persistent backend processes), Neon (PostgreSQL), Upstash or Redis Cloud (managed Redis), Groq (LLM API), GitHub Actions (CI/CD), Sentry, and OpenTelemetry.
> - **Phase 1 gate:** Live HTTPS `/api/health` and native WSS `/ws` upgrade verification on the chosen public origin must pass before committing to the final hosting topology.
> - **Phase 6 gate:** Deployed 50-client × 100-delivery load testing (`< 1s` delivery, zero missing/duplicate/out-of-order deliveries) must pass before advancing past Phase 6.

## 2. Deployment architecture and topology options

```mermaid
flowchart TD
    Fans["Fans and evaluators (HTTPS / WSS)"] --> Edge["Single public origin (reverse proxy / router)"]
    Edge -->|"UI routes (/ and assets)"| Web["Vercel (Next.js frontend)"]
    Edge -->|"/api/* (REST)"| API["Always-on host: Railway / Render / Fly.io (NestJS API)"]
    Edge <-->|"/ws (native WebSocket)"| WS["Always-on host (WebSocket gateway)"]

    subgraph PersistentHost["Always-on backend host (separate processes)"]
        API
        WS
        Sim["Ball simulator (always-live demo)"]
        Outbox["Outbox publisher"]
        Worker["BullMQ AI workers"]
    end

    API --> PG[("Neon PostgreSQL")]
    WS --> PG
    Sim --> PG
    Outbox --> PG
    Worker --> PG

    API --> Redis[("Managed Redis: Upstash / Redis Cloud")]
    WS <--> Redis
    Outbox --> Redis
    Worker <--> Redis

    Worker --> Groq["Groq API (commentary / intent)"]
    API --> Groq
```

*Note:* During early phases (Phases 1–6), `API`, `WS`, `Sim`, and `Outbox` may run as separate services or cleanly separated processes on the same always-on host to simplify operations. Phase 12 scales `API`/`WS` horizontally to at least two instances backed by Redis Pub/Sub.

### Topology comparison

| Option | Routing path | Native `/ws` upgrade | Always-live `demo` & BullMQ | Single public origin | Verdict |
|---|---|---|---|---|---|
| **A. Vercel alone** | Vercel serves Next.js + serverless functions | **Unsupported** (no long-lived WS servers) | **Unsupported** (no persistent timers/workers) | Yes | Rejected |
| **B. Vercel + Railway with Vercel `/api/*` & `/ws` rewrites** | Vercel proxies to Railway | **Fails for `/ws`** (Vercel edge rewrites do not proxy native WS upgrades) | Supported on Railway | Partial (HTTP only; WSS breaks) | Rejected for `/ws` |
| **C. Upgrade-capable reverse proxy in front of Vercel + Railway** | Cloudflare Worker/Tunnel, Caddy, or Nginx routes `/api/*` & `/ws` → Railway and `/*` → Vercel | **Supported** (verify in Phase 1) | Supported on Railway | **Yes** | Recommended to test in Phase 1 |
| **D. Unified always-on origin (custom domain on Railway/Fly.io/Render)** | Backend host serves `/api/*` & `/ws` and proxies `/*` to Vercel (or hosts Next.js standalone) | **Supported** natively | Supported on host | **Yes** | Strong fallback / simplest upgrade path |

## 3. Vercel capability analysis and single-origin routing

### Why the backend cannot run solely on Vercel

Vercel Serverless Functions and Edge Functions are request-scoped and stateless:

1. **No persistent WebSocket server:** Native WebSocket (`ws`) hubs require long-lived TCP connections, in-memory room registries, ping/pong heartbeats, and stateful replay buffering. Serverless functions terminate after a response and cannot hold open 50+ persistent sockets for a live match.
2. **No always-live `demo` ball simulator:** The assignment requires `demo` to emit at least one ball every 3 seconds continuously, even with zero fans connected. Serverless cron jobs have minimum intervals far coarser than 2–3 seconds and cannot coordinate a sub-3-second loop with row locks.
3. **No BullMQ workers or outbox publisher:** BullMQ relies on persistent blocking Redis connections (`BRPOPLPUSH`/streams) and bounded concurrency. An outbox publisher needs a continuous polling/listening loop to relay committed PostgreSQL events to Redis Pub/Sub.

### Achieving a single public HTTPS/WSS origin

The [API contract](../api/API_CONTRACT.md) and [WebSocket protocol](../api/WEBSOCKET_PROTOCOL.md) require **one submitted origin** serving both HTTPS (`/api/*`) and WSS (`/ws?matchId=<id>&since=<seq>`). A separate backend URL (for example, `https://frontend.vercel.app` calling `wss://api.railway.app/ws`) does **not** satisfy the single-origin evaluator check.

- **Vercel rewrites limitation:** Rewriting `/api/*` in `next.config.*` or `vercel.json` works for standard HTTP requests, **but Vercel rewrites do not proxy native WebSocket `101 Switching Protocols` upgrades for `/ws`**.
- **Viable single-origin designs:**
  - **Unified reverse proxy (Option C):** Place an upgrade-capable edge/proxy (such as Caddy, Nginx, or Fly.io/Cloudflare routing) on the submitted custom domain. Forward `/api/*` and `/ws` (preserving `Upgrade`, `Connection`, `Host`, and query parameters) to the always-on backend, and forward all other paths to Vercel.
  - **Unified backend origin (Option D):** Point the submitted domain directly at the always-on host (Railway, Render, or Fly.io). Handle `/api/*` and `/ws` directly in NestJS with zero proxy hop for WebSockets, and either proxy UI paths to Vercel or run the Next.js standalone server alongside it.
- **Phase 1 feasibility test gate:** Before finalizing production topology, execute a live deployment probe on the exact submitted origin verifying:
  1. `GET https://<origin>/api/health` returns HTTP `200` with exact body `{"status":"ok"}`.
  2. `GET wss://<origin>/ws?matchId=demo&since=0` completes a native `101 Switching Protocols` upgrade, preserves query parameters, exchanges frames, and stays open across idle heartbeats.
  3. The provisional Phase 1 probe message `{ "type": "ready" }` (when used) is removed or bypassed cleanly before Phase 6 contract verification so the evaluator receives `ball` events directly.

## 4. Local infrastructure

The repository uses a **pnpm** workspace (`pnpm@10.20.0`, `node >= 22.0.0`) and **Turborepo** (`turbo.json`) covering `apps/*` and `packages/*`. Local stateful dependencies run in Docker Compose (`compose.yaml` at the repository root — paused Phase 1 scaffolding).

| Service | Image | Host binding | Container port | Health check | Persistent volume |
|---|---|---|---|---|---|
| `postgres` | `postgres:17-alpine` | `127.0.0.1:15432` | `5432` | `pg_isready -U krikbuzz -d krikbuzz` (`5s` interval, `3s` timeout, `12` retries) | `postgres_data` |
| `redis` | `redis:7-alpine` | `127.0.0.1:16379` | `6379` | `redis-cli ping` (`5s` interval, `3s` timeout, `12` retries) | `redis_data` |

Non-default host ports (`15432` and `16379`) bound to loopback (`127.0.0.1`) isolate Krikbuzz from any existing local PostgreSQL (`5432`) or Redis (`6379`) instances and prevent LAN exposure.

### Planned workspace commands (Phase 1+)

```sh
docker compose up -d
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm dev
```

Root scripts are orchestrated through `turbo.json`: `build` caches `dist/**` and `.next/**` (keyed on `BACKEND_ORIGIN` and `NODE_ENV`), `typecheck` depends on `^build`, `test` disables caching, and `dev` runs persistently without cache.

## 5. Environment variable reference

Never commit real credentials, tokens, or `.env` files. Use platform secret stores in staging and production, and copy `.env.example` locally. Public variables exposed to the browser must **never** contain secrets.

| Variable | Purpose | Required | Classification | Example placeholder |
|---|---|---|---|---|
| `PORT` | HTTP and WebSocket listen port for NestJS API | Yes (API) | Non-secret | `3001` |
| `NODE_ENV` | Runtime mode (`development`, `test`, `production`) | Yes | Non-secret | `production` |
| `LOG_LEVEL` | Pino structured log threshold | Optional (default `info`) | Non-secret | `info` |
| `DATABASE_URL` | PostgreSQL connection string (pooled in production on Neon) | Yes | **Secret** | `postgresql://<user>:<password>@<host>:5432/<db>?sslmode=require` |
| `DATABASE_DIRECT_URL` | Direct (non-pooled) PostgreSQL URL for Prisma migrations (Neon) | Yes (migrations) | **Secret** | `postgresql://<user>:<password>@<direct-host>:5432/<db>?sslmode=require` |
| `REDIS_URL` | Redis connection URL for Pub/Sub, rate limiting, and BullMQ (`rediss://` in prod) | Yes | **Secret** | `rediss://default:<password>@<redis-host>:<port>` |
| `CORS_ORIGINS` | Comma-separated allowlist for CORS and browser WS `Origin` validation | Yes (API) | Non-secret | `https://krikbuzz.example.com` |
| `BACKEND_ORIGIN` | Backend HTTPS origin consumed at frontend build time for rewrites/proxy | Yes (Web build) | Public (build-time) | `https://api.krikbuzz.example.com` |
| `JWT_SECRET` | Signing key for bearer JWTs (Phase 3+) | Yes (Phase 3+) | **Secret** | `<random-256-bit-secret>` |
| `JWT_EXPIRES_IN` | Bearer token TTL (Phase 3+) | Optional (Phase 3+) | Non-secret | `24h` |
| `ADMIN_EMAIL` | Seed/provisioned admin email (Phase 3+, protected path only) | Optional (Phase 3+) | **Secret** | `admin@example.com` |
| `ADMIN_PASSWORD` | Seed/provisioned admin password (Phase 3+, hashed with Argon2id) | Optional (Phase 3+) | **Secret** | `<strong-admin-password>` |
| `GROQ_API_KEY` | Groq API credential for commentary, moderation, and intent classification (Phase 9+) | Yes (Phase 9+) | **Secret** | `gsk_<placeholder>` |
| `GROQ_MODEL` | Configured Groq model identifier (Phase 9+) | Optional (Phase 9+) | Non-secret | `<approved-groq-model>` |
| `SIMULATOR_INTERVAL_MS` | Target cadence between scheduled `demo` deliveries (Phase 5+) | Optional (default `2000`) | Non-secret | `2000` |
| `SENTRY_DSN` | Server error reporting DSN (Phase 13+) | Optional (Phase 13+) | **Secret** | `https://<key>@<org>.ingest.sentry.io/<project>` |
| `NEXT_PUBLIC_SENTRY_DSN` | Browser error reporting DSN (Phase 13+) | Optional (Phase 13+) | Public | `https://<key>@<org>.ingest.sentry.io/<project>` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | OpenTelemetry collector endpoint (Phase 13+) | Optional (Phase 13+) | Non-secret | `https://otel.example.com` |
| `OTEL_EXPORTER_OTLP_HEADERS` | Auth headers for OTLP export (Phase 13+) | Optional (Phase 13+) | **Secret** | `authorization=Bearer <token>` |

*Note:* Only `PORT`, `DATABASE_URL`, `REDIS_URL`, `CORS_ORIGINS`, `LOG_LEVEL`, and `BACKEND_ORIGIN` appear in the current `.env.example`. All Phase 3+ variables above are proposed additions for their owning phases.

## 6. CI/CD pipeline design (proposed GitHub Actions)

No active `.github/workflows` files exist yet in Phase 0. The proposed pipeline runs on every pull request and push to `main`:

```mermaid
flowchart LR
    Checkout["Checkout + pnpm cache"] --> Quality["Lint + format check + typecheck"]
    Quality --> Unit["Unit tests (pure engine, services)"]
    Quality --> Audit["Dependency audit + secret scan"]
    Unit --> Integration["Integration tests (Postgres 17 + Redis 7 services)"]
    Integration --> Contract["Contract tests (HTTP + WS replay)"]
    Contract --> Build["Production build (web, api, simulator, worker)"]
    Build --> Gate{"Main branch & checks green?"}
    Gate -->|Yes| Deploy["Deploy migrations -> backend -> frontend"]
    Deploy --> Smoke["Post-deploy smoke (HTTPS health + WSS upgrade)"]
```

| Stage | Key actions | Gate |
|---|---|---|
| **Static quality** | `pnpm format:check`, `pnpm lint`, `pnpm typecheck` | Fail fast on any error |
| **Unit tests** | Jest tests including `packages/cricket-engine` (≥ 95% branch coverage target) | Required before build |
| **Integration tests** | Ephemeral GitHub Actions `postgres:17-alpine` and `redis:7-alpine` service containers; run Prisma migrations, seed, concurrency, and outbox tests | Required before deploy |
| **Contract tests** | Supertest HTTP envelope checks + native `ws` replay ordering checks against ephemeral stack | Required before deploy |
| **Build** | `pnpm build` with `NODE_ENV=production` and non-secret placeholder `BACKEND_ORIGIN` | Required before deploy |
| **Security audit** | `pnpm audit --prod` (high/critical threshold), secret scanning, and review of committed lockfile | Block critical/secret findings |
| **Deployment gate** | Run only on `main` after all checks pass: apply forward migrations (`prisma migrate deploy`), roll backend/simulator/worker, deploy frontend, then verify `GET /api/health` and WSS upgrade | Auto-alert / halt on smoke failure |

## 7. Production deployment checklist

Execute this checklist in Phase 15 (and applicable subset in Phase 1 and Phase 6):

- [ ] **Neon PostgreSQL:** Provision database, enable TLS (`sslmode=require`), configure both pooled (`DATABASE_URL`) and direct (`DATABASE_DIRECT_URL`) URLs, and size connection pool for API + WS + simulator + workers.
- [ ] **Database migrations:** Run `prisma migrate deploy` using `DATABASE_DIRECT_URL` **before** switching traffic to new backend revisions. Confirm zero destructive pending migrations.
- [ ] **Idempotent `demo` seed:** Run the seed script twice and confirm `demo`, teams, and players exist exactly once without duplicating rows or resetting `seq`.
- [ ] **Managed Redis:** Provision TLS-enabled Redis (`rediss://`) with eviction policy safe for BullMQ (`noeviction` recommended so queued commentary jobs are never silently evicted). Verify memory limits and connection count.
- [ ] **Always-on backend host:** Deploy API/WS, simulator, outbox publisher, and BullMQ worker with auto-restart enabled, sleep/scale-to-zero **disabled**, and explicit memory/CPU limits.
- [ ] **Graceful shutdown for WebSocket clients:** Handle `SIGTERM` by stopping acceptance of new connections, closing existing sockets with close code `1001` (Going Away), draining in-flight transactions/outbox batches, closing Redis and Prisma pools, and exiting within the host grace period (clients reconnect and replay from their last `seq`).
- [ ] **Evaluator access without protection:** Disable **Vercel Deployment Protection** (password/SSO/Vercel Auth) on the production domain and confirm unauthenticated evaluators can hit `/`, `GET /api/health`, `GET /api/matches`, `GET /api/matches/demo/balls?since=0`, and `wss://<origin>/ws?matchId=demo&since=0`.
- [ ] **Environment & secrets audit:** Verify `CORS_ORIGINS` matches the exact submitted public origin, `JWT_SECRET` is unique and high entropy, no secrets appear in `NEXT_PUBLIC_*` vars, and `NODE_ENV=production` hides stack traces.
- [ ] **Observability wiring:** Configure Pino JSON logs with secret redaction, Sentry DSNs (with PII scrubbing), and OpenTelemetry metrics/traces for connected clients, fan-out latency, delivery spacing, replay duration, sequence gaps, DB query duration, BullMQ depth, Groq latency/failures, memory, and event-loop lag.
- [ ] **Post-deploy verification:** Record exact Git commit SHA, public origin URL, contract test output, continuous `demo` cadence check, and Phase 6 50-client × 100-delivery load test results.

## 8. Limitations, free-tier risks, and mitigations

| Risk / Constraint | Impact | Concrete mitigation |
|---|---|---|
| **Host sleep / scale-to-zero (Render free tier, Railway sleep, Fly.io auto-stop)** | Stops the `demo` simulator, causing gaps > 3s and dropped WebSockets; cold starts take 10–60s | Disable sleep/auto-stop on the simulator and WS host; choose an always-on plan or keep `min_machines_running = 1`. Verify uptime before evaluation. |
| **Neon compute suspend & cold start** | First DB query after idle pauses can add 0.5–3s latency, risking the 3s simulator ceiling | While the `demo` simulator runs every ~2s, it keeps Neon compute active continuously. Monitor Neon compute-hour quota so free-tier hours are not exhausted mid-evaluation. |
| **Redis free-tier command/connection limits (e.g. Upstash)** | 50 WS clients + BullMQ polling + sliding-window chat rate limits + outbox can burn through daily command caps quickly | Prefer a Redis plan with generous/unlimited commands and persistent TCP connections for Pub/Sub & BullMQ (or Redis Cloud). Tune BullMQ stall/polling intervals and keep outbox publish batched. |
| **Groq API rate limits / transient outages** | Delayed or failed commentary and moderation calls | Decouple commentary completely via outbox + BullMQ with bounded concurrency, exponential retry, and factual temporary lines. Fail closed (HTTP `503`) on moderation outages so abusive chat never bypasses review. |
| **Single-instance memory / event-loop lag** | High fan-out bursts or slow clients degrade `< 1s` delivery target | Enforce per-socket outbound buffer limits, disconnect overloaded clients (`1013`) so they replay from DB, and avoid blocking synchronous work in the event loop. |
| **Vercel hobby/free bandwidth & build limits** | Unexpected throttling on static assets or builds | Keep Next.js bundles lean, cache static assets aggressively, and avoid proxying high-frequency live traffic through Vercel serverless invocations. |

## 9. Rollback procedures

### Application rollback

1. **Frontend (Vercel):** Promote the previous known-good deployment in Vercel (instant immutable rollback).
2. **Backend / Simulator / Worker (Railway/Render/Fly.io):** Roll back the service deployment to the previous immutable image/commit tag.
3. **Smoke check:** Confirm `GET /api/health` returns `{"status":"ok"}`, `wss://<origin>/ws?matchId=demo&since=<seq>` upgrades and delivers balls, and connected clients seamlessly catch up via `since`.

### Forward-only database migration policy

- **Never** run destructive rollback SQL or edit/delete an applied migration in production.
- Author schema changes using the **expand-and-contract** pattern: add nullable columns/tables first, deploy code that handles both shapes, backfill, then make constraints required or drop deprecated columns in a later release.
- If a bad migration blocks the new release, roll back the **application** first (safe when expand-and-contract is followed), then ship a **new forward migration** to fix the schema.

### Simulator safety during rollback

- Because delivery sequence numbers (`seq`) are monotonically allocated in PostgreSQL transactions and protected by a match row lock, restarting or rolling back the simulator process **never resets `seq`** and cannot create duplicate deliveries for the same tick.
- During a brief rollback restart, the simulator pauses cleanly and resumes from the persisted `next_due_at` and match state without corrupting ongoing rounds.
- Pause only the simulator process (not the database) if an urgent schema fix requires quiescing writes; resume once health and migration checks pass.

## 10. Cross-document notes observed during review

1. **Local compose path:** [System design](../architecture/SYSTEM_DESIGN.md) mentions `infrastructure/docker` as a planned location for local containers, whereas the existing paused Phase 1 scaffolding places `compose.yaml` at the repository root.
2. **Paused Phase 1 scaffolding:** Although Phase 0 is documentation-only, the repository already contains paused Phase 1 files (`package.json`, `pnpm-lock.yaml`, `compose.yaml`, `.env.example`, `apps/`), as noted in the [API contract](../api/API_CONTRACT.md).
3. **Simulator cadence target vs limit:** The [assignment](../ASSIGNMENT.md) requires at least one ball every 3 seconds; the [implementation plan](../IMPLEMENTATION_PLAN.md) and [requirements](../REQUIREMENTS.md) target ~2 seconds per ball with no gap exceeding 3 seconds.
4. **Provisional Phase 1 endpoints:** `GET /api/ready` and the WebSocket `{ "type": "ready" }` probe referenced in the [API contract](../api/API_CONTRACT.md) and [WebSocket protocol](../api/WEBSOCKET_PROTOCOL.md) are infrastructure extensions and not part of the assignment's required contract.
