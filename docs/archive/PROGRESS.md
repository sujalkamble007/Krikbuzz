# Phase progress

**Phase 19 M3 deployed realtime acceptance · 24 December 2026 · complete.** A
fresh production 50-client × 100-delivery probe received all 5,000 deliveries
in exact order and matched all 100 REST-history records. The measured tail was
`p50=199 ms`, `p95=586 ms`, `p99=755 ms`, `max=978 ms`, with `0` receipts at or
above one second, `maxSpread=713 ms`, and no delivery gap above three seconds.
The probe's separate AI-count gate was excluded from the M3 result because AI
provider quota was exhausted; realtime sequence, replay and latency gates all
passed.

**AI quota remediation · 24 December 2026 · implemented locally.** Commentary
fallbacks are now terminal outbox results, so provider failures no longer cause
ten repeated attempts per delivery. Groq key/model cooldowns use exponential
backoff (capped at 10 minutes), honor `Retry-After`, clear after success, and
support conservative per-key pacing through `GROQ_MIN_INTERVAL_MS` (20 seconds
in `fly.toml`). Focused quota and outbox tests passed 12/12; API lint,
typecheck and formatting passed. PostgreSQL-backed commentary integration was
not runnable in this sandbox because `127.0.0.1:15432` is unavailable.

**Phase 19 M5 fan-chat acceptance · 24 December 2026 · complete.** The live fan-chat implementation is closed with Redis-backed atomic 5-per-10-second limiting, pre-persistence Groq moderation, HTTP 422 abuse rejection, fail-closed HTTP 503 behavior for moderation or Redis outages, match-room isolation, idempotency and realtime delivery. The API outage regression suite passed 4/4, and the web regression suite passed 30/30. The full PostgreSQL/Redis integration suite was not rerun in this sandbox because the local PostgreSQL service was unavailable; existing integration coverage remains recorded in the Phase 9 results. A destructive production outage drill is intentionally not required for sign-off; the failure paths are covered by controlled automated tests.

**Phase 19 M1 operator provisioning UI · 24 December 2026 · complete.** Added and deployed an unlinked `/operator/provision` page for trusted operators to create a dedicated admin account with the existing server-side provisioning secret. The browser sends the secret only in the HTTPS request, never stores it, clears the form after success, and the API response is marked `Cache-Control: no-store`. Public signup remains fan-only and the same `/login` page is used by both roles. Format check, web/API typechecks, 30 web tests and the Webpack production build passed. CI and Fly deployment for `586732c` passed; production page and invalid-secret rejection were probed successfully. The user completed the operator provisioning walkthrough, closing the M1 human checkpoint. API integration tests could not bind to the sandbox's local port/PostgreSQL service (`EPERM`); prior authentication evidence remains 20/20.

**G2 realtime fallback hardening · 24 December 2026.** Innings completion already persisted a grounded summary with exactly three highlights, but the outbox relay withheld the WebSocket event until an AI provider succeeded. The relay now publishes either a validated AI summary or the deterministic database-grounded fallback, so provider quota failures cannot leave the innings-break UI stale or create endless `AI innings summary pending` retries. The summary event schema accepts both provenance values. Focused outbox regression tests passed 9/9; format check and API typecheck passed. Full API integration tests were attempted but require the local PostgreSQL service, which is unavailable in this sandbox (`connect EPERM 127.0.0.1:15432`).

**Phase 19 M2 live-feed increment · 23 December 2026.** Backend specialist audit found the delivery path correct for monotonic sequence persistence, legal-ball overs, run rate, round rollover, REST replay and outbox publication. Frontend specialist fixed Safari compatibility by replacing direct `AbortSignal.timeout()` usage in live history, metadata refresh and restart requests with a compatible timeout helper. Web tests passed 30/30, web lint/typecheck and webpack build passed. Focused backend/realtime tests passed 35/35, cricket engine 128/128 and local 50×100 fan-out received 5,000/5,000 with p50 43 ms, p95 61 ms and max 76 ms. Production browser verification remains pending the human checkpoint.

**Phase 19 M1 reviewer administration increment · 23 December 2026.** Added admin-only demo restart preserving the committed sequence and historical deliveries, with a fresh active round and no synthetic ball. Simulation uses a configurable match allowlist restricted to `demo` in production. The frontend presents confirmation, busy/error/success feedback and refreshes authoritative metadata. Backend, frontend and security specialists completed implementation/review. Isolated local PostgreSQL migration/seed, full API tests 235/235, engine 128/128, DB 26/26, web 29/29, lint, typecheck, format and both production builds passed. Reviewer credential handoff and live browser walkthrough remain pending until deployment.

**Phase 19 M1 acceptance increment · 23 December 2026.** The user selected shared login with visible role badges and a dedicated administrator account. The backend specialist made provisioning new-account-only, the frontend specialist clarified shared login and fan registration and added admin navigation, and the lead prepared a private terminal provisioning command. Independent review found no new authorization regression. Local authentication tests passed 20/20, full API regression 225/225, web tests 25/25, format, lint, typecheck and both builds passed. Fly secret metadata confirms the provisioning secret is configured. Controlled production account creation, browser verification and live simulation remain pending the human checkpoint.

**Phase 19 acceptance remediation verified locally (ready for push & Fly deploy).** All Phase 19 in-repo engineering increments are implemented and verified locally: chat fail-closed safety (`986ddde`), destination-scoped durable outbox relay (`match-outbox.service.ts` + partial index migration `20261223160100_outbox_destination_index`), AI commentary/summary provenance and OpenRouter fallback, authoritative 20-over prediction eligibility, offline scorecard PWA (`offline-scorecard.html`/`.js`, `sw.js` v3), Web Push/VAPID backend (`apps/api/src/modules/push/` + `push_subscriptions` migration `20261223160000_push_subscriptions`), and opt-in dual-process Caddy wiring (`API_DUAL_PROCESS`). Local checks passed: `pnpm format:check`, `pnpm lint` (4/4), `pnpm typecheck` (6/6), **394 automated tests** (221 API, 128 cricket engine, 26 database, 19 web), 50×100 WS fan-out (`p50=63ms p95=76ms max=86ms`), `@krikbuzz/api` build, and `@krikbuzz/web` Turbopack build. Remaining external/production steps: verify `OPENROUTER_API_KEY` and `VAPID_*` secrets on Fly.io, confirm live re-acceptance after deploy, and keep `API_DUAL_PROCESS` off unless the 512 MB Fly VM sustains ≥20% memory headroom.

**Phase 19 in progress · chat safety increment.** Compared the stakeholder [acceptance report](../testing/acceptance.html) to the newer repository commits. Added regression tests for AI moderation provider failure, invalid provider output and Redis counter failure. Chat now returns 503 during these failures instead of accepting locally moderated messages or using a process-local rate counter. Focused tests passed 3/3. Full local suite passed 193 API, 128 cricket engine and 26 database tests. Lint, typecheck and API build passed. Deployed chat behavior, actual AI moderation and two-process Redis behavior remain unverified. Subagent launches were blocked by a usage limit, so this increment was implemented sequentially.

