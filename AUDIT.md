# Twelfthman (Krikbuzz Live) — Product & Engineering Audit

> Historical audit from 27 December 2026. Test totals, line references and finding statuses describe the product polish branch. Check the current revision separately before release.

**Branch:** `audit/full-product-polish` (base `9992826`)  
**Date:** 2026-12-27  
**Baseline:** `pnpm format:check` PASS, `pnpm lint` PASS (4/4), `pnpm typecheck` PASS (6/6), `@krikbuzz/cricket-engine` 128/128 PASS, `@krikbuzz/web` 30/30 PASS, `verify_phase_0.py` PASS. Playwright verification (`playwright-core` using system Google Chrome, stored in scratch outside repo) **PASS**: 11/11 automated checks, 0 console/page errors, 0 horizontal overflow at 1440/390/360px, desktop & mobile screenshots inspected. (Caught and fixed a real regression: `.app-screen:has(.app-bottom-nav)` → `.app-screen:has(+ .app-bottom-nav)` and `.app-bottom-nav__item { position: relative; }`.)

> **Language / Hinglish note:** UI hero, broadcast toasts, Ask helper/empty states, live feed empty states, and match-list empty states use natural Hinglish with standard cricket terminology (`overs`, `innings`, `CRR`, `RRR`, `boundary`, `wicket`). Accessible `aria-label`s and API/test contracts remain English for reliability.

---

## Findings (Ordered by Severity)

