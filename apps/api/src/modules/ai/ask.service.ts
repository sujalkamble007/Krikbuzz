import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  computeCurrentRunRate,
  computeRequiredRunRate,
  formatOvers,
} from "@krikbuzz/cricket-engine";
import { type PrismaClient, runInTransaction } from "@krikbuzz/database";
import { z } from "zod";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import { PRISMA_CLIENT } from "../auth";
import {
  ASK_ANSWER_GENERATOR,
  type AskAnswerGenerator,
} from "./ask-answer-generator";
import {
  DeterministicIntentClassifier,
  isInjectionAttempt,
  isUnsupportedContext,
} from "./ask.classifier";
import {
  ASK_REFUSAL_MESSAGE,
  type AllowedAskIntent,
  type AskIntent,
  type AskResponseDto,
  INTENT_CLASSIFIER,
  type IntentClassifier,
} from "./ask.types";

const askBodySchema = z
  .object({
    question: z.string().trim().min(1).max(300),
    mode: z.enum(["ai", "facts"]).default("ai"),
  })
  .strict();

interface SnapshotPlayer {
  readonly id: string;
  readonly name: string;
}

interface SnapshotBall {
  readonly seq: bigint;
  readonly batRuns: number;
  readonly extraRuns: number;
  readonly extraType: "wide" | "no_ball" | "bye" | "leg_bye" | null;
  readonly isLegal: boolean;
  readonly isWicket: boolean;
  readonly dismissalKind: string | null;
  readonly scoreRuns: number;
  readonly scoreWickets: number;
  readonly scoreLegalBalls: number;
  readonly striker: SnapshotPlayer;
  readonly nonStriker: SnapshotPlayer;
  readonly bowler: SnapshotPlayer;
  readonly dismissedPlayer: SnapshotPlayer | null;
}

interface SnapshotOver {
  readonly overNo: number;
  readonly runs: number;
  readonly legalBalls: number;
  readonly status: "upcoming" | "active" | "closed";
  readonly balls: readonly SnapshotBall[];
}

interface SnapshotInnings {
  readonly inningsNo: number;
  readonly runs: number;
  readonly wickets: number;
  readonly legalBalls: number;
  readonly target: number | null;
  readonly status: "pending" | "active" | "completed";
  readonly stateJson: unknown;
  readonly battingTeam: {
    readonly id: string;
    readonly name: string;
    readonly shortName: string;
  };
  readonly overs: readonly SnapshotOver[];
}

