# Public HTTP and WebSocket contracts

## Phase 19 additions

Prediction requests may also include an integer `roundNo`. When supplied, it must match the active round checked under the existing match lock, or the server returns 409. Original request bodies remain supported.

`GET /api/push/public-key` returns `{ "publicKey": "..." }` when VAPID is configured, or 503 otherwise. Signed-in fans can register their device with `POST /api/push/subscriptions` and `{ "endpoint": "https://...", "keys": { "p256dh": "...", "auth": "..." } }`. The response is `{ "subscribed": true }`. `DELETE /api/push/subscriptions` accepts `{ "endpoint": "https://..." }` and returns `{ "subscribed": false }`. Subscriptions are owned by a fan account and target wickets in the demo match.

This reference reconciles the [original assignment](../ASSIGNMENT.md) with the [implementation plan](../archive/IMPLEMENTATION_PLAN.md). The route matrix describes the repository as of 27 December 2026. Preserve all ten HTTP operations and the socket URL. The assignment fixes health, signup and login inputs, the authentication envelope, the ball-history envelope, the answer envelope and the `ball` event discriminator and sequence. Examples from the plan add illustrative values and fields. Additional implemented routes beyond the original ten are explicitly documented below.

## Public origin

Use one submitted origin for HTTPS and WSS. A client must be able to access `/api` and upgrade `/ws` on the same host. The always-live match identifier is `demo`. Replace `:id` with the match identifier and `<seq>` with the last processed sequence. A separate backend URL alone cannot satisfy this check.

**Origins recorded in Phase 15:**
- Frontend origins (Vercel): `https://www.twelfthman.tech/`, `https://twelfthman.tech/`, `https://krikbuzz-omega.vercel.app`
- Backend API & WSS host (Fly.io): `https://krikbuzz-live-api-sujal.fly.dev` (`wss://krikbuzz-live-api-sujal.fly.dev/ws?matchId=demo&since=<seq>`)

Because Vercel rewrites cannot upgrade native WebSockets, the frontend connects directly to the Fly.io WSS origin via `NEXT_PUBLIC_WS_ORIGIN`. Single-origin reverse-proxy routing remains tracked in the [Phase 15 audit](../archive/PHASE_15_AUDIT.md).

## Route and access matrix

The first table covers the original assignment. The second lists extensions implemented in the API controllers.

| Phase | Operation | Request | Successful response | Access |
|---|---|---|---|---|
| 1 | `GET /api/health` | None | 200, exact health object below | Public |
| 3 | `POST /api/auth/signup` | `email`, `password`, `name` | 201, `{token,user}` | Public, signup assigns fan |
| 3 | `POST /api/auth/login` | `email`, `password` | 200, `{token,user}` | Public |
| 5 | `GET /api/matches` | None | 200, match collection | Public read |
| 5 | `GET /api/matches/:id/balls?since=<seq>` | Path ID, integer cursor | 200, `{balls:[...]}` | Public read |
| 5 | `POST /api/matches/:id/simulate` | Path ID | 200, committed simulation result | Admin only, required |
| 6 | `/ws?matchId=<id>&since=<seq>` | Match ID, integer cursor | 101 upgrade, JSON ball messages | Public read |
| 8 | `POST /api/matches/:id/predictions` | `innings`, `over`, `bucket` | 201, `{prediction}` | Authenticated user |
| 8 | `GET /api/matches/:id/leaderboard` | Path ID | 200, round leaderboard | Public read |
| 9 | `POST /api/matches/:id/chat` | `text` | 201, `{message}` | Authenticated user |
| 11 | `POST /api/matches/:id/ask` | `question` | 200, `{answer:string, source?:string}` | Public, IP rate limit |

### Additional implemented routes

