import type {
  DeliveryInput,
  DismissalKind,
  ExtraType,
  InningsState,
} from "@krikbuzz/cricket-engine";

interface OutcomeSpec {
  weight: number;
  batRuns: number;
  extraRuns: number;
  extraType?: ExtraType;
  isWicket?: boolean;
}

const OUTCOMES: readonly OutcomeSpec[] = [
  { weight: 28, batRuns: 0, extraRuns: 0 }, // dot
  { weight: 30, batRuns: 1, extraRuns: 0 }, // single
  { weight: 10, batRuns: 2, extraRuns: 0 }, // double
  { weight: 2, batRuns: 3, extraRuns: 0 }, // triple
  { weight: 11, batRuns: 4, extraRuns: 0 }, // four
  { weight: 5, batRuns: 6, extraRuns: 0 }, // six
  { weight: 4, batRuns: 0, extraRuns: 1, extraType: "wide" }, // wide
  { weight: 2, batRuns: 0, extraRuns: 1, extraType: "no_ball" }, // no-ball
  { weight: 1, batRuns: 0, extraRuns: 1, extraType: "bye" }, // bye
  { weight: 2, batRuns: 0, extraRuns: 1, extraType: "leg_bye" }, // leg-bye
  { weight: 5, batRuns: 0, extraRuns: 0, isWicket: true }, // wicket
];

const TOTAL_WEIGHT = OUTCOMES.reduce((sum, item) => sum + item.weight, 0);

const DISMISSAL_KINDS: readonly DismissalKind[] = [
  "bowled",
  "caught",
  "lbw",
  "run_out",
  "stumped",
  "hit_wicket",
];

function unitRandom(rng: () => number): number {
  const value = rng();
  if (value <= 0) return 0;
  if (value >= 1) return 0.999999999999;
  return value;
}

function pickWeightedOutcome(rng: () => number): OutcomeSpec {
  const target = unitRandom(rng) * TOTAL_WEIGHT;
  let cumulative = 0;
  for (const outcome of OUTCOMES) {
    cumulative += outcome.weight;
    if (target < cumulative) {
      return outcome;
    }
  }
  return { weight: 28, batRuns: 0, extraRuns: 0 };
}

function pickDismissalKind(
  state: InningsState,
  extraType: ExtraType | null,
  rng: () => number,
): DismissalKind {
  // Cricket law: on a free hit or no-ball, only run_out is permitted.
  if (state.isFreeHit || extraType === "no_ball") {
    return "run_out";
  }
  const index = Math.floor(unitRandom(rng) * DISMISSAL_KINDS.length);
  return DISMISSAL_KINDS[index] ?? "bowled";
}

function pickNextBatterId(
  state: InningsState,
  availableBatters: readonly string[],
): string | null {
  for (const playerId of availableBatters) {
    if (playerId === state.strikerId || playerId === state.nonStrikerId) {
      continue;
    }
    const stats = state.batters[playerId];
    if (!stats || !stats.isOut) {
      return playerId;
    }
  }
  return null;
}

function pickNextBowlerId(
  state: InningsState,
  availableBowlers: readonly string[],
  rng: () => number,
): string | null {
  const candidates = availableBowlers.filter((id) => id !== state.bowlerId);
  if (candidates.length === 0) {
    return availableBowlers[0] ?? null;
  }
  const index = Math.floor(unitRandom(rng) * candidates.length);
  return candidates[index] ?? candidates[0] ?? null;
}

/**
 * Pure delivery generator producing realistic cricket events that conform to
 * @krikbuzz/cricket-engine validation rules (including free-hit/no-ball laws).
 */
export function generateDeliveryInput(
  state: InningsState,
  availableBatters: readonly string[],
  availableBowlers: readonly string[],
  rng: () => number = Math.random,
): DeliveryInput {
  const outcome = pickWeightedOutcome(rng);
  const extraType: ExtraType | null = outcome.extraType ?? null;
  const isLegal = extraType !== "wide" && extraType !== "no_ball";

  // Disallow wickets on wide balls to keep generator realistic and clean.
  const canTakeWicket =
    Boolean(outcome.isWicket) &&
    extraType !== "wide" &&
    extraType !== "bye" &&
    extraType !== "leg_bye";

  let dismissalKind: DismissalKind | null = null;
  let dismissedPlayerId: string | null = null;
  let nextBatterId: string | null = null;

  if (canTakeWicket) {
    dismissalKind = pickDismissalKind(state, extraType, rng);
    dismissedPlayerId = state.strikerId;
    if (state.wickets + 1 < state.maxWickets) {
      nextBatterId = pickNextBatterId(state, availableBatters);
    }
  }

  const completesOver = isLegal && state.currentOverLegalBalls === 5;
  const nextBowlerId = completesOver
    ? pickNextBowlerId(state, availableBowlers, rng)
    : null;

  return {
    batRuns: outcome.batRuns,
    extraRuns: outcome.extraRuns,
    extraType,
    isWicket: canTakeWicket,
    dismissalKind,
    dismissedPlayerId,
    nextBatterId,
    nextBowlerId,
  };
}
