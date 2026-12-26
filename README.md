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

## Why This Exists

Cricket apps need to stay accurate and fast when hundreds of fans watch the same delivery: zero lost or out-of-order balls, safe reconnect replay, server-authoritative predictions, and AI features that never block the scoreboard or invent stats. Twelfthman is a modular monolith built to demonstrate those guarantees cleanly in production.

## Features

- **Real-time ball-by-ball scoreboard** — Persistent, monotonically increasing delivery sequences over WebSockets with ordered REST replay on reconnect, a stall watchdog, and `Live` / `Catching up` / `Reconnecting` / `Offline` states.
- **Full scorecard & Teams view** — Live batting/bowling figures, Fall of Wickets, and playing XIs (England vs Australia fourth Test demo fixture with bundled portraits).
- **Grounded AI commentary & innings summaries** — Asynchronous commentary generation via Groq / Gemini / OpenRouter with deterministic factual fallback, validation against recorded ball data, and automatic three-highlight innings summaries.
- **Ask the Match** — Answers match questions strictly from persisted match data (allow-listed intents + validation). Falls back gracefully to conversational DB-grounded answers with a `DB-grounded` badge when AI providers are rate-limited. Supports Voice Ask where available.
- **Over predictions & leaderboard** — Server-authoritative prediction windows, locking on the opening delivery (including wides/no-balls), duplicate protection, and idempotent scoring.
- **Moderated fan chat** — AI moderation before persistence/broadcast, safe draft preservation on failures, and shared Redis sliding-window rate limiting.
- **Offline PWA & Web Push** — Installable shell, IndexedDB scorecard snapshots for offline viewing, and authenticated opt-in wicket push alerts (VAPID).
- **Hinglish broadcast tone & FX** — Natural Hinglish UI copy and broadcast taglines, light/dark themes, reduced-motion support, and user-gesture-gated Web Audio cricket sounds with a mute toggle.

## Quick Start

### Prerequisites

- **Node.js** `>=22` (see [`.nvmrc`](.nvmrc))
- **pnpm** `10.20.0` (`corepack enable`)
- **Docker** (for local PostgreSQL 17 and Redis 7)

### Steps

```bash
git clone https://github.com/sujalkamble007/Krikbuzz.git
cd Krikbuzz
pnpm install --frozen-lockfile
cp .env.example .env
docker compose up -d
pnpm --filter @krikbuzz/database db:generate
pnpm --filter @krikbuzz/database db:migrate
pnpm --filter @krikbuzz/database db:seed
pnpm dev
```

- Web app: `http://localhost:3000`
- API: `http://localhost:3001/api`
- Health check: `http://localhost:3001/api/health`

## Self-Hosting & Deployment

The production reference deployment runs:

- **Frontend (`apps/web`):** Vercel (set `BACKEND_ORIGIN` at build time to your API HTTPS origin)
- **Backend (`apps/api`):** Fly.io using [`Dockerfile.api`](Dockerfile.api) and [`fly.toml`](fly.toml) (optional multi-process Caddy gateway in `infrastructure/gateway/`)
- **Database:** PostgreSQL 17 (e.g., Neon)
- **Cache / Pub-Sub / Rate limit:** Redis 7 (e.g., Upstash, with optional `REDIS_FALLBACK_URL`)

## Environment Variables

Copy [`.env.example`](.env.example) to `.env`. Never commit real credentials.

| Variable | Required | Purpose |
|---|---|---|
| `PORT` | Yes (default `3001`) | API listen port |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `REDIS_URL` | Yes | Primary Redis connection string |
| `REDIS_FALLBACK_URL` | No | Backup Redis URL when primary hits quota/errors |
| `CORS_ORIGINS` | Yes | Comma-separated allowed frontend origins |
| `BACKEND_ORIGIN` | Yes (web build) | API origin proxied by Next.js |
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
| `pnpm test` | Run workspace test suites |
| `pnpm format` / `pnpm format:check` | Format or verify Prettier formatting |
| `pnpm --filter @krikbuzz/cricket-engine test` | Run pure cricket-rules unit tests |
| `node --test apps/web/test/*.test.mjs` | Run frontend unit tests |
| `pnpm --filter @krikbuzz/database db:migrate` | Apply Prisma migrations |
| `pnpm --filter @krikbuzz/database db:seed` | Seed the demo match and squads |

## Tech Stack

- **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS 4, Web Audio API, Service Worker + IndexedDB
- **Backend:** NestJS 11, TypeScript, `ws` (WebSockets), BullMQ, Zod, Pino structured logging, Argon2, JWT
- **Data:** PostgreSQL 17 (Prisma), Redis 7 (`ioredis`)
- **Domain:** Pure TypeScript cricket scoring engine (`packages/cricket-engine`)
- **Tooling:** pnpm workspaces, Turborepo, Jest, Node test runner, ESLint, Prettier, Docker Compose, GitHub Actions

## Troubleshooting

- **Port `3000` already in use (`EADDRINUSE`):** Stop the existing process (`lsof -ti :3000`) before running `pnpm dev`.
- **Turbopack loopback error in restricted sandboxes:** Build with `pnpm --filter @krikbuzz/web exec next build --webpack`.
- **Redis quota exhausted:** Configure `REDIS_FALLBACK_URL` in `.env` / hosting secrets so the API fails over cleanly.
- **Database connection or missing Prisma client:** Ensure Docker services are running (`docker compose up -d`), then run `pnpm --filter @krikbuzz/database db:generate && pnpm --filter @krikbuzz/database db:migrate`.
- **No AI commentary / Ask shows `DB-grounded`:** Expected when AI provider keys are unset or rate-limited; match delivery and Q&A stay fully functional from recorded match data.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [SECURITY.md](SECURITY.md). Architecture and design references live in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [DESIGN.md](DESIGN.md).

## License

No open-source license has been selected yet; all rights are reserved by the author until a `LICENSE` file is added. Third-party asset and provider notices are documented in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