| Phase | Operation | Request | Successful response | Access |
|---|---|---|---|---|
| Infra | `GET /api/ready` | None | 200, `{status:"ok"}` if dependencies pass, otherwise 503 | Public |
| 1/13 | `GET /api/metrics` | None | 200, safe JSON snapshot (`uptimeSec`, `memoryRssBytes`, `eventLoopLagMs`, `realtime: { totalClients, rooms, pubsubReady }`), `Cache-Control: no-store` | Public |
| 3 | `GET /api/auth/me` | Bearer token | 200, authenticated current user | Authenticated user |
| 3 | `POST /api/auth/admin/provision` | Admin payload + `x-admin-provision-secret` header | 200, new admin user; 409 for an existing email | Shared secret header |
| 3 | `GET /api/auth/admin/ping` | Bearer token | 200, `{ status: "ok", role: "admin" }` | Admin only |
| 9 | `GET /api/matches/:id/chat` | Optional `?limit=` query | 200, approved chat history | Public read |
| 10 | `GET /api/matches/:id/commentary` | Path ID | 200, persisted ball commentary history | Public read |
| 14/G2 | `GET /api/matches/:id/summaries` | Path ID | 200, `{ matchId, summaries }` (3 grounded highlights per completed innings; `404` unknown match) | Public read |
| 19 | `POST /api/matches/:id/restart` | Expected `roundNo`, demo only | 200, `{matchId, roundNo, lastSeq}` | Admin only |
| 19 | `GET /api/push/public-key` | None | 200, `{publicKey}` | Public |
| 19 | `POST /api/push/subscriptions` | `endpoint`, `keys` | 201, `{subscribed:true}` | Authenticated fan |
| 19 | `DELETE /api/push/subscriptions` | `endpoint` | 200, `{subscribed:false}` | Authenticated fan |
| Match | `GET /api/matches/:id/scorecard` | Path ID | 200, `{matchId, roundNo, innings, squads?}` | Public read |
| Feed | `GET /api/feed/matches` | Optional `status` and `country` | 200, `{featured, matches, countries, meta}` | Public read |

An authenticated write derives the user ID and role from a verified bearer token (`Authorization: Bearer <token>`). Never trust a caller-supplied user ID, score, points, role or round that bypasses service rules. The assignment explicitly requires the fan and admin roles, server-side authorization and admin-only simulation. Public read access lets the 50-client evaluator connect without an extra login or custom socket command. Public sockets cannot submit mutations. See the [WebSocket protocol](WEBSOCKET_PROTOCOL.md).

## Validation and errors

Use JSON request bodies for body-bearing routes and validate them before business logic. Require the listed fields with the documented types. Reject malformed JSON, non-object payloads, invalid values and unauthorized additional fields using a strict DTO or schema at the boundary. The signup endpoint must reject or ignore attempts to set the role. Normalize email addresses consistently without changing password values. Reject empty text, question and name after trimming, and establish explicit bounded lengths when their feature is implemented. Require positive safe integers for innings and over after their indexing convention is agreed. Require a valid match identifier in the path and a decimal nonnegative safe-integer cursor in the query. Use parameterized repository calls and never include secrets or unvalidated user content in logs or error responses.

| Condition | Status | Basis |
|---|---:|---|
| Malformed JSON, missing or invalid required field, invalid cursor | 400 | Project convention, invalid email specified in the plan |
| Missing, invalid or expired bearer token on protected route, or incorrect credentials | 401 | Plan and API convention |
| Valid identity with insufficient privileges, including a fan on simulate | 403 | Plan and required role separation |
| Unknown match | 404 | Proposed |
| Duplicate email | 409 | Plan |
| Duplicate prediction or prediction window closed | 409 | Proposed, rejection and uniqueness are required |
| Abusive chat | 422 | Assignment |
| Rate limit exceeded, including sixth valid chat message inside the rolling window | 429 | Plan, assignment requires the chat limit |
| Dependencies or moderation temporarily unavailable | 503 | Proposed, withhold unmoderated chat |
| Unexpected internal failure | 500 | Proposed, generic message only |

The proposed common error response is `{ "statusCode": 400, "message": "Bad Request" }` with the appropriate status and a safe description. Keep the HTTP status and body consistent. Health and every successful assignment envelope remain unchanged. Return no moderation prompts, tokens, database error details or stack traces. Exact validation limits, duplicate semantics and error messages are finalized and covered by tests in their owning phases.

## Phase 1 · Health

```http
GET /api/health
```

Return exactly this JSON object, without a wrapper, version, timestamp or dependency details.

```json
{
  "status": "ok"
}
```

Readiness checks dependencies independently of liveness. See the [WebSocket protocol](WEBSOCKET_PROTOCOL.md) for replay behavior.

## Phase 3 · Authentication

```http
POST /api/auth/signup
POST /api/auth/login
```

