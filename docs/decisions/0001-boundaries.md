# 0001 · Process boundaries and public routing

**Status.** Adopted module boundaries. Hosting and edge routing remain provisional until Phase 1.

**Problem.** A mobile-friendly frontend, long-lived connections, a scheduler running without viewers and delayed AI work have different lifecycles. Evaluators use a single public host.

**Considered approaches.** Run everything in a web request process, split each feature into its own service, or share a modular monolith across a few independent processes. For routing, consider a shared front door or separate public hosts.

**Selected approach.** Use one pnpm and Turborepo repository with Next.js, a NestJS REST and native WebSocket process, a persistent simulator and a worker. Keep domain rules independent of NestJS, Prisma and Groq. Route the web client, `/api` and `/ws` through one public origin.

**Reasoning.** The simulator can run while nobody visits the site. Worker backlogs do not consume the live scoring path. Shared domain packages keep scoring and transaction semantics consistent.

**Trade-offs.** Multiple processes need coordinated configuration, compatible releases, pool sizing and tracing. The entry point must support actual upgrade traffic and connection duration.

**Consequences.** First test the proposed Vercel frontend and Railway backend arrangement on the submitted host. Demonstrate HTTPS health and WSS connection, message exchange, sustained operation and reconnect. If necessary, evaluate an upgrade-capable reverse proxy in front of both. Record measured limits before selecting the final topology.