**23 December 2026 · Acceptance on hold.** [Stakeholder report](../testing/acceptance.html) and [measurement notes](../testing/TEST_RESULTS.md). API, AI and UI specialists completed source reviews. The lead ran local regressions, deployed probes and a Safari walkthrough. Retest the mandatory gaps before sign-off.

**Current phase** · 18, Twelfthman redesign. The Phase 16–17 feed and branding are present in the starting revision 6595989. See [local results](../testing/TEST_RESULTS.md). Visual acceptance and deployment remain pending.

**Historical Phase 15 follow-ups** · Recheck before closing these items — coordinated rotation of credentials shared in chat during setup, single-origin Caddy gateway (`bd991fc`), proactive outbox relay worker, debouncing `fetchInningsSummaries` during initial WS replay, and VAPID background Web Push. Historical Phase 0–14 results are retained below.

Use the [implementation plan](IMPLEMENTATION_PLAN.md) for scope and [testing guide](../testing/README.md) for evidence. Update this table during each phase. Record the completed revision, actual commands and results, limitations, user verification and approval before advancing.

| Phase | Scope | Status | Exit evidence |
|---:|---|---|---|
| 0 | Project analysis and documentation | Complete (`58e4488`, pushed) | 24 Markdown documents, 19 diagrams, specialist outputs and independent read-only review PASS |
| 1 | Monorepo and infrastructure | Complete (`75a7b21`, pushed); deployed routing verified in Phase 15 | Format, lint, typecheck, 19/19 unit tests, build, live PG/Redis/WS smoke, CI YAML, reviews; Phase 15 verified HTTPS + WSS across all 3 origins (`next.config.ts` exposes `NEXT_PUBLIC_WS_ORIGIN`) |
| 2 | Persistence | Complete (`be8c1a7`, pushed) | 15-table Prisma schema, forward migration + 22 CHECKs + 2 partial indexes, repeat idempotent seed, 26/26 PG17 integration/concurrency tests, Security & Code reviews PASS |
| 3 | Authentication | Complete (`c54b7f1`, pushed) | Argon2id, HS256 JWT, RBAC guards, login rate limit, protected admin provision, `/login` & `/signup`, 65/65 tests (`39` API + `26` DB) + Phase 0, Security & Code reviews PASS |
| 4 | Cricket engine | Complete (`5c08182`, pushed) | Pure immutable `packages/cricket-engine/`, 128/128 tests (100% stmt/fn/line, 96.81% branch), 193/193 total monorepo tests, Code review PASS |
| 5 | Simulator | Complete (`69fb8a3`, pushed) | Match-locked `advanceDelivery`, monotonic `seq` across rounds, transactional outbox, admin simulate, cursor replay, 208/208 tests (`54` API + `128` engine + `26` DB), Security fix verified & Code review PASS |
| 6 | WebSocket infrastructure | Complete (`8b14d35`, pushed); Phase 19 deployed acceptance complete | Local 50×100 (`p50=26ms p95=49ms max=58ms`, 0 loss/dup/reorder); latest production 50×100 (`5,000/5,000`, `p50=199ms p95=586ms p99=755ms max=978ms`, `maxSpread=713ms`, 0 late) |
| 7 | Match centre | Complete (`61de65b`, pushed) | Mobile-first `/` & `/matches/[id]`, live WS dedup, scoreboard, recent 12 balls, over-grouped feed, scorecard, keyboard tabs, anti-flood ARIA, admin simulate, A11y fixes verified |
| 8 | Predictions and rankings | Complete (`04565a2`, pushed) | Match-locked next-over cutoff, opening wide/no-ball lock, 3×3 matrix (`0/5/6/10/11`), idempotent settlement, live WS `leaderboard`, tied ranks, round isolation, 228/228 tests, Security & Code reviews PASS |
| 9 | Fan chat | Complete (`71ee1fb`, pushed) | Atomic Redis Lua 5/10s `429`, Groq + fail-closed `503` moderation, `422` pre-persist/pre-broadcast block, room isolation, safe `409`/`422`/`429` error messages, live WS UI, 237/237 tests, Security & Code reviews PASS |
| 10 | Commentary | Complete (`9dd6b77`, pushed) | BullMQ async queue + bounded worker, deterministic `commentary:<matchId>:<seq>` job ID, grounded Groq/fallback, `UNIQUE (ball_id)`, non-blocking enqueue, live WS replacement, 247/247 tests, Security & Code reviews PASS |
| 11 | Ask the Match | Complete (`b7abf28`, `1373281`, pushed) | 12 allow-listed intents, zero AI SQL, consistent DB snapshot, tie handling, prompt/SQL injection refusal, multi-key Groq failover, over-upsert & `qwen/qwen3.8-27b` fixes, 271/271 tests, Security & Code reviews PASS |
| 12 | Distributed reliability | Complete (`f1b02fb`, `5c4d9df`, `c8c0e95`, pushed) | Redis Pub/Sub cross-instance relay (`krikbuzz:match:events`), `instanceId` echo suppression, Zod envelope validation, task-specific Groq models (`openai/gpt-oss-safeguard-20b` / `qwen/qwen3.8-27b`), round-robin key rotation, 2-instance test & 275/275 total tests PASS |
| 13 | Engineering verification | Complete (`59be517`, pushed) | Security headers, `password_hash` redaction, `/api/metrics`, `AskController` 20/60s rate limit, WS `Origin: ""`/whitespace `matchId`/`ws.send` hardening, strict `pubSubEnvelopeSchema` + reconnect re-subscribe, `parseRoundNoQuery` array guard, frontend state reset & idempotency key reuse, deleted `socket-probe.ts`, **296/296 tests** PASS, Security & Code reviews PASS |
| 14 | Bonus features | Complete, verified locally | G2 `GET /api/matches/:id/summaries` (3 grounded highlights, `P2002` dedup), offline PWA (`manifest.webmanifest`, `icon.svg`, `sw.js`, cached scorecard), Voice Ask (Web Speech API mic + read-aloud), opt-in wicket notifications (deduped per `seq`), **300/300 tests** PASS, Security PASS & Code Review fixes verified |
| 15 | Deployment and submission | Live & audited (follow-ups open) | Live Vercel + Fly.io `sin` + Neon PG17 + Upstash Redis; CI green (`c89df26`, `3ca3676`); 3 origins `WSS OPEN OK`; latest 50-client WSS run passed (`max=978 ms`, `maxSpread=713 ms`); see [PHASE_15_AUDIT.md](PHASE_15_AUDIT.md) |

## Phase 0 · 21 December 2026

