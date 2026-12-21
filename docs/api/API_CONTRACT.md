# Public HTTP and WebSocket contracts

This reference reconciles the [original assignment](../ASSIGNMENT.md) with the [implementation plan](../IMPLEMENTATION_PLAN.md). No routes are running in Phase 0. Preserve all ten HTTP operations and the socket URL. The assignment fixes health, signup and login inputs, the authentication envelope, the ball-history envelope and the answer envelope. Examples from the plan add illustrative values and fields. The detailed user and ball fields, refusal wording and status codes below come from the plan unless explicitly required by the assignment.

## Public origin

Use one submitted origin for HTTPS and WSS. A client must be able to access `/api` and upgrade `/ws` on the same host. The always-live match identifier is `demo`. Replace `:id` with the match identifier and `<seq>` with the last processed sequence. A separate backend URL alone cannot satisfy this check.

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
GET /api/matches/:id/balls?since=<seq>
POST /api/matches/:id/simulate
```

Read missed deliveries after the cursor in increasing sequence order. The cursor belongs to the match and survives a new round. Only an admin can trigger manual simulation. Preserve the same write safeguards as the scheduled path.

The assignment requires ball history to return an object with a `balls` array containing every delivery whose `seq` is greater than the requested cursor. Return them in ascending sequence order. Do not silently truncate the result or require an additional paging parameter. When there are no later deliveries, return the following object.

```json
{
  "balls": []
}
```

The matches-list envelope, omitted or invalid cursor behavior, and simulation request and response bodies remain unspecified. The following event is a live message example. The ball-history envelope is required independently of the event's additional fields.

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

The assignment requires a JSON message for every ball with `type` equal to `ball` and an increasing integer `seq`. The plan's example adds `over` and `ball` to identify the delivery within the innings. `score.overs` is a display string. `seq` orders every delivery, including illegal ones. Do not sort by over notation. Authentication on subscription, heartbeat frames, invalid cursor handling, close codes and non-ball event schemas remain unspecified.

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

Allowed bucket strings are `0-5`, `6-10` and `11+`. The assignment targets the next over. Resolve the current round server-side and reject submissions for other overs, duplicates and requests for an over that has started, including one opened by a wide or no-ball. The plan does not assign rejection codes, successful response shapes or ranking event names. See [scoring](../REQUIREMENTS.md).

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

Return 429 for a sixth message in a rolling ten-second window per user and 422 for abuse. Withhold messages that cannot be moderated. Only approved, persisted messages may reach the match room. Success, timeout, duplicate and history formats remain open.

## Phase 10 · Commentary job

The example below is worker input. The plan adds no public commentary endpoint.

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

One validated line belongs to one persisted delivery. Correlate delayed replacements to that delivery. The transport envelope for commentary remains open.

## Phase 11 · Ask the Match

```http
POST /api/matches/:id/ask
```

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

The assignment requires every supported answer and refusal to use an object with an `answer` string. The refusal above is our planned wording. Supported answers must come from verified facts for the relevant match and round. See [allowed intents](../REQUIREMENTS.md). Exact answer wording, provider error handling on the wire and access rules for this operation remain unspecified.

## Contract review

Before implementing an underspecified exchange, check the [assignment](../ASSIGNMENT.md). Record the confirmed behavior or explicitly identify the chosen convention, then write contract tests. Do not silently add required fields, routes, response wrappers or status codes.
