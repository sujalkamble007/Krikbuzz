# Krikbuzz Live

A mobile-first cricket match centre built around one continuously running match, `demo`. Fans will follow each delivery, reconnect without losing balls, predict the next over, chat and ask questions about recorded play.

**Phase 15 · Production verification in progress** · [Progress and approval status](docs/PROGRESS.md)

The Next.js frontend and NestJS API are deployed. Phases 0–14 have implementation history and local verification evidence. Phase 15 is auditing the live submission, including the single-origin WebSocket route, credential rotation and current regression results.

- Frontend: https://krikbuzz-omega.vercel.app
- Backend: https://krikbuzz-live-api-sujal.fly.dev
- Native WebSocket: `wss://krikbuzz-live-api-sujal.fly.dev/ws?matchId=demo&since=0`

The frontend and backend currently use separate origins. The Vercel `/ws` path returns HTTP 404, so the final evaluator URL is pending a verified same-origin gateway.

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