| ID | Sev | Area | Location | Summary | Status |
|---|---|---|---|---|---|
| RSP-01 | P0 | Responsive / A11y | `apps/web/src/components/commentary-toast.tsx` | Fixed `bottom-5` overlaps mobile `.app-bottom-nav` (`72px + safe-area`). Merged `VIS-03`, `A11Y-02`. | Fixed (Playwright verified: `navTop=772`, `toastBottom=760`) |
| MOT-01 | P1 | Motion | `apps/web/src/components/scoreboard-header.tsx`, `globals.css` | 4/6/wicket outward `box-shadow` flash clipped by `overflow-hidden` `<section>` with no border. | Fixed (inset shadow + border added) |
| LOG-01 | P1 | Live Data | `apps/api/src/modules/matches/matches.service.ts:617` | Fall of Wickets uses 1-indexed `overNo` (shows `1.3` instead of `0.3`, `1.6` on `0.0` illegal ball). | Fixed (`601df29`) |
| LOG-02 | P1 | Live Data / AI | `apps/api/src/modules/ai/ask.service.ts:414` | Ask `LAST_WICKET` uses 1-indexed `overNo` (shows `1.3` instead of `0.3`). | Fixed (`601df29`) |
| LOG-03 | P1 | Live Data / Perf | `apps/web/src/components/match-centre.tsx:853-890` | Unbounded `chatMapRef` client cache & full re-sort on every message. | Fixed (capped at 200) |
| LOG-04 | P1 | Logic / Leak | `apps/web/src/lib/matches-client.ts:84-99` | `requestTimeoutSignal` fallback leaks `setTimeout` timers. | Deferred (modern browsers/Node use native `AbortSignal.timeout`; fallback signature cannot accept caller signal) |
| VIS-01 | P1 | Visual / Tokens | `apps/web/src/components/teams-panel.tsx:164,169,205,210` | Undefined CSS vars `--border-default` and `--bg-surface-muted`. Merged `INT-07`, `A11Y-03`. | Fixed (uses `--border-subtle` / `--bg-subtle`) |
| VIS-02 | P1 | Visual / Contrast | `apps/web/src/components/match-centre.tsx:488`, `teams-panel.tsx:180` | Hardcoded `#c8f560` invisible on white light mode (not-out `*` & Teams toggle/outline). Merged `VIS-04`, `INT-08`. | Fixed (uses `--brand` + light emerald) |
| INT-01 | P1 | Interaction | `apps/web/src/components/app-bottom-nav.tsx:99-124` | Bottom/top nav hardcodes `/matches/demo` for non-demo matches & misses `scorecard`/`leaderboard` active state. | Fixed (preserves `currentMatchId` + sub-views) |
| INT-02 | P1 | A11y / Interaction | `apps/web/src/components/match-centre.tsx:1681` | `role="tablist"` wraps an intermediate non-presentational `<div>` around `role="tab"` buttons. | Fixed (`role="tablist"` moved to inner flex div) |
| RSP-02 | P1 | Responsive | `apps/web/src/app/globals.css:67-76,126-140` | `.app-screen` adds nav padding on auth/operator routes without `AppBottomNav`; `top: 60px` overlaps `61px` header by 1px. Merged `VIS-07`. | Fixed (Playwright caught sibling selector + `position: relative`; re-verified `headerBottom=61`, `navTop=61`) |
| RSP-03 | P1 | Responsive | `apps/web/src/app/globals.css:300-308`, `match-list.tsx:523,596` | `scroll-padding-top: 82px` / `scroll-mt-28` leaves headings behind fixed desktop sub-nav (`125px`). | Fixed (`136px` / `scroll-mt-36`) |
| CNT-01 | P1 | Content | `apps/web/src/components/match-list.tsx:112` | Hero fallback displays `"Krikbuzz Live"` instead of `"Twelfthman Live"`. | Fixed |
| A11Y-01 | P1 | A11y / Contrast | `apps/web/src/components/match-ui.tsx:157-164` | `BallCircle` fails WCAG AA contrast on `four` (2.14:1), `wicket` (3.76:1), `six` (3.96:1), and light `dot` (4.34:1). | Fixed (darkened gradients + `text-slate-600`) |
| SEO-01 | P1 | SEO | `apps/web/src/app/layout.tsx`, `robots.ts`, `sitemap.ts` | Missing `metadataBase`, `openGraph`, `twitter`, `alternates.canonical`, `robots.ts`, `sitemap.ts`. | Fixed |
| MOT-02 | P2 | Sound | `apps/web/src/components/auth-nav.tsx:100` | Duplicate `click` sound when unmuting (already played inside `toggleSoundEnabled()`). | Fixed |
| MOT-03 | P2 | Sound | `apps/web/src/components/scoreboard-header.tsx:418` | Duplicate `shot` sound on admin "Simulate ball". | Fixed |
| MOT-04 | P2 | Sound | `apps/web/src/lib/cricket-fx.ts:82-120` | `AudioContext` created/resumed without prior user gesture. | Fixed (gesture unlock listeners) |
| MOT-05 | P2 | Sound | `apps/web/src/lib/cricket-fx.ts:15-30,260-320` | No master gain or per-kind cooldown for overlapping sounds. | Fixed (master GainNode + cooldowns) |
| MOT-06 | P2 | Motion | `apps/web/src/components/scoreboard-header.tsx:136-180` | Flash & `FOUR!`/`SIX!`/`WICKET!` badge trigger on historical ball on connect/reload and stay pinned. Merged `INT-04`. | Fixed (gated to post-mount + 1.8s auto-clear) |
| LOG-08 | P2 | Live Data / Mem | `apps/api/src/modules/realtime/realtime-hub.service.ts:495` | `reconcileRoom` runs unbounded `getBallsSince` without `REPLAY_PAGE_SIZE`. | Fixed (`601df29`) |
| LOG-09 | P2 | Logic / Voice | `apps/web/src/components/ask-panel.tsx:165-180` | Tab switch cancels voice without clearing handlers or resetting `listening`/`speakingId`. Merged `INT-03`. | Fixed |
| INT-05 | P2 | Interaction | `apps/web/src/app/operator/provision/page.tsx:39-115` | Missing email format check & plain-text `/login` in success message. Merged `CNT-04`. | Fixed (email regex + `<Link href="/login">`) |
| INT-06 | P2 | Interaction | `apps/web/src/components/theme-provider.tsx:29,51-53` | SSR theme snapshot & `storage` fallback default to `"light"` while init script defaults to `"dark"`. | Fixed (defaults to `"dark"`) |
| VIS-05 | P2 | Visual | `apps/web/src/components/scoreboard-header.tsx:365` | Hardcoded `#c8f560` typo instead of `var(--brand)`. | Fixed |
| VIS-09 | P2 | Visual | `apps/web/src/components/scoreboard-header.tsx:295,305` | Conflicting `bg-linear-to-br` passed to `TeamCrest` alongside `CREST_PALETTES`. | Fixed |
| VIS-10 | P2 | Visual / Layout | `apps/web/src/components/match-list.tsx:234` | Extra `mt-1` misaligns venue line inside flex `items-center` row. Merged `RSP-08`. | Fixed |
| RSP-04 | P2 | Responsive | `apps/web/src/components/match-centre.tsx:1680` | MatchCentre tab strip shows raw scrollbar on narrow viewports (`<sm`). | Fixed (`scrollbar-hide`) |
| RSP-07 | P2 | Responsive / A11y | `apps/web/src/app/globals.css:122-124` | Outer bottom nav items clip `:focus-visible` outline at viewport edge. | Fixed (`outline-offset: -3px`) |
| A11Y-04 | P2 | A11y / Perf | `apps/web/src/components/match-ui.tsx:63-71` | `TeamCrest` `<img>` omits explicit `width`/`height`. | Fixed |
| SEO-02 | P2 | SEO | `apps/web/src/app/operator/layout.tsx` | Private `/operator/provision` page lacks `noindex, nofollow` metadata. | Fixed |
| SEC-01 | P2 | Security | `apps/web/src/lib/auth-client.ts:43` | JWT stored in `localStorage`. | Deferred (cross-origin Vercel↔Fly trade-off; needs same-site proxy for `HttpOnly` cookies) |
| LOG-05 | P2 | AI UX | `apps/api/src/modules/ai/ask.service.ts:580-605`, `ask-panel.tsx` | Dead `AI_QUOTA_EXHAUSTED` UI/helper after seamless DB fallback. | Fixed (additive `source: "ai" | "db_grounded"` + subtle `DB-grounded` badge in Ask UI) |
| LOG-06 | P2 | Live Data | `apps/web/src/components/match-centre.tsx:1615` | `firstInnings` score drops from header after >120 buffered balls if REST lags. | Deferred (requires additive `firstInnings` field on `BallEventPayload` or scorecard fallback) |
| LOG-07 | P2 | Realtime | `apps/web/src/components/match-centre.tsx:1077` | `ballStallMs: 6000` reconnects when simulator is paused. | Deferred (protected by Phase 19 watchdog test contract) |
| LOG-10 | P2 | Live Data | `apps/web/src/lib/match-display.ts:47` | `getTargetNextOver` drops `target` briefly during innings transition. | Deferred (safe fail-closed during transition; protected by `match-display.test.mjs`) |
| CNT-02 | P3 | Content | `layout.tsx`, `theme-provider.tsx`, `auth-client.ts` | Legacy `localStorage` key names (`krikbuzz:*`). | Deferred (renaming would log out active users / reset theme) |
| PERF-01 | P3 | Perf | `apps/web/src/components/match-centre.tsx` | 1,839-line client component. | Deferred (structural split outside minimal polish scope) |
| VIS-12 | P3 | Visual / CSS | `globals.css:150`, `auth-nav.tsx:130` | Positional `nth-child(2)` rule hides unreachable nav links. Merged `INT-10`, `A11Y-05`. | Deferred (low-risk cleanup after core polish) |
| MOT-07..10 | P3 | Motion | `commentary-toast.tsx`, `match-centre.tsx`, `ball-feed.tsx`, `globals.css` | Toast priority, `panel-enter` replay, unused CSS keyframes, `ball-row-enter` historical gate. | Deferred (polish backlog) |
| VIS-06/08/11/13/14/15 | P3 | Visual | Various | Minor hex/outline consolidation, unused files (`home-auth-cta.tsx`, `connection-status.tsx`), `manifest` themeColor. | Deferred (polish backlog) |
| INT-09 | P3 | Interaction | `match-centre.tsx:1505` | Native `window.confirm` on admin restart. | Deferred (admin-only action) |
| RSP-05/06/09 | P3 | Responsive | `match-centre.tsx`, `auth-nav.tsx`, `match-list.tsx` | Sticky scorecard col, auth skeleton width, country select `max-w-44`. | Deferred (polish backlog) |
