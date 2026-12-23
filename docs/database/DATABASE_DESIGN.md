# Database design

Phase 19 adds `push_subscriptions` with a unique endpoint, an owning user foreign key, browser encryption keys, creation time and last notification sequence. Deleting a user removes their subscriptions. The migration preserves all existing cricket and fan records.

PostgreSQL stores the authoritative match history and fan activity. This is the logical model for Phase 2. Names in the table inventory and the five specified uniqueness constraints come from the supplied plan. Column choices, indexes and operational details below are proposed design choices. Phase 0 creates no schema, migration, database or seed.

## Relationships

```mermaid
erDiagram
    TEAMS ||--o{ PLAYERS : contains
    TEAMS ||--o{ MATCHES : hosts
    TEAMS ||--o{ MATCHES : visits
    MATCHES ||--o{ MATCH_ROUNDS : repeats
    MATCH_ROUNDS ||--o{ INNINGS : contains
    TEAMS ||--o{ INNINGS : bats
    INNINGS ||--o{ OVERS : contains
    OVERS ||--o{ BALLS : contains
    MATCHES ||--o{ BALLS : sequences
    PLAYERS ||--o{ BALLS : faces
    PLAYERS ||--o{ BALLS : bowls
    USERS ||--o{ PREDICTIONS : submits
    OVERS ||--o{ PREDICTIONS : receives
    PREDICTIONS ||--o| PREDICTION_SETTLEMENTS : earns
    MATCH_ROUNDS ||--o{ LEADERBOARD_ENTRIES : ranks
    USERS ||--o{ LEADERBOARD_ENTRIES : owns
    USERS ||--o{ CHAT_MESSAGES : sends
    MATCHES ||--o{ CHAT_MESSAGES : contains
    BALLS ||--o| COMMENTARIES : generates
    INNINGS ||--o| INNINGS_SUMMARIES : summarizes
    MATCHES ||--o{ OUTBOX_EVENTS : emits
```

A match is stable across simulated games. A round is a single game. An over is uniquely located within an innings in that round. Match sequences keep increasing even as round-local innings and over numbers repeat. The two team links and player roles represent separate foreign keys. The delivery also references its non-striker and, when applicable, the dismissed player.

## Entity inventory

Each table has a primary key. References below are foreign keys. Keep durable IDs separate from human-readable numbers and names.

| Table | Owner | Data and invariants |
|---|---|---|
| `users` | Identity | Name, unique normalized email, password hash, server-assigned role and creation time |
| `teams` | Match catalogue | Team identity, display name and short name |
| `players` | Match catalogue | Team, name and playing role |
| `matches` | Simulator | Stable ID such as `demo`, two distinct teams, last sequence and next due time |
| `match_rounds` | Simulator | Match, round number, start and finish, lifecycle status and result. At most one active round per match. |
| `innings` | Scoring | Round, innings number, batting side, target if chasing, totals, legal balls and completion status |
| `overs` | Scoring | Innings, over number, first delivery time, legal count, total including extras and close status. An upcoming over can exist before play. |
| `balls` | Scoring | Immutable match, over, sequence, batter, non-striker, bowler, bat runs, extras breakdown, legality, dismissal details, resulting score and timestamp. Retain enough information for deterministic replay. |
| `predictions` | Predictions | User, over, bucket and submission time. Round derives from the referenced over. |
| `prediction_settlements` | Predictions | Prediction, actual bucket, awarded points and settlement time |
| `leaderboard_entries` | Rankings | Round, user, aggregate points and correct count. Rebuild from settlements. |
| `chat_messages` | Chat | Match, user, approved text, creation time and deduplication identity |
| `commentaries` | Commentary | Ball, verified text and creation time. Temporary UI text is separate. |
| `innings_summaries` | Bonus summary | Innings, verified summary, three highlights and creation time |
| `outbox_events` | Publisher | Match, event identity, type, payload, destination, retry count, next attempt, expiring claim and publication time |

## Proposed column types and lifecycle

The following field families guide Phase 2 migrations. Exact names and optional cricket state fields may evolve with the scoring engine in Phase 4. Domain types should hide Prisma models from API contracts.

