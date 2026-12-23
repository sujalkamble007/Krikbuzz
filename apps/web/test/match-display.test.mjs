import test from "node:test";
import assert from "node:assert/strict";
import { getDisplayBall, getTargetNextOver } from "../src/lib/match-display.ts";
import { requestTimeoutSignal } from "../src/lib/matches-client.ts";

const match = {
  id: "demo",
  lastSeq: 20,
  roundNo: 8,
  maxOvers: 5,
  innings: { inningsNo: 1, target: null, status: "active" },
  predictionEligibility: { roundNo: 8, innings: 1, over: 4, open: true },
};
const ball = {
  seq: 18,
  roundNo: 8,
  innings: 1,
  over: 2,
  score: { wickets: 0, overs: "1.3", runs: 10 },
};

test("keeps request deadlines working without AbortSignal.timeout", async () => {
  const original = AbortSignal.timeout;
  Object.defineProperty(AbortSignal, "timeout", {
    value: undefined,
    configurable: true,
  });
  try {
    const signal = requestTimeoutSignal(5);
    assert.equal(signal.aborted, false);
    await new Promise((resolve) => setTimeout(resolve, 15));
    assert.equal(signal.aborted, true);
  } finally {
    Object.defineProperty(AbortSignal, "timeout", {
      value: original,
      configurable: true,
    });
  }
});

test("do not replace current metadata score with older replay deliveries", () => {
  assert.equal(getDisplayBall(match, ball), null);
  assert.equal(getDisplayBall(match, { ...ball, seq: 21 })?.seq, 21);
  assert.equal(
    getDisplayBall(
      { ...match, innings: { inningsNo: 2 } },
      { ...ball, seq: 20 },
    ),
    null,
  );
});

test("honor authoritative first over of the next innings even during earlier replay", () => {
  const transition = {
    ...match,
    innings: { inningsNo: 2 },
    predictionEligibility: { roundNo: 8, innings: 2, over: 1, open: true },
  };
  assert.deepEqual(
    getTargetNextOver(transition, ball),
    transition.predictionEligibility,
  );
});

test("an innings ending before its over limit closes predictions", () => {
  assert.equal(
    getTargetNextOver(match, {
      ...ball,
      seq: 21,
      score: { ...ball.score, wickets: 10 },
    }).open,
    false,
  );
  assert.equal(
    getTargetNextOver({ ...match, predictionEligibility: null }, ball).open,
    false,
  );
});

test("over limit and current target follow streamed deliveries", () => {
  const target = getTargetNextOver(match, { ...ball, seq: 21, over: 4 });
  assert.deepEqual(target, { roundNo: 8, innings: 1, over: 5, open: true });
  assert.equal(
    getTargetNextOver(match, { ...ball, seq: 22, over: 5 }).open,
    false,
  );
});
