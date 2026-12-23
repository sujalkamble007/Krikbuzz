# Twelfthman · Krikbuzz Live

A mobile-first cricket match centre built around one continuously running match, `demo`. Fans will follow each delivery, reconnect without losing balls, predict the next over, chat and ask questions about recorded play.

**Phase 18 · Local redesign awaiting visual review** · [Progress and approval status](docs/PROGRESS.md)

The Next.js frontend and NestJS API are deployed and live with end-to-end verification across all three production frontend origins. Credential rotation and a single-origin reverse proxy gateway remain optional hardening items.

## Production URLs

- **Primary Frontend:** https://www.twelfthman.tech/
- **Apex Frontend:** https://twelfthman.tech/
- **Vercel Alias:** https://krikbuzz-omega.vercel.app
- **Backend API:** https://krikbuzz-live-api-sujal.fly.dev (Fly.io `sin`, 512MB, `Dockerfile.api`, `fly.toml`, `auto_stop_machines = "off"`)
- **Native WebSocket:** `wss://krikbuzz-live-api-sujal.fly.dev/ws?matchId=demo&since=<seq>` (all 3 browser origins verified `WSS OPEN OK`)
- **Database:** Neon PostgreSQL 17 (`aws-ap-southeast-1`, Singapore)
- **Redis:** Upstash Redis (`ap-southeast-1`, Singapore, `rediss://` TLS)

Vercel rewrites cannot upgrade native WebSocket connections, so `apps/web/next.config.ts` auto-exposes `NEXT_PUBLIC_WS_ORIGIN` from the HTTPS `BACKEND_ORIGIN` build variable for direct `wss://` connections to the Fly.io API.

## CI & Verification

- **GitHub Actions CI:** **GREEN** on `main` (`c89df26` / `3ca3676` — `db:generate`, `format:check`, `lint`, `typecheck`, `db:migrate` + `db:seed`, `test`, `build`).
- **Deployed 50-client WSS verification:**
  - **7-ball live burst** (`since=246`): `350/350` receipts, `0` missing/duplicate/out-of-order, `maxFanOutSpreadMs=621 ms`.
  - **100-ball sustained run** ([PHASE_15_AUDIT.md](docs/deployment/PHASE_15_AUDIT.md), `seq 2296–2395`): `5,000/5,000` receipts, `0` missing/duplicate/out-of-order, `p50=211 ms`, `p95=672 ms`, `p99=881 ms`, `max=1,415 ms` (tail latency reflects public-internet variance and clock skew).

## Walkthrough Notes

1. **How a reconnecting fan gets missed balls**
   The client persists `lastSeq` and reconnects to `/ws?matchId=<id>&since=<lastSeq>`. The server registers the socket in `mode: "replaying"` *before* querying the database, replays missed rows strictly in sequence order, drains any live events buffered into `pendingLive` during replay (deduplicating by `seq`), and then flips the socket to `mode: "live"`.
2. **How you stop the AI from inventing stats**
   The Ask endpoint uses the LLM strictly as an allow-listed intent classifier behind prompt-injection checks; every stat and number is computed deterministically from a single transactional DB snapshot. Commentary uses a facts-only prompt paired with a strict validator and a deterministic fallback. Moderation fails closed with HTTP `503` if the provider is unavailable.
3. **What breaks first at 100k fans**
   A single 512MB Fly.io instance with in-memory WebSocket rooms, the single Redis Pub/Sub channel `krikbuzz:match:events`, uncapped fresh WebSocket replays hitting PostgreSQL directly, in-memory `AskController`/login rate limiters, and the lack of a dedicated outbox relay worker.

## Start here

| If you want to… | Read |
|---|---|
| Read the original evaluator requirements | [Assignment](docs/ASSIGNMENT.md) |
| Understand the assignment, scoring and open questions | [Requirements](docs/REQUIREMENTS.md) |
| Find a phase, its deliverables and exit criteria | [Implementation plan](docs/IMPLEMENTATION_PLAN.md) |
| Trace a delivery from the simulator to a reconnecting fan | [System design and diagrams](docs/architecture/SYSTEM_DESIGN.md) |
| Check a URL, body, response or event example | [API contract](docs/api/API_CONTRACT.md) and [WebSocket protocol](docs/api/WEBSOCKET_PROTOCOL.md) |
| Review table relationships, locks and constraints | [Database design](docs/database/DATABASE_DESIGN.md) |
| Review mobile-first screens, state and accessibility | [Frontend design](docs/frontend/FRONTEND_DESIGN.md) |
| Review hosting topology, CI/CD and rollback | [Deployment guide](docs/deployment/DEPLOYMENT.md) |
| Understand why the system uses an outbox and replay | [Architecture decisions](docs/decisions/README.md) |
| Reproduce verification or prepare a load test | [Testing guide](docs/testing/README.md), [strategy](docs/testing/TEST_STRATEGY.md) and [results](docs/testing/TEST_RESULTS.md) |
| Continue development in a new session | [Engineering instructions](AGENTS.md) and [progress](docs/PROGRESS.md) |
| Coordinate the engineering agents | [Agent responsibilities](docs/AGENT_RESPONSIBILITIES.md) and [task board](docs/TASK_BOARD.md) |

## Verify the baseline

Run from the repository root with Python 3. No package installation is needed.

```sh
python3 docs/testing/verify_phase_0.py
```

Expect a `PASS` summary covering the documentation, 16 phases, diagrams, 10 HTTP operations, the WebSocket URL and JSON examples. In the original workspace, append `first` to compare the contract and database inventory with the supplied plan.

For application development, copy `.env.example` to `.env` using local development settings, then:

```sh
pnpm install --frozen-lockfile
docker compose up -d --wait
pnpm --filter @krikbuzz/database db:generate
pnpm --filter @krikbuzz/database db:migrate
pnpm --filter @krikbuzz/database db:seed
pnpm dev
```

Run migrations and seed only against the intended local development database. See the deployment guide for hosted configuration.
