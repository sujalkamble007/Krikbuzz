import {
  applyDelivery,
  createInnings,
  replayDeliveries,
  startSecondInnings,
} from "../src";
import type {
  CreateInningsInput,
  DeliveryInput,
  DismissalKind,
  InningsState,
} from "../src";

const baseInput: CreateInningsInput = {
  inningsNo: 1,
  battingTeamId: "IND",
  bowlingTeamId: "AUS",
  maxOvers: 2,
  strikerId: "ind-1",
  nonStrikerId: "ind-2",
  bowlerId: "aus-1",
};

function completeFirstInningsWithRuns(
  targetTotalRuns: number,
  maxOvers = 1,
): InningsState {
  let state = createInnings({ ...baseInput, maxOvers });
  let remaining = targetTotalRuns;

  for (let i = 0; i < maxOvers * 6; i += 1) {
    const batRuns =
      remaining >= 6 ? 6 : remaining >= 4 ? 4 : remaining > 0 ? remaining : 0;
    remaining -= batRuns;
    const isLastBallOfOver = (i + 1) % 6 === 0 && i + 1 < maxOvers * 6;
    state = applyDelivery(state, {
      batRuns,
      extraRuns: 0,
      ...(isLastBallOfOver
        ? { nextBowlerId: `aus-${Math.floor((i + 1) / 6) + 1}` }
        : {}),
    }).state;
  }

  return state;
}

describe("createInnings", () => {
  it("initializes a valid 1st innings with defaults", () => {
    const state = createInnings(baseInput);

    expect(state.inningsNo).toBe(1);
    expect(state.battingTeamId).toBe("IND");
    expect(state.bowlingTeamId).toBe("AUS");
    expect(state.maxOvers).toBe(2);
    expect(state.maxWickets).toBe(10);
    expect(state.target).toBeNull();
    expect(state.runs).toBe(0);
    expect(state.wickets).toBe(0);
    expect(state.legalBalls).toBe(0);
    expect(state.extrasTotal).toBe(0);
    expect(state.extrasBreakdown).toEqual({
      wide: 0,
      noBall: 0,
      bye: 0,
      legBye: 0,
    });
    expect(state.currentOverRuns).toBe(0);
    expect(state.currentOverLegalBalls).toBe(0);
    expect(state.strikerId).toBe("ind-1");
    expect(state.nonStrikerId).toBe("ind-2");
    expect(state.bowlerId).toBe("aus-1");
    expect(state.isFreeHit).toBe(false);
    expect(state.status).toBe("active");
    expect(state.result).toBeNull();
    expect(state.completedOvers).toEqual([]);
    expect(state.deliveryCount).toBe(0);
    expect(state.currentPartnership).toEqual({
      runs: 0,
      balls: 0,
      batters: ["ind-1", "ind-2"],
    });
    expect(state.batters["ind-1"]).toEqual({
      playerId: "ind-1",
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissalKind: null,
    });
    expect(state.batters["ind-2"]).toEqual({
      playerId: "ind-2",
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissalKind: null,
    });
    expect(state.bowlers["aus-1"]).toEqual({
      playerId: "aus-1",
      legalBalls: 0,
      runsConceded: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
    });
  });

  it("initializes a valid 2nd innings with target", () => {
    const state = createInnings({
      ...baseInput,
      inningsNo: 2,
      battingTeamId: "AUS",
      bowlingTeamId: "IND",
      target: 15,
    });

    expect(state.inningsNo).toBe(2);
    expect(state.target).toBe(15);
    expect(state.status).toBe("active");
  });

  it.each([
    [
      "same batting and bowling team",
      { battingTeamId: "IND", bowlingTeamId: "IND" },
    ],
    ["empty batting team ID", { battingTeamId: "   " }],
    [
      "same striker and non-striker",
      { strikerId: "ind-1", nonStrikerId: "ind-1" },
    ],
    ["maxOvers is 0", { maxOvers: 0 }],
    ["maxOvers is negative", { maxOvers: -2 }],
    ["maxOvers is non-integer", { maxOvers: 1.5 }],
    ["maxWickets is 0", { maxWickets: 0 }],
    ["maxWickets is negative", { maxWickets: -1 }],
    ["maxWickets is non-integer", { maxWickets: 2.5 }],
    ["2nd innings missing target", { inningsNo: 2 as const, target: null }],
    [
      "2nd innings undefined target",
      { inningsNo: 2 as const, target: undefined },
    ],
    ["2nd innings target is 0", { inningsNo: 2 as const, target: 0 }],
    ["2nd innings target is negative", { inningsNo: 2 as const, target: -1 }],
  ])("rejects invalid input: %s", (_label, overrides) => {
    expect(() => createInnings({ ...baseInput, ...overrides })).toThrow();
  });
});

