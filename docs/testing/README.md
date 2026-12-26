# Verification plan

## Phase 0 acceptance tests

Run from the repository root with Python 3. The second command also compares the documents to the original local file `first` when available.

```sh
python3 docs/testing/verify_phase_0.py
python3 docs/testing/verify_phase_0.py first
git diff --cached --check
```

| Check | Pass condition |
|---|---|
| Scope | Git changes contain only engineering guidance, documentation and its checks. The input has the original SHA-256. |
| Coverage | Each of the 16 phases has a plan and a status. Every scoring category has a phase and a way to verify it. |
| Contracts | The ten HTTP operations, native socket URL and nine JSON examples match the supplied plan. Health has only the required field. |
| Data | All 15 tables have owners and relationships. The five explicit uniqueness rules are assigned to the correct tables. |
| Navigation | Relative links resolve, code fences close, JSON parses and the diagram set covers all supplied workflows. |
| Review | Trace a committed ball through replay, a racing prediction through settlement and a provider failure through chat and commentary. Check omissions against the source. |

The script checks structure, references and examples, including the original assignment's login fields, ball-history wrapper, answer wrapper and general WebSocket URL. Review semantics and diagram layout separately in a Mermaid-capable Markdown preview. A document check cannot demonstrate a running endpoint, deployed latency or an accepted assignment.

## Application phases

Before implementation, turn the exit criteria in the [plan](../archive/IMPLEMENTATION_PLAN.md) into tests. Retain regressions whenever a defect is fixed.

| Layer | Tool | Evidence to retain |
|---|---|---|
| Pure logic | Jest | Table-driven scoring, clock boundaries, ties, invalid transitions and deterministic replay from saved deliveries |
| Persistence and coordination | Testcontainers with PostgreSQL and Redis | Clean migration, repeat seed, rollback, concurrent writers, idempotency, outage and retry results |
| HTTP | Supertest | Exact paths, request and response fields, role matrix, invalid inputs and error codes from the [contract](../api/API_CONTRACT.md) |
| Live updates | Native `ws` clients | Raw sequence receipts, replay ordering, gaps, duplicates, latency and cleanup locally and on the submitted origin |
| User journeys | Playwright and axe-core | Signup, login, reconnection, next-over cutoff, chat, keyboard, reduced motion and mobile views |
| Load | k6 and native socket probes | Scenario, deployment, duration, client count, percentiles, maximum latency, errors and resource usage |
| Static checks | ESLint, strict TypeScript, production build | Actual command, revision and exit status |

### Delivery test protocol for Phases 5, 6 and 12

1. Record the origin, build, instance count, test window and timing method. Record persisted sequence and timestamp for each delivery, including idle periods with no viewers.
2. Connect 50 native clients before the common measurement window. Compare each client's 100 consecutive deliveries to the same ordered, committed reference. Count missing, repeated and reordered sequences separately for each client. An aggregate of 5,000 can hide a duplicate and a loss.
3. Check every live receipt against the one-second limit. Record clock synchronization and timestamp origin. Report replay time separately. Confirm the three-second maximum interval with no connected clients as well.
4. Disconnect after 145. Reconnect while 146–150 are stored and 151–152 arrive. Include a duplicate and a missing notification. Require ordered processing of 146–152 exactly once. Check slow consumers, disconnect cleanup and restarting a server.
5. Repeat across two instances and interrupt Redis in the distributed test. Attach evidence to [progress](../archive/PROGRESS.md). Local results cannot satisfy the deployed Phase 6 gate.

### Coverage targets

Aim for at least 95% branch coverage in the cricket engine, 95% coverage in prediction scoring, 90% each in authentication, replay and AI guardrails, and 85% overall. Keep concurrency and recovery tests even if coverage targets already pass.