| Table | Proposed identifiers, fields and types |
|---|---|
| `users` | UUID `id`, `email_normalized` text, `name` text, `password_hash` text, role enum (`fan`, `admin`), `created_at` timestamp |
| `teams` | Text `id`, display and short names |
| `players` | UUID `id`, `team_id`, display name, playing role |
| `matches` | Text `id`, `home_team_id`, `away_team_id`, `last_seq` bigint, `next_due_at` timestamp |
| `match_rounds` | UUID `id`, `match_id`, positive `round_no`, lifecycle enum, `started_at`, nullable `completed_at` and result |
| `innings` | UUID `id`, `round_id`, positive `innings_no`, `batting_team_id`, runs, wickets, legal balls, nullable target, lifecycle and current playing state |
| `overs` | UUID `id`, `innings_id`, positive `over_no`, runs, legal balls, nullable `started_at` and `closed_at`, lifecycle |
| `balls` | UUID `id`, `match_id`, `over_id`, positive bigint `seq`, three player IDs, nonnegative runs off bat and extras, legality, dismissal kind and player if applicable, immutable score after delivery and `created_at` |
| `predictions` | UUID `id`, `user_id`, `over_id`, bucket enum (`0-5`, `6-10`, `11+`), `created_at` |
| `prediction_settlements` | UUID `id`, `prediction_id`, actual bucket, points, `settled_at` |
| `leaderboard_entries` | UUID `id`, `round_id`, `user_id`, points and exact prediction count |
| `chat_messages` | UUID `id`, `match_id`, `user_id`, approved text, moderation completion timestamp, `created_at`, optional retry identity |
| `commentaries` | UUID `id`, `ball_id`, verified text, `created_at` |
| `innings_summaries` | UUID `id`, `innings_id`, verified summary, three highlights, `created_at` |
| `outbox_events` | UUID row `id`, `match_id`, logical `event_id`, event type, payload, destination, attempt count, `next_attempt_at`, nullable `claim_token`, `claim_expires_at` and `published_at` |

Use timestamps with time zone in PostgreSQL and UTC at application boundaries. Derive displayed over strings from legal-ball counts. Store the sequence as a database integer wide enough for continuous play. At the wire boundary convert it to a safe JSON integer with an explicit range check and validate cursors before querying. `last_seq` begins at zero and identifies the latest committed ball across all rounds.

Keep the delivery's factual inputs separate from its score projection. Persist the run components, dismissal facts, participants and legality needed to rerun the scoring engine. A score projection can accelerate reads, with the immutable deliveries providing reconstruction and regression checks. The exact playing state and scoring fields are finalized in Phase 4.

## Required uniqueness

| Table | Constraint | Failure prevented |
|---|---|---|
| `balls` | `UNIQUE (match_id, seq)` | Two deliveries sharing a match cursor |
| `predictions` | `UNIQUE (user_id, over_id)` | A second submission during a concurrent race |
| `prediction_settlements` | `UNIQUE (prediction_id)` | Repeated scoring on job retry |
| `leaderboard_entries` | `UNIQUE (round_id, user_id)` | Split totals for a fan in the same round |
| `commentaries` | `UNIQUE (ball_id)` | Multiple persisted lines after redelivery |

Use non-null keys for these constraints. Avoid any unique key based solely on the displayed ball position because illegal deliveries can repeat that position.

Additional proposed database constraints support these invariants.

| Table | Constraint |
|---|---|
| `users` | Unique normalized email. Role must be a valid server-controlled role. |
| `matches` | Different home and away team IDs. Nonnegative sequence counter. |
| `match_rounds` | Unique `(match_id, round_no)` and a partial unique index on `match_id` for active rounds. |
| `innings` | Unique `(round_id, innings_no)`. Nonnegative runs and legal balls, wickets in `0–10`. |
| `overs` | Unique `(innings_id, over_no)`. Nonnegative runs, legal balls in `0–6`, and closure cannot precede start. An over can close early when its innings ends. |
| `balls` | Positive sequence, nonnegative run components and valid foreign keys to the delivery's match, over and players. |
| `prediction_settlements` | Awarded points in `{0, 3, 10}`. Unique prediction remains the authority for one award. |
| `leaderboard_entries` | Nonnegative points and exact prediction count. |
| `innings_summaries` | Unique `innings_id`. Exactly three highlights verified before persistence. |
| `outbox_events` | Unique `(event_id, destination)` so dispatch progress stays independent across destinations. |