describe("legal scoring deliveries", () => {
  it.each([
    [0, 0, 0, false],
    [1, 0, 0, true],
    [2, 0, 0, false],
    [3, 0, 0, true],
    [4, 1, 0, false],
    [6, 0, 1, false],
  ])(
    "handles batRuns=%i (fours=%i, sixes=%i, rotatesStrike=%s)",
    (batRuns, expectedFours, expectedSixes, rotatesStrike) => {
      const initial = createInnings(baseInput);
      const applied = applyDelivery(initial, { batRuns, extraRuns: 0 });
      const { state } = applied;

      expect(applied.isLegal).toBe(true);
      expect(applied.totalRuns).toBe(batRuns);
      expect(applied.overCompleted).toBe(false);
      expect(applied.inningsCompleted).toBe(false);
      expect(applied.wicketRecorded).toBe(false);

      expect(state.runs).toBe(batRuns);
      expect(state.legalBalls).toBe(1);
      expect(state.currentOverRuns).toBe(batRuns);
      expect(state.currentOverLegalBalls).toBe(1);
      expect(state.deliveryCount).toBe(1);

      expect(state.batters["ind-1"]).toEqual({
        playerId: "ind-1",
        runs: batRuns,
        balls: 1,
        fours: expectedFours,
        sixes: expectedSixes,
        isOut: false,
        dismissalKind: null,
      });
      expect(state.bowlers["aus-1"]).toEqual({
        playerId: "aus-1",
        legalBalls: 1,
        runsConceded: batRuns,
        wickets: 0,
        wides: 0,
        noBalls: 0,
      });
      expect(state.currentPartnership).toEqual({
        runs: batRuns,
        balls: 1,
        batters: ["ind-1", "ind-2"],
      });

      expect(state.strikerId).toBe(rotatesStrike ? "ind-2" : "ind-1");
      expect(state.nonStrikerId).toBe(rotatesStrike ? "ind-1" : "ind-2");
    },
  );
});

