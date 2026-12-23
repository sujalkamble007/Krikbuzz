import type { BallEventPayload, MatchSummaryDto } from "./matches-client";

export function getDisplayBall(
  match: MatchSummaryDto | null,
  latestBall: BallEventPayload | null,
): BallEventPayload | null {
  if (!match || !latestBall) return latestBall;
  if (latestBall.seq < match.lastSeq) return null;
  if (
    latestBall.seq === match.lastSeq &&
    (latestBall.roundNo !== match.roundNo ||
      latestBall.innings !== match.innings?.inningsNo)
  )
    return null;
  return latestBall;
}

export interface TargetOver {
  innings: number;
  over: number;
  roundNo: number | null;
  open: boolean;
}

export function getTargetNextOver(
  match: MatchSummaryDto,
  latestBall: BallEventPayload | null,
): TargetOver {
  const maxOvers = match.maxOvers ?? 20;
  const eligibility = match.predictionEligibility;
  if (!latestBall || match.lastSeq >= latestBall.seq) {
    if (eligibility) {
      return {
        ...eligibility,
        open: eligibility.open && eligibility.over <= maxOvers,
      };
    }
    if (eligibility === null || !latestBall) {
      return {
        innings: match.innings?.inningsNo ?? 1,
        roundNo: match.roundNo,
        over: 1,
        open: eligibility !== null && match.innings?.status === "active",
      };
    }
  }

  const over = latestBall.over + 1;
  const target =
    latestBall.roundNo === match.roundNo &&
    latestBall.innings === match.innings?.inningsNo
      ? match.innings.target
      : null;
  return {
    roundNo: latestBall.roundNo,
    innings: latestBall.innings,
    over: Math.min(over, maxOvers),
    open:
      over <= maxOvers &&
      latestBall.score.wickets < 10 &&
      (target === null || latestBall.score.runs < target),
  };
}
