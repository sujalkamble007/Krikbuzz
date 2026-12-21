# WebSocket protocol

**Status.** Phase 0 design. Phase 1 verifies that the public routing path supports a native upgrade. Phase 6 implements and tests the actual ball stream, replay and reconnect behavior. Phase 8, 9 and 10 add rankings, chat and commentary events. The [original assignment](../ASSIGNMENT.md) is authoritative for evaluator-visible requirements. The [HTTP contract](API_CONTRACT.md) records the required routes and example ball payload.

## Required behavior

| Requirement | Contract |
|---|---|
| Upgrade | `/ws?matchId=<id>&since=<seq>` using native WebSocket on the submitted public HTTP origin |
| Demo match | `matchId=demo` remains stable through every simulation round |
| Encoding | A JSON message for every ball with `type` equal to `ball` and an increasing integer `seq` |
| Delivery | Fan out every committed simulator delivery to every connected client of that match within one second |
| Replay | Deliver every missed ball strictly after the supplied cursor in ascending sequence order before live deliveries |
| Persistence | Retrieve authoritative historical events from PostgreSQL and continue the same sequence through match restarts and rounds |

The plan targets about two seconds per generated delivery, with the assignment requiring at least one ball every three seconds. Generation proceeds with zero viewers. The one-second receipt limit is measured separately from the simulator interval and the asynchronous AI commentary timing.

## Handshake and connection ownership

Connect using the evaluator's path and query parameters, for example `wss://<submitted-host>/ws?matchId=demo&since=145`. Local development uses the equivalent `ws://` URL. The cursor is the largest consecutive sequence already processed for that match. A new reader without local state connects with `since=0` to receive the full committed history. A reader initializing from an authoritative score snapshot can connect using the snapshot sequence after applying the corresponding historical state. A saved cursor on its own cannot serve as a score snapshot.

The following are proposed Phase 6 handshake conventions. Tests must confirm they suit the native evaluator client.

- Require a nonempty match ID and a nonnegative decimal safe-integer cursor. Determine match existence on the server. Reject malformed queries with HTTP 400 and unknown matches with HTTP 404 before upgrade where possible. A cursor beyond the committed sequence indicates inconsistent state. Reject it explicitly and have the client obtain a fresh snapshot or reconnect with a verified cursor.
- Allow public read-only match subscriptions with no mandatory post-upgrade join frame, bearer token query parameter or proprietary client library. Validate the browser Origin header against the configured allowlist when present. A missing Origin from a native test client is acceptable for the public read stream. This does not grant write privileges. Guard all authenticated mutations over their required HTTP routes.
- Associate each socket with exactly one match and remove its room registration, timers, pending replay and buffered messages on close, error or shutdown. Keep storage history independent of subscriptions.
- Use TLS for the public site and socket. A reverse proxy or platform must preserve the upgrade and query parameters. Provider behavior must be demonstrated on the deployed origin in Phase 1, with production delivery latency measured in Phase 6.

### Provisional Phase 1 probe

The separately authorized but paused Phase 1 implementation includes a minimal native socket probe at `/ws?matchId=demo&since=0`. Static inspection shows it sends `{ "type": "ready" }` after a successful upgrade, rejects invalid demo queries, and checks configured origins when present. It is intended for connectivity verification. It does not read ball history, join production rooms or emulate a ball. No probe runtime or deployment evidence is asserted by this document. When the Phase 6 stream is implemented, the evaluator must receive ball messages immediately following ordered replay or the next delivery even if no probe acknowledgement is emitted.

## Ball messages

The minimum evaluator requirement is a JSON object with the following fields. The plan's additional ball properties remain in the [ball event example](API_CONTRACT.md#phase-6--native-websocket).

```json
{
  "type": "ball",
  "seq": 146
}
```

Use the full ball shape from the API contract in production, including the match ID, round, innings, over and ball positions, runs, legality, wicket flag, participants and resulting score. The score is the committed post-delivery snapshot. `score.overs` is a display string derived from legal balls. The ball sequence is a match-wide integer that advances for every delivery including wides and no-balls. It is distinct from the displayed ball number or innings and round identifiers. The history endpoint returns the same durable delivery facts inside its required `balls` array.

The proposed persistence design allocates the next consecutive match sequence inside the transaction that saves the ball, updated match state and outbox event. Rollbacks cannot leave a missing sequence or publish uncommitted data. A JSON integer must remain exactly representable by the supported client number type. Treat an unexpected missing committed sequence as an integrity fault. See the [delivery history decision](../decisions/0002-delivery-history.md).

## Replay and live transition

PostgreSQL is the authority for what has committed. Redis Pub/Sub carries notifications quickly, and a notification may be delayed, duplicated or lost during a connection interruption. The hub and client must be able to recover from storage. The connection algorithm uses the following checkpoints.