Signup example from the plan. The password is an illustrative input only.

```json
{
  "name": "Sujal Kamble",
  "email": "sujal@example.com",
  "password": "ExamplePassword123!"
}
```

Authentication response example

```json
{
  "token": "jwt-token",
  "user": {
    "id": "user-id",
    "name": "Sujal Kamble",
    "email": "sujal@example.com",
    "role": "fan"
  }
}
```

Use JWT bearer authentication on protected operations. Derive identity and role on the server. Reject or ignore client attempts to grant admin access. Never return a password or hash.

| Scenario | HTTP status |
|---|---|
| Invalid email | 400 |
| Duplicate email | 409 |
| Wrong password, invalid or expired token | 401 |
| Authenticated fan attempts an admin operation | 403 |
| Login rate limit exceeded (proposed) | 429 |

The assignment specifies the login body below. Both signup and login return an object containing `token` and `user`. The detailed user fields in the example are our planned schema. Success codes and error envelopes remain unspecified.

```json
{
  "email": "sujal@example.com",
  "password": "ExamplePassword123!"
}
```

## Phase 5 · Matches and deliveries

```http
GET /api/matches
GET /api/matches/:id/scorecard
GET /api/feed/matches
GET /api/matches/:id/balls?since=<seq>
POST /api/matches/:id/simulate
POST /api/matches/:id/restart
```

The scorecard uses the active round, falling back to the latest round. Each innings includes team totals, batters, bowlers, fall of wickets and a nullable partnership. The optional `squads` object contains home and away rosters. A match with no rounds returns `roundNo: null` and `innings: []`. An unknown match returns 404.

The feed accepts one `status` (`live` by default, `upcoming` or `recent`) and one optional `country` substring matched case-insensitively against match and team names. Invalid statuses and repeated filters return 400. The country filter applies only to `matches`. The featured demo can be null. Check `meta.source`, `meta.stale` and `meta.fetchedAt` before displaying freshness. Without a configured provider, the external lists are empty and source is `unconfigured`. A provider failure can return stale cached results or empty lists with `stale: true`. Responses carry `Cache-Control: public, max-age=30`.

Read missed deliveries after the cursor in increasing sequence order. The cursor belongs to the match and survives a new round. Only an admin can trigger manual simulation. Preserve the same write safeguards as the scheduled path.

The Phase 19 administrator restart extension accepts `{ "roundNo": 12 }` with the expected active round, requires a verified admin bearer token, and is confined to `demo`. HTTP 200 returns `{ "matchId": "demo", "roundNo": 13, "lastSeq": 145 }`. A stale expected round returns HTTP 409, malformed input returns 400, guests receive 401, fans receive 403 and other match IDs receive 404. The current round is abandoned, a fresh round is initialized and the sequence is preserved. No synthetic delivery is created. Manual simulation is restricted to the server's configured match allowlist, `demo` in production.

The assignment requires ball history to return an object with a `balls` array containing every delivery whose `seq` is greater than the requested cursor. Return them in ascending sequence order. Do not silently truncate the result or require an additional paging parameter. When there are no later deliveries, return the following object.

```json
{
  "balls": []
}
```

The matches-list envelope, omitted or invalid cursor behavior, and simulation request and response bodies remain unspecified by the assignment. Proposed Phase 5 conventions are a `{ "matches": [...] }` collection carrying the stable match ID, current round, committed score and snapshot sequence, `since=0` for the complete history, and HTTP 400 for malformed cursors. A simulation request should identify the match in the path and use the same transaction as the scheduled writer. It should return only once the simulated delivery or state transition has committed. The response format and manual trigger policy are finalized in Phase 5. The following event is a live message example. The ball-history envelope is required independently of the event's additional fields. Using the same ball record shape for history and streaming permits a single client reducer.

## Phase 6 · Native WebSocket

```text
/ws?matchId=<id>&since=<seq>
/ws?matchId=demo&since=<seq>
/ws?matchId=demo&since=145
```

With a committed high-water mark of 150, a cursor of 145 means replay 146 through 150. Buffer new traffic while reading history, then send 151 and 152 if available. Discard duplicates and repair gaps from storage. A cursor of 145 must never cause a second application of 145. See the [reconnection sequence](../architecture/SYSTEM_DESIGN.md).

Ball event example

