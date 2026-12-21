import type {
  AppliedDelivery,
  BatterStats,
  BowlerStats,
  CreateInningsInput,
  DeliveryInput,
  DismissalKind,
  ExtraType,
  InningsState,
  MatchResult,
} from "./types";

const BOWLER_CREDIT_DISMISSALS: ReadonlySet<DismissalKind> = new Set([
  "bowled",
  "caught",
  "lbw",
  "stumped",
  "hit_wicket",
]);

function createEmptyBatter(playerId: string): BatterStats {
  return {
    playerId,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    isOut: false,
    dismissalKind: null,
  };
}

function createEmptyBowler(playerId: string): BowlerStats {
  return {
    playerId,
    legalBalls: 0,
    runsConceded: 0,
    wickets: 0,
    wides: 0,
    noBalls: 0,
  };
}

function assertNonEmptyId(value: string, label: string): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${label} must be a non-empty string`);
  }
}

function validateDeliveryInput(
  state: InningsState,
  input: DeliveryInput,
): ExtraType | null {
  if (
    !Number.isInteger(input.batRuns) ||
    input.batRuns < 0 ||
    input.batRuns > 6
  ) {
    throw new RangeError(
      `batRuns must be an integer between 0 and 6, received ${input.batRuns}`,
    );
  }
  if (!Number.isInteger(input.extraRuns) || input.extraRuns < 0) {
    throw new RangeError(
      `extraRuns must be a non-negative integer, received ${input.extraRuns}`,
    );
  }

  const extraType: ExtraType | null = input.extraType ?? null;

  if (extraType === "wide" || extraType === "bye" || extraType === "leg_bye") {
    if (input.batRuns !== 0) {
      throw new Error(`batRuns must be 0 for extraType "${extraType}"`);
    }
    if (input.extraRuns < 1) {
      throw new Error(
        `extraRuns must be at least 1 for extraType "${extraType}"`,
      );
    }
  } else if (extraType === "no_ball") {
    if (input.extraRuns < 1) {
      throw new Error(`extraRuns must be at least 1 for extraType "no_ball"`);
    }
  } else if (input.extraRuns !== 0) {
    throw new Error("extraRuns must be 0 when extraType is omitted");
  }

  if (input.isWicket) {
    if (!input.dismissalKind) {
      throw new Error("dismissalKind is required when isWicket is true");
    }
    if (
      (state.isFreeHit || extraType === "no_ball") &&
      input.dismissalKind !== "run_out"
    ) {
      const reason = extraType === "no_ball" ? "no_ball" : "free hit";
      throw new Error(
        `Dismissal "${input.dismissalKind}" is not allowed on a ${reason}; only run_out is valid`,
      );
    }
    const dismissedId = input.dismissedPlayerId ?? state.strikerId;
    if (dismissedId !== state.strikerId && dismissedId !== state.nonStrikerId) {
      throw new Error(
        `Dismissed player "${dismissedId}" is not currently at the crease`,
      );
    }
  }

  return extraType;
}

function getRunsBetweenWickets(
  extraType: ExtraType | null,
  input: DeliveryInput,
): number {
  if (extraType === "wide") {
    return input.extraRuns - 1;
  }
  if (extraType === "bye" || extraType === "leg_bye") {
    return input.extraRuns;
  }
  return input.batRuns;
}

function evaluateCompletion(
  state: InningsState,
  runs: number,
  wickets: number,
  legalBalls: number,
): { inningsCompleted: boolean; result: MatchResult | null } {
  const maxLegalBalls = state.maxOvers * 6;
  const reachedLimit =
    wickets >= state.maxWickets || legalBalls >= maxLegalBalls;

  if (state.inningsNo === 1) {
    return { inningsCompleted: reachedLimit, result: null };
  }

  const target = state.target;
  if (target === null) {
    throw new Error("Second innings state is missing target");
  }

  if (runs >= target) {
    const wicketsRemaining = state.maxWickets - wickets;
    return {
      inningsCompleted: true,
      result: {
        kind: "win_wickets",
        winnerTeamId: state.battingTeamId,
        margin: wicketsRemaining,
        summary: `${state.battingTeamId} won by ${wicketsRemaining} wicket${
          wicketsRemaining === 1 ? "" : "s"
        }`,
      },
    };
  }

  if (reachedLimit) {
    if (runs === target - 1) {
      return {
        inningsCompleted: true,
        result: {
          kind: "tie",
          winnerTeamId: null,
          margin: null,
          summary: "Match tied",
        },
      };
    }
    const runMargin = target - 1 - runs;
    return {
      inningsCompleted: true,
      result: {
        kind: "win_runs",
        winnerTeamId: state.bowlingTeamId,
        margin: runMargin,
        summary: `${state.bowlingTeamId} won by ${runMargin} run${runMargin === 1 ? "" : "s"}`,
      },
    };
  }

  return { inningsCompleted: false, result: null };
}

/**
 * Creates a fresh, immutable innings state with validated inputs.
 */
export function createInnings(input: CreateInningsInput): InningsState {
  if (!Number.isInteger(input.maxOvers) || input.maxOvers <= 0) {
    throw new RangeError(
      `maxOvers must be a positive integer, received ${input.maxOvers}`,
    );
  }

  const maxWickets = input.maxWickets ?? 10;
  if (!Number.isInteger(maxWickets) || maxWickets < 1 || maxWickets > 10) {
    throw new RangeError(
      `maxWickets must be an integer between 1 and 10, received ${maxWickets}`,
    );
  }

  assertNonEmptyId(input.battingTeamId, "battingTeamId");
  assertNonEmptyId(input.bowlingTeamId, "bowlingTeamId");
  if (input.battingTeamId === input.bowlingTeamId) {
    throw new Error("battingTeamId and bowlingTeamId must be distinct");
  }

  assertNonEmptyId(input.strikerId, "strikerId");
  assertNonEmptyId(input.nonStrikerId, "nonStrikerId");
  if (input.strikerId === input.nonStrikerId) {
    throw new Error("strikerId and nonStrikerId must be distinct");
  }

  assertNonEmptyId(input.bowlerId, "bowlerId");

  let target: number | null = null;
  if (input.inningsNo === 2) {
    if (
      input.target == null ||
      !Number.isInteger(input.target) ||
      input.target <= 0
    ) {
      throw new RangeError("target must be a positive integer for inningsNo 2");
    }
    target = input.target;
  }

  return {
    inningsNo: input.inningsNo,
    battingTeamId: input.battingTeamId,
    bowlingTeamId: input.bowlingTeamId,
    maxOvers: input.maxOvers,
    maxWickets,
    target,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extrasTotal: 0,
    extrasBreakdown: {
      wide: 0,
      noBall: 0,
      bye: 0,
      legBye: 0,
    },
    currentOverRuns: 0,
    currentOverLegalBalls: 0,
    strikerId: input.strikerId,
    nonStrikerId: input.nonStrikerId,
    bowlerId: input.bowlerId,
    isFreeHit: false,
    status: "active",
    result: null,
    batters: {
      [input.strikerId]: createEmptyBatter(input.strikerId),
      [input.nonStrikerId]: createEmptyBatter(input.nonStrikerId),
    },
    bowlers: {
      [input.bowlerId]: createEmptyBowler(input.bowlerId),
    },
    currentPartnership: {
      runs: 0,
      balls: 0,
      batters: [input.strikerId, input.nonStrikerId],
    },
    completedOvers: [],
    deliveryCount: 0,
  };
}

/**
 * Purely applies a single delivery to an innings state without mutating the input.
 */
export function applyDelivery(
  state: InningsState,
  input: DeliveryInput,
): AppliedDelivery {
  if (state.status === "completed") {
    throw new Error("Innings is already completed");
  }

  const extraType = validateDeliveryInput(state, input);
  const isLegal = extraType !== "wide" && extraType !== "no_ball";
  const totalRuns = input.batRuns + input.extraRuns;
  const wicketRecorded = Boolean(input.isWicket);

  // Free hit: no-ball arms it, wide preserves it, legal delivery consumes it.
  const nextIsFreeHit =
    extraType === "no_ball"
      ? true
      : extraType === "wide"
        ? state.isFreeHit
        : false;

  const nextRuns = state.runs + totalRuns;
  const nextLegalBalls = state.legalBalls + (isLegal ? 1 : 0);
  const nextExtrasTotal = state.extrasTotal + input.extraRuns;
  const nextExtrasBreakdown = {
    wide:
      state.extrasBreakdown.wide + (extraType === "wide" ? input.extraRuns : 0),
    noBall:
      state.extrasBreakdown.noBall +
      (extraType === "no_ball" ? input.extraRuns : 0),
    bye:
      state.extrasBreakdown.bye + (extraType === "bye" ? input.extraRuns : 0),
    legBye:
      state.extrasBreakdown.legBye +
      (extraType === "leg_bye" ? input.extraRuns : 0),
  };

  // Update striker stats (wides do not count as a ball faced).
  const currentStriker =
    state.batters[state.strikerId] ?? createEmptyBatter(state.strikerId);
  const updatedStriker: BatterStats = {
    ...currentStriker,
    runs: currentStriker.runs + input.batRuns,
    balls: currentStriker.balls + (extraType !== "wide" ? 1 : 0),
    fours: currentStriker.fours + (input.batRuns === 4 ? 1 : 0),
    sixes: currentStriker.sixes + (input.batRuns === 6 ? 1 : 0),
  };

  const nextBatters: Record<string, BatterStats> = {
    ...state.batters,
    [state.strikerId]: updatedStriker,
  };

  // Update bowler stats (byes and leg-byes are not charged to the bowler).
  const currentBowler =
    state.bowlers[state.bowlerId] ?? createEmptyBowler(state.bowlerId);
  const bowlerChargedRuns =
    input.batRuns +
    (extraType === "wide" || extraType === "no_ball" ? input.extraRuns : 0);
  let nextWickets = state.wickets;
  let bowlerWicketIncrement = 0;
  let dismissedPlayerId: string | null = null;

  if (wicketRecorded && input.dismissalKind) {
    dismissedPlayerId = input.dismissedPlayerId ?? state.strikerId;
    nextWickets = state.wickets + 1;

    const dismissedBatter =
      nextBatters[dismissedPlayerId] ?? createEmptyBatter(dismissedPlayerId);
    nextBatters[dismissedPlayerId] = {
      ...dismissedBatter,
      isOut: true,
      dismissalKind: input.dismissalKind,
    };

    if (BOWLER_CREDIT_DISMISSALS.has(input.dismissalKind)) {
      bowlerWicketIncrement = 1;
    }
  }

  const nextBowlers: Record<string, BowlerStats> = {
    ...state.bowlers,
    [state.bowlerId]: {
      ...currentBowler,
      legalBalls: currentBowler.legalBalls + (isLegal ? 1 : 0),
      runsConceded: currentBowler.runsConceded + bowlerChargedRuns,
      wickets: currentBowler.wickets + bowlerWicketIncrement,
      wides: currentBowler.wides + (extraType === "wide" ? 1 : 0),
      noBalls: currentBowler.noBalls + (extraType === "no_ball" ? 1 : 0),
    },
  };

  // Rotate strike on odd runs completed between the wickets.
  let nextStrikerId = state.strikerId;
  let nextNonStrikerId = state.nonStrikerId;
  const runsBetweenWickets = getRunsBetweenWickets(extraType, input);
  if (runsBetweenWickets % 2 === 1) {
    const temp = nextStrikerId;
    nextStrikerId = nextNonStrikerId;
    nextNonStrikerId = temp;
  }

  // Bring in the next batter if a wicket fell and the innings is not all out.
  const isAllOut = nextWickets >= state.maxWickets;
  if (
    wicketRecorded &&
    dismissedPlayerId !== null &&
    !isAllOut &&
    input.nextBatterId
  ) {
    const incomingId = input.nextBatterId;
    if (!nextBatters[incomingId]) {
      nextBatters[incomingId] = createEmptyBatter(incomingId);
    }
    if (nextStrikerId === dismissedPlayerId) {
      nextStrikerId = incomingId;
    } else if (nextNonStrikerId === dismissedPlayerId) {
      nextNonStrikerId = incomingId;
    }
  }

  // Update partnership (reset when a wicket falls and batting side is not all out).
  const partnershipRuns = state.currentPartnership.runs + totalRuns;
  const partnershipBalls =
    state.currentPartnership.balls +
    (isLegal || extraType === "no_ball" ? 1 : 0);
  const nextPartnership =
    wicketRecorded && !isAllOut
      ? {
          runs: 0,
          balls: 0,
          batters: [nextStrikerId, nextNonStrikerId] as const,
        }
      : {
          runs: partnershipRuns,
          balls: partnershipBalls,
          batters: state.currentPartnership.batters,
        };

  // Handle over completion and change of ends.
  const rawOverRuns = state.currentOverRuns + totalRuns;
  const rawOverLegalBalls = state.currentOverLegalBalls + (isLegal ? 1 : 0);
  const overCompleted = isLegal && rawOverLegalBalls === 6;

  let nextCompletedOvers = state.completedOvers;
  let nextCurrentOverRuns = rawOverRuns;
  let nextCurrentOverLegalBalls = rawOverLegalBalls;
  let nextBowlerId = state.bowlerId;

  if (overCompleted) {
    nextCompletedOvers = [...state.completedOvers, rawOverRuns];
    nextCurrentOverRuns = 0;
    nextCurrentOverLegalBalls = 0;

    const temp = nextStrikerId;
    nextStrikerId = nextNonStrikerId;
    nextNonStrikerId = temp;

    if (input.nextBowlerId) {
      nextBowlerId = input.nextBowlerId;
      if (!nextBowlers[nextBowlerId]) {
        nextBowlers[nextBowlerId] = createEmptyBowler(nextBowlerId);
      }
    }
  }

  const { inningsCompleted, result } = evaluateCompletion(
    state,
    nextRuns,
    nextWickets,
    nextLegalBalls,
  );

  const nextState: InningsState = {
    ...state,
    runs: nextRuns,
    wickets: nextWickets,
    legalBalls: nextLegalBalls,
    extrasTotal: nextExtrasTotal,
    extrasBreakdown: nextExtrasBreakdown,
    currentOverRuns: nextCurrentOverRuns,
    currentOverLegalBalls: nextCurrentOverLegalBalls,
    strikerId: nextStrikerId,
    nonStrikerId: nextNonStrikerId,
    bowlerId: nextBowlerId,
    isFreeHit: nextIsFreeHit,
    status: inningsCompleted ? "completed" : "active",
    result,
    batters: nextBatters,
    bowlers: nextBowlers,
    currentPartnership: nextPartnership,
    completedOvers: nextCompletedOvers,
    deliveryCount: state.deliveryCount + 1,
  };

  return {
    state: nextState,
    isLegal,
    totalRuns,
    overCompleted,
    inningsCompleted,
    wicketRecorded,
  };
}

/**
 * Deterministically replays a sequence of deliveries from an initial innings state.
 */
export function replayDeliveries(
  initial: InningsState,
  deliveries: readonly DeliveryInput[],
): InningsState {
  return deliveries.reduce<InningsState>(
    (currentState, delivery) => applyDelivery(currentState, delivery).state,
    initial,
  );
}

/**
 * Starts the second innings by swapping teams and setting target = firstInnings.runs + 1.
 */
export function startSecondInnings(
  firstInnings: InningsState,
  input: {
    maxOvers?: number;
    strikerId: string;
    nonStrikerId: string;
    bowlerId: string;
  },
): InningsState {
  if (firstInnings.inningsNo !== 1) {
    throw new Error("startSecondInnings requires a first-innings state");
  }
  if (firstInnings.status !== "completed") {
    throw new Error(
      "First innings must be completed before starting the second innings",
    );
  }

  return createInnings({
    inningsNo: 2,
    battingTeamId: firstInnings.bowlingTeamId,
    bowlingTeamId: firstInnings.battingTeamId,
    maxOvers: input.maxOvers ?? firstInnings.maxOvers,
    maxWickets: firstInnings.maxWickets,
    target: firstInnings.runs + 1,
    strikerId: input.strikerId,
    nonStrikerId: input.nonStrikerId,
    bowlerId: input.bowlerId,
  });
}