describe("extras and free hits", () => {
  it("keeps over at 0.5 when a wide is bowled after 5 legal balls", () => {
    let state = createInnings(baseInput);
    for (let i = 0; i < 5; i += 1) {
      state = applyDelivery(state, { batRuns: 0, extraRuns: 0 }).state;
    }

    const wideApplied = applyDelivery(state, {
      batRuns: 0,
      extraRuns: 1,
      extraType: "wide",
    });
    expect(wideApplied.isLegal).toBe(false);
    expect(wideApplied.overCompleted).toBe(false);
    expect(wideApplied.totalRuns).toBe(1);

    const next = wideApplied.state;
    expect(next.legalBalls).toBe(5);
    expect(next.currentOverLegalBalls).toBe(5);
    expect(next.runs).toBe(1);
    expect(next.extrasTotal).toBe(1);
    expect(next.extrasBreakdown.wide).toBe(1);
    expect(next.currentOverRuns).toBe(1);
    expect(next.bowlers["aus-1"]?.wides).toBe(1);
    expect(next.bowlers["aus-1"]?.runsConceded).toBe(1);
    expect(next.batters["ind-1"]?.balls).toBe(5);
    expect(next.deliveryCount).toBe(6);
  });

  it("rotates strike on wide with 1 run run (extraRuns=2)", () => {
    const initial = createInnings(baseInput);
    const next = applyDelivery(initial, {
      batRuns: 0,
      extraRuns: 2,
      extraType: "wide",
    }).state;

    expect(next.runs).toBe(2);
    expect(next.extrasBreakdown.wide).toBe(2);
    expect(next.strikerId).toBe("ind-2");
    expect(next.nonStrikerId).toBe("ind-1");
  });

  it("sets free hit on no-ball, retains it on wide, and consumes it on next legal delivery", () => {
    const initial = createInnings(baseInput);

    // No-ball with boundary off the bat sets free hit
    const afterNoBall = applyDelivery(initial, {
      batRuns: 4,
      extraRuns: 1,
      extraType: "no_ball",
    });
    expect(afterNoBall.isLegal).toBe(false);
    expect(afterNoBall.totalRuns).toBe(5);
    expect(afterNoBall.state.isFreeHit).toBe(true);
    expect(afterNoBall.state.extrasBreakdown.noBall).toBe(1);
    expect(afterNoBall.state.batters["ind-1"]?.runs).toBe(4);
    expect(afterNoBall.state.batters["ind-1"]?.fours).toBe(1);
    expect(afterNoBall.state.bowlers["aus-1"]?.noBalls).toBe(1);
    expect(afterNoBall.state.bowlers["aus-1"]?.runsConceded).toBe(5);
    expect(afterNoBall.state.legalBalls).toBe(0);

    // Subsequent wide retains free hit
    const afterWide = applyDelivery(afterNoBall.state, {
      batRuns: 0,
      extraRuns: 1,
      extraType: "wide",
    });
    expect(afterWide.state.isFreeHit).toBe(true);

    // Subsequent legal delivery consumes free hit
    const afterLegal = applyDelivery(afterWide.state, {
      batRuns: 0,
      extraRuns: 0,
    });
    expect(afterLegal.state.isFreeHit).toBe(false);
    expect(afterLegal.state.legalBalls).toBe(1);
  });

  it.each<DismissalKind>(["bowled", "caught", "lbw", "stumped", "hit_wicket"])(
    "rejects %s dismissal on a free hit and on a no-ball",
    (dismissalKind) => {
      const initial = createInnings(baseInput);
      const afterNoBall = applyDelivery(initial, {
        batRuns: 0,
        extraRuns: 1,
        extraType: "no_ball",
      }).state;

      expect(() =>
        applyDelivery(afterNoBall, {
          batRuns: 0,
          extraRuns: 0,
          isWicket: true,
          dismissalKind,
          nextBatterId: "ind-3",
        }),
      ).toThrow();

      expect(() =>
        applyDelivery(initial, {
          batRuns: 0,
          extraRuns: 1,
          extraType: "no_ball",
          isWicket: true,
          dismissalKind,
          nextBatterId: "ind-3",
        }),
      ).toThrow();
    },
  );

  it("allows run_out on a free hit and on a no-ball without crediting bowler", () => {
    const initial = createInnings(baseInput);

    // run_out on no-ball
    const onNoBall = applyDelivery(initial, {
      batRuns: 0,
      extraRuns: 1,
      extraType: "no_ball",
      isWicket: true,
      dismissalKind: "run_out",
      dismissedPlayerId: "ind-1",
      nextBatterId: "ind-3",
    });
    expect(onNoBall.wicketRecorded).toBe(true);
    expect(onNoBall.state.wickets).toBe(1);
    expect(onNoBall.state.bowlers["aus-1"]?.wickets).toBe(0);
    expect(onNoBall.state.isFreeHit).toBe(true);

    // run_out on free hit
    const onFreeHit = applyDelivery(onNoBall.state, {
      batRuns: 0,
      extraRuns: 0,
      isWicket: true,
      dismissalKind: "run_out",
      dismissedPlayerId: "ind-3",
      nextBatterId: "ind-4",
    });
    expect(onFreeHit.wicketRecorded).toBe(true);
    expect(onFreeHit.state.wickets).toBe(2);
    expect(onFreeHit.state.bowlers["aus-1"]?.wickets).toBe(0);
    expect(onFreeHit.state.isFreeHit).toBe(false);
  });

  it.each([
    ["bye", 1, true, "bye"],
    ["bye", 2, false, "bye"],
    ["leg_bye", 1, true, "legBye"],
    ["leg_bye", 4, false, "legBye"],
  ] as const)(
    "handles %s of %i runs without charging bowler runsConceded",
    (extraType, extraRuns, rotatesStrike, breakdownKey) => {
      const initial = createInnings(baseInput);
      const applied = applyDelivery(initial, {
        batRuns: 0,
        extraRuns,
        extraType,
      });
      const { state } = applied;

      expect(applied.isLegal).toBe(true);
      expect(applied.totalRuns).toBe(extraRuns);
      expect(state.runs).toBe(extraRuns);
      expect(state.legalBalls).toBe(1);
      expect(state.extrasTotal).toBe(extraRuns);
      expect(state.extrasBreakdown[breakdownKey]).toBe(extraRuns);
      expect(state.batters["ind-1"]?.runs).toBe(0);
      expect(state.batters["ind-1"]?.balls).toBe(1);
      expect(state.bowlers["aus-1"]?.legalBalls).toBe(1);
      expect(state.bowlers["aus-1"]?.runsConceded).toBe(0);
      expect(state.strikerId).toBe(rotatesStrike ? "ind-2" : "ind-1");
      expect(state.nonStrikerId).toBe(rotatesStrike ? "ind-1" : "ind-2");
    },
  );
});

