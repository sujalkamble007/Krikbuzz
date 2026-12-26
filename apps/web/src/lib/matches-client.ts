export type ExtraType = "wide" | "no_ball" | "bye" | "leg_bye";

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

export interface OverGroup {
  roundNo: number;
  innings: number;
  over: number;
  totalRuns: number;
  wickets: number;
  balls: BallEventPayload[];
}

export class MatchesApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "MatchesApiError";
  }
}

/** Keep request deadlines working in Safari versions without AbortSignal.timeout. */
export function requestTimeoutSignal(milliseconds: number): AbortSignal {
  const timeout = (
    AbortSignal as typeof AbortSignal & {
      timeout?: (ms: number) => AbortSignal;
    }
  ).timeout;
  if (timeout) return timeout(milliseconds);
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), milliseconds);
  controller.signal.addEventListener(
    "abort",
    () => globalThis.clearTimeout(timer),
    { once: true },
  );
  return controller.signal;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isExtraType(value: unknown): value is ExtraType | null {
  return (
    value === null ||
    value === "wide" ||
    value === "no_ball" ||
    value === "bye" ||
    value === "leg_bye"
  );
}

export function isBallEventPayload(value: unknown): value is BallEventPayload {
  if (!isRecord(value)) return false;
  if (!isRecord(value.score)) return false;
  return (
    value.type === "ball" &&
    typeof value.seq === "number" &&
    Number.isSafeInteger(value.seq) &&
    value.seq >= 1 &&
    typeof value.matchId === "string" &&
    typeof value.roundNo === "number" &&
    typeof value.innings === "number" &&
    typeof value.over === "number" &&
    typeof value.ball === "number" &&
    typeof value.batRuns === "number" &&
    typeof value.extraRuns === "number" &&
    isExtraType(value.extraType) &&
    typeof value.isLegal === "boolean" &&
    typeof value.isWicket === "boolean" &&
    (value.dismissalKind === null || typeof value.dismissalKind === "string") &&
    typeof value.score.runs === "number" &&
    typeof value.score.wickets === "number" &&
    typeof value.score.overs === "string" &&
    (value.score.runRate === null || typeof value.score.runRate === "number") &&
    typeof value.createdAt === "string"
  );
}

function isTeam(value: unknown): value is MatchTeamDto {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.shortName === "string"
  );
}

function isInningsSummary(value: unknown): value is MatchSummaryInningsDto {
  return (
    isRecord(value) &&
    typeof value.inningsNo === "number" &&
    typeof value.battingTeamId === "string" &&
    typeof value.runs === "number" &&
    typeof value.wickets === "number" &&
    typeof value.overs === "string" &&
    (value.runRate === null || typeof value.runRate === "number") &&
    typeof value.status === "string" &&
    (value.target === null || typeof value.target === "number")
  );
}

function isPredictionEligibility(
  value: unknown,
): value is PredictionEligibilityDto {
  return (
    isRecord(value) &&
    Number.isSafeInteger(value.roundNo) &&
    (value.roundNo as number) >= 1 &&
    Number.isSafeInteger(value.innings) &&
    (value.innings as number) >= 1 &&
    Number.isSafeInteger(value.over) &&
    (value.over as number) >= 1 &&
    typeof value.open === "boolean"
  );
}

function isMatchSummary(value: unknown): value is MatchSummaryDto {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    (value.series === undefined || typeof value.series === "string") &&
    isTeam(value.homeTeam) &&
    isTeam(value.awayTeam) &&
    typeof value.lastSeq === "number" &&
    (value.roundNo === null || typeof value.roundNo === "number") &&
    (value.roundStatus === null || typeof value.roundStatus === "string") &&
    (value.innings === null || isInningsSummary(value.innings)) &&
    (value.maxOvers === undefined ||
      (Number.isSafeInteger(value.maxOvers) &&
        (value.maxOvers as number) >= 1)) &&
    (value.predictionEligibility === undefined ||
      value.predictionEligibility === null ||
      isPredictionEligibility(value.predictionEligibility))
  );
}