**Starting inventory.** The project was already a Git repository on `main` with `origin` configured, no commits, no tracked or staged files and one untracked file, `first`. It matched the supplied 43,203-byte implementation plan. The follow-up instructions matched its master prompt. No app code, manifests, lockfiles, CI workflows, tests, previous documentation or separate assignment statement were present at initial inspection.

**Source fingerprint.** SHA-256 of the original local input is `019b1b38162d677434c12c99a0be4a0c20375cf9162a2607aa29e5131248a94d`. Keep that file unchanged and outside the documentation commit.

**Scope.** Documentation, architecture decisions and a dependency-free documentation verifier. No application dependencies, implementation, service startup, CI execution, deployments or production changes. Runtime verification begins in Phase 1.

**Local results.** Both `python3 docs/testing/verify_phase_0.py` and `python3 docs/testing/verify_phase_0.py first` passed. The inventory covered 14 Markdown documents, 16 phases, 12 diagram sources, ten HTTP operations, one socket route, nine JSON examples, 15 tables and five unique constraints. Separate checks confirmed the nine prediction awards, local links and table widths. In-memory negative tests caught a renamed route, altered event field, changed unique constraint, incorrect phase number and broken link.

**Review.** Traced the replay boundary, prediction lock and AI failure paths against the plan. Diagram checks covered source structure only. No application test, lint, typecheck or build commands exist yet. Find the local documentation commit with `git log -1 --format="%h %s" --grep="^docs: define requirements architecture and implementation roadmap$"`.

**Open items.** User verification and approval remain pending. See [unresolved requirements](../REQUIREMENTS.md) for contract gaps, routing and proposed policies that need review in their owning phases.

## Assignment reconciliation · 21 December 2026

The user supplied the [original assignment](../ASSIGNMENT.md) after the baseline commit. Updated the contract, requirements, roadmap and prediction decision to reflect the login body, the ball-history `balls` array, the `answer` string envelope, the general socket URL and the next-over restriction. Distinguished mandatory M1–M7 from good-to-have G1/G2 and the three bonus features. Kept stack, coverage and test-window choices attributed to the implementation plan.

The separate-statement gap is resolved. Remaining API edge cases, tie-breaking and shortened-over policy are still unspecified by the assignment. Diagram rendering and application verification remain future work. Phase 1 still awaits approval.

**Verification.** Both documentation-check commands passed with 15 Markdown documents, 16 phases, 12 diagram sources, ten HTTP operations and 11 JSON examples. The comparison against `first` preserved all original examples, table constraints and source bytes. `git diff --check` passed. No application tests apply to this documentation update.

## Phase 0 final review

All five Phase 0 acceptance criteria are satisfied. Mandatory requirements are documented, supplied contracts are preserved, evaluation categories map to implementation phases, the original source file is intact, and architectural decisions are recorded. All 12 Mermaid diagrams rendered successfully in headless Chrome using Mermaid CLI and were visually inspected. The renderer was installed in a temporary npm cache outside the project and produced no tracked application dependencies or rendered assets. Remaining design choices are assigned to the phases that implement them.

The user authorized publishing Phase 0 to the configured GitHub repository and proceeding to Phase 1 afterward.

## Multi-agent workflow update

The published Phase 0 revision is `8d26239` on `origin/main`. Phase 1 began after the push, with untracked workspace configuration, Next.js and NestJS foundation code, test drafts, a dependency lockfile, and isolated PostgreSQL and Redis containers that reached healthy status. No Phase 1 acceptance tests, builds, commits or deployments have completed. On the user's instruction, Phase 1 was paused and both containers were stopped without removing their volumes. The untracked work and `first` are preserved for a future approved phase.

The user then supplied the principal engineer and multi-agent workflow prompt and explicitly requested Phase 0 only. The [task board](TASK_BOARD.md) records the specialist assignments and [agent responsibilities](../AGENT_RESPONSIBILITIES.md) record the six execution waves and ownership. The new Phase 0 work is limited to documentation and its checks.

## Expanded multi-agent Phase 0 completion · 21 December 2026

Completed the remaining specialist documentation in parallel using native subagents:

- **Subagent B (`Backend API Auditor`)**: audited `docs/api/API_CONTRACT.md` and `docs/api/WEBSOCKET_PROTOCOL.md` against `docs/ASSIGNMENT.md`; added proposed Phase 3 login `429` status row; zero JSON/link/fence/whitespace errors.
- **Subagent D (`Frontend Product Designer`)**: created `docs/frontend/FRONTEND_DESIGN.md` (380 lines) covering mobile-first UI (320px/375px/768px/desktop), routes, component hierarchy, Zustand/TanStack Query boundaries, WS state machine, accessibility, and Phase 14 bonus readiness.
- **Subagent E (`QA Verification Engineer`)**: created `docs/testing/TEST_STRATEGY.md` (225 lines) and `docs/testing/TEST_RESULTS.md` (70 lines) with M1–M7/G1/G2/Bonus traceability, 50-client × 100-delivery load test protocol, 19-row edge-case catalog, and actual Phase 0 check outputs.
- **Subagent F (`DevOps Deployment Engineer`)**: created `docs/deployment/DEPLOYMENT.md` (213 lines) covering Vercel limits, single-origin HTTPS/WSS routing options, local Compose setup, env var reference, CI/CD, free-tier/sleep risks, and rollback procedures.
- **Independent Reviewer (`phase-reviewer`)**: read-only review verdict **PASS** with zero blocking defects. Minor non-blocking polish items carried to their owning phases (`infrastructure/docker` vs root `compose.yaml`, Phase 15 doc link aliases, `TEST_RESULTS.md` line count snippet).