```json
{
  "type": "ball",
  "matchId": "demo",
  "seq": 145,
  "round": 2,
  "innings": 1,
  "over": 8,
  "ball": 4,
  "runs": 4,
  "isLegal": true,
  "isWicket": false,
  "batsman": "Arjun Sharma",
  "bowler": "Rahul Singh",
  "score": {
    "runs": 87,
    "wickets": 2,
    "overs": "7.4",
    "runRate": 11.35
  }
}
```

The assignment requires a JSON message for every ball with `type` equal to `ball` and an increasing integer `seq`. The plan's example adds `over` and `ball` to identify the delivery within the innings. `score.overs` is a display string. `seq` orders every delivery, including illegal ones. Do not sort by over notation. Authentication on subscription, heartbeat frames, invalid cursor handling, close codes and non-ball event schemas remain unspecified by the assignment. Proposed implementation details and required replay guarantees are maintained in the [WebSocket protocol](WEBSOCKET_PROTOCOL.md).

## Phase 8 · Predictions and leaderboard

```http
POST /api/matches/:id/predictions
GET /api/matches/:id/leaderboard
```

Authenticated fan request

```json
{
  "innings": 1,
  "over": 8,
  "bucket": "6-10"
}
```

Allowed bucket strings are `0-5`, `6-10` and `11+`. The assignment targets the next over. Resolve the current round server-side and reject submissions for other overs, duplicates and requests for an over that has started, including one opened by a wide or no-ball. The proposed successful creation response carries the saved prediction identity, resolved round, innings, over and bucket without fabricated settlement points. The proposed leaderboard response carries the same round and a sorted entries array with public fan identity, rank, points and exact-prediction count. Finalize these shapes, ranking tie policy and update contract in Phase 8. Keep private emails and credentials out of rankings. See the [scoring rules](../REQUIREMENTS.md) and the [prediction decision](../decisions/0003-predictions.md).

## Phase 9 · Fan chat

```http
POST /api/matches/:id/chat
```

Authenticated message example

```json
{
  "text": "What an amazing shot!"
}
```

Return 429 for a sixth message in a rolling ten-second window per user and 422 for abuse. Withhold messages that cannot be moderated. Only approved, persisted messages may reach the match room. The proposed successful response carries the approved message's durable identity, match, public author identity, display text and timestamp. A timeout or provider failure uses the proposed unavailable response and does not persist or broadcast the unmoderated content. Exact success, duplicate and history formats remain open for Phase 9. Chat writes retain their own identities and do not consume ball sequence numbers.

## Phase 10 · Commentary job

The example below is worker input. Persisted ball commentary history is exposed via `GET /api/matches/:id/commentary`.

```json
{
  "batsman": "Arjun Sharma",
  "bowler": "Rahul Singh",
  "runs": 6,
  "isWicket": false
}
```

Illustrative output

> SIX! Arjun Sharma takes Rahul Singh for six runs.

One validated line belongs to one persisted delivery. Correlate delayed replacements to that delivery. The transport envelope for commentary uses `type: "commentary"` correlated by `ballSeq`.

## Phase 11 · Ask the Match

```http
POST /api/matches/:id/ask
```

Ask accepts requests without a bearer token. Each API process allows 20 requests per IP in a rolling 60-second window. Excess requests receive 429.

Question example

```json
{
  "question": "Who is the top scorer?"
}
```

For the unsupported question “What is the weather at the stadium?” the supplied response is

```json
{
  "answer": "I cannot answer that from the available match data."
}
```

The assignment requires every supported answer and refusal to use an object with an `answer` string. The example preserves the original plan’s wording. Clients should allow different refusal text. Supported answers include `source` (`ai` or `db_grounded`), while refusals omit it. Supported answers must come from verified facts for the relevant match and round. See [allowed intents](../REQUIREMENTS.md).

**Anti-hallucination guardrails:** `POST /api/matches/:id/ask` classifies questions into 12 allow-listed intents only, executes zero AI-generated SQL, reads from a single DB snapshot per request, and returns grounded refusals for unsupported or out-of-scope questions.

## Contract review

Before implementing an underspecified exchange, check the [assignment](../ASSIGNMENT.md). Record the confirmed behavior or explicitly identify the chosen convention, then write contract tests. Do not silently add required fields, routes, response wrappers or status codes.
