# Twelfthman • full app redesign

Planning checkpoint · 26 December 2026 · [Railway reference](https://krikbuzz-production.up.railway.app/) · [Screenshot gallery](../railway-reference/index.html)

This proposal updates the visual direction in UI_REDESIGN_PLAN.md. Keep the Twelfthman identity, actual competition formats, existing links, permissions and data. Use the reference's navigation, screen hierarchy, density, colours and interaction patterns across every surface. The screenshots are design evidence only. Use our own artwork and licensed player images with initials as a fallback.

## What I verified

Chrome at 390 × 844 and 1440 × 900, using the site's public demo fan. I advanced the introduction, tried Skip, opened registration, signed in, navigated the five destinations, explored match tabs, search, schedule, rankings, history, profile, settings and notification filters. The empty inbox gained a live six with a player name, bowler, relative time, unread dot and count of one. I did not send a message, submit a prediction, change settings, clear the inbox or subscribe to device push. Physical device behaviour, guest restrictions, persistence and background delivery need separate verification. Screens were taken at different match times.

## Design baseline

- Full-width responsive canvas. Use the reference's mobile density on phones, then reflow cards and match panels across the available tablet and desktop width. Keep content readable with a generous maximum content width. Use dynamic viewport height and safe-area padding.
- Start with near-black #090e16, navy panels around #121b26, fine slate borders, off-white text, cool grey secondary text and lime around #c8f46a for actions and selection. Use red for wickets and live indicators, blue for fours and lime for sixes. Always pair colour with text or symbols. Keep the existing light theme as an option.
- Use 16px outer gutters, 8–16px gaps, 12–16px card corners, rounded filter pills and 44px minimum targets. Use tabular score digits, 48–56px primary scores, 18–22px headings and readable body text. Verify against captures at normal and enlarged text sizes.
- Pin Home, Live, Predict, Fans and Ask AI at the bottom on phones. Place the same destinations below the header on wider screens. Reserve space for navigation and the keyboard. Keep one vertical scroll area per view, restore scroll and focus on Back, and scroll selected horizontal tabs into view.

## Delivery sequence

Each row is a review checkpoint. Compare the working screen with the gallery before advancing.

| Step | Deliverable | Acceptance |
| --- | --- | --- |
| 1 · Shell | Define theme tokens, shared header, badge, button and responsive navigation in the web layout and styles. Keep match-centre.tsx as the owner of the current match connection while extracting views. | Switch destinations and use Back without losing the match, creating duplicate sockets or hiding the last row. Existing match URLs still work. |
| 2 · Entry | Three skippable introductions for scores, predictions and community. Use an original floodlight illustration, progress dots and full-width action. Rework login and signup with a large brand area, rounded form, password reveal, guest entry and clear switching. Style operator provisioning consistently. | Returning fans and direct links bypass onboarding. Guest scores open without signing in. Keep server roles, validation and protected admin restart. Offer demo fill only with an approved isolated fan account. |
| 3 · Home | Rebuild match-list.tsx around a search, bell and avatar header, swipeable fixture cards with position dots, freshness text, shortcut chips, featured live match and previews for prediction, rankings, chat and Ask. Add search, schedule and team views. | Each preview opens the right destination. Distinguish external fixtures from the always-live demo. Show Ashes as upcoming until active. Test empty search, stale feed and offline states. |
| 4 · Live and scorecard | Compact match header with flags, status and scrollable tabs. Lead with score, overs, rates, chase, active batters, bowler and partnership. Use innings selectors, batting and bowling tables, extras, wickets and offline timestamp. Add Info, Squads, Overs, Graphs, Highlights and Commentary. | Verify scorecard parity after wides, wickets, innings changes and reconnect. Plot cumulative runs and over totals with wicket markers and accessible tables. Keep three summary highlights per innings separate from the event timeline. Gate standings and News on real data. |
| 5 · Alerts | Build the inbox, preferences and celebration layer described below. | Witness an empty inbox becoming unread, category filtering, device opt-in, replay suppression and correct navigation. |
| 6 · Predict | Arena, Leaderboard and History tabs. Show points, accuracy, match strip, target over, three bucket cards, confirmation and settlement. | Use server eligibility and 10/3/0 scoring. Only display a countdown when reliable timing exists. Check duplicate taps, locked over, first extra, innings transition and stale responses. |
| 7 · Fans and Ask | Match card, discussion list, avatar rows and persistent composer. Use conversational Ask with prompts, voice, text, answer evidence and retry. | Keep moderation, 429 and 422 handling, drafts and match isolation. Ask uses stored facts. On quota failure offer Retry or Fact-Based and wait for explicit selection. Do not invent online counts, replies or citations. |
| 8 · Account and settings | Profile stats, recent predictions, earned achievements, alert switches, sound, vibration, Lite mode, theme, privacy, help and logout. | Derive every statistic from records. Confirm data support for streaks, history, reactions, presence and Hindi/Hinglish before exposing them. Verify account switching clears private state. |
| 9 · Release review | Compare all routes at 320, 390, 430, 768 and 1440px. Check both themes, keyboard, VoiceOver, reduced motion, offline PWA, loading, errors and retry. | Run lint, types, tests, build, reconnect replay and 50-client latency checks. Record local and deployed evidence separately. Keep the previous layout available for rollback during rollout. |

## Notifications and live moments

1. **Inbox** opens from the bell with Back, unread count, Mark all read, All/Wickets/Boundaries/Predictions/Rank filters and a clear empty state. Rows include icon, event, time, details and unread state. Open the associated match or prediction. Confirm Clear all and keep it scoped to the inbox.
2. **Event processing** uses one subscription. Group by match and round. Deduplicate deliveries by match and sequence, results by settlement ID and ranking changes by version. Hydrate history silently. Show a brief FOUR, SIX or WICKET overlay once on fresh events. Keep taps usable and provide a single polite announcement. Suppress motion in Lite mode or with reduced motion enabled.
3. **Preferences** separate in-app wickets, boundaries and prediction/rank changes from OS wicket alerts. Make the bell discoverable for guests. Explain sign-in, unsupported devices and installed iPhone PWA requirements. Ask for permission only after a deliberate tap. Show pending, denied, retry and unsubscribe states.
4. **Reuse** wicket-alerts.tsx, push-client.ts, public/sw.js and the API push service. Preserve signed-in fan ownership and demo-only push. Test one notification per wicket across open, background and closed states, tapping through to the right match, logout and multiple tabs.
5. **Persistence proposal** start with bounded, account-scoped local inbox history in IndexedDB. Explain device-only history. Cross-device read receipts and missed personal alerts require an authenticated server inbox and retention policy. Review that scope before adding tables or endpoints.

## First review

Implement only the shared shell and one real Home-to-Live navigation path first. Compare phone and desktop screenshots with the reference, including the navigation and visible score. Review the responsive layout and typography before extending the pattern to all screens. No production changes are part of this plan.

### Checkpoint 1 implementation evidence

The shared shell uses a dark navy canvas, lime selection and five destinations. They sit at the bottom on phones and below the header on wider screens. The layout fills available width and existing responsive grids reflow naturally. Home opens the existing live match. Live, Predict, Fans and Ask select panels in the mounted match centre and keep the existing connection owner. Browser history reflects selections and Back restores the panel. Direct `?view=` links also select their panel. The Home content, match card and inner match panels still need their planned redesign in later checkpoints. The reference captures remain in `railway-reference/`.
### Checkpoint 2 implementation evidence · reference shell language

The first visual increment now follows the reference repository's shared language without importing its fixed phone frame: near-black/navy surfaces, translucent card borders, lime active states, rounded quick-access chips, semantic live navigation icons and a full-width responsive dashboard hero. The home banner exposes real navigation to the live match, prediction arena, fan zone and Ask the Match. Bottom navigation uses accessible inline SVG icons with touch-sized targets and keeps the existing query-driven match view owner. The reference repository under `a/` remains local-only and is intentionally excluded from the application commit.