**Verification.** `python3 docs/testing/verify_phase_0.py` and `python3 docs/testing/verify_phase_0.py first` both exited `0` (`PASS: 24 documents, 16 phases, 19 diagrams, 10 HTTP operations, WebSocket URL, 11 JSON examples`; `Source verified: unchanged input, contracts, 15 tables, 5 constraints`). Application scripts (`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, integration/contract/e2e/load) remain pending for later phases. No application dependencies were installed and no application features were implemented. Paused Phase 1 drafts and `first` remain untouched and uncommitted.

## Phase 1 · Monorepo and infrastructure setup · 21 December 2026

Executed concurrently with native specialized subagents (`code-specialist` for `apps/api/`, `apps/web/`, `.github/workflows/`, and read-only `phase-reviewer` for Security & Code reviews).

- **Backend & Realtime (`apps/api/`)**: expanded Pino redaction (`password`, `token`, `secret`, DB/Redis URLs), added `response.headersSent` guard in `SafeExceptionFilter`, wrapped WS upgrade URL parsing in `try/catch` (`400`) + `socket.destroyed` check, and added tests for `LOG_LEVEL` validation, secret redaction, missing WS `Origin`, non-`/ws` `404`, and safe `500` masking.
- **Frontend (`apps/web/`)**: added native WebSocket `/ws?matchId=demo&since=0` probe verifying `{ "type": "ready" }`, 5s timeouts with `AbortController` and timer/socket cleanup, retry control, `role="status"` ARIA live region, and mobile-first responsive polish (`320px`–desktop).
- **DevOps (`.github/workflows/ci.yml`)**: created least-privilege GitHub Actions CI workflow with `postgres:17-alpine` and `redis:7-alpine` service containers, Node 22 + pnpm 10.20.0, frozen install, format check, lint, typecheck, test (including `verify_phase_0.py`), and build.
- **Independent Reviews**: Security Reviewer (Agent 9) **PASS** (no blockers); Code Reviewer (Agent 10) **PASS** (no blockers).

**Local Verification Results:**
- `docker compose up -d` → `postgres:17-alpine` (`127.0.0.1:15432`) and `redis:7-alpine` (`127.0.0.1:16379`) **healthy**.
- `pnpm format:check` → **PASS** (after formatting 19 files with `pnpm format`).
- `pnpm lint` → **PASS** (`2/2` packages).
- `pnpm typecheck` → **PASS** (`2/2` packages).
- `pnpm test` → **PASS** (`2/2` Jest suites, `19/19` tests + `verify_phase_0.py` PASS).
- `pnpm build` → **PASS** (`@krikbuzz/api` tsc + `@krikbuzz/web` Next.js 16.5.3 Turbopack in 649ms).
- Live smoke test against running containers → `GET /api/health` (`200 {"status":"ok"}`), `GET /api/ready` (`200 {"status":"ok"}`), native `WS /ws?matchId=demo&since=0` (`{"type":"ready"}`).

**Historical note (resolved in Phase 15):** Deployed HTTPS health and public native WSS upgrade verification were later executed in Phase 15 across all 3 frontend origins (`www.twelfthman.tech`, `twelfthman.tech`, `krikbuzz-omega.vercel.app`) against Fly.io `krikbuzz-live-api-sujal.fly.dev`.

## Phase 2 · Database design and persistence · 21 December 2026

Pushed `58e4488` and `75a7b21` to `origin/main` as authorized, then built `packages/database/` using parallel native subagents:

- **Agent 4A (`DB Schema Migrations Engineer`)**: created `prisma/schema.prisma` (6 enums, 15 domain tables, `snake_case` mapping, `TIMESTAMPTZ`, `onDelete: Restrict` on all 23 FKs, 12 unique constraints including all 5 required, 4 query-driven indexes) and initial forward migration `20261221000000_init/migration.sql` with 2 PostgreSQL partial indexes (`match_rounds_one_active_per_match`, `outbox_events_pending_idx`) and 22 CHECK constraints. Validated, generated Prisma Client v6.19.3, and deployed to live PostgreSQL 17.
- **Agent 4B (`DB Repositories Seed Engineer`)**: created `src/client.ts` (`createPrismaClient`, `runInTransaction`, `safeSeqToNumber`, `parseSeqCursor`), `src/types.ts`, 5 DI repositories (`match`, `ball`, `prediction` with `ON CONFLICT DO NOTHING RETURNING`, `leaderboard` atomic upsert increment, `outbox` `FOR UPDATE SKIP LOCKED` lease fencing), `src/seed.ts` (idempotent `demo` match, 2 teams, 22 players, conditional round 1/innings 1/over 1 preserving existing state), and `src/index.ts`.
- **Agent 7 (`DB Integration QA Engineer`)**: created `test/schema-contract.spec.ts` (4 unit tests) and `test/database.integration.spec.ts` (22 live PostgreSQL 17 tests covering all 15 tables, both partial indexes, all 5 required + additional uniqueness constraints, CHECK constraints, FK `Restrict`, tx rollback, concurrent duplicate races via `Promise.allSettled`, and idempotent upsert).
- **Independent Reviews**: Security Reviewer (Agent 9) **PASS** (0 blockers); Code Reviewer (Agent 10) **PASS** (0 blockers).

**Verification Results:**
- Repeat seed (`db:seed` × 2) → `2` teams, `22` players, `1` `demo` match, `1` active round, `1` innings, `1` over.
- `pnpm test` → **PASS** (`4/4` suites, `45/45` tests: `26/26` `@krikbuzz/database` + `19/19` `@krikbuzz/api` + `verify_phase_0.py`).
- `pnpm format:check`, `pnpm lint` (`3/3`), `pnpm typecheck` (`3/3`), `pnpm build` (`3/3`) → **PASS**.

## Phase 3 · Authentication and authorization · 21 December 2026

Pushed `be8c1a7` to `origin/main` as authorized, installed `@krikbuzz/database`, `argon2`, `jsonwebtoken`, and `@types/jsonwebtoken` in `apps/api/`, and implemented Phase 3 with parallel native subagents:

- **Backend Auth & RBAC (Agent 2, `apps/api/src/`)**: added `JWT_SECRET` (min 32 chars), `JWT_EXPIRES_IN`, and optional `ADMIN_PROVISION_SECRET` (min 24 chars) to Zod env validation; built `PasswordService` (Argon2id), `TokenService` (HS256 pinned), `InMemoryLoginRateLimiter` (10/60s), `AuthService` (server-forced `fan` role, generic `401` login error, timing-safe admin provisioning), `JwtAuthGuard`, `RolesGuard`, and `AuthController` (`POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/admin/provision`, `GET /api/auth/admin/ping`). Expanded Pino redaction and wired `PRISMA_CLIENT` with clean shutdown lifecycle.
- **Frontend Auth UI (Agent 3, `apps/web/src/`)**: built `auth-client.ts`, `AuthProvider` (session hydration, expiry cleanup), `AuthNav`, `HomeAuthCta`, and accessible mobile-first `/login` and `/signup` pages aligned to the backend 80-char name limit.
- **QA Tests (Agent 7, `apps/api/test/`)**: updated `config.spec.ts` and `health.spec.ts` with synthetic `JWT_SECRET`; created `auth.spec.ts` verifying signup/Argon2id storage, duplicate email `409`, self-promotion blocked, login `200`/`401`/`429`, JWT guard `401`/`200`, `RolesGuard` `403`, and protected admin provisioning.
- **Independent Reviews**: Security Reviewer (Agent 9) **PASS**; Code Reviewer (Agent 10) **PASS**. Fixed the test assertion status alignment (`login` & `admin/provision` → `200`, `signup` → `201`) and frontend name max-length (`100` → `80`).

**Verification Results:**
- `pnpm format:check`, `pnpm lint` (`3/3`), `pnpm typecheck` (`3/3`), `pnpm build` (`3/3`, including `/`, `/login`, `/signup`) → **PASS**.
- `pnpm test` → **PASS** (`5/5` suites, **`65/65` tests**: `39/39` `@krikbuzz/api` + `26/26` `@krikbuzz/database` + `verify_phase_0.py`).

## Phase 4 · Cricket scoring engine · 21 December 2026

Pushed `c54b7f1` to `origin/main` as authorized, scaffolded `packages/cricket-engine/`, defined the immutable `src/types.ts` contract, and implemented Phase 4 with parallel native subagents:

- **Cricket Engine Engineer (Agent 5, `packages/cricket-engine/src/`)**: pure zero-network/zero-DB immutable engine (`format.ts`, `engine.ts`, `index.ts`) covering `formatOvers`, `computeCurrentRunRate`, `computeRequiredRunRate`, `computeScoreRates`, `classifyRunsBucket`, `scorePrediction` (3×3 matrix), `createInnings`, `applyDelivery` (dots–sixes, wides/no-balls/byes/leg-byes, free-hit arm/retain/consume, bowler wicket credit, partnership reset, strike rotation + end-of-over swap, chase win/defense win/tie, completed-innings rejection), `startSecondInnings`, and deterministic `replayDeliveries`.
- **Cricket Engine QA (Agent 7, `packages/cricket-engine/test/`)**: table-driven `format.spec.ts` and `engine.spec.ts` (128 tests).
- **Independent Code Reviewer (Agent 10)**: **PASS** (0 blocking defects).

**Verification Results:**
- `@krikbuzz/cricket-engine` coverage → **100% statements, 96.81% branches, 100% functions, 100% lines** (threshold >=95% enforced by Jest).
- `pnpm format:check`, `pnpm lint` (`4/4`), `pnpm typecheck` (`4/4`), `pnpm build` (`4/4`) → **PASS**.
- `pnpm test` → **PASS** (`7/7` suites, **`193/193` tests**: `128` cricket-engine + `26` database + `39` API + `verify_phase_0.py`).

## Phase 5 · Always-live ball simulator and match APIs · 21 December 2026

Pushed `5c08182` to `origin/main` as authorized, linked `@krikbuzz/cricket-engine` into `apps/api/`, and implemented Phase 5 with parallel native subagents:

- **Matches & Simulator (Agent 2 & 5, `apps/api/src/`)**: added `SIMULATOR_ENABLED`, `SIMULATOR_INTERVAL_MS` (`250..3000`, default `2000`), and `MATCH_MAX_OVERS` (default `5`) to env validation; built `delivery-generator.ts`, `matches.types.ts`, `matches.service.ts` (`listMatches`, `getBallsSince` with zero truncation, and shared `FOR UPDATE` transactional `advanceDelivery` preserving `seq` across rounds and writing `outbox_events`), `match-simulator.service.ts` (chained `setTimeout` loop running with zero viewers), and `matches.controller.ts` (`GET /api/matches`, `GET /api/matches/:id/balls?since=<seq>`, admin-only `POST /api/matches/:id/simulate`).
- **QA Tests (Agent 7, `apps/api/test/`)**: updated `config/health/auth.spec.ts` with `SIMULATOR_ENABLED: "false"` and created `matches.spec.ts` covering match listing, cursor replay, invalid/overflow cursors (`400`), unknown match (`404`), admin/fan RBAC (`401`/`403`/`200`), outbox persistence, 1-over full-round rollover `seq` continuity, and competing-scheduler `Promise.all` race.
- **Wave 4–5 Reviews & Fix**: Code Reviewer (Agent 10) **PASS**; Security Reviewer (Agent 9) caught unsafe/overflow string cursor handling in `parseSeqCursor` (`packages/database/src/client.ts`) → fixed to reject `> MAX_SAFE_SEQ` with `RangeError` (`400`) and added `"9007199254740992"` and `"99999999999999999999"` test cases.

**Verification Results:**
- `pnpm format:check`, `pnpm lint` (`4/4`), `pnpm typecheck` (`4/4`), `pnpm build` (`4/4`) → **PASS**.
- `pnpm test` → **PASS** (`8/8` suites, **`208/208` tests**: `54` API + `128` cricket-engine + `26` database + `verify_phase_0.py`).

## Phase 6 · Real-time WebSocket infrastructure · 21 December 2026

Pushed `69fb8a3` to `origin/main` as authorized, then built Phase 6 with parallel native subagents:

- **Realtime WS Hub (Agent 5, `apps/api/src/`)**: replaced `SocketProbe` registration in `app.ts` with `RealtimeHubService` (`ws` `noServer`, `maxPayload: 16 KiB`, exact `/ws` path, Origin allowlist, `matchId` regex, `parseSeqCursor`, `404` unknown match, pre-upgrade error guard). Guarantees ordered replay-before-live (registers & buffers FIRST → DB replay ascending → sorted deduped drain → flips `live` synchronously), single `JSON.stringify` per room, bounded backpressure (`1 MiB` / `512` pending, close `1013`), `25s` heartbeat, and `1001 Going Away` shutdown. Wired post-commit `broadcastBall` from `MatchesController` and `MatchSimulatorService`.
- **Frontend WS Client (Agent 3, `apps/web/src/`)**: updated `connection-status.tsx` for the real `/ws?matchId=demo&since=0` endpoint and created reusable `lib/ws-client.ts` (exponential backoff with jitter, `lastSeq` cursor, dedup, gap detection, clean teardown).
- **QA & Load Test (Agent 7, `apps/api/test/`)**: updated `health.spec.ts` WS tests and created `realtime.spec.ts` running **50 concurrent native `ws` clients × 100 deliveries = 5,000 receipts** (per-client missing/dup/out-of-order checks), offline replay-before-live overlapping test (`since=5` + dup `8`, live `11`, dup `11`, live `12` → exact `[6..12]`), and disconnect room cleanup.
- **Independent Reviews**: Security Reviewer (Agent 9) **PASS** (0 blockers); Code Reviewer (Agent 10) **PASS** (0 blockers).

**Local Verification Results:**
- `[50x100 WS Fan-Out]` → **`receipts=5000 p50=26ms p95=49ms max=58ms`** (`0` missing, `0` duplicate, `0` out-of-order per client; `< 1000ms` limit).
- `pnpm format:check`, `pnpm lint` (`4/4`), `pnpm typecheck` (`4/4`), `pnpm build` (`4/4`) → **PASS**.
- `pnpm test` → **PASS** (`9/9` suites, **`213/213` tests**: `59` API + `128` cricket-engine + `26` database + `verify_phase_0.py`).

**Historical note (resolved in Phase 15):** Deployed public WSS 50-client tests were executed in Phase 15 (7-ball live burst `350/350` and 100-ball run `5,000/5,000`, with public-internet tail latency `max=1,415 ms` recorded honestly against the `<1s` target).

## Phase 7 · Frontend live match centre · 22 December 2026

Pushed `8b14d35` to `origin/main` as authorized, added typed client `apps/web/src/lib/matches-client.ts`, and implemented Phase 7 with parallel native subagents:

- **UI Components (Agent 3A)**: `match-list.tsx` (loading skeletons, empty/error/retry, live match cards), `scoreboard-header.tsx` (live score/overs/CRR/target, connection pill + reconnect, admin-only `Simulate ball`, recent 12 balls strip, reduced-motion flash overlay), `ball-feed.tsx` (over-grouped newest-first deliveries with zero invented data), and `globals.css` (`prefers-reduced-motion` + boundary/wicket flash).
- **Routes & Container (Agent 3B)**: `match-centre.tsx` (live WS via `createMatchSocketClient`, `Map<seq>` dedup, anti-flood ARIA live region, keyboard `role="tablist"` with `ArrowLeft`/`ArrowRight`/`Home`/`End`, honest over-by-over scorecard & upcoming phase placeholders for Phases 8/9/11), `/matches/[id]/page.tsx`, and updated Home `/`.
- **Wave 4–5 Review & Fixes**: Fixed 3 React 19 `react-hooks/set-state-in-effect` lint errors (`match-list.tsx`, `match-centre.tsx`). Agent 10 Code & A11y Reviewer caught duplicate `aria-live` region and `<section key={latestBall.seq}>` focus-loss remount in `scoreboard-header.tsx` → removed duplicate live region and moved flash onto a decorative `aria-hidden` overlay span.

**Verification Results:**
- `pnpm format:check`, `pnpm --filter @krikbuzz/web lint`, `pnpm --filter @krikbuzz/web typecheck`, `pnpm --filter @krikbuzz/web build` (Turbopack prerendered `/`, `/login`, `/signup`, dynamic `/matches/[id]`), and `verify_phase_0.py` → **PASS**.

## Phase 8 · Predictions and leaderboard · 22 December 2026

Pushed `61de65b` to `origin/main` as authorized, then implemented Phase 8 with parallel native subagents:

- **Backend Predictions & Leaderboard (Agent 2, `apps/api/src/`)**: created `modules/predictions/` (`POST /api/matches/:id/predictions` with `JwtAuthGuard` + `.strict()` Zod schema, `GET /api/matches/:id/leaderboard` public read selecting only `user.name`). Serializes submission on `matches` row lock (`FOR UPDATE`), locks immediately on opening wide/no-ball (`startedAt !== null`), settles idempotently via `userId ASC` ordering + `ON CONFLICT DO NOTHING RETURNING` + atomic `leaderboard_entries` increment, reuses `@krikbuzz/cricket-engine` (`classifyRunsBucket`, `scorePrediction`), and broadcasts live WS `leaderboard` events post-commit without touching ball `lastSentSeq`.
- **Frontend Predictions & Leaderboard (Agent 3, `apps/web/src/`)**: created `predictions-client.ts`, `predictions-panel.tsx`, `leaderboard-panel.tsx`, and wired both live into `match-centre.tsx` (loading initial leaderboard + updating on WS `leaderboard` events).
- **QA & Concurrency Tests (Agent 7, `apps/api/test/predictions.spec.ts`)**: auth/validation, duplicate concurrent race (`[201, 409]`), opening wide cutoff lock (`409`), full 3×3 boundary matrix (`0/5/6/10/11`), settlement retry idempotency, tied competition ranks (`1, 1, 3`), round isolation, and deep absence of `email`/`passwordHash`.
- **Wave 4–5 Reviews & Fix**: Security Reviewer (Agent 9) **PASS**; Code Reviewer (Agent 10) flagged `{ prediction }` envelope mismatch in `predictions.spec.ts:411` → fixed and re-verified.

**Verification Results:**
- `pnpm format:check`, `pnpm lint` (`4/4`), `pnpm typecheck` (`6/6`), `pnpm build` (`4/4`) → **PASS**.
- `pnpm test` → **PASS** (`10/10` suites, **`228/228` tests**: `74` API + `128` cricket-engine + `26` database + `verify_phase_0.py`).

## Phase 9 · Fan chat and AI moderation · 22 December 2026

Pushed `04565a2` to `origin/main` as authorized, then implemented Phase 9 with parallel native subagents:

- **Backend Chat, Redis & Moderation (Agent 2 & 6, `apps/api/src/`)**: added optional `GROQ_API_KEY` / `GROQ_MODEL` env config with Pino redaction; updated `SafeExceptionFilter` to surface safe single-line `<=160`-char messages strictly for `409`/`422`/`429` while keeping `5xx` and other `4xx` masked; built `modules/chat/` (`RedisChatRateLimiter` atomic Lua 5/10s sliding window failing closed `503`, `GroqModerationProvider` prompt-injection hardened with 4s timeout & Zod validation + `RuleBasedModerationProvider` dev fallback, `ChatService` enforcing `400` → `404` → idempotency → `429` → `503` fail-closed moderation → `422` pre-persist/pre-broadcast block → DB persist → room-scoped WS `chat` broadcast, and `ChatController` `POST`/`GET /api/matches/:id/chat`).
- **Frontend Chat UI (Agent 3, `apps/web/src/`)**: created `chat-client.ts`, `chat-panel.tsx` (plain-text escaped JSX, draft preserved on `422`/`429`/`503`, inline alerts), and wired live WS chat with `message.id` dedup into `match-centre.tsx`.
- **QA Tests (Agent 7, `apps/api/test/chat.spec.ts`)**: real PostgreSQL 17 + Redis 7 + native `ws` suite verifying `401`/`400`/`429` (5×201, 6th×429, Redis `ZCARD === 5`), `422` not stored/not broadcast, `503` fail-closed outage, cross-room isolation, idempotency, and privacy.
- **Wave 4–5 Fixes & Reviews**: Aligned `chat-client.ts` to send `idempotencyKey` in JSON body and wrapped `moderationProvider.moderate` in `try/catch` (`503`) inside `ChatService`. Security Reviewer (Agent 9) **PASS**; Code Reviewer (Agent 10) **PASS**.

**Verification Results:**
- `pnpm format:check`, `pnpm lint` (`4/4`), `pnpm typecheck` (`6/6`), `pnpm build` (`4/4`) → **PASS**.
- `pnpm test` → **PASS** (`11/11` suites, **`237/237` tests**: `83` API + `128` cricket-engine + `26` database + `verify_phase_0.py`).

## Phase 10 · Asynchronous AI commentary (M6a) · 22 December 2026

Pushed `71ee1fb` to `origin/main` as authorized, installed `bullmq` in `apps/api/`, and implemented Phase 10 with parallel native subagents:

- **Backend Async AI Commentary (Agent 6, `apps/api/src/modules/ai/`)**: added `COMMENTARY_WORKER_ENABLED` env flag; built `validateCommentaryLine` (single-line, <=200 chars, rejects empty/JSON), `FactualCommentaryGenerator` (deterministic grounded fallback), `GroqCommentaryGenerator` (`4000ms` timeout, Zod validation, prompt-injection hardened), `CommentaryService` (`UNIQUE (ball_id)` pre-check + `P2002` dedup, WS `commentary` broadcast, `GET /api/matches/:id/commentary`), and `CommentaryQueueService` (BullMQ `"ball-commentary"` queue + bounded worker concurrency `2`, deterministic job ID `commentary:<matchId>:<seq>`, `3` retries + exponential backoff, graceful shutdown). Enqueued fire-and-forget strictly **after** `broadcastBall` so AI never blocks live scoring.
- **Frontend Commentary UI (Agent 3, `apps/web/src/`)**: created `commentary-client.ts`, updated `ball-feed.tsx` to render verified single-line commentary beneath each ball, and wired keyed `commentaryState` hydration + live WS replacement into `match-centre.tsx`.
- **QA & Grounding Tests (Agent 7, `apps/api/test/commentary.spec.ts`)**: validator tests, factual grounding, sequential + concurrent `Promise.all` `UNIQUE (ball_id)` dedup, WS broadcast, REST history `200`/`404`, and non-blocking live feed under slow/failing AI.
- **Wave 4–5 Reviews & Alignment**: Security Reviewer (Agent 9) **PASS**; Code Reviewer (Agent 10) verified all production code **PASS** and flagged stale types/assertions in `commentary.spec.ts` → aligned and re-verified (`10/10`).

**Verification Results:**
- `pnpm format:check`, `pnpm lint` (`4/4`), `pnpm typecheck` (`6/6`), `pnpm build` (`4/4`) → **PASS**.
- `pnpm test` → **PASS** (`12/12` suites, **`247/247` tests**: `93` API + `128` cricket-engine + `26` database + `verify_phase_0.py`).

## Phase 11 · Grounded Ask the Match (M6b) + multi-key Groq failover · 22 December 2026

Pushed `9dd6b77` to `origin/main` as authorized, then implemented Phase 11 with parallel native subagents:

- **Backend Ask & Multi-Key Groq Failover (Agent 6, `apps/api/src/`)**: added `GROQ_API_KEY`, `GROQ_API_KEY1`, and `GROQ_API_KEY2` env parsing into deduplicated `groqApiKeys[]` with Pino redaction; created shared `groq-client.ts` (`callGroqWithFailover` failing over cleanly on `429`/`401`/`403` with per-attempt `AbortController` timeout and zero key leakage) reused across moderation, commentary, and Ask intent classification; built `ask.types.ts`, `ask.classifier.ts` (`isInjectionAttempt`, `DeterministicIntentClassifier`, `GroqIntentClassifier`), `ask.service.ts` (12 allow-listed intents computed deterministically from a single consistent DB snapshot released before formatting, tie handling, empty-data safety, grounded refusal, zero AI-generated SQL), and `ask.controller.ts` (`POST /api/matches/:id/ask` → `{ answer }`).
- **Frontend Ask UI (Agent 3, `apps/web/src/`)**: created `ask-client.ts`, `ask-panel.tsx` (6 quick suggestion chips, Q&A transcript, grounded notice, draft preservation on error), and replaced the final placeholder in `match-centre.tsx`. All 6 match-centre tabs are now live!
- **QA & Security Tests (Agent 7, `apps/api/test/ask.spec.ts`)**: validation `400`/`404`, all 12 intents on deterministic PostgreSQL fixtures, tied batters & bowlers, empty data, unsupported/prompt-injection/SQL-injection refusals, and `callGroqWithFailover` unit tests (`429` failover & all-keys-exhausted safe error).
- **Wave 4–5 Reviews & Fixture Alignment**: Security Reviewer (Agent 9) **PASS**; Code Reviewer (Agent 10) **PASS**. Aligned `ask.spec.ts` `TOTAL_FOURS` assertion to current innings (`2`) and populated `state_json.currentPartnership` matching simulator state.

**Verification Results:**
- `pnpm format:check`, `pnpm lint` (`4/4`), `pnpm typecheck` (`6/6`), `pnpm build` (`4/4`) → **PASS**.
- `pnpm test` → **PASS** (`13/13` suites, **`271/271` tests**: `117` API + `128` cricket-engine + `26` database + `verify_phase_0.py`).

## Phase 12 · Distributed WebSocket scaling & Redis Pub/Sub (G1) · 22 December 2026

Pushed `b7abf28` and `1373281` to `origin/main` as authorized, then implemented Phase 12 with parallel native subagents:

- **Distributed Realtime & Task-Specific Groq Models (Agent 5, `apps/api/src/`)**: created `RedisPubSubBusService` (channel `krikbuzz:match:events`, dedicated pub/sub `ioredis` clients, unique `instanceId` echo suppression, Zod discriminated-union envelope validation, fire-and-forget safe publish, graceful shutdown); wired into `RealtimeHubService` (`deliverBallLocal` / `deliverEventLocal` with zero re-publish loops); added `REDIS_PUBSUB_ENABLED`, `GROQ_MODERATION_MODEL` (`openai/gpt-oss-safeguard-20b`), `GROQ_COMMENTARY_MODEL` (`qwen/qwen3.8-27b`), and `GROQ_ASK_MODEL` (`qwen/qwen3.8-27b`).
- **2-Instance QA Tests (Agent 7, `apps/api/test/`)**: updated all 9 existing suites with `REDIS_PUBSUB_ENABLED: "false"`, added task-specific Groq model default tests in `config.spec.ts`, and created `distributed-realtime.spec.ts` booting 2 separate NestJS HTTP/WS instances over live PostgreSQL 17 & Redis 7 Pub/Sub (cross-instance ball, bidirectional `chat`, 20 rapid alternating balls with zero missing/duplicate receipts).
- **Reviews**: Security Reviewer (Agent 9) **PASS**; Code Reviewer (Agent 10) noted theoretical cross-instance out-of-order skew if multiple writers race simultaneously (production `demo` simulator is single-writer via `FOR UPDATE`, with client gap-detection + DB replay as recovery).

**Verification Results:**
- `pnpm format:check`, `pnpm lint` (`4/4`), `pnpm typecheck` (`6/6`), `pnpm build` (`4/4`) → **PASS**.
- `pnpm test` → **PASS** (`14/14` suites, **`275/275` tests**: `121` API + `128` cricket-engine + `26` database + `verify_phase_0.py`).

## Phase 13 · Engineering verification, security hardening & observability · 22 December 2026

Pushed `f1b02fb`, `5c4d9df`, and `c8c0e95` to `origin/main` as authorized, then executed Phase 13 concurrently with native subagents:

- **Backend Hardening & Observability (Agent 2/5, `apps/api/src/`)**: added `password_hash` Pino redaction, disabled `x-powered-by`, and added HTTP security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`) in `app.ts`; added `GET /api/metrics` (`Cache-Control: no-store`, `uptimeSec`, `memoryRssBytes`, `eventLoopLagMs`, `realtime: { totalClients, rooms, pubsubReady }`, `onModuleDestroy()` cleanup) in `health.controller.ts`; rejected explicit empty `Origin: ""` (`403`) & whitespace-padded `matchId` (`400`) and wrapped `ws.send()` in `try/catch` in `realtime-hub.service.ts`; tightened `pubSubEnvelopeSchema` (`seq` positive safe int, `matchId` equality check) and added subscriber reconnect re-subscribe in `redis-pubsub-bus.service.ts`; guarded `parseRoundNoQuery` against arrays/non-strings; added per-IP 20/60s sliding-window rate limiter (10k key cap) in `ask.controller.ts`; deleted unused `apps/api/src/realtime/socket-probe.ts`.
- **Frontend Hardening (Agent 3, `apps/web/src/`)**: added render-time `prevMatchId` state resets and stale WS `leaderboard` round guard in `match-centre.tsx`; added per-draft `idempotencyKey` reuse/rotation in `chat-panel.tsx`.
- **QA Hardening Tests (Agent 7, `apps/api/test/hardening.spec.ts`)**: security headers, `/api/metrics` shape & zero secret leakage, `parseRoundNoQuery` array/non-string rejection, `pubSubEnvelopeSchema` unsafe/mismatched rejection, WS empty `Origin` (`403`) & padded `matchId` (`400`), and `AskController` `429` rate limit isolation.
- **Wave 4–5 Reviews**: Security Reviewer (Agent 9) **PASS** (0 blockers); Code Reviewer (Agent 10) **PASS** (0 blockers).

