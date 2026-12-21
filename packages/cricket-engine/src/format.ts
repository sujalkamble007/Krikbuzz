import type { InningsState, ScoreRates } from "./types";

export type RunsBucket = "0-5" | "6-10" | "11+";

const BUCKET_ORDER: readonly RunsBucket[] = ["0-5", "6-10", "11+"];

function assertNonNegativeInteger(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(
      `${label} must be a non-negative integer, received ${value}`,
    );
  }
}

function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Formats legal deliveries into cricket overs notation (e.g. 47 → "7.5").
 */
export function formatOvers(legalBalls: number): string {
  assertNonNegativeInteger(legalBalls, "legalBalls");
  const completedOvers = Math.floor(legalBalls / 6);
  const remainingBalls = legalBalls % 6;
  return `${completedOvers}.${remainingBalls}`;
}

/**
 * Computes current run rate rounded to 2 decimal places, or null before the first legal ball.
 */
export function computeCurrentRunRate(
  runs: number,
  legalBalls: number,
): number | null {
  if (legalBalls <= 0) {
    return null;
  }
  return roundToTwoDecimals((runs * 6) / legalBalls);
}

/**
 * Computes required run rate rounded to 2 decimal places.
 * Returns 0 once the target is reached, or null when no legal balls remain.
 */
export function computeRequiredRunRate(
  runsRequired: number,
  ballsRemaining: number,
): number | null {
  if (runsRequired <= 0) {
    return 0;
  }
  if (ballsRemaining <= 0) {
    return null;
  }
  return roundToTwoDecimals((runsRequired * 6) / ballsRemaining);
}

/**
 * Computes overs display, current run rate, required run rate, and chase progress.
 */
export function computeScoreRates(state: InningsState): ScoreRates {
  const ballsRemaining = Math.max(0, state.maxOvers * 6 - state.legalBalls);
  const runsRequired =
    state.target === null ? null : Math.max(0, state.target - state.runs);

  return {
    overs: formatOvers(state.legalBalls),
    currentRunRate: computeCurrentRunRate(state.runs, state.legalBalls),
    requiredRunRate:
      runsRequired === null
        ? null
        : computeRequiredRunRate(runsRequired, ballsRemaining),
    runsRequired,
    ballsRemaining,
  };
}

/**
 * Classifies total runs scored in an over (including extras) into a prediction bucket.
 */
export function classifyRunsBucket(overRuns: number): RunsBucket {
  assertNonNegativeInteger(overRuns, "overRuns");
  if (overRuns <= 5) {
    return "0-5";
  }
  if (overRuns <= 10) {
    return "6-10";
  }
  return "11+";
}

/**
 * Scores a prediction bucket against the actual bucket:
 * exact match = 10, adjacent bucket = 3, non-adjacent = 0.
 */
export function scorePrediction(
  predicted: RunsBucket,
  actual: RunsBucket,
): 0 | 3 | 10 {
  const predictedIndex = BUCKET_ORDER.indexOf(predicted);
  const actualIndex = BUCKET_ORDER.indexOf(actual);
  const distance = Math.abs(predictedIndex - actualIndex);

  if (distance === 0) {
    return 10;
  }
  if (distance === 1) {
    return 3;
  }
  return 0;
}
