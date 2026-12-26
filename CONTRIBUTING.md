# Contributing to Twelfthman (Krikbuzz Live)

Thanks for your interest in contributing. This guide covers how to set up the repository, run checks, and submit pull requests.

## Prerequisites

- **Node.js** `>=22` (see [`.nvmrc`](.nvmrc))
- **pnpm** `10.20.0` (enabled via `corepack enable`)
- **Docker** (optional, for local PostgreSQL 17 and Redis 7)
- **Python 3** (optional, for `docs/testing/verify_phase_0.py`)

## Local Setup

1. Fork and clone the repository:
   ```bash
   git clone https://github.com/sujalkamble007/Krikbuzz.git
   cd Krikbuzz
   ```
2. Install dependencies:
   ```bash
   pnpm install --frozen-lockfile
   ```
3. Copy the environment template:
   ```bash
   cp .env.example .env
   ```
4. Start PostgreSQL and Redis:
   ```bash
   docker compose up -d
   ```
5. Generate the Prisma client, apply migrations, and seed the demo match:
   ```bash
   pnpm --filter @krikbuzz/database db:generate
   pnpm --filter @krikbuzz/database db:migrate
   pnpm --filter @krikbuzz/database db:seed
   ```
6. Start the API and web app:
   ```bash
   pnpm dev
   ```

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

Before opening a pull request, run:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm --filter @krikbuzz/cricket-engine test
node --test apps/web/test/*.test.mjs
pnpm build
```

When local PostgreSQL and Redis are running, also run the API and database integration suites:

```bash
pnpm --filter @krikbuzz/api test
pnpm --filter @krikbuzz/database test
```

## Pull Request Guidelines

- Keep pull requests focused and small; avoid mixing refactors with feature changes.
- Preserve existing API and WebSocket wire contracts (especially `demo` match continuity and monotonic delivery sequences).
- Add or update tests for every behavior change. Do not weaken assertions to make checks pass.
- Never commit `.env` files, API keys, tokens, or personal absolute paths.
- Use the PR template to explain what changed, how you verified it, and any screenshots for UI updates.

## Code of Conduct

All contributors are expected to follow our [Code of Conduct](CODE_OF_CONDUCT.md).