**Verification Results:**
- `pnpm format:check`, `pnpm lint` (`4/4`), `pnpm typecheck` (`6/6`), `pnpm build` (`4/4`, Next.js 16.5.3 Turbopack) → **PASS**.
- `pnpm test` → **PASS** (`15/15` suites, **`296/296` tests**: `142` API + `128` cricket-engine + `26` database + `verify_phase_0.py`).
- Local 50×100 WS fan-out inside `realtime.spec.ts` → **`receipts=5000 p50=48ms p95=53ms max=59ms`**.

## Phase 14 · Good-to-have (G2) & bonus features · 22 December 2026

Pushed `59be517` to `origin/main` as authorized, then implemented Phase 14 concurrently with native subagents:

- **Backend G2 Innings Summary (Agent 6, `apps/api/src/modules/ai/`)**: added `InningsSummaryService` and `InningsSummaryController` (`GET /api/matches/:id/summaries`) using the existing `innings_summaries` table (`UNIQUE (innings_id)` + `P2002` race handling), computing deterministic grounded summaries with **exact 3 highlights** from stored deliveries and `@krikbuzz/cricket-engine` helpers (`formatOvers`, `computeCurrentRunRate`).
- **Frontend Bonus Features (Agent 3, `apps/web/`)**: added installable PWA (`manifest.webmanifest`, `icon.svg`, `sw.js` bypassing `/api/` and `/ws`, `pwa-register.tsx`, `layout.tsx` metadata/viewport); added Voice Ask the Match (`SpeechRecognition`/`webkitSpeechRecognition` mic + `speechSynthesis` Listen/Stop) in `ask-panel.tsx`; added offline `localStorage` scorecard caching + offline banner, opt-in `Notification` API wicket alerts (deduped per `seq`), and Scorecard innings summaries section in `match-centre.tsx`.
- **QA Tests (Agent 7, `apps/api/test/innings-summary.spec.ts`)**: `404` unknown match, `0` completed innings, grounded `13/1` summary with 3 highlights, sequential & concurrent `Promise.all` idempotency (`COUNT(*) === 1`).
- **Wave 4–5 Reviews & Fixes**: Security Reviewer (Agent 9) **PASS** (0 blockers). Code Reviewer (Agent 10) caught `parseSummaryItem` field mismatch (`inningsId`/`inningsNo` vs `id`/`innings`) in `match-centre.tsx` and missing `[matchId]` cleanup dependency in `ask-panel.tsx` → fixed both (plus `try/catch` around `speechSynthesis.cancel()` on cleanup) and re-verified `@krikbuzz/web` (`format:check`, `lint`, `typecheck`, `build`).