export async function fetchMatches(
  signal?: AbortSignal,
): Promise<MatchSummaryDto[]> {
  const response = await fetch("/api/matches", {
    method: "GET",
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new MatchesApiError(
      response.status,
      `Unable to load matches (HTTP ${response.status}).`,
    );
  }
  const data: unknown = await response.json();
  if (!isRecord(data) || !Array.isArray(data.matches)) {
    throw new MatchesApiError(500, "Unexpected matches response format.");
  }
  return data.matches.filter(isMatchSummary);
}

export async function fetchBallsSince(
  matchId: string,
  since: number,
  signal?: AbortSignal,
): Promise<BallEventPayload[]> {
  const safeSince = Number.isSafeInteger(since) && since >= 0 ? since : 0;
  const response = await fetch(
    `/api/matches/${encodeURIComponent(matchId)}/balls?since=${encodeURIComponent(String(safeSince))}`,
    { method: "GET", cache: "no-store", signal },
  );
  if (!response.ok) {
    throw new MatchesApiError(
      response.status,
      response.status === 404
        ? "Match not found."
        : `Unable to load ball history (HTTP ${response.status}).`,
    );
  }
  const data: unknown = await response.json();
  if (!isRecord(data) || !Array.isArray(data.balls)) {
    throw new MatchesApiError(500, "Unexpected ball history response format.");
  }
  return data.balls.filter(isBallEventPayload);
}

export async function simulateNextBall(
  matchId: string,
  token: string,
): Promise<BallEventPayload> {
  const response = await fetch(
    `/api/matches/${encodeURIComponent(matchId)}/simulate`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  if (!response.ok) {
    throw new MatchesApiError(
      response.status,
      response.status === 403
        ? "Admin access is required to simulate a ball."
        : response.status === 401
          ? "Please sign in as an admin to simulate a ball."
          : `Unable to simulate delivery (HTTP ${response.status}).`,
    );
  }
  const data: unknown = await response.json();
  if (!isRecord(data) || !isBallEventPayload(data.ball)) {
    throw new MatchesApiError(500, "Unexpected simulate response format.");
  }
  return data.ball;
}

export interface RestartMatchResponse {
  matchId: "demo";
  roundNo: number;
  lastSeq: number;
}

export async function restartDemoMatch(
  roundNo: number,
  token: string,
): Promise<RestartMatchResponse> {
  if (!Number.isSafeInteger(roundNo) || roundNo < 1) {
    throw new MatchesApiError(400, "Wait for the current round to load.");
  }

  const response = await fetch("/api/matches/demo/restart", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ roundNo }),
    signal: requestTimeoutSignal(10000),
  });
  if (!response.ok) {
    throw new MatchesApiError(
      response.status,
      response.status === 409
        ? "The round changed or is already at the start. Refresh and try again."
        : response.status === 403
          ? "Admin access is required to restart the match."
          : response.status === 401
            ? "Please sign in as an admin to restart the match."
            : `Unable to restart the match (HTTP ${response.status}).`,
    );
  }

  const data: unknown = await response.json();
  if (
    !isRecord(data) ||
    data.matchId !== "demo" ||
    data.roundNo !== roundNo + 1 ||
    typeof data.lastSeq !== "number" ||
    !Number.isSafeInteger(data.lastSeq) ||
    data.lastSeq < 0
  ) {
    throw new MatchesApiError(
      500,
      "Unexpected restart response. Check the current round before retrying.",
    );
  }
  return { matchId: "demo", roundNo: data.roundNo, lastSeq: data.lastSeq };
}

