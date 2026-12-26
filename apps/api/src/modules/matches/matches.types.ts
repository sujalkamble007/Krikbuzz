import type { DeliveryInput, ExtraType } from "@krikbuzz/cricket-engine";

export const MATCH_OUTBOX_DESTINATIONS = {
  realtime: "realtime.v2",
  commentary: "commentary.v2",
  settlement: "settlement.v2",
  innings: "innings-summary.v2",
  wicket: "wicket.v2",
} as const;

export interface BallEventScore {
  runs: number;
  wickets: number;
  overs: string;
  runRate: number | null;
}

export interface BallEventPayload {
  type: "ball";
  seq: number;
  matchId: string;
  roundNo: number;
  innings: number;
  over: number;
  ball: number;
  batRuns: number;
  extraRuns: number;
  extraType: ExtraType | null;
  isLegal: boolean;
  isWicket: boolean;
  dismissalKind: string | null;
  score: BallEventScore;
  createdAt: string;
}

export interface MatchTeamDto {
  id: string;
  name: string;
  shortName: string;
}

export interface MatchSummaryInningsDto {
  inningsNo: number;
  battingTeamId: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number | null;
  status: string;
  target: number | null;
}

export interface PredictionEligibilityDto {
  roundNo: number;
  innings: number;
  over: number;
  open: boolean;
}

export interface MatchSummaryDto {
  id: string;
  series?: string;
  homeTeam: MatchTeamDto;
  awayTeam: MatchTeamDto;
  lastSeq: number;
  roundNo: number | null;
  roundStatus: string | null;
  innings: MatchSummaryInningsDto | null;
  maxOvers?: number;
  predictionEligibility?: PredictionEligibilityDto | null;
}

export interface ScorecardBatterDto {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  dismissal: string;
  isOut: boolean;
}

export interface ScorecardBowlerDto {
  playerId: string;
  name: string;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
}

export interface ScorecardWicketDto {
  wicket: number;
  score: number;
  player: string;
  over: string;
}

export interface ScorecardInningsDto {
  inningsNo: number;
  team: MatchTeamDto;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number | null;
  status: string;
  batters: ScorecardBatterDto[];
  bowlers: ScorecardBowlerDto[];
  fallOfWickets: ScorecardWicketDto[];
  partnership: { runs: number; balls: number; batters: string[] } | null;
}

export interface ScorecardPlayerDto {
  id: string;
  name: string;
  role: string;
}

export interface ScorecardSquadDto {
  team: MatchTeamDto;
  players: ScorecardPlayerDto[];
}

export interface MatchScorecardDto {
  matchId: string;
  roundNo: number | null;
  innings: ScorecardInningsDto[];
  squads?: {
    home: ScorecardSquadDto;
    away: ScorecardSquadDto;
  };
}

export interface AdvanceOptions {
  enforceDueSlot?: boolean;
  delivery?: DeliveryInput;
  maxOvers?: number;
}

export interface RestartMatchResult {
  matchId: string;
  roundNo: number;
  lastSeq: number;
}

export type AdvanceResult =
  | {
      advanced: false;
      reason: "not_due";
      nextDueAt: Date;
    }
  | {
      advanced: true;
      ball: BallEventPayload;
      roundNo: number;
      roundRolledOver: boolean;
      inningsCompleted: boolean;
      overCompleted: boolean;
      closedOverId: string | null;
    };
