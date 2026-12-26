# Historical test results

These runs cover work through 23 December 2026. Counts, pending checks and deployed observations apply to their recorded revisions. As of 27 December 2026, the root `pnpm test` command includes the web suite alongside API, database and cricket engine tests. Check the CI run for the revision under review.

## Phase 19 M2 live-feed increment · 23 December 2026

- Backend audit passed 35 focused matches/realtime/simulator/distributed tests and confirmed monotonic sequences, persisted score fields, legal-ball overs, run rate, REST replay and outbox publication.
- Cricket engine passed 128/128 tests with 100% statements, functions and lines and 96.81% branch coverage.
- Local 50-client × 100-delivery fan-out received all 5,000 deliveries with p50 43 ms, p95 61 ms and max 76 ms.
- Frontend replaced direct `AbortSignal.timeout()` calls with a Safari-compatible deadline helper for ball history, metadata refresh and restart. Web tests passed 30/30, lint and typecheck passed, and the webpack production build passed.
- Production Safari/browser verification remains pending. It must confirm the displayed runs, wickets, legal-ball overs and run rate advance with each delivered ball, including reconnect and round transitions.

## Phase 19 M1 reviewer match management · 23 December 2026

- Fresh isolated local PostgreSQL database migrated and seeded with four migrations. Redis testing used database 15.
- Focused matches suite 25/25, including restart authorization, malformed/stale/duplicate requests, demo scope, restart at start, history/outbox/settlement counts, unchanged due time and next sequence.
- Full regression passed 235 API, 128 cricket engine, 26 database and 29 web tests (418 total). Local 50-client × 100-delivery fan-out received all 5,000 deliveries, maximum 98 ms.
- Formatting, lint, typecheck, API build and webpack web build passed. Independent security review found no release-blocking defect.
- Dedicated reviewer credential and production browser acceptance remain pending deployment. See [reviewer walkthrough](../deployment/REVIEWER_ADMIN.md).

## Phase 19 M1 authentication acceptance increment · 23 December 2026

