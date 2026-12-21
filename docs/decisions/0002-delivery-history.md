# 0002 · Delivery history and replay

**Status.** Adopted design for persistence and delivery.

**Problem.** A database commit can succeed before a broadcast fails. Reconnecting clients can miss balls while historical reads run. A round reset must never reuse an existing match cursor.

**Considered approaches.** Keep a process-local feed, rely on Redis notifications alone, or combine PostgreSQL history, a transactional outbox and Redis fan-out.

**Selected approach.** Serialize writers on the match row. Persist the counter increment, immutable ball, resulting state and pending events together. Publish committed entries asynchronously. Store each destination's progress independently. Subscribe and buffer before reading the latest committed sequence. Replay in order, merge buffered events, deduplicate and repair gaps from PostgreSQL.

**Reasoning.** One durable history supports both score reconstruction and recovery. An interrupted transaction cannot publish an uncommitted score. A failed publication can be retried after restart. The sequence outlives any individual round.

**Trade-offs.** The lock limits concurrent writes per match. Outbox retries may repeat notifications. Replay adds database reads and bounded buffers consume memory. A slow consumer may need to reconnect.

**Consequences.** Require idempotent consumers. Test crashes before commit, after commit and after publication but before acknowledgement. Race a live delivery against replay and check gaps after a Redis interruption. See the [transaction model](../database/DATABASE_DESIGN.md) and [receipt tests](../testing/README.md).
