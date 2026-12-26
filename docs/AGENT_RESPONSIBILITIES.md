# Agent responsibilities and coordination

Agent 0 is the principal engineer and orchestrator. Agents 1–10 are logical roles activated according to the current phase. Native agent capacity determines how many can run concurrently. Independent work is grouped into waves, with each path owned by one active writer. Roles can share knowledge through the orchestrator.

| Agent | Responsibility | Primary ownership |
|---|---|---|
| 0 · Principal engineer | Plan phases, define contracts, assign tasks, coordinate dependencies, integrate, verify and publish approved work | `AGENTS.md`, `README.md`, requirements, plan, progress, task board, this file, root manifests and environment configuration, lockfile, `packages/contracts/` |
| 1 · Architect | High- and low-level design, boundaries, SOLID, decisions, performance and trade-offs | `docs/architecture/`, `docs/decisions/` |
| 2 · Backend | NestJS REST, authentication, authorization, validation, health, matches, predictions, leaderboard and chat | `apps/api/src/modules/` excluding realtime and AI, `docs/api/` when exclusively assigned |
| 3 · Frontend and product | Mobile-first app, shared contract consumption, accessibility, loading/error states, live updates and PWA | `apps/web/`, `docs/frontend/` |
| 4 · Database | Prisma, schema, migrations, repositories, transaction consistency, indexes and outbox persistence | `packages/database/`, `docs/database/` |
| 5 · Realtime and distributed systems | Native WebSocket, replay, simulator, cricket engine, event ordering and distributed recovery | `apps/api/src/modules/realtime/`, `apps/simulator/`, `packages/cricket-engine/` |
| 6 · AI | Groq integration, queues, commentary, moderation, grounded questions and summaries | `apps/api/src/modules/ai/`, `apps/worker/` |
| 7 · QA | Independent contract, integration, concurrency, browser, failure recovery and load testing | `tests/`, `docs/testing/` |
| 8 · DevOps | Workspace, infrastructure, environment, CI, hosting, operational limits and deployment checks | `infrastructure/`, `.github/`, `docs/deployment/`; root changes only by explicit delegation |
| 9 · Security reviewer | Read-only review of auth, inputs, secrets, socket origins, dependencies, database and AI controls | Review reports to orchestrator; no independent production edits |
| 10 · Independent code reviewer | Read-only review of correctness, architecture, maintainability, tests and concurrency | Review reports to orchestrator; no independent production edits |

## Coordination

1. The orchestrator inspects the repository, reads requirements and tracks tasks in [the task board](archive/TASK_BOARD.md). Shared interfaces and dependency choices must be agreed before parallel implementation.
2. Each task lists assigned phase, objective, required input and output contracts, dependencies, allowed paths, prohibited edits, test requirements and exit evidence. The orchestrator assigns exclusive ownership for every shared-file edit.
3. Agents write within their assigned paths and report blockers or requested interface changes to the orchestrator. They must not spawn further agents, independently install dependencies, write the Git index, merge or push. Existing code and data must be preserved.
4. The orchestrator integrates changes and runs the complete applicable regression checks. QA, security and code review run independently of the implementation role when possible. Assign fixes back to the responsible role and retest.
5. The orchestrator records status and evidence, creates the focused local commit, reports limitations and awaits explicit approval before the next phase. Publishing requires user authorization.

## Execution waves

| Wave | Outcome |
|---|---|
| 1 · Analysis and contracts | Approved phase scope, interface agreement, acceptance tests, dependencies and file ownership |
| 2 · Parallel implementation | Independently owned work completed by the relevant specialist agents |
| 3 · Integration | Combined build and shared interfaces verified, dependency changes installed centrally |
| 4 · Independent verification | QA, architecture, security and code review evidence with defects identified |
| 5 · Fix and retest | Assigned corrections, regression checks and documented unresolved blockers |
| 6 · Completion | Final acceptance evidence, updated progress and task board, local commit and user approval gate |

The assignment and [implementation plan](archive/IMPLEMENTATION_PLAN.md) govern scope. During Phase 0 the agents edit documentation only. A later implementation phase includes only the relevant specialists, and the orchestrator may rotate agents as they complete tasks to keep concurrency useful.
