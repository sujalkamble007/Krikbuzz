import {
  applyDelivery,
  classifyRunsBucket,
  computeCurrentRunRate,
  computeRequiredRunRate,
  computeScoreRates,
  createInnings,
  formatOvers,
  scorePrediction,
  startSecondInnings,
} from "../src";
import type { CreateInningsInput } from "../src";

const baseFirstInningsInput: CreateInningsInput = {
  inningsNo: 1,
  battingTeamId: "IND",
  bowlingTeamId: "AUS",
  maxOvers: 2,
  strikerId: "batter-1",
  nonStrikerId: "batter-2",
  bowlerId: "bowler-1",
};

describe("formatOvers", () => {
  it.each([
    [0, "0.0"],
    [1, "0.1"],
    [5, "0.5"],
    [6, "1.0"],
    [7, "1.1"],
    [12, "2.0"],
    [47, "7.5"],
    [120, "20.0"],
  ])("formats %i legal balls as %s", (legalBalls, expected) => {
    expect(formatOvers(legalBalls)).toBe(expected);
  });

  it.each([
    -1,
    -6,
    0.1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ])("throws RangeError for invalid legal ball count %p", (invalidBalls) => {
    expect(() => formatOvers(invalidBalls)).toThrow(RangeError);
  });
});

describe("computeCurrentRunRate", () => {
  it.each([
    [0, 0],
    [1, 0],
    [5, 0],
  ])(
    "returns null when legalBalls is 0 (runs=%i, legalBalls=%i)",
    (runs, legalBalls) => {
      expect(computeCurrentRunRate(runs, legalBalls)).toBeNull();
    },
  );

  it.each([
    [0, 6, 0],
    [6, 6, 6],
    [10, 6, 10],
    [10, 7, 8.57],
    [15, 47, 1.91],
    [60, 47, 7.66],
    [200, 120, 10],
  ])(
    "computes CRR for %i runs in %i legal balls as %s",
    (runs, legalBalls, expected) => {
      expect(computeCurrentRunRate(runs, legalBalls)).toBe(expected);
    },
  );
});

describe("computeRequiredRunRate", () => {
  it.each([
    [0, 12],
    [-2, 6],
    [0, 0],
  ])(
    "returns 0 when runsRequired <= 0 (runsRequired=%i, ballsRemaining=%i)",
    (runsRequired, ballsRemaining) => {
      expect(computeRequiredRunRate(runsRequired, ballsRemaining)).toBe(0);
    },
  );

  it.each([
    [1, 0],
    [5, -1],
  ])(
    "returns null when chase needs runs with no balls remaining (runsRequired=%i, ballsRemaining=%i)",
    (runsRequired, ballsRemaining) => {
      expect(computeRequiredRunRate(runsRequired, ballsRemaining)).toBeNull();
    },
  );

  it.each([
    [6, 6, 6],
    [10, 6, 10],
    [15, 10, 9],
    [10, 7, 8.57],
    [61, 60, 6.1],
    [120, 120, 6],
  ])(
    "computes RRR for %i runs required in %i balls as %s",
    (runsRequired, ballsRemaining, expected) => {
      expect(computeRequiredRunRate(runsRequired, ballsRemaining)).toBe(
        expected,
      );
    },
  );
});