interface MatchSnapshot {
  readonly matchId: string;
  readonly homeTeamName: string;
  readonly awayTeamName: string;
  readonly roundNo: number | null;
  readonly roundStatus: "active" | "completed" | null;
  readonly roundResult: string | null;
  readonly currentInnings: SnapshotInnings | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isAiQuotaExhaustedError(error: unknown): boolean {
  if (!(error instanceof ServiceUnavailableException)) return false;
  const response = error.getResponse();
  return isRecord(response) && response.code === "AI_QUOTA_EXHAUSTED";
}

function readMaxOversFromState(stateJson: unknown, fallback: number): number {
  if (
    isRecord(stateJson) &&
    typeof stateJson.maxOvers === "number" &&
    Number.isInteger(stateJson.maxOvers) &&
    stateJson.maxOvers > 0
  ) {
    return stateJson.maxOvers;
  }
  return fallback;
}

function formatConversationalFallback(
  intent: AllowedAskIntent,
  verifiedFacts: string,
): string {
  switch (intent) {
    case "CURRENT_SCORE":
      return `Here's where things stand right now: ${verifiedFacts}`;
    case "TOP_SCORER":
      return `Leading the batting chart so far — ${verifiedFacts}`;
    case "BEST_BOWLER":
      return `Top of the bowling figures right now: ${verifiedFacts}`;
    case "LAST_WICKET":
      return `On the latest breakthrough: ${verifiedFacts}`;
    case "TOTAL_SIXES":
    case "TOTAL_FOURS":
      return `Checking the boundary tally — ${verifiedFacts}`;
    case "RUN_RATE":
      return `Looking at the scoring tempo: ${verifiedFacts}`;
    case "PARTNERSHIP":
      return `Here's the current stand in the middle: ${verifiedFacts}`;
    case "TARGET":
      return `Here's the chase picture right now: ${verifiedFacts}`;
    default:
      return `From the live match data: ${verifiedFacts}`;
  }
}

function readPartnershipFromState(
  stateJson: unknown,
): { runs: number; balls: number; batters: readonly [string, string] } | null {
  if (!isRecord(stateJson) || !isRecord(stateJson.currentPartnership)) {
    return null;
  }
  const p = stateJson.currentPartnership;
  if (
    typeof p.runs !== "number" ||
    typeof p.balls !== "number" ||
    !Array.isArray(p.batters) ||
    p.batters.length !== 2 ||
    typeof p.batters[0] !== "string" ||
    typeof p.batters[1] !== "string"
  ) {
    return null;
  }
  return {
    runs: p.runs,
    balls: p.balls,
    batters: [p.batters[0], p.batters[1]],
  };
}

function flattenBalls(
  innings: SnapshotInnings,
): ReadonlyArray<{ overNo: number; ball: SnapshotBall }> {
  const result: Array<{ overNo: number; ball: SnapshotBall }> = [];
  for (const over of innings.overs) {
    for (const ball of over.balls) {
      result.push({ overNo: over.overNo, ball });
    }
  }
  return result;
}

function formatBallNumberInOver(ball: SnapshotBall): number {
  if (ball.isLegal) {
    if (ball.scoreLegalBalls <= 0) return 0;
    return ((ball.scoreLegalBalls - 1) % 6) + 1;
  }
  return (ball.scoreLegalBalls % 6) + 1;
}

function formatList(names: readonly string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function isBowlerCreditedWicket(ball: SnapshotBall): boolean {
  return ball.isWicket && ball.dismissalKind !== "run_out";
}

function runsChargedToBowler(ball: SnapshotBall): number {
  if (ball.extraType === "bye" || ball.extraType === "leg_bye") {
    return ball.batRuns;
  }
  return ball.batRuns + ball.extraRuns;
}

function pickCurrentInnings(
  inningsList: readonly SnapshotInnings[],
): SnapshotInnings | null {
  const active = inningsList.find((item) => item.status === "active");
  if (active) return active;
  return inningsList[inningsList.length - 1] ?? null;
}

function buildPlayerNameMap(
  innings: SnapshotInnings,
): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const over of innings.overs) {
    for (const ball of over.balls) {
      map.set(ball.striker.id, ball.striker.name);
      map.set(ball.nonStriker.id, ball.nonStriker.name);
      map.set(ball.bowler.id, ball.bowler.name);
      if (ball.dismissedPlayer) {
        map.set(ball.dismissedPlayer.id, ball.dismissedPlayer.name);
      }
    }
  }
  return map;
}

