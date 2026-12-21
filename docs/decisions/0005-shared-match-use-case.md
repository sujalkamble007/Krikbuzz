# 0005 · Shared match application command

**Status.** Adopted architectural boundary. Implementation location and exact internal interface remain provisional until Phase 5.

**Problem.** The persistent simulator and admin-only simulation endpoint can both advance the same demo match. They must agree on due-time eligibility, sequence allocation, score transitions, round rollover and outbox writes. Duplicating this coordination risks differences in concurrency and persistence behavior.

**Considered approaches.** Duplicate each command in its own process, make the simulator call the public API, import one application's internals into another, or expose one shared application use case with separate runtime adapters.

**Selected approach.** Both entry points call one framework-independent advance-delivery use case. The API authenticates and authorizes the admin operation. The simulator provides its trusted scheduled trigger. The use case applies the [transaction policy](../database/DATABASE_DESIGN.md) and delegates calculations to the pure scoring engine. Use a focused shared package if a second consumer needs it in Phase 5.

**Reasoning.** There is one implementation of the match lock, due-time recheck, sequence increment and atomic writes. The engine remains testable without NestJS or Prisma, and the timer can run independently of the public HTTP process. The application owns the transaction and composes feature-specific database adapters through a shared transaction context.

**Trade-offs.** Independent processes require compatible releases of the shared code and contract schemas. A new workspace package adds a dependency and build boundary, so decide its shape when the simulator is introduced. If the simulator needs network coordination in a later deployment, preserve the shared use case on the receiving side and verify that transport separately.

**Consequences.** Avoid duplicating the command or coupling applications through private source imports. Phase 5 needs tests for scheduler contention, an authorized manual operation racing the timer, a failed transaction, restart and a round rollover with a continuous sequence. The HTTP request and response shapes remain governed by the [API contract](../api/API_CONTRACT.md).
