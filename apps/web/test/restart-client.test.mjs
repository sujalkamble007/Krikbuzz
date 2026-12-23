import test from "node:test";
import assert from "node:assert/strict";
import { restartDemoMatch } from "../src/lib/matches-client.ts";
import { getDisplayBall, getTargetNextOver } from "../src/lib/match-display.ts";

test("restart sends the current round and bearer authentication to the demo endpoint", async (t) => {
  t.mock.method(globalThis, "fetch", async (path, options) => {
    assert.equal(path, "/api/matches/demo/restart");
    assert.equal(options.method, "POST");
    assert.equal(options.headers.Authorization, "Bearer admin-token");
    assert.equal(options.headers["Content-Type"], "application/json");
    assert.deepEqual(JSON.parse(options.body), { roundNo: 8 });
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json({ matchId: "demo", roundNo: 9, lastSeq: 200 });
  });
  assert.deepEqual(await restartDemoMatch(8, "admin-token"), {
    matchId: "demo",
    roundNo: 9,
    lastSeq: 200,
  });
});

test("restart rejects expired sessions, fans, and stale rounds", async (t) => {
  for (const [status, message] of [
    [401, /sign in as an admin/],
    [403, /Admin access is required/],
    [409, /round changed or is already at the start/],
  ]) {
    const mock = t.mock.method(globalThis, "fetch", async () =>
      Response.json({}, { status }),
    );
    await assert.rejects(restartDemoMatch(8, "token"), {
      name: "MatchesApiError",
      status,
      message,
    });
    mock.mock.restore();
  }
});

test("restart refuses invalid round numbers and malformed successful responses", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ matchId: "demo", roundNo: 8, lastSeq: 200 }),
  );
  for (const roundNo of [0, -1, 1.5, Infinity]) {
    await assert.rejects(restartDemoMatch(roundNo, "token"), { status: 400 });
  }
  assert.equal(fetchMock.mock.callCount(), 0);
  await assert.rejects(restartDemoMatch(8, "token"), { status: 500 });
});

test("a fresh authoritative round is displayed before its first ball without resetting the sequence", () => {
  const previousBall = {
    seq: 200,
    roundNo: 8,
    innings: 2,
    over: 20,
    score: { runs: 150, wickets: 9, overs: "19.5" },
  };
  const nextRound = {
    id: "demo",
    roundNo: 9,
    lastSeq: 200,
    innings: { inningsNo: 1, runs: 0, wickets: 0, overs: "0.0" },
    predictionEligibility: { roundNo: 9, innings: 1, over: 1, open: true },
  };
  assert.equal(getDisplayBall(nextRound, previousBall), null);
  assert.deepEqual(
    getTargetNextOver(nextRound, previousBall),
    nextRound.predictionEligibility,
  );
  const nextBall = {
    ...previousBall,
    seq: 201,
    roundNo: 9,
    innings: 1,
    over: 1,
  };
  assert.deepEqual(getDisplayBall(nextRound, nextBall), nextBall);
});