describe("computeScoreRates", () => {
  it("computes rates for 1st innings before first legal ball including opening wide", () => {
    const initial = createInnings(baseFirstInningsInput);
    const afterWide = applyDelivery(initial, {
      batRuns: 0,
      extraRuns: 1,
      extraType: "wide",
    }).state;

    expect(computeScoreRates(afterWide)).toEqual({
      overs: "0.0",
      currentRunRate: null,
      requiredRunRate: null,
      runsRequired: null,
      ballsRemaining: 12,
    });
  });

  it("computes rates for an active 1st innings", () => {
    const state = {
      ...createInnings({ ...baseFirstInningsInput, maxOvers: 20 }),
      runs: 60,
      legalBalls: 47,
    };

    expect(computeScoreRates(state)).toEqual({
      overs: "7.5",
      currentRunRate: 7.66,
      requiredRunRate: null,
      runsRequired: null,
      ballsRemaining: 73,
    });
  });

  it("computes rates for an active 2nd innings chase", () => {
    const state = createInnings({
      inningsNo: 2,
      battingTeamId: "AUS",
      bowlingTeamId: "IND",
      maxOvers: 20,
      target: 121,
      strikerId: "aus-1",
      nonStrikerId: "aus-2",
      bowlerId: "ind-1",
    });

    const midChase = {
      ...state,
      runs: 60,
      legalBalls: 60,
    };

    expect(computeScoreRates(midChase)).toEqual({
      overs: "10.0",
      currentRunRate: 6,
      requiredRunRate: 6.1,
      runsRequired: 61,
      ballsRemaining: 60,
    });
  });

  it("computes rates for a completed successful 2nd innings chase", () => {
    let first = createInnings(baseFirstInningsInput);
    // Score 14 in 2 overs: target will be 15
    first = applyDelivery(first, { batRuns: 6, extraRuns: 0 }).state;
    first = applyDelivery(first, { batRuns: 4, extraRuns: 0 }).state;
    first = applyDelivery(first, { batRuns: 4, extraRuns: 0 }).state;
    for (let i = 0; i < 3; i += 1) {
      first = applyDelivery(first, { batRuns: 0, extraRuns: 0 }).state;
    }
    for (let i = 0; i < 6; i += 1) {
      first = applyDelivery(first, {
        batRuns: 0,
        extraRuns: 0,
        nextBowlerId: "bowler-2",
      }).state;
    }

    let second = startSecondInnings(first, {
      strikerId: "aus-1",
      nonStrikerId: "aus-2",
      bowlerId: "ind-1",
    });
    second = applyDelivery(second, { batRuns: 6, extraRuns: 0 }).state;
    second = applyDelivery(second, { batRuns: 6, extraRuns: 0 }).state;
    second = applyDelivery(second, { batRuns: 4, extraRuns: 0 }).state;

    expect(computeScoreRates(second)).toEqual({
      overs: "0.3",
      currentRunRate: 32,
      requiredRunRate: 0,
      runsRequired: 0,
      ballsRemaining: 9,
    });
  });

  it("computes rates for a completed unsuccessful 2nd innings chase", () => {
    const state = {
      ...createInnings({
        inningsNo: 2,
        battingTeamId: "AUS",
        bowlingTeamId: "IND",
        maxOvers: 2,
        target: 20,
        strikerId: "aus-1",
        nonStrikerId: "aus-2",
        bowlerId: "ind-1",
      }),
      runs: 18,
      legalBalls: 12,
      status: "completed" as const,
    };

    expect(computeScoreRates(state)).toEqual({
      overs: "2.0",
      currentRunRate: 9,
      requiredRunRate: null,
      runsRequired: 2,
      ballsRemaining: 0,
    });
  });
});

describe("classifyRunsBucket", () => {
  it.each([
    [0, "0-5"],
    [1, "0-5"],
    [5, "0-5"],
    [6, "6-10"],
    [8, "6-10"],
    [10, "6-10"],
    [11, "11+"],
    [25, "11+"],
  ] as const)("classifies %i runs into bucket %s", (runs, expected) => {
    expect(classifyRunsBucket(runs)).toBe(expected);
  });

  it.each([
    -1,
    -10,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ])("throws RangeError for invalid runs %p", (invalidRuns) => {
    expect(() => classifyRunsBucket(invalidRuns)).toThrow(RangeError);
  });
});

describe("scorePrediction", () => {
  it.each([
    ["0-5", "0-5", 10],
    ["0-5", "6-10", 3],
    ["0-5", "11+", 0],
    ["6-10", "0-5", 3],
    ["6-10", "6-10", 10],
    ["6-10", "11+", 3],
    ["11+", "0-5", 0],
    ["11+", "6-10", 3],
    ["11+", "11+", 10],
  ] as const)(
    "scores predicted=%s vs actual=%s as %i points",
    (predicted, actual, expectedPoints) => {
      expect(scorePrediction(predicted, actual)).toBe(expectedPoints);
    },
  );
});
