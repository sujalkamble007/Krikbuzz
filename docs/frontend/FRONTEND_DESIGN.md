# Frontend and product design

## Phase 18 · Twelfthman

Fans can enter the demo directly from the photographic banner or compare fixtures below it. The live scoreboard uses a dark green and navy striped pitch in both themes. It shows the batting side, score, overs and run rate above a projection or chase summary. The last twelve deliveries wrap on small screens, newest first. Underlined tabs retain keyboard navigation. Red marks primary actions and selection, teal supports statistics and neutral surfaces adapt to the selected theme. The local Barlow Condensed face is limited to branding and the headline so scores keep tabular system numerals.

Design references include [CricHeroes match listings](https://cricheroes.com/live-matches), [Apple accessibility guidance](https://developer.apple.com/design/human-interface-guidelines/accessibility) and [Impeccable](https://github.com/pbakaus/impeccable). The banner uses [moonwalkr’s cricket photograph](https://unsplash.com/photos/0IXDeOTP4vc) under the Unsplash License. The font license is in apps/web/public/OFL.txt.

## Original Phase 0 proposal

The following is the historical design brief. Current routes, components and dependencies are defined in apps/web.
**Authoritative inputs:** [Original assignment](../ASSIGNMENT.md) · [Requirements](../REQUIREMENTS.md) · [Implementation plan](../archive/IMPLEMENTATION_PLAN.md) · [API contract](../api/API_CONTRACT.md) · [WebSocket protocol](../api/WEBSOCKET_PROTOCOL.md) · [System design](../architecture/SYSTEM_DESIGN.md)

This document defines the product direction, screen architecture, component hierarchy, client state boundaries, real-time UX, accessibility rules, Phase 14 bonus readiness, and frontend acceptance criteria for **Krikbuzz Live**. Where the [original assignment](../ASSIGNMENT.md) leaves stack or UI details open, choices from the [implementation plan](../archive/IMPLEMENTATION_PLAN.md) are explicitly marked as **project design choices** or **proposed conventions**.

---

## 1. Product direction and mobile-first principles

Cricket is primarily watched on a phone in short, high-attention bursts. Every layout decision serves a single goal: a fan opens the app and immediately sees the live score, current batters/bowler, and recent balls without scrolling, clutter, or refresh.

### Assignment requirements vs. design choices

| Area | Requirement (`ASSIGNMENT.md`) | Project design choice (`IMPLEMENTATION_PLAN.md` / `REQUIREMENTS.md`) |
|---|---|---|
| Audience & form factor | Mobile-first web client kept open through a live match | Primary viewport **375px**; verified at **320px**, **375px**, **768px**, and **desktop (≥1280px)** |
| Stack | Any web stack (Next.js or React suggested) | Next.js App Router, strict TypeScript, Tailwind CSS, shadcn/ui, Zustand, TanStack Query, React Hook Form + Zod |
| Theme & brand | Responsive mobile UI (M7) | Dark navy/charcoal sports match centre with emerald accents and high-contrast tabular numerals |
| Data honesty | Grounded stats and commentary; never invent numbers | Never render fake live scores, placeholder commentary lines masquerading as AI output, or unimplemented future-phase widgets |

### Core mobile-first principles

1. **Immediate score hierarchy:** On **375px** and **320px**, the match header, teams, live score (`runs/wickets`), overs (`overs`), and run rate (`CRR` / `RRR`) sit above the fold with zero horizontal overflow.
2. **Visual palette (proposed design system):**
   - Base surfaces: deep navy/charcoal backgrounds (`#0B1120` canvas, `#111827` surface, `#1E293B` elevated card/border).
   - Primary accent: emerald (`#10B981` live indicator / primary action, `#34D399` hover/highlight text on dark).
   - Semantic signals: amber (`#F59E0B`) for reconnecting / pending AI / prediction closing soon; crimson (`#EF4444`) for wickets, live dot pulse (optional under reduced motion), and errors; slate (`#94A3B8`) for secondary metadata.
   - Numeric typography: `font-variant-numeric: tabular-nums` on scores, overs, run rates, ball numbers, countdowns, and leaderboard points so live updates never cause layout jitter.
3. **Touch ergonomics:** Every interactive control (tab button, bucket selector, send button, retry button, menu toggle, close icon) has a minimum touch target of **44 × 44 px** with comfortable spacing on mobile.
4. **Restrained motion:**
   - Subtle transitions only for meaningful cricket events: brief emerald highlight on boundaries (`4`/`6`), restrained crimson flash/badge pulse on wickets (`W`), and subtle row transition when commentary upgrades from factual temporary text to validated AI text.
   - Honor `@media (prefers-reduced-motion: reduce)` globally: disable transitions, pulsing dots, smooth scrolling animations, and flash keyframes, replacing them with static color/text state indicators.
5. **No generic dashboard bloat:** No sidebar mega-menus, marketing hero banners inside the match view, decorative charts without grounded match data, or invented live feeds.

### Breakpoint strategy

| Breakpoint | Width | Layout behavior |
|---|---|---|
| Compact phone | `320px` | Single column. Stacked score header, wrapped run-rate pills, horizontally scrollable match tabs with edge fade, compact 1-line ball chips, bottom-pinned chat composer inside Chat tab. |
| Primary phone | `375px` | Single column. Full team names/codes + score on one visual band, 2-column mini batter/bowler summary, swipeable/scrollable tab bar (`>=44px` height). |
| Tablet | `768px` | Top pinned match header + live score strip. Two-column workspace on Match Centre: main tab content left (`~60%`) and compact live recent-balls / quick prediction or chat summary right (`~40%`) where appropriate. |
| Desktop | `≥1280px` | Max-width `1280px`–`1440px` centred match centre. Sticky compact scoreboard bar, primary tabbed centre pane (Scorecard / Live Feed / Predictions / Ask the Match) plus optional right-hand rail for Fan Chat and Leaderboard so fans can follow both during live play. |

---

## 2. Screen architecture and navigation

Keep routes minimal and bookmarkable on the single public origin (`https://<host>`), sharing `/api` and `/ws` as required by the [API contract](../api/API_CONTRACT.md).

### Route map

| Route | Purpose | Access | Phase |
|---|---|---|---|
| `/` | Home / Matches list with live `demo` match card pinned first | Public read (proposed) | 7 |
| `/matches/[id]` | Match Centre with tabbed sub-views (default tab: `overview`) | Public read (proposed); interactive mutations gated by auth | 7–11 |
| `/login` | Sign in form (`email`, `password`) with return-URL redirect | Public (redirects away if already authenticated) | 3 |
| `/signup` | Registration form (`name`, `email`, `password`; role always `fan` server-side) | Public | 3 |
| `/admin` | Minimal Admin Controls panel (manual `POST /api/matches/:id/simulate` trigger and match status) | Authenticated `admin` only (client gate + server-enforced HTTP 403) | 5, 7 |

### Navigation structure

- **Top bar (sticky, compact):** Brand mark (`Krikbuzz Live`) linking to `/`, live connection indicator pill on match pages, and right-side auth menu (`Login` / `Sign up` when logged out; user name + role badge + optional `Admin` link + `Logout` when logged in).
- **Match Centre tabs (`/matches/[id]`):** Backed by URL search param (`?tab=overview|live|scorecard|predictions|leaderboard|chat|ask`) or clean client tab state synchronized with the URL so deep links and browser Back/Forward work.

| Tab | Key | Content & responsibility | Auth needed? | Owning phase |
|---|---|---|---|---|
| **Overview** | `overview` | Live score strip, current batters & bowler, partnership, over-by-over recent balls, latest 3–5 commentary items, quick next-over prediction prompt (when Phase 8 ships), and CTA into Chat/Ask | No (read) | 7 |
| **Live Feed** | `live` | Chronological ball-by-ball timeline (newest first toggle optional, default latest at top on mobile), temporary factual line replaced in-place by validated AI commentary, replay badge when catching up | No (read) | 7, 10 |
| **Scorecard** | `scorecard` | Full innings batting table (R, B, 4s, 6s, SR, dismissal), bowling table (O, M, R, W, Econ), extras breakdown, fall of wickets, target/result summary; Phase 14 adds G2 3-highlight innings summary if implemented | No (read) | 7, 14 (G2) |
| **Predictions** | `predictions` | Current round next-over runs bucket selector (`0-5`, `6-10`, `11+`), lock countdown / status, user's submitted prediction & settled points history for current round | Yes to submit (fan) | 8 |
| **Leaderboard** | `leaderboard` | Current round rankings table (rank, public display name, points, exact predictions), live update banner when an over settles, highlighted row for signed-in fan | No (read) | 8 |
| **Chat** | `chat` | Match-isolated approved message stream, safe plain-text rendering, message composer with live character count, rate-limit cooldown (HTTP 429) and moderation rejection (HTTP 422) feedback | Yes to send (fan) | 9 |
| **Ask the Match** | `ask` | Question composer, suggested grounded prompts, conversational Q&A list rendering `{ answer }` from server, clear refusal styling, Phase 14 optional voice mic button with text fallback | Proposed auth (`API_CONTRACT.md`) | 11, 14 (voice) |

> **Admin Simulate gate:** The `Simulate Ball` button lives on `/admin` (and optionally as a compact admin-only action in the Match Centre header when `user.role === 'admin'`). Hiding the control from fans is UX only; the backend strictly enforces admin authorization on `POST /api/matches/:id/simulate` and returns HTTP 403 otherwise.

> **Open contract note:** `POST /api/matches/:id/ask` is proposed as authenticated in [API_CONTRACT.md](../api/API_CONTRACT.md), while `ASSIGNMENT.md` does not restrict read/ask access. Confirm this before Phase 11 so the Ask tab either renders a sign-in prompt or allows guest queries consistently with the API.

---

## 3. Component hierarchy and file mapping

Following [SYSTEM_DESIGN.md](../architecture/SYSTEM_DESIGN.md), Next.js App Router route files stay thin and compose feature modules under `apps/web/src/`.

### Planned `apps/web/src/` layout

```text
apps/web/src/
  app/
    layout.tsx                  # Root layout, dark theme, font, QueryClientProvider, AuthProvider
    globals.css                 # Tailwind directives, CSS tokens, tabular-nums & reduced-motion utilities
    page.tsx                    # Home / Matches list
    login/page.tsx              # Login screen
    signup/page.tsx             # Signup screen
    admin/page.tsx              # Admin simulate console (role-gated)
    matches/[id]/page.tsx       # Match Centre shell
  components/
    ui/                         # shadcn/ui primitives (Button, Card, Tabs, Badge, Input, Skeleton, Dialog, Toast, ScrollArea)
    layout/                     # AppHeader, ConnectionBadge, AuthMenu, OfflineBanner, PageContainer
    feedback/                   # ErrorState, EmptyState, RetryBanner, RouteErrorBoundary
  features/
    auth/
      components/               # LoginForm, SignupForm, RequireAuth, RoleGate
      hooks/                    # useAuth, useLogin, useSignup, useLogout
      schemas.ts                # Zod schemas for login & signup
      service.ts                # HTTP calls to /api/auth/*
    matches/
      components/               # MatchCard, MatchList, MatchHeader, AdminSimulatePanel
      hooks/                    # useMatches, useBallHistory, useSimulateBall
      service.ts                # HTTP calls to /api/matches, /balls, /simulate
    scoreboard/
      components/               # LiveScoreStrip, BatterTable, BowlerTable, RecentBallsStrip, FullScorecard, PartnershipBar
      utils/                    # Overs, run rate, required run rate display helpers (no rule duplication)
    commentary/
      components/               # BallFeedList, BallFeedItem, CommentaryLine, ReplayProgressBanner
    predictions/
      components/               # PredictionCard, BucketSelector, LockCountdown, UserPredictionHistory
      hooks/                    # useSubmitPrediction
      schemas.ts                # Zod schema (innings, over, bucket enum)
      service.ts                # HTTP calls to /api/matches/:id/predictions
    leaderboard/
      components/               # LeaderboardTable, LeaderboardRow, RankChangeNotice
      hooks/                    # useLeaderboard
      service.ts                # HTTP calls to /api/matches/:id/leaderboard
    chat/
      components/               # ChatPanel, ChatMessageList, ChatMessageItem, ChatComposer, RateLimitNotice
      hooks/                    # useSendChat
      schemas.ts                # Zod schema (trimmed non-empty bounded text)
      service.ts                # HTTP calls to /api/matches/:id/chat
    ask/
      components/               # AskPanel, AskComposer, AskMessageList, SuggestedQuestions, VoiceInputButton (Phase 14)
      hooks/                    # useAskMatch
      schemas.ts                # Zod schema (trimmed non-empty bounded question)
      service.ts                # HTTP calls to /api/matches/:id/ask
  lib/
    api-client.ts               # Typed fetch wrapper, Bearer header injection, safe error parsing, 401 expiry handler
    ws-client.ts                # Native WebSocket lifecycle, backoff+jitter, replay cursor management
    env.ts                      # Validated public runtime config (NEXT_PUBLIC_API_BASE_URL if needed; default same-origin)
    storage.ts                  # Safe localStorage helpers (auth token, optional snapshot+cursor pair)
  stores/
    auth-store.ts               # Zustand: token, user, auth hydration/expiry status
    match-live-store.ts         # Zustand: WS status, lastSeq, deduplicated ball buffer, commentary map, live chat buffer, UI flags
```

### Key component responsibilities

- **Thin routes:** `app/matches/[id]/page.tsx` reads `params.id`, renders `MatchCentreShell`, and delegates all data/socket work to feature hooks.
- **shadcn/ui primitives:** `Tabs`, `Button`, `Card`, `Badge`, `Input`, `Skeleton`, `Alert`, `Dialog`, and `Toast`/`Sonner` provide accessible keyboard and ARIA baselines customized to the dark navy + emerald theme.
- **React Hook Form + Zod:** Every form (`LoginForm`, `SignupForm`, `PredictionCard`, `ChatComposer`, `AskComposer`) validates client-side with shared/aligned Zod schemas before network calls, and maps server HTTP 400/409/422/429 responses to inline field or form-level messages.
- **Pure display utilities:** Ball chip formatting (`0`, `1`, `4`, `6`, `W`, `Wd`, `Nb`) and score rendering consume the committed server `score` snapshot and never re-implement cricket scoring rules in components.

---

## 4. State management boundaries

Clear state ownership prevents stale HTTP responses from overwriting live WebSocket scores and avoids duplicating server data across stores.

| State category | Owner | Examples | Rules & invariants |
|---|---|---|---|
| **REST server state** | **TanStack Query** | Matches list (`GET /api/matches`), ball history catch-up (`GET /api/matches/:id/balls?since=`), leaderboard (`GET /api/matches/:id/leaderboard`), auth mutations, simulation trigger | Configure sensible `staleTime`, retry backoff (disable retry on 4xx), and explicit invalidation after mutations (e.g., invalidate leaderboard on reconnect or settlement event). Never overwrite a newer live WS score with an older HTTP snapshot. |
| **Live stream & ephemeral client UI** | **Zustand** | `matchLiveStore`: `wsStatus` (`idle \| connecting \| replaying \| live \| reconnecting \| offline \| error`), `lastSeq`, `ballsBySeq` (ordered deduplicated buffer), `commentaryBySeq`, `chatMessagesById`, `activeMatchId`, `selectedTab`, `unreadChatCount`; `authStore`: `token`, `user`, `expiresAt` | Advance `lastSeq` **only** when the next contiguous ball (`seq === lastSeq + 1`) is applied atomically alongside the score snapshot. Store non-ball events (`commentary`, `chat`, `leaderboard`) separately so they never touch `lastSeq`. Keep buffers bounded in memory. |
| **Form state & validation** | **React Hook Form + Zod** | Login/signup inputs, prediction bucket selection, chat draft text, Ask the Match question | Validate on submit/blur, disable duplicate submissions while `isSubmitting`, clear only after confirmed server success (so users never lose typed chat/questions on 429/503). |
| **Local component state** | **React `useState`** | Password visibility toggle, expanded fall-of-wickets accordion, scroll-to-bottom pin state in chat | Keep strictly local to the component. |

### Snapshot vs. stream reconciliation rule

1. On initial load of `/matches/[id]`, fetch match metadata/snapshot (if snapshot carries `snapshotSeq`) or start replay from `since=0`.
2. When an HTTP response returns a snapshot at sequence `S`, apply it **only if** `S >= store.lastSeq`. If the WebSocket has already advanced past `S`, discard the stale score portion of the HTTP response.
3. On browser reload, **never** persist `lastSeq` alone without a matching score snapshot. Either reload both `(snapshot, lastSeq)` atomically from cache/IndexedDB (Phase 14) or reset to `since=0` / fresh snapshot so the UI can never show a blank score with a high cursor.

---

## 5. Real-time UX and WebSocket lifecycle

The client connects via native browser `WebSocket` on the **same origin** as required by [WEBSOCKET_PROTOCOL.md](../api/WEBSOCKET_PROTOCOL.md):

```text
wss://<host>/ws?matchId=<id>&since=<seq>
```

(Local development uses `ws://<host>/ws?matchId=<id>&since=<seq>`.)

### Connection state machine

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Connecting: "Mount /matches/[id]"
    Connecting --> Replaying: "WS open (since >= 0)"
    Replaying --> Live: "Replay caught up"
    Live --> Reconnecting: "Close / error / network drop"
    Replaying --> Reconnecting: "Close mid-replay"
    Reconnecting --> Connecting: "Backoff + jitter timer"
    Reconnecting --> Offline: "navigator.onLine === false"
    Offline --> Connecting: "online event fired"
    Connecting --> Error: "Fatal 400/404 or max retries"
    Error --> Connecting: "User clicks Retry"
    Live --> Idle: "Unmount / switch match"
```

### Real-time UI behaviors

1. **Replay-before-live indicator:**
   - While reconnecting and draining missed deliveries (`since < H`), show a subtle amber banner: `"Catching up · replaying missed balls…"` with a live count of processed balls.
   - Do **not** hide the last known valid score during replay. Once caught up, transition the badge smoothly to emerald `"Live"` (and clear the banner).
2. **Duplicate suppression & gap safety:**
   - Maintain a `Map` / keyed buffer of processed `ball.seq` values for the active match.
   - If a received `ball` has `seq <= lastSeq`, silently discard it.
   - If `seq === lastSeq + 1`, apply the ball and update `score` and `lastSeq` in a single Zustand transaction.
   - If `seq > lastSeq + 1` (gap detected), pause advancing `lastSeq`, trigger a REST catch-up read (`GET /api/matches/:id/balls?since=<lastSeq>`), merge missing balls in ascending order, or reconnect from `lastSeq`.
3. **Offline & reconnecting banners:**
   - Listen to `window` `online`/`offline` events alongside WebSocket `close`/`error` events.
   - When disconnected, show a compact sticky status bar: `"Offline — showing last score from <time/over>. Reconnecting…"` with an immediate `"Reconnect now"` button.
   - Exponential backoff with jitter (e.g., `500ms` base, `×2` multiplier, capped at `15s`–`30s`, ±20% jitter). Reset backoff only after a stable open session.
   - Close codes from server (proposed): handle `1001` (server restarting) and `1013` (slow consumer) with automatic reconnect from `lastSeq`; handle `1008` (policy/invalid cursor) by re-fetching a fresh snapshot before reconnecting.
4. **Temporary factual commentary → AI commentary replacement:**
   - When a `ball` arrives, render an immediate factual line derived strictly from the ball payload (e.g., `"4 runs — Arjun Sharma off Rahul Singh"` or `"WICKET — Arjun Sharma dismissed"`), tagged subtly as `"Updating commentary…"` (never pretending it is AI-generated).
   - When the asynchronous `commentary` event arrives (proposed `{ type: "commentary", matchId, ballSeq, text }` in [WEBSOCKET_PROTOCOL.md](../api/WEBSOCKET_PROTOCOL.md)), match it by `ballSeq` and replace the factual line in place without changing the score, `lastSeq`, or scroll position.
   - Late commentary for older balls updates its original row quietly.
5. **Chat rate-limit (HTTP 429) & moderation (HTTP 422) feedback:**
   - Display a compact message limit hint near the composer (e.g., `"5 messages / 10s"`).
   - **HTTP 429:** Keep the user's draft text in the input, show an inline amber alert `"Slow down — limit is 5 messages every 10 seconds. Try again in a moment."`, and temporarily disable Send with a short countdown if retry timing is known.
   - **HTTP 422:** Keep the composer usable (optionally highlight the rejected text so the user can edit it), show a clear crimson inline error `"Message blocked by moderation. Please keep chat respectful."`, and **never** optimistically insert the message into the public room before server approval.
   - **HTTP 503 (moderation unavailable):** Show `"Chat moderation is temporarily unavailable. Your message was not posted."` with draft preserved and a manual retry action.
   - **Duplicate sends:** Disable Send while a request is in flight and generate an optional client request key if supported by Phase 9.
   - **Safe rendering:** Render all chat text as plain React text nodes (no `dangerouslySetInnerHTML`, no raw HTML/Markdown injection).
6. **Prediction lock countdown & disabled states:**
   - Target the server-specified **next over** (`innings`, `over`) with allowed buckets `0-5`, `6-10`, and `11+`.
   - States on the Predictions card:
     - **Unauthenticated:** Bucket buttons visible in read-only preview with CTA `"Sign in to predict"`.
     - **Open:** Clear target label (e.g., `"Predict Over 9 (Innings 1)"`), 3 large touch-friendly bucket buttons (`≥44px`), optional countdown / `"Locks on first delivery (including wides/no-balls)"` helper text, and Submit button.
     - **Submitting:** All controls disabled with spinner.
     - **Submitted:** Selected bucket locked with emerald check badge `"Prediction saved: 6-10 · waiting for over to complete"`.
     - **Locked (over started or HTTP 409):** Controls disabled with amber badge `"Locked — Over 9 is underway"`.
     - **Settled:** Shows actual runs total, actual bucket, and points awarded (`10`, `3`, or `0`).
     - **Match/innings transition:** Disabled with clear copy explaining when the next over window opens.
7. **Live leaderboard updates:**
   - Proposed WS `leaderboard` event refreshes the displayed round snapshot smoothly without duplicating points.
   - Also refetch `GET /api/matches/:id/leaderboard` on WebSocket reconnect to guarantee consistency.

---

## 6. Complete UI state matrix

Every screen and panel must explicitly implement **loading**, **empty**, **offline/reconnecting**, **error**, and **retry** states (M7).

| Screen / Panel | Loading | Empty | Offline / Reconnecting | Error & Retry |
|---|---|---|---|---|
| **Home / Matches (`/`)** | Card skeletons matching final height | `"No matches available right now."` + Retry button | Banner `"You are offline. Showing cached matches if available."` | Safe message + `"Try again"` button calling `refetch()` |
| **Match Header & Live Score** | Scoreline & pill skeletons | `"Waiting for first ball of the match…"` (`0/0`, `0.0`, `CRR —`) | Amber pill `"Reconnecting…"` preserving last valid score & over | Inline error banner + `"Reconnect"` button |
| **Overview / Batters & Bowler** | 2-row table skeletons | `"No deliveries recorded yet"` | Subtle stale indicator matching header status | Error card + `"Retry"` |
| **Live Feed & Commentary** | 4 timeline row skeletons | `"Ball-by-ball commentary will appear once play starts."` | `"Replaying missed balls…"` or `"Offline — new balls will sync automatically"` | Inline failure notice + `"Reload balls"` (REST catch-up) |
| **Scorecard** | Batting/bowling table skeletons | `"Scorecard populates after the first delivery."` | Cached/last-known scorecard with `"Last synced"` timestamp | Error state + `"Reload scorecard"` |
| **Predictions** | Card skeleton | `"No prediction window open yet."` (e.g., innings break) | Submit disabled with `"Offline — reconnect to submit prediction"` | Map 401→Sign in prompt, 409→`"Window closed or already predicted"`, 5xx→Retry |
| **Leaderboard** | 5 row skeletons | `"No scores yet — predict an over to join the leaderboard!"` | Last fetched rankings + `"Updates paused while offline"` | Error card + `"Retry"` |
| **Fan Chat** | 4 message skeletons | `"No messages yet. Say hello to fellow fans!"` | Composer disabled with `"Offline — reconnect to send messages"` | Inline 422/429/503 feedback preserving draft + retry |
| **Ask the Match** | Thinking indicator inside answer bubble (`"Checking match stats…"`) | Suggested question chips (`"Who is the top scorer?"`, `"What is the current run rate?"`, `"How many sixes so far?"`) | Submit disabled with `"Offline — reconnect to ask the match"` | Safe error bubble + `"Retry"` button; refusal rendered neutrally with `answer` text |
| **Login / Signup** | Button spinner, inputs disabled | Clean empty form | `"Offline — check your connection"` | 400 inline field errors, 401 invalid credentials, 409 duplicate email, 429 rate limited |
| **Admin Simulate (`/admin`)** | Match selector / button spinner | `"No active matches found"` | Button disabled while offline | 403 unauthorized banner, 5xx safe error + Retry |

> **Auth expiry rule:** Any protected mutation returning HTTP 401 clears the expired token from `authStore`, preserves safe context (e.g., current match URL), shows a toast `"Your session expired. Please sign in again."`, and offers a direct link to `/login?next=<encoded-path>`.

---

## 7. Accessibility (WCAG AA)

| Requirement | Frontend implementation |
|---|---|
| **Color contrast** | Verify **≥ 4.5:1** contrast for normal text and **≥ 3:1** for large text/UI boundaries across navy/charcoal surfaces (`#0B1120` / `#111827`). Never convey wickets, boundaries, or errors by color alone—pair with text/symbols (`W`, `4`, `6`, `Wd`, `Nb`, icons, labels). |
| **Keyboard navigation** | All tabs, match cards, prediction buckets, chat composer, Ask input, retry buttons, and dialogs reachable via `Tab` / `Shift+Tab`. WAI-ARIA arrow-key navigation via shadcn/ui `Tabs` (`role="tablist"`, `role="tab"`, `role="tabpanel"`). Visible focus ring (`focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950`). |
| **Focus management** | Move focus logically on route change, dialog open/close, and form error summary. Keep focus inside the chat/Ask input after sending a message (do not kick focus to body). Provide a `"Skip to main content"` link at the top of `layout.tsx`. |
| **ARIA live regions (anti-flood)** | **Score region (`aria-live="polite"`, `aria-atomic="false"`):** Announce only meaningful summaries—**wickets**, **boundaries (4/6)**, **end of over**, and **innings/match result**—rather than every dot ball, to prevent flooding screen readers during fast updates.<br>**Wicket/error alerts (`role="alert"` / `aria-live="assertive"`):** Reserve for critical errors (auth expired, moderation block) and optionally match result.<br>**Chat stream:** Do **not** set `aria-live="polite"` on a busy fan chat list; instead announce count or let users navigate the list manually so live chat never drowns out score updates. |
| **Reduced motion** | Respect `prefers-reduced-motion: reduce` for boundary/wicket flashes, live indicator pulses, skeleton shimmers, and scroll behavior. |
| **Semantic HTML & labels** | One `<h1>` per page, proper `<table>`/`<th>`/`scope` headers on Scorecard and Leaderboard, explicit `<label>` or `aria-label` on icon-only buttons, and `aria-describedby` linking form inputs to Zod/server error messages. |

---

## 8. Bonus Phase 14 readiness

These enhancements are strictly **optional** and built only after all mandatory Phases 0–13 pass (per [IMPLEMENTATION_PLAN.md](../archive/IMPLEMENTATION_PLAN.md)). Architecture decisions in Phases 3–11 should leave clean seams without adding premature dependencies.

### 8.1 Offline PWA scorecard

- **Manifest:** `apps/web/src/app/manifest.ts` (or `public/manifest.webmanifest`) with app name (`Krikbuzz Live`), dark navy `theme_color` / `background_color`, `display: "standalone"`, and 192px/512px icons.
- **Service Worker:** Cache app shell, CSS/JS chunks, and static icons; network-first with cache fallback for read-only routes; **never** cache authenticated mutation responses or stale `/api/health` responses.
- **IndexedDB scorecard cache:** Store `{ matchId, round, snapshotSeq, scorecard, syncedAt }` together atomically. On reload while offline, hydrate the scorecard with a clear `"Offline snapshot · last synced <time>"` badge. When back online, trigger normal `GET /api/matches/:id/balls?since=<snapshotSeq>` + WS catch-up.

### 8.2 Voice "Ask the Match" with text fallback

- Progressive enhancement using browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) behind a feature-detection check.
- **Mic states:** `idle`, `listening` (with explicit Stop button and visual waveform/dot honoring reduced motion), `transcribing`, `unsupported` (hide or disable mic button with tooltip), `permission-denied` (inline hint pointing to text input).
- Always keep the standard text input visible and primary so unsupported browsers (e.g., some Firefox/mobile webviews) still work identically. Optional `speechSynthesis` read-aloud toggle defaults **off**.