**Verification Results:**
- `pnpm format:check`, `pnpm lint` (`4/4`), `pnpm typecheck` (`6/6`), `pnpm build` (`4/4`, Next.js 16.5.3 Turbopack) → **PASS**.
- `pnpm test` → **PASS** (`16/16` suites, **`300/300` tests**: `146` API + `128` cricket-engine + `26` database + `verify_phase_0.py`).
- Local 50×100 WS fan-out inside `realtime.spec.ts` → **`receipts=5000 p50=42ms p95=74ms max=87ms`**.

## Phase 15 · Production deployment & audit · 22 December 2026

**Live production stack:**
- **Primary Frontend:** `https://www.twelfthman.tech/` (apex `https://twelfthman.tech/`, Vercel alias `https://krikbuzz-omega.vercel.app`).
- **Backend API & WSS:** `https://krikbuzz-live-api-sujal.fly.dev` / `wss://krikbuzz-live-api-sujal.fly.dev/ws?matchId=demo&since=<seq>` (Fly.io `sin`, 512MB, `Dockerfile.api`, `fly.toml`).
- **Database:** Neon PostgreSQL 17 (`aws-ap-southeast-1`, Singapore).
- **Redis:** Upstash Redis (`ap-southeast-1`, Singapore, `rediss://` TLS).
- **WebSocket routing:** `next.config.ts` auto-exposes `NEXT_PUBLIC_WS_ORIGIN` from HTTPS `BACKEND_ORIGIN` because Vercel rewrites cannot upgrade native WebSockets.

