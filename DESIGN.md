# Design System — Twelfthman

Visual tokens and interaction rules are defined in [`apps/web/src/app/globals.css`](apps/web/src/app/globals.css) and shared UI primitives in [`apps/web/src/components/match-ui.tsx`](apps/web/src/components/match-ui.tsx).

## Colors & Themes

Dark mode is the default theme (`<html class="dark">`). Users can toggle between light and dark modes in the header.

| Token | Light | Dark | Role |
|---|---|---|---|
| `--brand` | `#c7192b` | `#c8f46a` | Active nav, selected tabs, highlights |
| `--action` | `#c7192b` | `#c7192b` | Primary CTA buttons |
| `--bg-canvas` | `#f4f5f6` | `#090e16` | Page background |
| `--bg-surface` | `#ffffff` | `#111a25` | Cards, panels, sticky headers |
| `--bg-subtle` | `#eef2f6` | `#1b2735` | Nested controls, skeletons, subtle chips |
| `--text-primary` | `#0f172a` | `#f1f5f9` | Headings and primary values |
| `--text-secondary` | `#475569` | `#94a3b8` | Supporting labels and metadata |
| `--accent-four` | `#0284c7` | `#38bdf8` | Boundary (4) accent |
| `--accent-six` | `#7c3aed` | `#a78bfa` | Maximum (6) accent |
| `--accent-live` | `#dc2626` | `#f87171` | Live indicator and wicket accent |

The live scoreboard hero (`.stadium-hero`) intentionally stays dark green/slate in both themes for consistent broadcast contrast.

## Typography

- **Display:** `Barlow Condensed` (Bold Italic, self-hosted with `apps/web/public/OFL.txt`) for the hero headline and brand wordmark.
- **UI & body:** System sans-serif stack (`system-ui, -apple-system, ...`).
- **Numeric alignment:** `tabular-nums` on scores, overs, run rates, strike rates, and timestamps.

## Layout & Spacing

- Single centered container up to `max-w-6xl` (`1152px`).
- Mobile navigation sits fixed at the bottom (`72px + safe-area-inset-bottom`); desktop (`>=700px`) shifts it directly beneath the sticky `61px` header.
- `.app-screen:has(+ .app-bottom-nav)` adds navigation clearance only on routes that render `<AppBottomNav />`.
- Interactive controls maintain a minimum `44px` tap target.

## Key Components

- **`ScoreboardHeader`:** Fixed-dark striped pitch hero with connection status pill, score/overs/CRR, chase/projected ticker, recent balls ribbon, and post-mount-gated `FOUR!`/`SIX!`/`WICKET!` badges.
- **`BallCircle`:** High-contrast circular delivery markers (`dot`, `run`, `four`, `six`, `wicket`, `extra`) tuned to pass WCAG AA contrast in both themes.
- **`TeamsPanel` & `PlayerAvatar`:** Two-team toggle with locally bundled portraits (`object-cover object-top` with white backdrop for transparent PNGs) and initials fallback.
- **`CommentaryToast`:** Floating pill toast positioned above the mobile bottom nav (`bottom-[calc(84px+env(safe-area-inset-bottom))]`) and at `bottom-5` on desktop.

## Motion & Sound

- **Motion:** Subtle GPU-composited transitions (`ball-row-enter`, `toast-slide-up`, `score-tick`, `event-flash`, `event-flash-wicket`), with full `@media (prefers-reduced-motion: reduce)` disablement.
- **Sound:** Synthesized Web Audio cricket effects (`shot`, `boundary`, `six`, `wicket`, `click`) in `apps/web/src/lib/cricket-fx.ts`. Audio is gated behind a first user gesture, routed through a master `GainNode(0.8)`, rate-limited by per-kind cooldowns, and controllable via the header mute toggle.
- **Tone:** Natural Hinglish copy paired with standard cricket terminology (`overs`, `innings`, `CRR`, `RRR`, `target`, `boundary`, `wicket`).

## Review checklist

- Check a narrow phone viewport and both sides of the 700px navigation breakpoint. Confirm the last feed item, commentary toast and chat composer stay clear of navigation and safe areas.
- Switch themes and reload. Check focus indicators, text contrast (4.5:1 for normal text), 44px touch targets and keyboard navigation through match tabs.
- Load a match with existing deliveries, then reconnect. Historical boundaries and wickets should remain readable without replaying the celebration. Verify live events with reduced motion and mute enabled.
- Test offline and catching-up states. Use a visible text label for connection status so colour is never the only cue.