describe("invalid delivery inputs", () => {
  it.each<[string, DeliveryInput]>([
    ["negative batRuns", { batRuns: -1, extraRuns: 0 }],
    ["negative extraRuns", { batRuns: 0, extraRuns: -1 }],
    ["batRuns greater than 6", { batRuns: 7, extraRuns: 0 }],
    ["batRuns on wide", { batRuns: 1, extraRuns: 1, extraType: "wide" }],
    ["batRuns on bye", { batRuns: 1, extraRuns: 1, extraType: "bye" }],
    ["batRuns on leg_bye", { batRuns: 1, extraRuns: 1, extraType: "leg_bye" }],
    [
      "missing extraRuns on wide",
      { batRuns: 0, extraRuns: 0, extraType: "wide" },
    ],
    [
      "missing extraRuns on no_ball",
      { batRuns: 0, extraRuns: 0, extraType: "no_ball" },
    ],
    [
      "missing extraRuns on bye",
      { batRuns: 0, extraRuns: 0, extraType: "bye" },
    ],
    [
      "missing extraRuns on leg_bye",
      { batRuns: 0, extraRuns: 0, extraType: "leg_bye" },
    ],
    ["extraRuns on normal legal delivery", { batRuns: 0, extraRuns: 1 }],
    [
      "wicket missing dismissalKind",
      { batRuns: 0, extraRuns: 0, isWicket: true },
    ],
    [
      "dismissed player not at crease",
      {
        batRuns: 0,
        extraRuns: 0,
        isWicket: true,
        dismissalKind: "run_out",
        dismissedPlayerId: "ind-9",
      },
    ],
  ])("throws for %s", (_label, delivery) => {
    const initial = createInnings(baseInput);
    expect(() => applyDelivery(initial, delivery)).toThrow();
  });

  it("throws if a second innings state is missing its target", () => {
    const corruptedSecond: InningsState = {
      ...createInnings({
        ...baseInput,
        inningsNo: 2,
        battingTeamId: "AUS",
        bowlingTeamId: "IND",
        target: 10,
      }),
      target: null,
    };

    expect(() =>
      applyDelivery(corruptedSecond, { batRuns: 1, extraRuns: 0 }),
    ).toThrow();
  });
});

describe("wickets and partnerships", () => {
  it.each<DismissalKind>(["bowled", "caught", "lbw", "stumped", "hit_wicket"])(
    "credits %s dismissal to bowler and resets partnership",
    (dismissalKind) => {
      let state = createInnings(baseInput);
      state = applyDelivery(state, { batRuns: 4, extraRuns: 0 }).state;

      const wicket = applyDelivery(state, {
        batRuns: 0,
        extraRuns: 0,
        isWicket: true,
        dismissalKind,
        nextBatterId: "ind-3",
      });

      expect(wicket.wicketRecorded).toBe(true);
      expect(wicket.state.wickets).toBe(1);
      expect(wicket.state.bowlers["aus-1"]?.wickets).toBe(1);
      expect(wicket.state.batters["ind-1"]?.isOut).toBe(true);
      expect(wicket.state.batters["ind-1"]?.dismissalKind).toBe(dismissalKind);
      expect(wicket.state.strikerId).toBe("ind-3");
      expect(wicket.state.nonStrikerId).toBe("ind-2");
      expect(wicket.state.currentPartnership).toEqual({
        runs: 0,
        balls: 0,
        batters: ["ind-3", "ind-2"],
      });
    },
  );

  it("handles non-striker run_out without crediting bowler", () => {
    const initial = createInnings(baseInput);
    const wicket = applyDelivery(initial, {
      batRuns: 0,
      extraRuns: 0,
      isWicket: true,
      dismissalKind: "run_out",
      dismissedPlayerId: "ind-2",
      nextBatterId: "ind-3",
    });

    expect(wicket.wicketRecorded).toBe(true);
    expect(wicket.state.wickets).toBe(1);
    expect(wicket.state.bowlers["aus-1"]?.wickets).toBe(0);
    expect(wicket.state.batters["ind-2"]?.isOut).toBe(true);
    expect(wicket.state.batters["ind-2"]?.dismissalKind).toBe("run_out");
    expect(wicket.state.batters["ind-1"]?.isOut).toBe(false);
    expect(wicket.state.strikerId).toBe("ind-1");
    expect(wicket.state.nonStrikerId).toBe("ind-3");
    expect(wicket.state.currentPartnership).toEqual({
      runs: 0,
      balls: 0,
      batters: ["ind-1", "ind-3"],
    });
  });
});