- `auth.spec.ts`: 20/20, including shared admin login, admin ping and profile, duplicate fan/admin protection and concurrent provisioning.
- `pnpm test`: passed all three workspace suites, including 225 API tests, guest/fan/admin simulator checks and 5,000 local WebSocket receipts (maximum 91 ms).
- `node --test apps/web/test/*.test.mjs`: 25/25, including six new auth-client regressions.
- `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, API build and webpack web production build: passed. Terminal provisioning script syntax validated.
- Fly secret metadata confirms the admin provisioning secret is configured. Dedicated live admin account creation, responsive browser walkthrough, guest/fan denial and one approved admin simulation are pending user verification. No production account was created during this increment.

## Phase 19 remediation & bonus verification · 23 December 2026

| Check / suite | Status | Verified result |
|---|---|---|
| `pnpm format:check` | **Verified** | Exit 0 — all matched files Prettier-formatted (formatted `realtime-hub.service.ts`) |
| `pnpm lint` | **Verified** | Exit 0 — `4/4` packages pass |
| `pnpm typecheck` | **Verified** | Exit 0 — `6/6` tasks pass |
| `pnpm --filter @krikbuzz/database db:migrate` | **Verified** | `4` migrations present, no pending migrations (includes `push_subscriptions` and `outbox_destination_index`) |
| `@krikbuzz/cricket-engine` tests | **Verified** | `2/2` suites, **`128/128`** tests (100% stmt/fn/line, 96.81% branch) |
| `@krikbuzz/database` tests | **Verified** | `2/2` suites, **`26/26`** live PostgreSQL 17 integration/concurrency tests |
| `@krikbuzz/web` tests (`node --test apps/web/test/*.test.mjs`) | **Verified** | **`19/19`** tests (commentary upgrades, match display, offline scorecard, SW v3, WS recovery watchdog) |
| `@krikbuzz/api` tests | **Verified** | `19/19` suites, **`221/221`** tests (incl. `push.spec.ts`, `outbox-relay.spec.ts`, `match-simulator.spec.ts`, `chat-provider-failure.spec.ts`, `redis-failover.spec.ts`, `distributed-realtime.spec.ts`) |
| Local 50-client × 100-delivery WS load (`realtime.spec.ts`) | **Verified** | `receipts=5000 p50=63ms p95=76ms max=86ms` (`0` missing/dup/reordered) |
| `@krikbuzz/api` production build | **Verified** | Exit 0 — `tsc -p tsconfig.build.json` |
| `@krikbuzz/web` production build | **Verified** | Exit 0 — Next.js 16.5.3 Turbopack (`5/5` static pages, clean `.next`) |

**External / deployed checks still pending:** Confirm `OPENROUTER_API_KEY` and optional `VAPID_*` credentials on Fly.io, re-run live stakeholder acceptance after deployment, and verify 512 MB Fly VM memory headroom before enabling `API_DUAL_PROCESS=true`.

## Phase 19 chat failure increment · 23 December 2026

Regression test `apps/api/test/chat-provider-failure.spec.ts` failed in its first two moderation cases against the previous implementation, which allowed ordinary messages after provider errors. After the fix, all three new cases pass, including an unavailable shared Redis counter. Full local `pnpm test` passed with 193 API, 128 cricket engine and 26 database tests. The initial sandbox run could not reach PostgreSQL, and the authorized local-service run passed. `pnpm lint`, `pnpm typecheck` and the API production build passed. Live provider calls, chat in two processes and deployed HTTP 503 behavior have not yet been checked.

## Stakeholder acceptance · 23 December 2026

**On hold.** Open the [printable report](acceptance.html), [live receipt evidence](acceptance-receipts.json) and [public smoke observations](acceptance-smoke.json). Reviewed Git revision 2e97dc0. Production revision unconfirmed.

Run `node apps/api/acceptance-smoke.cjs` from the repository root for public health, history, replay, leaderboard, highlights and Ask observations. Evaluate the answers manually. Run `node apps/api/acceptance.cjs` for the live 50-client sample. It writes acceptance-receipts.json in the working directory and refuses to overwrite existing evidence. A nonzero exit indicates a failed gate or probe error. The socket sample uses the website Origin and direct Fly endpoint. It does not measure browser rendering. The commentary counts cover distinct sequences across all sockets through six seconds after the last delivery.

Contract evidence under apps/api/test covers auth.spec.ts (signup and login), matches.spec.ts (listing, history and admin simulation), predictions.spec.ts (submissions and leaderboard), chat.spec.ts, ask.spec.ts, health.spec.ts, realtime.spec.ts and distributed-realtime.spec.ts. This run did not create public accounts, post chat, submit production predictions or invoke admin simulation.

## Twelfthman redesign · Phase 18

Local regression passed with 163 API, 128 engine and 26 database tests. The sandbox initially blocked local PostgreSQL. The retry used the local Compose services. Lint, typecheck, formatting and original documentation checks passed. The default production build failed at the Turbopack CSS worker port bind even after retry. The other three workspace builds passed and `pnpm --filter @krikbuzz/web exec next build --webpack` succeeded. Local requests to /, /login, /signup and /matches/demo returned HTTP 200. The home response included the new banner.

Browser access was unavailable. Pending visual checks include 320, 375, 768 and 1280px, long team names, both themes, tab focus, reduced motion, offline recovery and live innings transitions. No deployment was performed.

**Historical phase** 15 (production deployment live and audited; follow-ups open). Phase 14, Phase 13, and historical Phase 0 evidence are retained below. Detailed live observations are in the [production audit](../archive/PHASE_15_AUDIT.md).

## Status legend

| Status | Meaning |
|---|---|
| **Verified** | Command or check was actually executed in this session and passed with recorded output below. |
| **Pending** | Defined in [TEST_STRATEGY.md](TEST_STRATEGY.md) for a future phase; has **not** been executed yet. |
| **Not Applicable** | Does not apply to the current phase or scope. |
| **Blocked** | Cannot execute due to an external dependency, missing approval, or unresolved prerequisite. |

## Phase 15 · Production deployment & audit (22 December 2026)

| Check / environment | Status | Verified result |
|---|---|---|
| Primary Frontend (Vercel) | **Verified** | `https://www.twelfthman.tech/` (apex `https://twelfthman.tech/`, Vercel alias `https://krikbuzz-omega.vercel.app`) |
| Backend API & WSS (Fly.io `sin`, 512MB) | **Verified** | `https://krikbuzz-live-api-sujal.fly.dev` / `wss://krikbuzz-live-api-sujal.fly.dev/ws?matchId=demo&since=<seq>` (`Dockerfile.api`, `fly.toml`) |
| Database & Redis | **Verified** | Neon PostgreSQL 17 (`aws-ap-southeast-1`, Singapore) + Upstash Redis (`ap-southeast-1`, Singapore, `rediss://` TLS) |
| WebSocket origin routing (`next.config.ts`) | **Verified** | Auto-exposes `NEXT_PUBLIC_WS_ORIGIN` from HTTPS `BACKEND_ORIGIN` because Vercel rewrites cannot upgrade native WebSockets |
| GitHub Actions CI (`c89df26`, run `51079068063`) | **Verified** | **GREEN** — `db:generate`, `format:check`, `lint`, `typecheck`, `db:migrate` + `db:seed`, `test`, `build` |
| GitHub Actions CI (`3ca3676`, run `51080225032`) | **Verified** | **GREEN** — `db:generate`, `format:check`, `lint`, `typecheck`, `db:migrate` + `db:seed`, `test`, `build` |
| 3-origin native WSS upgrade | **Verified** | `WSS OPEN OK` from `https://www.twelfthman.tech`, `https://twelfthman.tech`, and `https://krikbuzz-omega.vercel.app` |
| Deployed 50-client WSS — live 7-ball burst (`since=246`) | **Verified** | `350/350` receipts, `0` missing / duplicate / out-of-order, `maxFanOutSpreadMs=621 ms` |
| Deployed 50-client WSS — sustained 100-ball run (Phase 19 re-acceptance) | **Verified** | `5,000/5,000` receipts, `50/50` exact streams, `100/100` history matches, `p50=199 ms`, `p95=586 ms`, `p99=755 ms`, `max=978 ms`, `maxSpread=713 ms`, `0` late receipts, no gap above 3 seconds |

**Honest remaining follow-ups:** coordinated rotation of credentials shared in chat during setup, single-origin Caddy gateway (`bd991fc`), proactive outbox relay worker, debouncing `fetchInningsSummaries` during initial WS replay, and VAPID background Web Push.

## Phase 14 · Full monorepo verification summary (22 December 2026)

| Suite / command | Status | Verified result |
|---|---|---|
| `pnpm format:check` | **Verified** | Exit 0 — all matched files Prettier-formatted |
| `pnpm lint` | **Verified** | Exit 0 — `4/4` packages pass |
| `pnpm typecheck` | **Verified** | Exit 0 — `6/6` tasks pass |
| `pnpm test` (`@krikbuzz/cricket-engine`) | **Verified** | `2/2` suites, **`128/128`** tests (100% stmt/fn/line, 96.81% branch) |
| `pnpm test` (`@krikbuzz/database`) | **Verified** | `2/2` suites, **`26/26`** live PostgreSQL 17 integration/concurrency tests |
| `pnpm test` (`@krikbuzz/api`) | **Verified** | `12/12` suites, **`146/146`** tests (incl. `innings-summary.spec.ts`, `hardening.spec.ts`, `distributed-realtime.spec.ts`, `ask.spec.ts`, `commentary.spec.ts`, `chat.spec.ts`, `predictions.spec.ts`, `matches.spec.ts`, `auth.spec.ts`, `realtime.spec.ts`, `health.spec.ts`, `config.spec.ts`) |
| `python3 docs/testing/verify_phase_0.py` | **Verified** | `PASS: 24 documents, 16 phases, 19 diagrams, 10 HTTP operations, WebSocket URL, 11 JSON examples` |
| `pnpm build` | **Verified** | Exit 0 — `4/4` packages (incl. Next.js 16.5.3 Turbopack) |
| Local 50-client × 100-delivery WS load (`realtime.spec.ts`) | **Verified** | `receipts=5000 p50=42ms p95=74ms max=87ms` (`0` missing/dup/reordered) |
| Deployed 50-client WSS load test | **Pending** | Awaits production hosting authorization (Phase 15) |

Total verified tests: **16/16 Jest suites, 300/300 tests** + `verify_phase_0.py`.

## Phase 13 · Full monorepo verification summary (22 December 2026)

| Suite / command | Status | Verified result |
|---|---|---|
| `pnpm format:check` | **Verified** | Exit 0 — all matched files Prettier-formatted |
| `pnpm lint` | **Verified** | Exit 0 — `4/4` packages pass |
| `pnpm typecheck` | **Verified** | Exit 0 — `6/6` tasks pass |
| `pnpm test` (`@krikbuzz/cricket-engine`) | **Verified** | `2/2` suites, **`128/128`** tests (100% stmt/fn/line, 96.81% branch) |
| `pnpm test` (`@krikbuzz/database`) | **Verified** | `2/2` suites, **`26/26`** live PostgreSQL 17 integration/concurrency tests |
| `pnpm test` (`@krikbuzz/api`) | **Verified** | `11/11` suites, **`142/142`** tests (incl. `hardening.spec.ts`, `distributed-realtime.spec.ts`, `ask.spec.ts`, `commentary.spec.ts`, `chat.spec.ts`, `predictions.spec.ts`, `matches.spec.ts`, `auth.spec.ts`, `realtime.spec.ts`, `health.spec.ts`, `config.spec.ts`) |
| `python3 docs/testing/verify_phase_0.py` | **Verified** | `PASS: 24 documents, 16 phases, 19 diagrams, 10 HTTP operations, WebSocket URL, 11 JSON examples` |
| `pnpm build` | **Verified** | Exit 0 — `4/4` packages (incl. Next.js 16.5.3 Turbopack) |
| Local 50-client × 100-delivery WS load (`realtime.spec.ts`) | **Verified** | `receipts=5000 p50=48ms p95=53ms max=59ms` (`0` missing/dup/reordered) |
| Deployed 50-client WSS load test | **Pending** | Awaits production hosting authorization (Phase 15) |
| Playwright E2E / axe | **Pending** | Optional follow-up before final submission (Phase 15) |

Total verified tests: **15/15 Jest suites, 296/296 tests** + `verify_phase_0.py`.

## Phase 0 · Documentation verification (historical)

Executed from repository root `<repo-root>` using Python 3 standard library only (`docs/testing/verify_phase_0.py`).

| Check | Command | Status | Notes |
|---|---|---|---|
| Repository documentation structure, links, fences, JSON examples, routes, diagrams | `python3 docs/testing/verify_phase_0.py` | **Verified** | Exit 0; exact output below |
| Source comparison against original `first` file (SHA-256, headings, intents, HTTP ops, JSON examples, 15 tables, 5 constraints) | `python3 docs/testing/verify_phase_0.py first` | **Verified** | Exit 0; exact output below |
| Relative links, balanced code fences, trailing whitespace (`docs/testing/`) | Local Python inspection | **Verified** | 0 trailing-whitespace lines, all fences balanced, all links resolved by verifier |

### Recorded command output

```text
$ python3 docs/testing/verify_phase_0.py
PASS: 24 documents, 16 phases, 19 diagrams, 10 HTTP operations, WebSocket URL, 11 JSON examples

$ python3 docs/testing/verify_phase_0.py first
Source verified: unchanged input, contracts, 15 tables, 5 constraints
PASS: 24 documents, 16 phases, 19 diagrams, 10 HTTP operations, WebSocket URL, 11 JSON examples

$ python3 -c '<check docs/testing/*.md fences & trailing whitespace>'
docs/testing/README.md: lines=48, fences=2 (balanced=True), trailing_ws_lines=[]
docs/testing/TEST_RESULTS.md: lines=60, fences=2 (balanced=True), trailing_ws_lines=[]
docs/testing/TEST_STRATEGY.md: lines=225, fences=2 (balanced=True), trailing_ws_lines=[]
```

## Application test suites (historical — not executed in Phase 0)

Per Phase 0 scope rules, **no application packages were installed, no services were started, and no application tests or builds were executed**. All suites below remain **Pending** for their owning phases:

| Suite / command | Status | Owning phase(s) |
|---|---|---|
| `pnpm lint` | **Pending** | Phase 1+ |
| `pnpm typecheck` | **Pending** | Phase 1+ |
| `pnpm test` (unit tests — Jest) | **Pending** | Phase 1+ (engine in Phase 4) |
| `pnpm build` | **Pending** | Phase 1+ |
| `test:integration` (Testcontainers PostgreSQL/Redis) | **Pending** | Phases 2, 5, 6, 8, 9, 10, 11, 12 |
| `test:contract` (Supertest HTTP + WS contract) | **Pending** | Phases 1, 3, 5, 6, 8, 9, 11 |
| `test:e2e` (Playwright + `@axe-core/playwright`) | **Pending** | Phases 3, 7, 8, 9, 11, 14 |
| `test:load` (deployed 50-client × 100-delivery k6 / `ws` probe) | **Pending** | Phases 6, 12, 15 |
| CI workflow execution (GitHub Actions) | **Pending** | Phase 1+ |
| Deployed HTTPS / WSS origin verification | **Pending** | Phase 1 (probe), Phase 6 (stream), Phase 15 (submission) |

## Historical / baseline notes

- Baseline Phase 0 runs (prior to the multi-agent expansion) are recorded in [PROGRESS.md](../archive/PROGRESS.md). That document also notes that Phase 1 work was paused without completed acceptance tests, builds, commits, or deployments.
- This file intentionally records only checks directly executed during this QA documentation pass and does **not** claim runtime verification for any application feature.

## Cross-document observations

During the Phase 0 QA review of [ASSIGNMENT.md](../ASSIGNMENT.md), [REQUIREMENTS.md](../REQUIREMENTS.md), [IMPLEMENTATION_PLAN.md](../archive/IMPLEMENTATION_PLAN.md), [API_CONTRACT.md](../api/API_CONTRACT.md), [WEBSOCKET_PROTOCOL.md](../api/WEBSOCKET_PROTOCOL.md), [DATABASE_DESIGN.md](../database/DATABASE_DESIGN.md), and [README.md](README.md), no blocking contradictions were found. The following minor specification boundaries should remain explicit as implementation proceeds:

1. **Evaluation points:** M7 (Product quality) and G1 (2-instance Redis Pub/Sub) have no separate point values in the [ASSIGNMENT.md](../ASSIGNMENT.md) table; [REQUIREMENTS.md](../REQUIREMENTS.md) notes this correctly.
2. **Test-window & receipt counts:** The assignment mandates 50 clients, `< 1 s` delivery, and reconnect replay. The **100 consecutive deliveries / 5,000 receipts** target and `<= 3 s` cadence window details are project choices from [IMPLEMENTATION_PLAN.md](../archive/IMPLEMENTATION_PLAN.md).
3. **API envelopes & status codes:** `GET /api/health`, signup/login envelopes, `{ balls: [...] }`, `/ws?matchId=<id>&since=<seq>`, `type: "ball"`, integer `seq`, and `{ answer: "..." }` are assignment-fixed. Specific success codes (`200` vs `201`), error envelopes (`{ statusCode, message }`), and public read access on `/api/matches`, `/api/matches/:id/balls`, `/api/matches/:id/leaderboard`, and `/ws` are proposed conventions documented in [API_CONTRACT.md](../api/API_CONTRACT.md).
4. **Sequence width:** [DATABASE_DESIGN.md](../database/DATABASE_DESIGN.md) stores `balls.seq` as `bigint`, while the JSON wire contract requires a safe integer. Range checking on serialization and cursor validation prevents silent precision loss.
5. **Provisional Phase 1 probe:** [WEBSOCKET_PROTOCOL.md](../api/WEBSOCKET_PROTOCOL.md) documents a paused Phase 1 `/ws` probe emitting `{ "type": "ready" }`. That probe is connectivity-only and does not satisfy the Phase 6 ball-replay contract.
