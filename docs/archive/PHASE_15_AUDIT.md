# Phase 15 production audit

Initial verification on 22 December 2026. The local and GitHub `main` commit was `3ca3676`. The handoff's Phases 0–14 have implementation history. Current acceptance requires fresh evidence. The `.env.example` and CI edits, `.serena/`, `apps/web/AGENTS.md` and `first` existed before this audit.

## Initial deployment evidence

| Check | Result |
|---|---|
| Vercel frontend `/` | HTTP 200 |
| Vercel `/api/health` | HTTP 200, exact status body |
| Fly `/api/health` and `/api/ready` | HTTP 200, exact status body |
| Fly machine | One started machine in Singapore, passing health check; configured simulator auto-stop off |
| Fly `/api/metrics` | Redis Pub/Sub ready and active process |
| Actual Vercel browser Origin to Fly WebSocket | Successful upgrade and a ball frame |
| Vercel `/ws` | HTTP 404 |
| Fly `/` | HTTP 404 |
| GitHub Actions | Successful committed run [#19](https://github.com/sujalkamble007/Krikbuzz/actions/runs/51080225032), including Prisma generation and test database setup |

The public URLs work independently. Single-origin routing remains an acceptance blocker until verified against a staged gateway. The existing Fly deployment uses one 512 MB shared CPU machine. No additional paid infrastructure is required to propose a gateway in the existing machine. Resource and end-to-end routing verification are necessary before deployment.

## Initial production API evidence

Dedicated, randomly generated test identity: signup 201, login 200, fan role and auth envelope confirmed, admin simulation denied with 403. Match discovery returned `demo`, and a cursor query returned an ordered `balls` array. Leaderboard read returned 200 with entries, and Ask returned 200 with a grounded unsupported-question refusal. Summaries returned 200 with three highlights per result. Remaining production mutation and AI provider tests require controlled verification.

## Security and credential rotation

The read-only Git history scan covered 26 reachable commits and matched no known current production credentials. Matching test strings are deliberately fake fixtures. This scan cannot recover or rule out historical exposure outside the repository. Existing reported credential exposure requires coordinated rotation.

| Credential | Secure replacement plan |
|---|---|
| Groq | Create fresh keys in the Groq dashboard, update Fly secrets and test moderation, commentary and Ask; revoke replaced keys after verification |
| Neon | Prefer a replacement least-privilege application login, or coordinate password reset. Update `DATABASE_URL`, verify readiness, queries and simulator, then revoke the superseded credential. A password reset may temporarily interrupt existing connections. |
| Upstash | Provision replacement supported Redis credential, update `REDIS_URL` using TLS, validate readiness and pub/sub, then revoke old access. Coordinate interruption if replacement cannot coexist. |
| JWT | Replace with a high-entropy secret through Fly secrets, deploy all instances together, test authentication. Existing signed sessions become invalid and users must sign in again. |

Enter replacement credentials directly into the authenticated Fly/provider dashboard or the CLI without echoing values. Never paste them into chat, logs or Git. Fly CLI is authenticated and required secret names exist. Provider-side access and verification of replacement credentials remains pending.

## Confirmed defects and next checks

- Local full regression gave 299/300 passing tests. The distributed 20-ball alternating-hub test timed out. The local 50-client test itself achieved all 5,000 receipts (p50 64 ms, p95 76 ms, max 80 ms).
- A fresh production 375px browser session received 2,338 historical ball frames and initiated 27 summary requests within 20 seconds, 24 of which failed or were cancelled. Refresh needs to wait for historical replay and continue on live innings changes.
- Existing uncommitted CI edits deleted Prisma generation and isolated database migration/seed steps. The successful committed run used both steps. Restore these required CI prerequisites.
- The outbox is persisted but dispatch recovery has not been demonstrated. Bonus G2 currently uses a deterministic lazy summary and wicket alerts use foreground browser notifications. Record these limitations until the underlying behavior is verified or implemented.

## Deployed load test at committed baseline

50 native clients connected directly to Fly WSS with the actual Vercel browser Origin. The measurement window covered sequences 2296–2395 (100 consecutive balls per client). All 5,000 expected receipts arrived, with zero missing, duplicate, out-of-order deliveries or socket errors. Arrival time was compared with the event's `createdAt` on the local test machine. Absolute values are subject to clock skew and include network delay. Fan-out spread is the difference between earliest and latest arrival for the same sequence.

| Metric | Observed |
|---|---:|
| P50 latency | 211 ms |
| P95 latency | 672 ms |
| P99 latency | 881 ms |
| Maximum latency | 1,415 ms |
| Maximum fan-out spread | 1,159 ms |

The strict under-one-second latency criterion failed. Delivery completeness passed. Investigate the slowest receipts and repeat the measurement after any deployment changes.

A separate reconnect test observed the match advance from 2409 to 2415 over 12 seconds while the test client was disconnected. Connecting with `since=2409` returned sequences 2410 through 2415 followed by live sequence 2416, in exact order. This verifies one replay scenario and continued simulation during the test client's absence. It does not establish that no other fan was connected.