describe("strike rotation and over completion", () => {
  it("keeps the same batter on strike when an odd run is scored on ball 6", () => {
    let state = createInnings(baseInput);
    // 5 dots -> ind-1 still on strike
    for (let i = 0; i < 5; i += 1) {
      state = applyDelivery(state, { batRuns: 0, extraRuns: 0 }).state;
    }

    const ball6 = applyDelivery(state, {
      batRuns: 1,
      extraRuns: 0,
      nextBowlerId: "aus-2",
    });

    expect(ball6.overCompleted).toBe(true);
    expect(ball6.state.strikerId).toBe("ind-1");
    expect(ball6.state.nonStrikerId).toBe("ind-2");
    expect(ball6.state.bowlerId).toBe("aus-2");
    expect(ball6.state.completedOvers).toEqual([1]);
    expect(ball6.state.currentOverRuns).toBe(0);
    expect(ball6.state.currentOverLegalBalls).toBe(0);
  });

  it("swaps strike at over end after even runs on ball 6 and includes extras in completedOvers", () => {
    let state = createInnings(baseInput);
    state = applyDelivery(state, {
      batRuns: 0,
      extraRuns: 1,
      extraType: "wide",
    }).state;
    for (let i = 0; i < 5; i += 1) {
      state = applyDelivery(state, { batRuns: 0, extraRuns: 0 }).state;
    }
    const ball6 = applyDelivery(state, {
      batRuns: 2,
      extraRuns: 0,
      nextBowlerId: "aus-2",
    });

    expect(ball6.overCompleted).toBe(true);
    expect(ball6.state.completedOvers).toEqual([3]);
    expect(ball6.state.strikerId).toBe("ind-2");
    expect(ball6.state.nonStrikerId).toBe("ind-1");
    expect(ball6.state.bowlerId).toBe("aus-2");
    expect(ball6.state.bowlers["aus-2"]).toEqual({
      playerId: "aus-2",
      legalBalls: 0,
      runsConceded: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
    });
  });
});

