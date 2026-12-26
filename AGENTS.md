# AGENTS.md — Twelfthman (Krikbuzz Live)

Guidance for AI coding agents and contributors working in this repository.

## Project Summary

Twelfthman (Krikbuzz Live) is a pnpm + Turborepo modular monolith:
- `apps/web` — Next.js 16 App Router UI (Hinglish tone, light/dark themes, PWA, WebSockets)
- `apps/api` — NestJS 11 REST + WebSocket API (PostgreSQL/Prisma, Redis, BullMQ, AI providers)
- `packages/cricket-engine` — Pure TypeScript cricket scoring engine
- `packages/database` — Prisma schema, migrations, and seed script

Historical Phase 0–19 logs live in `docs/archive/`. Preserve the original assignment prompt (`docs/ASSIGNMENT.md`) and user file `first`.

## Key Commands

Use Node.js 22.18+ (22.x) or 24 and pnpm 10.20.0. Follow the [quick start](README.md#quick-start) on a fresh checkout. Generate a unique `JWT_SECRET` and export `DATABASE_URL` and `REDIS_URL` for local services before Prisma and tests. Build the shared packages before starting the API.

```bash
pnpm install --frozen-lockfile
pnpm dev
pnpm format:check
pnpm lint
pnpm typecheck
pnpm --filter @krikbuzz/cricket-engine test
pnpm --filter @krikbuzz/web test
pnpm --filter @krikbuzz/api test        # requires Postgres + Redis
pnpm --filter @krikbuzz/database test   # requires Postgres
pnpm test                              # all four suites and Python 3 docs checks
pnpm build
# If Turbopack hits sandbox loopback restrictions:
pnpm --filter @krikbuzz/web exec next build --webpack
```

## Conventions & Rules

1. **Preserve wire contracts:** Do not break existing HTTP/WebSocket payload formats, monotonic delivery sequences (`seq`), `demo` match continuity, or replay-before-live ordering.
2. **Strict TypeScript & clean boundaries:** Keep controllers thin, domain logic in `@krikbuzz/cricket-engine` or services, and avoid `any`. Validate external input and env vars early.
3. **Database safety:** Use forward-only Prisma migrations, never edit applied migrations destructively, and never reset/delete production data without explicit approval.
4. **Security & privacy:** Never hardcode secrets, commit `.env` files, echo secret values, or introduce personal absolute paths.
5. **Testing:** Cover normal, invalid, boundary, duplicate, and failure cases. Do not weaken tests to get a pass. Clearly distinguish verified checks from unverified ones.
6. **Git hygiene:** Use focused Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`). Do not force-push or deploy without authorization.
7. **Design & UI:** Follow tokens in `apps/web/src/app/globals.css` and `DESIGN.md`. Maintain 44px touch targets, WCAG AA contrast, reduced-motion support, and Hinglish copy consistency.
