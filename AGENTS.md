# Working on Krikbuzz Live

Work inside this repository unless the user explicitly authorizes an external operation. This hiring assignment values correctness, reliability, maintainability and decisions the candidate can explain.

## Start every session

1. Read [the plan](docs/IMPLEMENTATION_PLAN.md), [progress](docs/PROGRESS.md), [agent responsibilities](docs/AGENT_RESPONSIBILITIES.md), [task board](docs/TASK_BOARD.md) and the applicable [requirements](docs/REQUIREMENTS.md), [contracts](docs/api/API_CONTRACT.md) and [decisions](docs/decisions/README.md).
2. Inspect Git status, staged and unstaged changes, existing code, dependencies and available commands before editing. Preserve user work, including the original local file `first`.
3. Work on **one explicitly approved phase**. A pending review means stop at that phase. Only advance after the user verifies the result and explicitly approves the next phase. Create packages and directories when their phase needs them. Phase 0 is documentation and verification only. Do not install application dependencies or implement features in Phase 0.
4. Resolve conflicts in this order. The [original assignment statement](docs/ASSIGNMENT.md) comes first, followed by `docs/IMPLEMENTATION_PLAN.md`, this file, recorded architectural decisions and verified existing behavior. Identify any missing contract details before implementing affected behavior. Distinguish proposals from assignment requirements.

## Multi-agent development

Act as the principal engineer and orchestrator. Use native specialized subagents for independent tasks in the approved phase. Activate only the roles needed and use the maximum useful supported concurrency. If native agents are unavailable, explain the limitation and the sequential fallback. Only the orchestrator may spawn further agents.

Use six execution waves. Analyze requirements and contracts, implement independent tasks concurrently, integrate, run independent QA/security/code reviews, fix and retest, then report and commit. Start each task with its phase, objective, interfaces, dependencies, exclusive file ownership, prohibited paths, tests, acceptance criteria and expected deliverables. Coordinate dependency and shared-interface changes before delegating implementation.

The orchestrator owns central tracking, root configuration, environment configuration, package manifests at the root, the lockfile and shared contracts. Agents may edit an explicitly delegated shared file only with exclusive ownership. Never run concurrent package installations. Subagents must return their changes and evidence to the orchestrator without merging, committing or pushing independently. Reviewers work in read-only mode and report defects to the responsible engineer. The orchestrator verifies all acceptance criteria independently and records actual results and blockers in the tracker.

## Build and verify

- Define acceptance tests first. Cover normal use, invalid input, boundaries, concurrent and duplicate requests, outages and recovery. Retain previous regression tests. Never weaken tests to get a pass.
- Follow the [system design](docs/architecture/SYSTEM_DESIGN.md). Keep the modular monolith simple. Apply SOLID, DRY, KISS and YAGNI. Use dependency injection for repository and adapter boundaries, strategies for real variations, and a transactional outbox for reliable publication.
- Use strict TypeScript, meaningful names, focused functions and thin controllers. Keep business rules independent of infrastructure. Avoid unnecessary `any`, duplicated logic and speculative abstractions. Explain non-obvious decisions in comments.
- Validate external input and configuration early. Use environment variables, centralized safe errors, structured logs with secrets redacted and server-side authorization. Handle provider failures explicitly. Never simulate a successful production feature with fake data.
- Follow the [database design](docs/database/DATABASE_DESIGN.md). Use pooled connections, migrations, foreign keys, uniqueness constraints, query-driven indexes and transactions. Avoid N+1 queries. Never edit applied migrations destructively, reset data or delete existing data without approval.
- Preserve the exact wire formats. Protect `demo`, persistent increasing sequences across rounds, the three-second delivery limit, replay before live updates and the 50-client latency target. Preserve prediction cutoff and scoring, chat limits, moderation and grounded asynchronous AI. Test deployed routing early.
- Run the phase checks and all applicable previous tests, lint, typecheck and production build. Fix failures and add regressions. Demonstrate working behavior. Distinguish local and deployed evidence. Record actual results, failures and unavailable checks separately.

## Close the phase

Maintain this file, [README](README.md), requirements, plan, progress, agent responsibilities, task board, high- and low-level system design, database design, API contract, WebSocket protocol, decisions, test strategy and test results. For each significant decision record the problem, alternatives, choice, reasoning, trade-offs and consequences.

Review the diff and stage only the intended files. Never commit secrets or environment files, run destructive Git operations or force push. Create a focused Conventional Commit for the completed increment. Do not push or deploy without authorization.

Report the phase and status, every active agent's assigned task, files, completion status and independently verified result, features, files, design decisions and patterns, database changes, business rules, tests and results, failures and fixes, manual commands and expected output, limitations and blockers, commit, next phase and relevant interview questions with answers. Stop and wait for approval.
