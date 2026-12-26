import { requestTimeoutSignal } from "./matches-client";

export interface ScorecardBatter {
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

export interface ScorecardBowler {
  playerId: string;
  name: string;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
}

export interface ScorecardInnings {
  inningsNo: number;
  team: { id: string; name: string; shortName: string };
  runs: number;
  wickets: number;
  overs: string;
  runRate: number | null;
  status: string;
  batters: ScorecardBatter[];
  bowlers: ScorecardBowler[];
  fallOfWickets: Array<{
    wicket: number;
    score: number;
    player: string;
    over: string;
  }>;
  partnership: { runs: number; balls: number; batters: string[] } | null;
}

export interface ScorecardPlayer {
  id: string;
  name: string;
  role: string;
}

export interface ScorecardSquad {
  team: { id: string; name: string; shortName: string };
  players: ScorecardPlayer[];
}

export interface MatchScorecard {
  matchId: string;
  roundNo: number | null;
  innings: ScorecardInnings[];
  squads?: {
    home: ScorecardSquad;
    away: ScorecardSquad;
  };
}

export async function fetchScorecard(
  matchId: string,
  signal?: AbortSignal,
): Promise<MatchScorecard> {
  const response = await fetch(
    `/api/matches/${encodeURIComponent(matchId)}/scorecard`,
    {
      cache: "no-store",
      signal: signal ?? requestTimeoutSignal(8000),
    },
  );
  if (!response.ok) {
    throw new Error(`Unable to load scorecard (HTTP ${response.status}).`);
  }
  const value: unknown = await response.json();
  if (
    !value ||
    typeof value !== "object" ||
    !Array.isArray((value as { innings?: unknown }).innings)
  ) {
    throw new Error("Unexpected scorecard response format.");
  }
  return value as MatchScorecard;
}