Enforce that a ball's redundant match key agrees with the over's parent chain. One approach carries the match key through scoped over and innings foreign keys. PostgreSQL migrations can add named constraints or partial indexes if the Prisma schema cannot express them. Phase 2 should exercise these rules against the actual database. Use restrictive deletion policies for committed deliveries, rounds, predictions and moderation records to preserve history.

## Transaction boundaries

### Advance and recover the simulator

1. Start a short database transaction. Acquire a row lock on the match before reading mutable state. The scheduler and the authenticated admin simulation path share this write boundary.
2. Read the active round and due time after acquiring the lock. Recheck that the expected due slot still matches the stored slot and is eligible using current database time sampled after lock acquisition. A competing scheduler that has already advanced the slot makes this tick ineligible. The explicit admin policy must coordinate with the same stored due time.
3. Lock the over that receives the delivery. On its first delivery, set its started state even when that delivery is illegal. Compute the new state with the pure scoring engine and increment `matches.last_seq` within the transaction.
4. Insert the immutable ball, update the score, over and innings state and next due time, and record the outbox work. Commit together. Use the committed over-closing event to trigger settlement. Use the committed ball event to trigger delivery and commentary separately.
5. When the last delivery completes a round, close it and prepare the next round and its first over under the same match lock. Commit the final delivery with its original round identity. Preserve the match ID and counter for the next due slot. Restart recovery loads the latest committed state and due time. It never reseeds live data or silently skips an uncommitted delivery.

An explicit administrator restart of `demo` also acquires the match lock and checks the expected active round. It records the interrupted round as completed with an abandonment result, retaining incomplete innings/overs and their historical predictions. The new round contains a fresh active first innings and upcoming first over. No ball, settlement or summary is manufactured, and the existing sequence and scheduled delivery time are retained.

Advance the counter with the same transaction as its delivery, so rollback restores both and preserves contiguous sequence history. Do not perform network operations inside this transaction. A database outage can interrupt the simulator's cadence. Recovery resumes persisted state and records a gap in timing measurements instead of inventing missed deliveries or hiding the outage.

### Submit and settle predictions

Both submission and advance acquire locks in match-then-over order. Resolve the active round under the lock and compare the requested innings and over against the next eligible over. Reserve upcoming over rows before first delivery so concurrent requests contend on the same row. Reject submissions after `started_at` is assigned, including after a wide or no-ball, and let the unique `(user_id, over_id)` constraint arbitrate duplicates.

Round scope is derived from the locked over's parent innings. The assignment payload has no round ID, so the API cannot always distinguish a stale request from a fresh one with identical repeated innings and over numbers after a reset. Phase 8 will define rollover handling with the existing wire format. See the [prediction decision](../decisions/0003-predictions.md) for the proposals for shortened overs and ties.

After an over closes, settle using its frozen total and the round that owns it, even when the match has already advanced to the next round. Insert each settlement and apply its leaderboard increment in the same transaction. For retries, apply points only when the unique prediction settlement insert actually succeeds, for example via a conflict-aware insert that returns inserted rows. An atomic upsert then increments `(round_id, user_id)` totals instead of overwriting totals read earlier. Write the ranking event together with the successful updates. Settlement workers process leaderboard rows in a consistent user-ID order to reduce deadlock risk. Retrying a completed settlement leaves points, exact counts and logical ranking events unchanged.

The simple locking design favors predictable correctness per match. A burst of many prediction submissions can delay the next ball if transactions hold locks too long. Keep them short, exclude AI and other remote calls, instrument lock wait times and test contention during the simulator cadence checks. Phase 12 should evaluate finer-grained locking only if measurements justify it.

### Dispatch and duplicate recovery