function formatSnapshotAnswer(
  intent: AllowedAskIntent,
  snapshot: MatchSnapshot,
  defaultMaxOvers: number,
): string {
  if (intent === "MATCH_TEAMS") {
    return `The teams playing are ${snapshot.homeTeamName} and ${snapshot.awayTeamName}.`;
  }
  if (intent === "MATCH_RESULT") {
    if (snapshot.roundStatus === "completed" && snapshot.roundResult) {
      return `Match result: ${snapshot.roundResult}.`;
    }
    if (snapshot.roundStatus === "completed") {
      return `The match between ${snapshot.homeTeamName} and ${snapshot.awayTeamName} has completed, but no result summary is recorded yet.`;
    }
    return `The match between ${snapshot.homeTeamName} and ${snapshot.awayTeamName} is still in progress.`;
  }

  const innings = snapshot.currentInnings;
  if (!innings) {
    return "No innings data has been recorded for this match yet.";
  }

  const teamName = innings.battingTeam.name;
  const oversText = formatOvers(innings.legalBalls);
  const deliveries = flattenBalls(innings);

  switch (intent) {
    case "CURRENT_SCORE": {
      return `${teamName} are ${innings.runs}/${innings.wickets} in ${oversText} overs.`;
    }

    case "RUN_RATE": {
      const crr = computeCurrentRunRate(innings.runs, innings.legalBalls);
      if (crr === null) {
        return `No legal balls have been bowled yet in the current innings (${teamName} ${innings.runs}/${innings.wickets}).`;
      }
      return `${teamName}'s current run rate is ${crr.toFixed(2)} (${innings.runs}/${innings.wickets} in ${oversText} overs).`;
    }

    case "REQUIRED_RATE": {
      if (innings.inningsNo === 1 || innings.target === null) {
        return "There is no required run rate yet because this is the first innings.";
      }
      const runsRequired = Math.max(0, innings.target - innings.runs);
      if (runsRequired === 0) {
        return `${teamName} have already reached the target of ${innings.target}.`;
      }
      const maxOvers = readMaxOversFromState(
        innings.stateJson,
        defaultMaxOvers,
      );
      const ballsRemaining = Math.max(0, maxOvers * 6 - innings.legalBalls);
      const rrr = computeRequiredRunRate(runsRequired, ballsRemaining);
      if (rrr === null) {
        return `${teamName} needed ${runsRequired} more runs to reach ${innings.target}, with no legal balls remaining.`;
      }
      return `${teamName} need ${runsRequired} runs from ${ballsRemaining} balls, a required run rate of ${rrr.toFixed(2)}.`;
    }

    case "TARGET": {
      if (innings.inningsNo === 1 || innings.target === null) {
        return "No target has been set yet because this is the first innings.";
      }
      const runsRequired = Math.max(0, innings.target - innings.runs);
      if (runsRequired === 0) {
        return `The target was ${innings.target} and ${teamName} have already reached it.`;
      }
      const maxOvers = readMaxOversFromState(
        innings.stateJson,
        defaultMaxOvers,
      );
      const ballsRemaining = Math.max(0, maxOvers * 6 - innings.legalBalls);
      return `The target is ${innings.target}. ${teamName} need ${runsRequired} more runs from ${ballsRemaining} balls.`;
    }

    case "TOP_SCORER": {
      if (deliveries.length === 0) {
        return "No balls have been bowled yet in the current innings, so there is no top scorer yet.";
      }
      const runsByBatter = new Map<string, { name: string; runs: number }>();
      for (const { ball } of deliveries) {
        const current = runsByBatter.get(ball.striker.id) ?? {
          name: ball.striker.name,
          runs: 0,
        };
        current.runs += ball.batRuns;
        runsByBatter.set(ball.striker.id, current);
      }
      let maxRuns = -1;
      for (const entry of runsByBatter.values()) {
        if (entry.runs > maxRuns) {
          maxRuns = entry.runs;
        }
      }
      const leaders = [...runsByBatter.values()]
        .filter((entry) => entry.runs === maxRuns)
        .map((entry) => entry.name)
        .sort();
      if (leaders.length > 1) {
        return `Top scorers (tied) for ${teamName}: ${formatList(leaders)} with ${maxRuns} run${maxRuns === 1 ? "" : "s"} each.`;
      }
      return `Top scorer for ${teamName}: ${leaders[0]} with ${maxRuns} run${maxRuns === 1 ? "" : "s"}.`;
    }

    case "BEST_BOWLER": {
      if (deliveries.length === 0) {
        return "No balls have been bowled yet in the current innings, so there is no best bowler yet.";
      }
      const statsByBowler = new Map<
        string,
        { name: string; wickets: number; runsConceded: number }
      >();
      for (const { ball } of deliveries) {
        const current = statsByBowler.get(ball.bowler.id) ?? {
          name: ball.bowler.name,
          wickets: 0,
          runsConceded: 0,
        };
        if (isBowlerCreditedWicket(ball)) {
          current.wickets += 1;
        }
        current.runsConceded += runsChargedToBowler(ball);
        statsByBowler.set(ball.bowler.id, current);
      }
      const allBowlers = [...statsByBowler.values()];
      allBowlers.sort((a, b) => {
        if (b.wickets !== a.wickets) return b.wickets - a.wickets;
        return a.runsConceded - b.runsConceded;
      });
      const best = allBowlers[0];
      if (!best) {
        return "No bowling figures have been recorded yet.";
      }
      const tied = allBowlers
        .filter(
          (entry) =>
            entry.wickets === best.wickets &&
            entry.runsConceded === best.runsConceded,
        )
        .map((entry) => entry.name)
        .sort();
      const figureText = `${best.wickets} wicket${best.wickets === 1 ? "" : "s"} for ${best.runsConceded} run${best.runsConceded === 1 ? "" : "s"}`;
      if (tied.length > 1) {
        return `Best bowlers (tied): ${formatList(tied)} with ${figureText} each.`;
      }
      return `Best bowler: ${tied[0]} with ${figureText}.`;
    }

    case "LAST_OVER": {
      if (deliveries.length === 0) {
        return "No overs have been bowled yet in the current innings.";
      }
      const closedOvers = innings.overs.filter(
        (over) => over.status === "closed" && over.balls.length > 0,
      );
      const targetOver =
        closedOvers[closedOvers.length - 1] ??
        [...innings.overs].reverse().find((over) => over.balls.length > 0);
      if (!targetOver) {
        return "No overs have been bowled yet in the current innings.";
      }
      const totalRuns = targetOver.balls.reduce(
        (sum, ball) => sum + ball.batRuns + ball.extraRuns,
        0,
      );
      const wickets = targetOver.balls.filter((ball) => ball.isWicket).length;
      const qualifier =
        targetOver.status === "closed"
          ? `Over ${targetOver.overNo}`
          : `Current over ${targetOver.overNo}`;
      return `${qualifier}: ${totalRuns} run${totalRuns === 1 ? "" : "s"} and ${wickets} wicket${wickets === 1 ? "" : "s"}.`;
    }

    case "LAST_WICKET": {
      const wicketDeliveries = deliveries.filter(({ ball }) => ball.isWicket);
      const last = wicketDeliveries[wicketDeliveries.length - 1];
      if (!last) {
        return `No wickets have fallen yet in ${teamName}'s innings (${innings.runs}/${innings.wickets}).`;
      }
      const overBallLabel = `${last.overNo - 1}.${formatBallNumberInOver(last.ball)}`;
      const dismissal = last.ball.dismissalKind
        ? last.ball.dismissalKind.replace(/_/g, " ")
        : "out";
      const dismissedName = last.ball.dismissedPlayer?.name;
      const bowlerSuffix = isBowlerCreditedWicket(last.ball)
        ? `, bowler ${last.ball.bowler.name}`
        : "";
      const who = dismissedName ? `${dismissedName} ` : "";
      return `Last wicket at ${overBallLabel}: ${who}(${dismissal}${bowlerSuffix}), score ${last.ball.scoreRuns}/${last.ball.scoreWickets}.`;
    }

    case "TOTAL_SIXES": {
      const sixes = deliveries.filter(({ ball }) => ball.batRuns === 6).length;
      if (deliveries.length === 0) {
        return `No balls have been bowled yet in ${teamName}'s innings (0 sixes).`;
      }
      return `${teamName} have hit ${sixes} six${sixes === 1 ? "" : "es"} in the current innings.`;
    }

    case "TOTAL_FOURS": {
      const fours = deliveries.filter(({ ball }) => ball.batRuns === 4).length;
      if (deliveries.length === 0) {
        return `No balls have been bowled yet in ${teamName}'s innings (0 fours).`;
      }
      return `${teamName} have hit ${fours} four${fours === 1 ? "" : "s"} in the current innings.`;
    }

    case "PARTNERSHIP": {
      if (deliveries.length === 0) {
        return `No balls have been bowled yet in ${teamName}'s innings, so the partnership is 0 runs from 0 balls.`;
      }
      const partnership = readPartnershipFromState(innings.stateJson);
      if (!partnership) {
        return "Current partnership details are not available in the recorded match state.";
      }
      const playerNames = buildPlayerNameMap(innings);
      const batterA = playerNames.get(partnership.batters[0]);
      const batterB = playerNames.get(partnership.batters[1]);
      const battersLabel =
        batterA && batterB ? ` between ${batterA} and ${batterB}` : "";
      return `Current partnership${battersLabel}: ${partnership.runs} run${partnership.runs === 1 ? "" : "s"} from ${partnership.balls} ball${partnership.balls === 1 ? "" : "s"}.`;
    }
  }
}

