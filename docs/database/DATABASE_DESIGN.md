# Database design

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

A match is stable across simulated games. A round is a single game. An over is uniquely located within an innings in that round. Match sequences keep increasing even as round-local innings and over numbers repeat. The two teams, batter and bowler links represent separate foreign-key roles.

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
| `outbox_events` | Publisher | Match, event identity, type, payload, destination, retry count, next attempt and publication time |

## Required uniqueness

| Table | Constraint | Failure prevented |
|---|---|---|
| `balls` | `UNIQUE (match_id, seq)` | Two deliveries sharing a match cursor |
| `predictions` | `UNIQUE (user_id, over_id)` | A second submission during a concurrent race |
| `prediction_settlements` | `UNIQUE (prediction_id)` | Repeated scoring on job retry |
| `leaderboard_entries` | `UNIQUE (round_id, user_id)` | Split totals for a fan in the same round |
| `commentaries` | `UNIQUE (ball_id)` | Multiple persisted lines after redelivery |

Use non-null keys for these constraints. Also scope round numbers by match, innings numbers by round and over numbers by innings. Enforce that the match on a ball agrees with its parent chain, for example with composite foreign keys carrying the match ID. Avoid any unique key based solely on the displayed ball position because illegal deliveries can repeat that position.

## Transaction boundaries

1. **Advance play.** Lock the match, recheck eligibility, then lock the upcoming or active over. On its first delivery, mark it started even if illegal. Increment the match counter within the transaction. Persist the delivery, scoring state, lifecycle changes, next due time and pending outbox records atomically. Preserve the match counter across rounds. Rollback restores the counter and score together.
2. **Submit.** Resolve the current round and upcoming over under the same lock order used for play. Recheck eligibility and start time while locked. Insert one prediction and let the unique constraint arbitrate duplicates. Never rely on the UI countdown.
3. **Settle.** Use the final over total. Insert settlement records and increment the corresponding round totals only for rows actually inserted. Commit the ranking event in the same unit. Retrying a completed settlement must leave all totals unchanged.
4. **Dispatch.** Claim due outbox work in bounded batches. Release database locks before remote calls. Use expiring claims, retry failed destinations and acknowledge each success. A crash between sending and acknowledgement can repeat a message. Consumers deduplicate by stable identity.
5. **Answer.** Read facts in one consistent match and round snapshot. Do not hold a database transaction open during an AI request.

## Read paths and migration checks

| Query | Proposed access path |
|---|---|
| Replay after a cursor | Reuse the unique `(match_id, seq)` index for the ordered range |
| Scorecard and over closure | Index balls by over and sequence, and predictions by over. Batch player and commentary reads. |
| Rankings | Index round and the approved sort columns in ranking order |
| Room history | Index match, creation time and ID for stable pagination |
| Pending dispatch | Index next attempt time and ID on unpublished outbox rows |

Budget pooled connections across all processes. Check plans against realistic fixture sizes. Apply versioned, backward-compatible Prisma migrations to a blank PostgreSQL instance, then to the previous schema when one exists. Run the `demo` seed twice without resetting live data. Test foreign-key errors, concurrent conflicts, rollback and reconstruction. Never rewrite an applied migration destructively or delete existing data without approval.