### 8.3 Web Push wicket notifications

- **Opt-in consent flow:** Never prompt for `Notification.requestPermission()` on page load. Show an unobtrusive `"Wicket alerts"` toggle inside Match Centre header/settings explaining what will be sent.
- **States:** `not-supported`, `default` (ready to opt in), `prompting`, `subscribed` (per-match subscription synced with backend VAPID endpoint), `denied` (show calm instructions to re-enable in browser settings; never nag).
- **Deduplication:** Include a deterministic notification `tag` (e.g., `wicket-<matchId>-<seq>`) so service worker/browser displays at most one alert per wicket even across retries.

### 8.4 G2 innings summary (good-to-have)

- When Phase 14 implements G2, display a compact `"Innings Summary"` card inside the **Scorecard** tab (and Overview during innings break) showing verified totals and **exactly three** validated highlight bullets.

---

## 9. Responsive wireframes

### 9.1 Mobile (375px primary) — Match Centre

```mermaid
flowchart TD
    Top["Top Bar: Krikbuzz Live | LIVE dot | Account"] --> Header["Match Header: Back | Demo Match · Round 2 · Innings 1"]
    Header --> Score["Score Strip: IND 87/2 (7.4 ov) | CRR 11.35 | RRR —"]
    Score --> Mini["Quick Stats: Arjun 34*(21) | Rahul 1/18 (2.4)"]
    Mini --> Recent["Recent Balls: [1] [4] [0] [Wd] [6] [W]"]
    Recent --> Tabs["Tabs (>=44px): Overview | Live | Scorecard | Predict | Board | Chat | Ask"]
    Tabs --> Panel["Active Tab Panel (Single Column Stack)"]
    Panel --> Banner["Status Banner (only if Replaying / Offline / Error)"]
```