describe("innings completion, startSecondInnings, and results", () => {
  it("completes 1st innings when all out (10 wickets)", () => {
    let state = createInnings({ ...baseInput, maxOvers: 5 });
    for (let w = 1; w <= 10; w += 1) {
      const applied = applyDelivery(state, {
        batRuns: 0,
        extraRuns: 0,
        isWicket: true,
        dismissalKind: "bowled",
        ...(w < 10 ? { nextBatterId: `ind-${w + 2}` } : {}),
        ...(w === 6 ? { nextBowlerId: "aus-2" } : {}),
      });
      state = applied.state;
      if (w === 10) {
        expect(applied.inningsCompleted).toBe(true);
      }
    }

    expect(state.wickets).toBe(10);
    expect(state.status).toBe("completed");
    expect(state.result).toBeNull();
  });

  it("completes 1st innings when max overs are reached and rejects further deliveries", () => {
    const first = completeFirstInningsWithRuns(12, 1);

    expect(first.status).toBe("completed");
    expect(first.legalBalls).toBe(6);
    expect(first.runs).toBe(12);
    expect(first.result).toBeNull();
    expect(() => applyDelivery(first, { batRuns: 0, extraRuns: 0 })).toThrow();
  });

  it("starts second innings with target = first.runs + 1 and swaps teams", () => {
    const first = completeFirstInningsWithRuns(12, 1);
    const second = startSecondInnings(first, {
      strikerId: "aus-1",
      nonStrikerId: "aus-2",
      bowlerId: "ind-1",
    });

    expect(second.inningsNo).toBe(2);
    expect(second.battingTeamId).toBe("AUS");
    expect(second.bowlingTeamId).toBe("IND");
    expect(second.maxOvers).toBe(1);
    expect(second.maxWickets).toBe(10);
    expect(second.target).toBe(13);
    expect(second.status).toBe("active");
  });

  it("rejects startSecondInnings on an active 1st innings or a completed 2nd innings", () => {
    const activeFirst = createInnings(baseInput);
    expect(() =>
      startSecondInnings(activeFirst, {
        strikerId: "aus-1",
        nonStrikerId: "aus-2",
        bowlerId: "ind-1",
      }),
    ).toThrow();

    const completedFirst = completeFirstInningsWithRuns(6, 1);
    let second = startSecondInnings(completedFirst, {
      strikerId: "aus-1",
      nonStrikerId: "aus-2",
      bowlerId: "ind-1",
    });
    second = applyDelivery(second, { batRuns: 6, extraRuns: 0 }).state;
    second = applyDelivery(second, { batRuns: 1, extraRuns: 0 }).state;
    expect(second.status).toBe("completed");

    expect(() =>
      startSecondInnings(second, {
        strikerId: "ind-1",
        nonStrikerId: "ind-2",
        bowlerId: "aus-1",
      }),
    ).toThrow();
  });

  it("records win_wickets when chasing team reaches target", () => {
    const first = completeFirstInningsWithRuns(10, 1);
    let second = startSecondInnings(first, {
      strikerId: "aus-1",
      nonStrikerId: "aus-2",
      bowlerId: "ind-1",
    });

    second = applyDelivery(second, { batRuns: 6, extraRuns: 0 }).state;
    const winningBall = applyDelivery(second, { batRuns: 6, extraRuns: 0 });

    expect(winningBall.inningsCompleted).toBe(true);
    expect(winningBall.state.status).toBe("completed");
    expect(winningBall.state.result).toMatchObject({
      kind: "win_wickets",
      winnerTeamId: "AUS",
      margin: 10,
    });
  });

  it("records win_runs when defending team restricts chase below target", () => {
    const first = completeFirstInningsWithRuns(10, 1);
    let second = startSecondInnings(first, {
      strikerId: "aus-1",
      nonStrikerId: "aus-2",
      bowlerId: "ind-1",
    });

    second = applyDelivery(second, { batRuns: 4, extraRuns: 0 }).state;
    for (let i = 0; i < 5; i += 1) {
      second = applyDelivery(second, { batRuns: 0, extraRuns: 0 }).state;
    }

    expect(second.status).toBe("completed");
    expect(second.result).toMatchObject({
      kind: "win_runs",
      winnerTeamId: "IND",
      margin: 6,
    });
  });

  it("records tie when completed chase finishes level", () => {
    const first = completeFirstInningsWithRuns(6, 1);
    let second = startSecondInnings(first, {
      strikerId: "aus-1",
      nonStrikerId: "aus-2",
      bowlerId: "ind-1",
    });

    second = applyDelivery(second, { batRuns: 6, extraRuns: 0 }).state;
    for (let i = 0; i < 5; i += 1) {
      second = applyDelivery(second, { batRuns: 0, extraRuns: 0 }).state;
    }

    expect(second.status).toBe("completed");
    expect(second.result).toMatchObject({
      kind: "tie",
      winnerTeamId: null,
      margin: null,
    });
  });
});

describe("replayDeliveries", () => {
  it("deterministically reproduces identical state without mutating inputs", () => {
    const initial = createInnings(baseInput);
    const snapshotInitial = structuredClone(initial);

    const deliveries: readonly DeliveryInput[] = [
      { batRuns: 0, extraRuns: 1, extraType: "wide" },
      { batRuns: 4, extraRuns: 0 },
      { batRuns: 1, extraRuns: 0 },
      { batRuns: 0, extraRuns: 1, extraType: "no_ball" },
      { batRuns: 0, extraRuns: 1, extraType: "wide" },
      { batRuns: 2, extraRuns: 0 },
      { batRuns: 0, extraRuns: 1, extraType: "bye" },
      {
        batRuns: 0,
        extraRuns: 0,
        isWicket: true,
        dismissalKind: "caught",
        nextBatterId: "ind-3",
      },
      { batRuns: 1, extraRuns: 0, nextBowlerId: "aus-2" },
      { batRuns: 6, extraRuns: 0 },
    ];

    let stepped = initial;
    for (const delivery of deliveries) {
      stepped = applyDelivery(stepped, delivery).state;
    }

    const replayedFirst = replayDeliveries(initial, deliveries);
    const replayedSecond = replayDeliveries(initial, deliveries);

    expect(replayedFirst).toEqual(stepped);
    expect(replayedSecond).toEqual(replayedFirst);
    expect(initial).toEqual(snapshotInitial);
  });
});