export function formatBallBadge(ball: BallEventPayload): string {
  if (ball.isWicket) return "W";
  if (ball.extraType === "wide") {
    return ball.extraRuns > 1 ? `Wd+${ball.extraRuns - 1}` : "Wd";
  }
  if (ball.extraType === "no_ball") {
    return ball.batRuns > 0 ? `Nb+${ball.batRuns}` : "Nb";
  }
  if (ball.extraType === "bye") return `${ball.extraRuns}b`;
  if (ball.extraType === "leg_bye") return `${ball.extraRuns}lb`;
  if (ball.batRuns === 0) return "•";
  return String(ball.batRuns);
}

export function describeBall(ball: BallEventPayload): string {
  if (ball.isWicket) {
    const kind = ball.dismissalKind
      ? ball.dismissalKind.replaceAll("_", " ")
      : "out";
    return `WICKET (${kind})`;
  }
  if (ball.extraType === "wide") {
    return ball.extraRuns > 1
      ? `Wide plus ${ball.extraRuns - 1} run${ball.extraRuns - 1 === 1 ? "" : "s"}`
      : "Wide ball";
  }
  if (ball.extraType === "no_ball") {
    return ball.batRuns > 0
      ? `No ball, ${ball.batRuns} run${ball.batRuns === 1 ? "" : "s"} off bat`
      : "No ball (free hit next)";
  }
  if (ball.extraType === "bye") {
    return `${ball.extraRuns} bye${ball.extraRuns === 1 ? "" : "s"}`;
  }
  if (ball.extraType === "leg_bye") {
    return `${ball.extraRuns} leg bye${ball.extraRuns === 1 ? "" : "s"}`;
  }
  if (ball.batRuns === 0) return "No run (dot ball)";
  if (ball.batRuns === 4) return "FOUR runs off the bat";
  if (ball.batRuns === 6) return "SIX runs off the bat";
  return `${ball.batRuns} run${ball.batRuns === 1 ? "" : "s"}`;
}

export function getBallBadgeTone(ball: BallEventPayload): string {
  if (ball.isWicket) {
    return "bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/50";
  }
  if (ball.batRuns === 6) {
    return "bg-emerald-500/25 text-emerald-100 ring-1 ring-emerald-400/60";
  }
  if (ball.batRuns === 4) {
    return "bg-sky-500/20 text-sky-100 ring-1 ring-sky-400/50";
  }
  if (ball.extraType !== null) {
    return "bg-amber-500/20 text-amber-100 ring-1 ring-amber-400/40";
  }
  if (ball.batRuns === 0) {
    return "bg-slate-800 text-slate-300 ring-1 ring-slate-700";
  }
  return "bg-slate-700/80 text-slate-100 ring-1 ring-slate-600";
}

export function formatOverBallLabel(ball: BallEventPayload): string {
  return `${ball.over - 1}.${ball.ball}`;
}

export function formatRunRate(runRate: number | null): string {
  return runRate === null ? "—" : runRate.toFixed(2);
}

/**
 * Group deliveries newest-first by (roundNo, innings, over) using only recorded ball data.
 */
export function groupBallsByOver(
  balls: readonly BallEventPayload[],
): OverGroup[] {
  const map = new Map<string, OverGroup>();
  for (const ball of balls) {
    const key = `${ball.roundNo}:${ball.innings}:${ball.over}`;
    let group = map.get(key);
    if (!group) {
      group = {
        roundNo: ball.roundNo,
        innings: ball.innings,
        over: ball.over,
        totalRuns: 0,
        wickets: 0,
        balls: [],
      };
      map.set(key, group);
    }
    group.totalRuns += ball.batRuns + ball.extraRuns;
    if (ball.isWicket) group.wickets += 1;
    group.balls.push(ball);
  }
  return [...map.values()]
    .map((group) => ({
      ...group,
      balls: [...group.balls].sort((a, b) => b.seq - a.seq),
    }))
    .sort((a, b) => {
      if (a.roundNo !== b.roundNo) return b.roundNo - a.roundNo;
      if (a.innings !== b.innings) return b.innings - a.innings;
      return b.over - a.over;
    });
}