1. Validate the connection. Register its per-match subscription and begin buffering notifications before the historical read. Wait for subscription registration to be active.
2. Obtain the committed high-water sequence `H` from durable storage. Retrieve `since < seq <= H` in ascending sequence order. Chunk internal database reads to bound memory while keeping the complete replay contract visible to the client.
3. Send these records serially without interleaving a newer live ball. Maintain a per-connection last-sent sequence. Suppress buffered events whose sequence is already replayed.
4. Drain buffered balls in sequence order. Fill any gap from durable storage before sending a later ball. Continue buffering concurrent notifications while draining. Transition to live mode under the same serialized per-connection execution so no event can slip between the catch-up stage and the live stage.
5. In live mode, drop already-sent notifications and repair a gap before sending the next event. Reconcile the durable high-water mark after subscription recovery and periodically as part of connection maintenance. This detects a final missed event even if there is no later notification to reveal the gap.
6. If a read, subscription or queue cannot be recovered safely, close the affected socket. The client reconnects using its last *processed* cursor. Never advance its cursor past missing state merely to stay online.

For `since=145` and high-water `150`, the client must receive `146,147,148,149,150` before buffered `151,152`. If a notification for `152` arrives before `151`, storage must supply `151` before `152` is released. A late duplicate notification for `149` is discarded. The [system design](../architecture/SYSTEM_DESIGN.md) contains the corresponding sequence diagram.

## Client behavior and overload handling

- Apply each contiguous ball exactly once. Update the displayed score and cursor as part of the same state transition. HTTP snapshots carry an associated sequence so an older response cannot overwrite a newer streamed score.
- Reconnect after failed handshakes or interrupted established connections using bounded exponential backoff with jitter. Reset backoff only after a stable connection. The reconnect cursor is the last event applied successfully, including after an abrupt disconnect during replay. An initial missing or inconsistent local cache must trigger a fresh snapshot with a corresponding cursor or start replay from zero.
- Use native ping/pong heartbeat frames to detect inactive sockets. Tune heartbeat, idle timeout, bounded message count and per-socket buffer-byte limits in Phase 6 against observed infrastructure and memory. Slow connections must not await an unbounded queue or delay other connections. Close an overloaded client and recover by replay instead of silently dropping its balls.
- Suggested close behavior is `1001` during graceful shutdown, `1008` for a policy violation, `1011` for an unrecoverable transient server failure and `1013` when a slow or overloaded connection should reconnect. The evaluator does not fix these close codes. Finalize reason strings and limits in Phase 6.
- Preserve the last applied cursor independently of ancillary events. Display connection, offline and reconnecting states without inventing a current score. Retry history reads when the network returns and display a safe error if recovery cannot progress.

## Supplemental event contracts

M4 requires a live leaderboard, M5 requires real-time approved fan messages, and M6 requires asynchronous AI commentary on each delivery. Their exact socket envelopes are unspecified. The following are proposed discriminators and correlation fields for the frontend and backend to agree before implementing those phases. Keep these events separate from the ball cursor and preserve the required `ball` schema.

| Proposed `type` | Identity and content | Processing rule |
|---|---|---|
| `leaderboard` | `matchId`, `round`, rankings snapshot identity and public ranking entries | Replace only the corresponding round's snapshot when newer. A repeated settlement cannot add points twice. Refresh from the leaderboard HTTP route on reconnect. |
| `chat` | `matchId`, `messageId`, public author ID and name, approved `text`, creation time | Deduplicate by durable message ID and isolate by match. Rejected or unmoderated messages never appear. Recover approved chat history through a history mechanism agreed in Phase 9. |
| `commentary` | `matchId`, `ballSeq`, persisted commentary `text` | Correlate to the original ball and replace its factual temporary line. A delayed line must not update score or cursor. Deduplicate by ball identity. Recover a committed line when loading the relevant history. |

Extending the ball-history response with already persisted commentary or adding a separate chat history read may support rehydration, but these are design proposals. The assignment requires the stated endpoints and response fields, including the `balls` array, and does not require clients to supply an ancillary cursor or additional authentication field for ball replay. Any extension must preserve the existing contract and be reviewed in its owning phase.

## Verification gates

The following cases supplement the [test strategy](../testing/README.md). This is a verification plan and does not report any Phase 6 execution.

| Case | Expected result |
|---|---|
| Initial `since=0`, rounds 1 and 2 exist | Every committed ball returned in order, including both rounds |
| Cursor `145`, high-water `150`, then live `151` and `152` | Replay `146` to `150` before `151` and `152` |
| Socket notification duplicates or reverses order | No repeated `seq`, no later ball processed before its predecessor |
| Disconnect mid-replay and reconnect using the last processed cursor | Every still-missed ball recovered, no double application |
| Last Redis notification lost without successor | Periodic high-water reconciliation supplies the missing ball or reconnect replays it |
| Invalid cursor, unknown match and disallowed Origin | Connection rejected safely without disturbing healthy subscribers |
| Slow reader and many healthy readers | Bounded backlog and cleanup for the slow socket, healthy readers retain timely delivery |
| Simulator continues with no clients | Persisted deliveries keep arriving and are available to a later subscription |
| 50 clients on the live origin, 100 consecutive deliveries each | 5,000 expected receipts, no missing, duplicate processed or out-of-order balls, every delivery below the project's one-second target |
| Phase 12 two hub instances and Redis interruption | Both groups converge on durable storage and replay after recovery |

Record the revision, deployed origin, time source or synchronized timestamps, receipt matrix, reconnect ordering, maximum delivery latency, missing or duplicate count and connection cleanup evidence. A successful Phase 1 upgrade proves the path is reachable. Phase 6 requires deployment evidence for the actual fan-out and replay contract.
