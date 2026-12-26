<p align="center">
  <img src="apps/web/public/icon.svg" alt="Twelfthman logo" width="64" height="64" />
</p>

<h1 align="center">Twelfthman (Krikbuzz Live)</h1>

<p align="center">
  <strong>You're in the game.</strong> A real-time cricket match centre with live WebSocket scoring, AI commentary, grounded match Q&amp;A, over predictions, and moderated fan chat.
</p>

<p align="center">
  <a href="https://www.twelfthman.tech/">Live Demo</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="DESIGN.md">Design System</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="https://github.com/sujalkamble007/Krikbuzz/issues">Issues</a>
</p>

---

## Why Twelfthman?

A missed ball can change a chase or close a prediction window. Twelfthman records every delivery in order so reconnecting fans can catch up, and the server decides when predictions close. Commentary runs separately so a slow AI provider cannot hold up scoring.

## Features

Open the [demo match](https://www.twelfthman.tech/matches/demo) to follow a simulated England–Australia fixture. Watch the score change ball by ball, check the batting and bowling figures, then ask who took the last wicket. Sign in to predict the next over or join fan chat.

<p>
  <img src="docs/screenshots/live.png" alt="Twelfthman live match centre with the current score and ball-by-ball feed" width="49%" />
  <img src="docs/screenshots/scorecard.png" alt="Twelfthman scorecard with individual batting figures" width="49%" />
</p>

- **Real-time ball-by-ball scoreboard** — Persistent, monotonically increasing delivery sequences over WebSockets with ordered REST replay on reconnect, a stall watchdog, and `Live` / `Catching up` / `Reconnecting` / `Offline` states.
- **Full scorecard & Teams view** — Live batting/bowling figures, Fall of Wickets, and playing XIs (England vs Australia fourth Test demo fixture with bundled portraits).
- **Grounded AI commentary & innings summaries** — Asynchronous commentary generation via Groq, Gemini or OpenRouter with deterministic factual fallback, validation against recorded ball data, and automatic three-highlight innings summaries.
- **Ask the Match** — Answers match questions strictly from persisted match data (allow-listed intents + validation). Falls back gracefully to conversational DB-grounded answers with a `DB-grounded` badge when AI providers are rate-limited. Supports Voice Ask where available.
- **Over predictions & leaderboard** — Server-authoritative prediction windows, locking on the opening delivery (including wides/no-balls), duplicate protection, and idempotent scoring.
- **Moderated fan chat** — Groq moderation or local rules when unconfigured, applied before saving or broadcasting messages, safe draft preservation on failures, and shared Redis sliding-window rate limiting.
- **Offline PWA & Web Push** — Installable shell, IndexedDB scorecard snapshots for offline viewing, and authenticated opt-in wicket push alerts (VAPID).
- **Hinglish broadcast tone & FX** — Natural Hinglish UI copy and broadcast taglines, light/dark themes, reduced-motion support, and user-gesture-gated Web Audio cricket sounds with a mute toggle.

## Quick Start

Use Node.js 22.18+ on the 22.x line or Node.js 24, pnpm 10.20.0, and Docker Compose v2. The full test command also needs Python 3. The simulator runs without external provider keys.

### 1. Install the workspace

```bash
git clone https://github.com/sujalkamble007/Krikbuzz.git
cd Krikbuzz
corepack enable
pnpm install --frozen-lockfile
```

### 2. Create a local environment

Run once from the repository root. This creates a private `.env` with a fresh JWT signing secret and refuses to overwrite an existing file. Keep local credentials out of Git.

```bash
node -e 'const fs = require("node:fs")
const secret = require("node:crypto").randomBytes(32).toString("hex")
const template = fs.readFileSync(".env.example", "utf8")
fs.writeFileSync(".env", template.replace(/^JWT_SECRET=.*$/m, "JWT_SECRET=" + secret), { flag: "wx", mode: 0o600 })'
```

### 3. Export the service URLs

Repeat these exports in each new terminal before running Prisma or tests. Use dedicated local services. Integration tests write data. The Compose defaults bind PostgreSQL to port `15432` and Redis to `16379` on loopback.

```bash
export DATABASE_URL="$(node -p 'require("node:util").parseEnv(require("node:fs").readFileSync(".env", "utf8")).DATABASE_URL')"
export REDIS_URL="$(node -p 'require("node:util").parseEnv(require("node:fs").readFileSync(".env", "utf8")).REDIS_URL')"
```

### 4. Prepare the database and start both apps

The database build generates the Prisma client. Build both shared packages before starting the NestJS watcher.

```bash
docker compose up -d --wait
pnpm --filter @krikbuzz/database --filter @krikbuzz/cricket-engine build
pnpm --filter @krikbuzz/database db:migrate
pnpm --filter @krikbuzz/database db:seed
pnpm dev
```

Open [the local demo](http://127.0.0.1:3000/matches/demo). The [health endpoint](http://127.0.0.1:3001/api/health) should return `{"status":"ok"}`. Check [readiness](http://127.0.0.1:3001/api/ready) if the match does not load. Stop the watchers with Ctrl+C and run `docker compose stop` to stop the services while retaining data.

## Self-Hosting & Deployment

See the [deployment guide](docs/deployment/DEPLOYMENT.md) and [Fly gateway guide](docs/deployment/FLY_GATEWAY.md) for the reference configuration.

- **Frontend (`apps/web`):** Vercel (set `BACKEND_ORIGIN` at build time to your API HTTPS origin)
- **Backend (`apps/api`):** Fly.io using [`Dockerfile.api`](Dockerfile.api) and [`fly.toml`](fly.toml) (optional multi-process Caddy gateway in `infrastructure/gateway/`)
- **Database:** PostgreSQL 17 (e.g., Neon)
- **Cache / Pub-Sub / Rate limit:** Redis 7 (e.g., Upstash, with optional `REDIS_FALLBACK_URL`)

## Environment Variables

Use [`.env.example`](.env.example) as a development template. Generate separate credentials for each deployment and keep provider keys on the API server.

| Variable | Required | Purpose |
|---|---|---|
| `PORT` | No (default `3001`) | API listen port |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `REDIS_URL` | Yes | Primary Redis connection string |
| `REDIS_FALLBACK_URL` | No | Backup Redis URL when primary hits quota/errors |
| `CORS_ORIGINS` | Yes | Comma-separated allowed frontend origins |
| `BACKEND_ORIGIN` | For hosted builds | API origin for Next.js rewrites and direct production WebSockets |
| `NEXT_PUBLIC_SITE_URL` | No | Canonical site URL for metadata/sitemap |
| `JWT_SECRET` | Yes | Random 32+ character signing secret |
| `JWT_EXPIRES_IN` | No (default `1h`) | JWT token TTL |
| `ADMIN_SIMULATION_MATCH_IDS` | No (default `demo`) | Match IDs allowed for admin simulation |
| `ADMIN_PROVISION_SECRET` | No | Enables `/operator/provision` admin bootstrap (24+ chars) |
| `GROQ_API_KEY`, `GROQ_API_KEY1`, `GROQ_API_KEY2` | No | Groq keys for AI commentary, Ask, and moderation |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_DAILY_LIMIT` | No | Optional Gemini commentary provider with daily cap |
| `OPENROUTER_API_KEY`, `OPENROUTER_COMMENTARY_MODELS` | No | Optional OpenRouter free-model fallback |
| `COMMENTARY_AI_RATIO`, `GROQ_MIN_INTERVAL_MS` | No | AI commentary sampling and pacing controls |
| `CRICAPI_KEY`, `SPORTMONKS_API_TOKEN` | No | Optional external live cricket feed providers |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | No | Optional Web Push wicket notifications |
| `API_DUAL_PROCESS` | No | Set `true` only behind the Caddy dual-process gateway |

## Scripts

| Command | Purpose |
|---|---|
| `pnpm dev` | Start API and web apps in development mode |
| `pnpm build` | Build all workspace packages |
| `pnpm lint` | Run ESLint across workspaces |
| `pnpm typecheck` | Run TypeScript type checks across workspaces |
| `pnpm test` | Run engine, web, database and API tests, then verify the documentation with Python 3 |
| `pnpm format` / `pnpm format:check` | Format or verify Prettier formatting |
| `pnpm --filter @krikbuzz/cricket-engine test` | Run pure cricket-rules unit tests |
| `pnpm --filter @krikbuzz/web test` | Run frontend unit tests |
| `pnpm --filter @krikbuzz/database db:migrate` | Apply Prisma migrations |
| `pnpm --filter @krikbuzz/database db:seed` | Seed the demo match and squads |

## Tech Stack

- **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS 4, Web Audio API, Service Worker + IndexedDB
- **Backend:** NestJS 11, TypeScript, `ws` (WebSockets), BullMQ, Zod, Pino structured logging, Argon2, JWT
- **Data:** PostgreSQL 17 (Prisma), Redis 7 (`ioredis`)
- **Domain:** Pure TypeScript cricket scoring engine (`packages/cricket-engine`)
- **Tooling:** pnpm workspaces, Turborepo, Jest, Node test runner, ESLint, Prettier, Docker Compose, GitHub Actions

## Troubleshooting

- **Port `3000` already in use (`EADDRINUSE`):** Identify the listener with `lsof -nP -iTCP:3000 -sTCP:LISTEN`. Stop it if safe before running `pnpm dev`.
- **Turbopack loopback error in restricted sandboxes:** Build with `pnpm --filter @krikbuzz/web exec next build --webpack`.
- **Redis quota exhausted:** Configure `REDIS_FALLBACK_URL` in `.env` / hosting secrets so the API fails over cleanly.
- **Database connection or missing Prisma client:** Ensure Docker services are running (`docker compose up -d`), then run `pnpm --filter @krikbuzz/database db:generate && pnpm --filter @krikbuzz/database db:migrate`.
- **No AI commentary / Ask shows `DB-grounded`:** Expected when AI provider keys are unset or rate-limited; match delivery and Q&A stay fully functional from recorded match data.

## Test Logins & Access

- **Fan account (self-service):** Open `/signup` on the live site (or locally at `http://localhost:3000/signup`) to create a fan account immediately and test predictions, chat, Ask, and opt-in wicket push alerts.
- **Admin account:** Admin provisioning is intentionally restricted to the operator flow (`ADMIN_PROVISION_SECRET` via `/operator/provision`). No real admin passwords are committed to this repository.

## Feature Status

| Feature | Status | Notes |
|---|---|---|
| Live WebSocket scoring & REST replay | Working | Monotonic `seq`, stall watchdog, reconnect recovery |
| Scorecard & Teams view | Working | England vs Australia fourth Test demo fixture with portraits |
| Over predictions & leaderboard | Working | Server-locked on opening delivery (incl. wides/no-balls) |
| Moderated fan chat | Working | AI moderation pre-write + Redis sliding-window rate limit |
| AI commentary & innings summaries | Working | Async generation with grounded factual fallback when rate-limited |
| Ask the Match (incl. Voice Ask) | Working | Allow-listed DB intents + `DB-grounded` badge on AI fallback |
| Offline PWA & Web Push | Working | IndexedDB scorecard snapshot + VAPID opt-in wicket alerts |
| External live cricket feed | Optional | Requires `CRICAPI_KEY` or `SPORTMONKS_API_TOKEN` |
| Same-site `HttpOnly` cookie auth | Planned | Currently uses JWT Bearer tokens for Vercel ↔ Fly cross-origin calls |

## AI Usage Log

- **Runtime AI providers:** Groq, Google Gemini, and OpenRouter are used optionally for commentary wording, Ask phrasing, innings summaries, and chat moderation. All outputs are validated against recorded database state, with deterministic DB-grounded fallback when providers are unavailable or rate-limited (`429`).
- **Development assistance:** AI coding assistants were used during implementation, auditing, documentation drafting, and Playwright/test verification. All changes were reviewed, tested, and verified in CI before merging.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [SECURITY.md](SECURITY.md). Architecture and design references live in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [DESIGN.md](DESIGN.md).

## Licence

The project code is licensed under the [MIT License](LICENSE). Third-party asset and provider notices are documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
