# Deployment architecture and platform guide

**Status:** Phase 15 verification is in progress. The project now uses Vercel for the frontend and Fly.io for the persistent API, simulator and WebSocket host. The current live URLs and measured results are in the [Phase 15 audit](../archive/PHASE_15_AUDIT.md). The topology options below preserve the original Phase 0 design analysis.

This document separates **assignment requirements** from the [original assignment](../ASSIGNMENT.md) and **project design choices/proposals** from the [implementation plan](../archive/IMPLEMENTATION_PLAN.md), [system design](../architecture/SYSTEM_DESIGN.md), and [decision 0001](../decisions/0001-boundaries.md).

## 1. Live production stack vs assignment requirements

> The current live production stack and verification status are tracked in [Phase 15 audit](../archive/PHASE_15_AUDIT.md).
>
> | Layer | Provider / Config | Region / Details |
> |---|---|---|
> | **Frontend** | Vercel (Next.js) | `www.twelfthman.tech`, `twelfthman.tech`, `krikbuzz-omega.vercel.app` |
> | **Backend / WS / Simulator** | Fly.io (`fly.toml`, `Dockerfile.api`) | `sin` (Singapore), 512 MB shared CPU, `auto_stop_machines = "off"`, `min_machines_running = 1` |
> | **PostgreSQL** | Neon PostgreSQL 17 | `aws-ap-southeast-1`, pooled `DATABASE_URL` + direct `DATABASE_DIRECT_URL` |
> | **Redis** | Upstash Redis | `ap-southeast-1`, TLS (`rediss://`) |
> | **CI** | GitHub Actions (`.github/workflows/ci.yml`) | Active and green on `c89df26` / `3ca3676` |
>
> - **Assignment requirements:** A single public HTTPS/WSS origin serving the web client, all ten HTTP contract routes under `/api/*`, and a native WebSocket hub at `/ws?matchId=<id>&since=<seq>`; an always-live `demo` match producing at least one ball every 3 seconds; 50 concurrent WebSocket clients receiving every ball within 1 second; persistent storage; and an LLM for commentary, Q&A, and moderation.
> - **Remaining blockers:** Coordinated credential rotation and single-origin gateway routing (Vercel rewrites cannot upgrade native WebSockets).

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

The repository uses a **pnpm** workspace (`pnpm@10.20.0`, `node >= 22.0.0`) and **Turborepo** (`turbo.json`) covering `apps/*` and `packages/*`. Local stateful dependencies run in Docker Compose (`compose.yaml` at the repository root).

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

### Provision a dedicated administrator

Public signup creates a fan account. Fans and administrators both use the normal `/login` page. An operator can create a new administrator using the backend-only `ADMIN_PROVISION_SECRET` (at least 24 characters). Use a unique email and a strong password. Provisioning refuses an existing email, preserving its current role and password.

After configuring the secret in the backend secret store and deploying the M1 changes, run the following from the repository root in your own terminal:

```sh
bash apps/api/scripts/provision-admin.sh https://krikbuzz-live-api-sujal.fly.dev
```

The command prompts for the name, new email, password twice and provisioning secret. The password and secret inputs are hidden. For local testing, omit the URL and start the local API with the same secret configured. Sign in with the account on the shared login page and check the Admin badge, then open the demo match and verify the simulation controls. A fan account must receive HTTP 403 for simulation and an unauthenticated request HTTP 401. Coordinate a single live simulation with the operator before invoking it. If the provisioning secret is unavailable, use the hosting secret store to configure a new one with the operator's approval.