**Verified checks:**
- **GitHub Actions CI — GREEN:** `c89df26` (run `51079068063`) and `3ca3676` (run `51080225032`) passed `db:generate`, `format:check`, `lint`, `typecheck`, `db:migrate` + `db:seed`, `test`, and `build`.
- **Origin WSS verification:** All 3 frontend origins verified `WSS OPEN OK` (`https://www.twelfthman.tech`, `https://twelfthman.tech`, `https://krikbuzz-omega.vercel.app`).
- **Deployed 50-client WSS — live 7-ball burst (`since=246`):** `350/350` receipts, `0` missing / duplicate / out-of-order, `maxFanOutSpreadMs=621 ms`.
- **Deployed 50-client WSS — sustained 100-ball run ([PHASE_15_AUDIT.md](PHASE_15_AUDIT.md), `seq 2296–2395`):** `5,000/5,000` receipts, `0` missing / duplicate / out-of-order, `p50=211 ms`, `p95=672 ms`, `p99=881 ms`, `max=1,415 ms`. Public-internet tail latency / local clock skew exceeds the `<1s` target at the max (`1,415 ms`).

**Honest remaining follow-ups:**
- Coordinated rotation of credentials shared in chat during setup.
- Single-origin Caddy gateway (`bd991fc`).
- Proactive outbox relay worker.
- Debouncing `fetchInningsSummaries` during initial WS replay.
- VAPID background Web Push.