@Injectable()
export class AskService {
  private readonly deterministicFallback = new DeterministicIntentClassifier();

  constructor(
    @Inject(PRISMA_CLIENT) private readonly prisma: PrismaClient,
    @Inject(INTENT_CLASSIFIER) private readonly classifier: IntentClassifier,
    @Inject(APP_ENV) private readonly env: AppEnvironment,
    @Inject(ASK_ANSWER_GENERATOR)
    private readonly answerGenerator: AskAnswerGenerator,
  ) {}

  async answerQuestion(
    matchId: string,
    rawBody: unknown,
  ): Promise<AskResponseDto> {
    const parsed = askBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(
        "Invalid request body: question must be a non-empty string up to 300 characters",
      );
    }

    const question = parsed.data.question;

    const matchExists = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!matchExists) {
      throw new NotFoundException("Match not found");
    }

    if (isInjectionAttempt(question) || isUnsupportedContext(question)) {
      return { answer: ASK_REFUSAL_MESSAGE };
    }

    let intent: AskIntent;
    try {
      intent =
        parsed.data.mode === "facts"
          ? await this.deterministicFallback.classify(question)
          : await this.classifier.classify(question);
    } catch {
      intent = await this.deterministicFallback.classify(question);
    }

    if (intent === "UNSUPPORTED") {
      return { answer: ASK_REFUSAL_MESSAGE };
    }

    // Read ONE consistent snapshot inside a transaction and release before formatting.
    const snapshot = await runInTransaction(this.prisma, async (tx) => {
      const match = await tx.match.findUnique({
        where: { id: matchId },
        include: {
          homeTeam: { select: { name: true } },
          awayTeam: { select: { name: true } },
          rounds: {
            orderBy: { roundNo: "desc" },
            take: 5,
            include: {
              innings: {
                orderBy: { inningsNo: "asc" },
                include: {
                  battingTeam: {
                    select: { id: true, name: true, shortName: true },
                  },
                  overs: {
                    orderBy: { overNo: "asc" },
                    include: {
                      balls: {
                        orderBy: { seq: "asc" },
                        include: {
                          striker: { select: { id: true, name: true } },
                          nonStriker: { select: { id: true, name: true } },
                          bowler: { select: { id: true, name: true } },
                          dismissedPlayer: { select: { id: true, name: true } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (!match) {
        return null;
      }

      const activeRound = match.rounds.find(
        (round) => round.status === "active",
      );
      const selectedRound = activeRound ?? match.rounds[0] ?? null;

      return {
        matchId: match.id,
        homeTeamName: match.homeTeam.name,
        awayTeamName: match.awayTeam.name,
        roundNo: selectedRound?.roundNo ?? null,
        roundStatus: selectedRound?.status ?? null,
        roundResult: selectedRound?.result ?? null,
        currentInnings: selectedRound
          ? pickCurrentInnings(selectedRound.innings)
          : null,
      } satisfies MatchSnapshot;
    });

    if (!snapshot) {
      throw new NotFoundException("Match not found");
    }

    const verifiedFacts = formatSnapshotAnswer(
      intent,
      snapshot,
      this.env.matchMaxOvers,
    );
    if (parsed.data.mode === "facts") {
      return {
        answer: formatConversationalFallback(intent, verifiedFacts),
        source: "db_grounded",
      };
    }

    try {
      return {
        answer: await this.answerGenerator.generate({
          question,
          intent,
          verifiedFacts,
        }),
        source: "ai",
      };
    } catch {
      // Seamlessly return a natural, DB-grounded response when AI is rate-limited
      // or temporarily unavailable instead of blocking fans with a 503 banner.
      return {
        answer: formatConversationalFallback(intent, verifiedFacts),
        source: "db_grounded",
      };
    }
  }
}
