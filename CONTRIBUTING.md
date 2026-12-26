# Contributing to Twelfthman (Krikbuzz Live)

Thanks for your interest in contributing. This guide covers how to set up the repository, run checks, and submit pull requests.

## Local setup

Follow the [quick start](README.md#quick-start) with Node.js 22.18+ (22.x) or 24, pnpm 10.20.0 and Docker Compose v2. Install Python 3 for the documentation check. If contributing from a fork, clone your fork in step 1.

Generate a unique `JWT_SECRET` for your checkout. In every new shell [export `DATABASE_URL` and `REDIS_URL`](README.md#3-export-the-service-urls) before Prisma or integration tests. Keep both pointed at disposable local services. Stop the dev server before running the full suite or building Next.js.

## Branch & Commit Style

- Create a feature or fix branch from `main` (for example: `fix/scorecard-overs`, `feat/match-filters`, `docs/readme-setup`).
- Use [Conventional Commits](https://www.conventionalcommits.org/):
  - `feat:` new functionality
  - `fix:` bug fix
  - `docs:` documentation only
  - `refactor:` internal restructuring without behavior changes
  - `test:` adding or updating tests
  - `chore:` tooling, CI, or maintenance

## Running Checks

From the repository root with PostgreSQL and Redis running, run the full checks before opening a pull request.

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

`pnpm test` runs all four workspaces, including the web tests, then checks documentation links and contract examples. During development, select the checks that cover your change.

```bash
pnpm --filter @krikbuzz/cricket-engine test
pnpm --filter @krikbuzz/web test
pnpm --filter @krikbuzz/api test        # PostgreSQL and Redis
pnpm --filter @krikbuzz/database test   # PostgreSQL
python3 docs/testing/verify_phase_0.py
```

For changes to delivery handling, cover duplicate events, missing sequences and reconnects. Check the [HTTP contract](docs/api/API_CONTRACT.md) and [WebSocket protocol](docs/api/WEBSOCKET_PROTOCOL.md) against the implementation. For UI work, follow the [design review checklist](DESIGN.md#review-checklist).

## Pull Request Guidelines

- Keep pull requests focused and small. Avoid mixing refactors with feature changes.
- Preserve existing API and WebSocket wire contracts (especially `demo` match continuity and monotonic delivery sequences).
- Add or update tests for every behavior change. Do not weaken assertions to make checks pass.
- Never commit `.env` files, API keys, tokens, or personal absolute paths.
- Use the PR template to explain what changed, how you verified it, and any screenshots for UI updates.

## Code of Conduct

All contributors are expected to follow our [Code of Conduct](CODE_OF_CONDUCT.md).