Use one outbox row per logical event and destination so a failed queue submission does not require replaying an already successful Redis publication. Claim due work in bounded batches, with a row lock and an expiring lease token, without waiting for rows already claimed by another worker. Commit the lease before contacting Redis, BullMQ or other remote services. Acknowledge publication using the matching lease token to prevent stale workers from overwriting a newer claim. Recover expired leases and retry with backoff. Retain diagnostic information for terminal failure and make it visible for redrive.

A crash after a successful send but before acknowledgement can repeat the send. Stable logical event IDs and durable uniqueness constraints protect processing against duplicates. Match sequence numbers control ordering and gap recovery for deliveries. A deterministic commentary job identity and the unique `commentaries.ball_id` protect the one-line-per-ball requirement. Rank notifications identify the affected round, with the database providing current totals if notifications overlap or arrive out of order.

### Read a coherent snapshot

Read a consistent match and round snapshot for scorecards, replay and AI Q&A. For replay, obtain the committed sequence high-water mark after subscribing to notifications and return every ball in the requested range `(since, highWater]` in ascending order. Do not truncate the contract's `balls` response. Stream or batch internal reads as needed for a large history while preserving the complete response. For Ask the Match, use one short consistent snapshot in the approved query handler, then release the transaction before requesting or formatting AI output.

## Read paths and migration checks

| Query | Proposed access path |
|---|---|
| Replay after a cursor | Reuse the unique `(match_id, seq)` index for the ordered range |
| Current round and innings | Index by match and round number, and round and innings number. Reuse the uniqueness indexes. |
| Scorecard and over closure | Index balls by `(over_id, seq)`, predictions by `over_id` and settlements by unique `prediction_id`. Batch player and commentary reads. |
| Rankings | Index round and the approved sort columns in ranking order |
| Room history | Index `(match_id, created_at, id)` for stable pagination |
| Pending dispatch | Partial index on `(next_attempt_at, id)` for unpublished outbox rows |

Budget pooled connections across all processes. Check query plans against realistic fixture sizes before adding indexes. Supply database access through repository and transaction interfaces. Use parameterized queries for any locking operation that requires raw SQL. The API owns DTO serialization and the scoring engine owns pure rules. In Phase 2 use a migration connection suitable for schema changes and a bounded runtime pool. Connection strings belong in validated environment configuration.

Apply versioned, backward-compatible Prisma migrations to a blank PostgreSQL instance, then to the previous schema when one exists. Run the `demo` seed twice without resetting live data. Use stable seed identities for `demo`, teams and players, and preserve any existing active state. Never rewrite an applied migration destructively or delete existing data without approval.

## Database acceptance scenarios

These are test specifications for the implementation phases. No database migrations or database tests are executed in Phase 0.

| Phase | Scenario | Expected evidence |
|---|---|---|
| 2 | Apply migrations to an empty PostgreSQL database, then run the seed twice | All tables, keys and indexes exist. The second seed preserves existing rows, sequence and active state. |
| 2 | Attempt invalid references, duplicate normalized email, sequence, prediction, settlement, leaderboard entry and commentary | Every invalid write fails at the database boundary, with unchanged valid rows. |
| 2, 5 | Abort a transaction after counter or score update | Neither a consumed sequence nor a partial ball, score or outbox row remains. |
| 5 | Start two scheduler transactions for the same due slot | One ball is committed for that slot. The other scheduler rechecks eligibility and does not generate a conflicting ball. |
| 5, 6 | Restart midway through play, complete a round, then replay an earlier cursor | The same match ID is used. Every later committed sequence appears exactly once in ascending replay order. |
| 8 | Race a prediction against the opening delivery, including an illegal delivery | Prediction commits while open or is rejected after start. More distant or duplicate predictions are rejected. |
| 8 | Race or retry settlement and overlap with a new round | One award per prediction, correct round totals and unchanged totals on a repeated settlement. |
| 10, 12 | Interrupt a dispatch before and after publication, then reclaim the lease | Work remains recoverable and duplicates produce no extra delivery state, leaderboard award or commentary row. |
| 11 | Insert deliveries during a multi-query statistics read | All values in the answer describe the same committed snapshot. |
