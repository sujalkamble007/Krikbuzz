# Changelog

All notable changes to Twelfthman (Krikbuzz Live) are documented in this file.

## Unreleased

### Added

- MIT license for project code and a local setup guide covering JWT generation, service URLs and shared package builds.
- Web tests in the root `pnpm test` command.
- Open-source readiness files: `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `THIRD_PARTY_NOTICES.md`, `DESIGN.md`, `docs/ARCHITECTURE.md`, root dotfiles (`.editorconfig`, `.gitattributes`, `.nvmrc`, `.prettierrc.json`), and `.github/` issue/PR/Dependabot templates.
- SEO metadata (`metadataBase`, Open Graph, Twitter card, canonical URL), `robots.txt`, `sitemap.xml`, and `noindex, nofollow` on `/operator/provision`.
- Natural Hinglish UI copy across hero banner, broadcast toasts, Ask panel, ball feed, match list, and scoreboard empty states.
- Additive `source?: "ai" | "db_grounded"` field on Ask responses with a subtle `DB-grounded` badge in the UI.
- Teams tab with England vs Australia fourth Test XIs and locally bundled portraits.

### Fixed
- Mobile commentary toast clearance above the bottom navigation bar (`RSP-01`).
- Desktop sibling selector (`.app-screen:has(+ .app-bottom-nav)`) and active indicator positioning (`position: relative`) caught via Playwright verification (`RSP-02`).
- 1-indexed over formatting in Fall of Wickets and Ask `LAST_WICKET` (`LOG-01`, `LOG-02`).
- Bounded `reconcileRoom` replay query (`LOG-08`) and capped client chat cache at 200 messages (`LOG-03`).
- `BallCircle` WCAG AA contrast (`A11Y-01`), light-mode Teams toggle & not-out marker contrast (`VIS-01`, `VIS-02`), and `role="tablist"` structure (`INT-02`).
- Celebratory `FOUR!`/`SIX!`/`WICKET!` flash & badge gated strictly to post-initial live deliveries with auto-clear (`MOT-01`, `MOT-06`), plus sound gesture unlock, master gain, and cooldowns (`MOT-02`..`MOT-05`).
- Cleared voice recognition handlers and state on Ask tab switch (`LOG-09`).
- Fly.io 512MB OOM kill fix in `getScorecard` (`3e2afda`).

### Removed
- Unused components (`home-auth-cta.tsx`, `connection-status.tsx`), unused export (`getBallBadgeTone`), and unused devDependency (`@nestjs/testing`).
- Historical Phase 0–19 logs moved into `docs/archive/`.
