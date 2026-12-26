# Third-Party Notices & Attributions

This document lists third-party assets, fonts, and external data services referenced by Twelfthman (Krikbuzz Live).

## Fonts

- **Barlow Condensed** (`apps/web/public/BarlowCondensed-BoldItalic.ttf`)
  - License: SIL Open Font License 1.1 (see `apps/web/public/OFL.txt`)
  - Copyright: 2017 The Barlow Project Authors (<https://github.com/jpt/barlow>)

## Images & Media

- **Hero Banner Photo** (`apps/web/public/batter.jpg`)
  - Photographer: `moonwalkr`
  - Source: <https://unsplash.com/photos/0IXDeOTP4vc>
  - License: Unsplash License (attribution credited here; do not redistribute as a standalone competing image asset)

- **Player Portraits** (`apps/web/public/players/*.jpg`, `*.png` — 22 files)
  - Source noted in `apps/web/src/components/teams-panel.tsx`: Wikimedia Commons (Creative Commons)
  - **Action required before public redistribution:** Per-image photographer name, exact Wikimedia Commons file URL, and specific CC license variant (e.g., CC BY 2.0 / CC BY-SA 4.0) are **not yet cataloged** in this repository. Verify and add full attribution for every portrait, or replace with self-owned/explicitly licensed imagery, before distributing publicly or commercially.

## External Data & AI Providers (Bring Your Own Key)

This repository does **not** bundle or redistribute external live cricket feed responses. Users running the app must supply their own API keys and comply with each provider's terms of service:

- **CricketData / CricAPI** (`api.cricapi.com`) — optional live feed via `CRICAPI_KEY`
- **Sportmonks Cricket API** (`cricket.sportmonks.com`) — optional live feed via `SPORTMONKS_API_TOKEN`
- **Groq / Google Gemini / OpenRouter** — optional AI commentary, Ask, and chat moderation providers

## Trademark Note

The user-facing application is named **Twelfthman** (<https://www.twelfthman.tech>). Some legacy internal package scopes (`@krikbuzz/*`), Redis/storage keys (`krikbuzz:*`), and the repository name still contain `Krikbuzz`. "Krikbuzz" is phonetically similar to existing cricket media brands such as Cricbuzz; this project is an independent open-source/portfolio project and is **not** affiliated with or endorsed by Cricbuzz or Times Internet.
