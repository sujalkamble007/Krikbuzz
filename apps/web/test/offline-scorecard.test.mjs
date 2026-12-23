import test from "node:test";
import assert from "node:assert/strict";
import {
  loadScorecardSnapshot,
  saveScorecardSnapshot,
  validateScorecardSnapshot,
} from "../src/lib/offline-scorecard.ts";

function makeSnapshot(overrides = {}) {
  return {
    matchId: "demo",
    roundNo: 1,
    inningsNo: 1,
    battingTeamShortName: "IND",
    runs: 42,
    wickets: 2,
    overs: "5.3",
    runRate: 7.64,
    lastSeq: 33,
    syncedAt: "2026-12-23T06:30:00.000Z",
    ...overrides,
  };
}

test("validates a well-formed scorecard snapshot", () => {
  const input = makeSnapshot();
  const result = validateScorecardSnapshot(input);
  assert.deepEqual(result, input);

  const nullableInput = makeSnapshot({
    roundNo: null,
    inningsNo: null,
    battingTeamShortName: null,
    runRate: null,
    runs: 0,
    wickets: 0,
    lastSeq: 0,
  });
  assert.deepEqual(validateScorecardSnapshot(nullableInput), nullableInput);
});

test("rejects snapshots with missing matchId, non-integer runs/lastSeq, negative wickets, or invalid syncedAt", () => {
  assert.equal(validateScorecardSnapshot(null), null);
  assert.equal(validateScorecardSnapshot("invalid"), null);
  assert.equal(validateScorecardSnapshot(makeSnapshot({ matchId: "" })), null);
  assert.equal(
    validateScorecardSnapshot(makeSnapshot({ matchId: "   " })),
    null,
  );
  assert.equal(validateScorecardSnapshot(makeSnapshot({ runs: 12.5 })), null);
  assert.equal(
    validateScorecardSnapshot(makeSnapshot({ runs: Number.NaN })),
    null,
  );
  assert.equal(validateScorecardSnapshot(makeSnapshot({ runs: -1 })), null);
  assert.equal(
    validateScorecardSnapshot(makeSnapshot({ lastSeq: 10.2 })),
    null,
  );
  assert.equal(validateScorecardSnapshot(makeSnapshot({ lastSeq: -1 })), null);
  assert.equal(validateScorecardSnapshot(makeSnapshot({ wickets: -1 })), null);
  assert.equal(validateScorecardSnapshot(makeSnapshot({ wickets: 11 })), null);
  assert.equal(
    validateScorecardSnapshot(makeSnapshot({ syncedAt: "not-a-date" })),
    null,
  );
  assert.equal(
    validateScorecardSnapshot(
      makeSnapshot({ syncedAt: "2026-13-40T00:00:00Z" }),
    ),
    null,
  );
  assert.equal(
    validateScorecardSnapshot(makeSnapshot({ syncedAt: "2026-12-23" })),
    null,
  );
});

test("returns false and null gracefully when indexedDB is undefined", async () => {
  const original = globalThis.indexedDB;
  Object.defineProperty(globalThis, "indexedDB", {
    value: undefined,
    configurable: true,
    writable: true,
  });

  try {
    assert.equal(await saveScorecardSnapshot(makeSnapshot()), false);
    assert.equal(await loadScorecardSnapshot("demo"), null);
  } finally {
    if (original === undefined) {
      delete globalThis.indexedDB;
    } else {
      Object.defineProperty(globalThis, "indexedDB", {
        value: original,
        configurable: true,
        writable: true,
      });
    }
  }
});