| Variable | Purpose | Required | Classification | Example placeholder |
|---|---|---|---|---|
| `PORT` | HTTP and WebSocket listen port for NestJS API | Yes (API) | Non-secret | `3001` |
| `NODE_ENV` | Runtime mode (`development`, `test`, `production`) | Yes | Non-secret | `production` |
| `LOG_LEVEL` | Pino structured log threshold | Optional (default `info`) | Non-secret | `info` |
| `DATABASE_URL` | PostgreSQL connection string (pooled in production on Neon) | Yes | **Secret** | `postgresql://<user>:<password>@<host>:5432/<db>?sslmode=require` |
| `DATABASE_DIRECT_URL` | Direct (non-pooled) PostgreSQL URL for Prisma migrations (Neon) | Yes (migrations) | **Secret** | `postgresql://<user>:<password>@<direct-host>:5432/<db>?sslmode=require` |
| `REDIS_URL` | Redis connection URL for Pub/Sub, rate limiting, and BullMQ (`rediss://` in prod) | Yes | **Secret** | `rediss://default:<password>@<redis-host>:<port>` |
| `CORS_ORIGINS` | Comma-separated allowlist for CORS and browser WS `Origin` validation | Yes (API) | Non-secret | `https://www.twelfthman.tech,https://twelfthman.tech,https://krikbuzz-omega.vercel.app` |
| `BACKEND_ORIGIN` | Backend HTTPS origin consumed at frontend build time for rewrites/proxy | Yes (Web build) | Public (build-time) | `https://krikbuzz-live-api-sujal.fly.dev` |
| `NEXT_PUBLIC_WS_ORIGIN` | Direct WSS origin auto-exposed by `apps/web/next.config.ts` from HTTPS `BACKEND_ORIGIN` | Yes (Web) | Public | `https://krikbuzz-live-api-sujal.fly.dev` |
| `JWT_SECRET` | Signing key for bearer JWTs | Yes | **Secret** | `<random-256-bit-secret>` |
| `JWT_EXPIRES_IN` | Bearer token TTL | Optional (default `1h`) | Non-secret | `1h` |
| `ADMIN_PROVISION_SECRET` | Shared secret for `POST /api/auth/admin/provision` | Yes (admin bootstrap) | **Secret** | `<random-secret>` |
| `ADMIN_SIMULATION_MATCH_IDS` | Allowed interactive simulation match IDs | Optional (default `demo`) | Non-secret | `demo` |
| `GROQ_API_KEY` | Primary Groq API credential for commentary, moderation, and intent classification | Yes | **Secret** | `gsk_<placeholder>` |
| `GROQ_API_KEY_1` / `GROQ_API_KEY_2` | Optional fallback/rotated Groq API credentials | Optional | **Secret** | `gsk_<placeholder>` |
| `GROQ_MODERATION_MODEL` | Groq model for chat moderation | Optional | Non-secret | `<approved-groq-model>` |
| `GROQ_COMMENTARY_MODEL` | Groq model for asynchronous ball commentary | Optional | Non-secret | `<approved-groq-model>` |
| `GROQ_ASK_MODEL` | Groq model for Ask the Match intent classification | Optional | Non-secret | `<approved-groq-model>` |
| `SIMULATOR_ENABLED` | Enable always-live `demo` ball simulator | Yes (API) | Non-secret | `true` |
| `SIMULATOR_INTERVAL_MS` | Target cadence between scheduled `demo` deliveries | Optional (default `2000`) | Non-secret | `2000` |
| `MATCH_MAX_OVERS` | Overs per innings before innings/round transition | Optional (default `20`) | Non-secret | `20` |
| `COMMENTARY_WORKER_ENABLED` | Enable in-process BullMQ commentary worker | Optional | Non-secret | `true` |
| `REDIS_PUBSUB_ENABLED` | Enable Redis Pub/Sub realtime fan-out | Optional | Non-secret | `true` |
| `TRUST_LOOPBACK_PROXY` | Trust loopback proxy headers (for `fly.toml` reverse proxy) | Optional | Non-secret | `true` |
| `SENTRY_DSN` | Server error reporting DSN | Optional | **Secret** | `https://<key>@<org>.ingest.sentry.io/<project>` |
| `NEXT_PUBLIC_SENTRY_DSN` | Browser error reporting DSN | Optional | Public | `https://<key>@<org>.ingest.sentry.io/<project>` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | OpenTelemetry collector endpoint | Optional | Non-secret | `https://otel.example.com` |
| `OTEL_EXPORTER_OTLP_HEADERS` | Auth headers for OTLP export | Optional | **Secret** | `authorization=Bearer <token>` |

*Note:* `apps/web/next.config.ts` automatically sets `NEXT_PUBLIC_WS_ORIGIN` when `BACKEND_ORIGIN` is HTTPS so the browser upgrades WebSockets directly against Fly.io.

## 6. CI/CD pipeline (GitHub Actions)

`.github/workflows/ci.yml` is active and green on `c89df26` and `3ca3676` (including Prisma client generation and isolated Postgres 17 / Redis 7 migration and seed steps). The pipeline runs on every pull request and push to `main`:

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

- [x] **Neon PostgreSQL:** Provisioned in `aws-ap-southeast-1` with TLS (`sslmode=require`), pooled (`DATABASE_URL`), and direct (`DATABASE_DIRECT_URL`) URLs.
- [x] **Database migrations:** Applied via `prisma migrate deploy` using `DATABASE_DIRECT_URL` before traffic switches.
- [x] **Idempotent `demo` seed:** `demo` match verified live via `GET /api/matches` and `GET /api/matches/demo/balls?since=0`.
- [x] **Managed Redis:** Provisioned on Upstash (`ap-southeast-1`, TLS `rediss://`).
- [x] **Always-on backend host:** Deployed on Fly.io (`sin`, 512 MB, `Dockerfile.api`, `fly.toml`, `auto_stop_machines = "off"`, `min_machines_running = 1`).
- [x] **Graceful shutdown for WebSocket clients:** `SIGTERM` configured with `kill_timeout = 30` in `fly.toml`.
- [x] **Evaluator access without protection:** Public frontend and API routes return HTTP 200 without auth gates.
- [ ] **Credential rotation:** Rotate Groq, Neon, Upstash, and JWT secrets per [Phase 15 audit](../archive/PHASE_15_AUDIT.md).
- [ ] **Single-origin gateway:** Serve frontend `/`, `/api/*`, and native WSS `/ws` from one public origin (Vercel rewrites cannot upgrade native WebSockets).
- [x] **Observability baseline:** `GET /api/metrics` live with uptime, RSS memory, event-loop lag, and realtime stats; Pino structured logs active.
- [x] **Post-deploy verification:** 50-client × 100-ball deployed WSS run recorded in [Phase 15 audit](../archive/PHASE_15_AUDIT.md) (5,000/5,000 receipts; strict `<1s` max latency remains under investigation).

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
2. **Implemented Phase 1–15 stack:** The repository now contains the full workspace, active `.github/workflows/ci.yml`, `fly.toml`, and `Dockerfile.api`. The provisional Phase 1 WebSocket `{ "type": "ready" }` probe was deleted in Phase 13.
3. **Simulator cadence target vs limit:** The [assignment](../ASSIGNMENT.md) requires at least one ball every 3 seconds; the [implementation plan](../archive/IMPLEMENTATION_PLAN.md) and [requirements](../REQUIREMENTS.md) target ~2 seconds per ball with no gap exceeding 3 seconds.
4. **Provisional Phase 1 health extension:** `GET /api/ready` and `GET /api/metrics` are infrastructure extensions and not part of the assignment's ten required HTTP routes.