### 9.2 Desktop (>=1280px) — Match Centre

```mermaid
flowchart LR
    subgraph Main["Primary Column (~65%)"]
        direction TB
        M1["Sticky Compact Score Bar: Teams, Score, Overs, CRR/RRR, LIVE badge"]
        M2["Tabs: Overview | Live Feed | Scorecard | Predictions | Leaderboard | Ask"]
        M3["Active Panel Content (Table / Timeline / Forms)"]
        M1 --> M2 --> M3
    end
    subgraph Rail["Right Companion Rail (~35%)"]
        direction TB
        R1["Live Fan Chat (or Quick Predictions + Leaderboard)"]
        R2["Grounded Composer / Rate-Limit Hint"]
        R1 --> R2
    end
```

### 9.3 Client data flow

```mermaid
flowchart LR
    UI["Feature Components"] --> RHF["React Hook Form + Zod"]
    RHF --> API["api-client.ts (REST)"]
    API --> TQ["TanStack Query Cache"]
    WS["ws-client.ts (Native WS)"] --> Z["Zustand matchLiveStore"]
    TQ -->|"snapshotSeq >= lastSeq"| Z
    Z --> UI
    TQ --> UI
```

---

## 10. Frontend acceptance criteria by phase

| Phase | Frontend deliverables | Verification criteria |
|---|---|---|
| **Phase 3** · Auth | `/login`, `/signup`, `authStore`, bearer injection in `api-client.ts`, role-aware header, logout, 401 expiry redirect | Valid signup/login stores token & user; invalid email/short password shows inline Zod errors; HTTP 401/409/429 rendered safely; logout clears token; admin links hidden for fans (server enforces 403). |
| **Phase 7** · Match Centre | `/` match cards, `/matches/[id]` shell, Match Header, Live Score, Batter/Bowler tables, Recent Balls, Scorecard, Live Feed shell, ConnectionBadge, Admin Simulate panel, all loading/empty/offline/error/retry states | Live updates render without page refresh or duplicate balls; reconnect replays missed balls cleanly; zero horizontal overflow at **320px**, **375px**, **768px**, and **desktop**; keyboard tabbing, focus-visible rings, ARIA live regions (no dot-ball spam), and `prefers-reduced-motion` verified; no invented data for unimplemented tabs. |
| **Phase 8** · Predictions & Leaderboard | Predictions tab (`0-5`, `6-10`, `11+`, countdown/lock/submitted/settled states), Leaderboard tab (current round, live refresh, own-row highlight) | Double-submit prevented; HTTP 409 shows locked/duplicate message; live settlement updates leaderboard once without doubling points; round switch resets displayed round cleanly. |
| **Phase 9** · Fan Chat | Chat tab (`ChatMessageList`, `ChatComposer`, character count, safe plain-text rendering) | Approved messages appear in real time without duplicate IDs; 6th message in 10s shows HTTP 429 feedback keeping draft; abusive text shows HTTP 422 and never appears in chat; 503 withholding message shown clearly; cross-match isolation verified. |
| **Phase 10** · AI Commentary | Commentary upgrade in Live Feed (`CommentaryLine`) | Immediate factual temporary line displays on every ball; async AI commentary replaces only the matching `ballSeq` row; score and `lastSeq` untouched; delayed/missing commentary never stalls live feed. |
| **Phase 11** · Ask the Match | Ask tab (`AskComposer`, suggested prompts, answer/refusal bubbles) | Submits `{ question }`, renders `{ answer }` faithfully, handles refusal copy neutrally, preserves question on error, supports retry; respects finalized auth rule from [API_CONTRACT.md](../api/API_CONTRACT.md). |
| **Phase 14** · Bonus (optional) | PWA manifest + SW + IndexedDB scorecard; G2 3-highlight summary; Voice Ask button + fallback; Web Push opt-in toggle | Offline reload shows last-synced scorecard and catches up on reconnect; voice hidden/disabled cleanly when unsupported; notification permission requested only on click with per-wicket deduplication tag. |

---

## 11. Open items to confirm in owning phases

| Item | Current assumption | Confirm by |
|---|---|---|
| Public read vs. auth for `Ask the Match` | Proposed authenticated in [API_CONTRACT.md](../api/API_CONTRACT.md) | Phase 11 |
| Supplemental WS event shapes (`commentary`, `leaderboard`, `chat`) | Proposed discriminators in [WEBSOCKET_PROTOCOL.md](../api/WEBSOCKET_PROTOCOL.md) | Phases 8, 9, 10 |
| Chat history hydration endpoint on reload/reconnect | Open design item in [WEBSOCKET_PROTOCOL.md](../api/WEBSOCKET_PROTOCOL.md) | Phase 9 |
| Ball-history commentary field vs. separate fetch on reload | Open design item in [WEBSOCKET_PROTOCOL.md](../api/WEBSOCKET_PROTOCOL.md) | Phase 10 |
| Prediction first-over / innings-break UX & shortened-over copy | Tracked in [0003-predictions.md](../decisions/0003-predictions.md) | Phase 8 |
| Exact `Retry-After` header for HTTP 429 chat cooldown countdown | Client falls back to static 10s guidance if header absent | Phase 9 |
