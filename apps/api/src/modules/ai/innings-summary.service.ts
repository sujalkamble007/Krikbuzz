import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { computeCurrentRunRate, formatOvers } from "@krikbuzz/cricket-engine";
import { type PrismaClient } from "@krikbuzz/database";
import { PRISMA_CLIENT } from "../auth";

export interface InningsSummaryItemDto {
  inningsId: string;
  roundNo: number;
  inningsNo: number;
  teamName: string;
  teamShortName: string;
  summary: string;
  highlights: string[];
  createdAt: string;
}

export interface InningsSummariesResponseDto {
  matchId: string;
  summaries: InningsSummaryItemDto[];
}

interface SummaryBallRow {
  batRuns: number;
  extraRuns: number;
  isWicket: boolean;
  dismissalKind: string | null;
  over: {
    overNo: number;
  };
}

interface OverAggregate {
  overNo: number;
  runs: number;
  fours: number;
  sixes: number;
}

function isPrismaUniqueError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function formatDismissalKind(kind: string | null): string {
  const normalized = kind?.trim().toLowerCase().replace(/_/g, " ");
  return normalized && normalized.length > 0 ? normalized : "dismissed";
}

function buildDeterministicSummary(
  teamName: string,
  runs: number,
  wickets: number,
  legalBalls: number,
  balls: SummaryBallRow[],
): { summary: string; highlights: [string, string, string] } {
  const overs = formatOvers(legalBalls);
  const runRate = computeCurrentRunRate(runs, legalBalls);
  const summary =
    runRate === null
      ? `${teamName} posted ${runs}/${wickets} in ${overs} overs.`
      : `${teamName} posted ${runs}/${wickets} in ${overs} overs (RR ${runRate.toFixed(2)}).`;

  let fours = 0;
  let sixes = 0;
  let extras = 0;
  let wicketBalls = 0;
  const dismissalCounts = new Map<string, number>();
  const oversMap = new Map<number, OverAggregate>();

  for (const ball of balls) {
    if (ball.batRuns === 4) {
      fours += 1;
    } else if (ball.batRuns === 6) {
      sixes += 1;
    }
    extras += ball.extraRuns;

    const overNo = ball.over.overNo;
    let overAgg = oversMap.get(overNo);
    if (!overAgg) {
      overAgg = { overNo, runs: 0, fours: 0, sixes: 0 };
      oversMap.set(overNo, overAgg);
    }
    overAgg.runs += ball.batRuns + ball.extraRuns;
    if (ball.batRuns === 4) {
      overAgg.fours += 1;
    } else if (ball.batRuns === 6) {
      overAgg.sixes += 1;
    }

    if (ball.isWicket) {
      wicketBalls += 1;
      const kind = formatDismissalKind(ball.dismissalKind);
      dismissalCounts.set(kind, (dismissalCounts.get(kind) ?? 0) + 1);
    }
  }

  const boundaryHighlight = `Total: ${runs}/${wickets} with ${pluralize(fours, "four", "fours")}, ${pluralize(sixes, "six", "sixes")}, and ${pluralize(extras, "extra", "extras")}.`;

  let bestOverHighlight: string;
  if (balls.length === 0) {
    bestOverHighlight = "No deliveries recorded.";
  } else {
    let best: OverAggregate | null = null;
    for (const agg of oversMap.values()) {
      if (
        best === null ||
        agg.runs > best.runs ||
        (agg.runs === best.runs && agg.overNo < best.overNo)
      ) {
        best = agg;
      }
    }

    if (best === null) {
      bestOverHighlight = "No deliveries recorded.";
    } else {
      const boundaryParts: string[] = [];
      if (best.fours > 0) {
        boundaryParts.push(pluralize(best.fours, "four", "fours"));
      }
      if (best.sixes > 0) {
        boundaryParts.push(pluralize(best.sixes, "six", "sixes"));
      }
      const suffix =
        boundaryParts.length > 0
          ? ` (including ${boundaryParts.join(", ")})`
          : "";
      bestOverHighlight = `Best over: Over ${best.overNo} yielded ${pluralize(best.runs, "run", "runs")}${suffix}.`;
    }
  }

  let wicketsHighlight: string;
  if (wicketBalls === 0 && wickets === 0) {
    wicketsHighlight =
      "Wicketless innings: batting side preserved all 10 wickets.";
  } else if (wicketBalls === 0) {
    wicketsHighlight = `Wickets: ${wickets} fell.`;
  } else {
    const breakdown = Array.from(dismissalCounts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([kind, count]) => `${count} ${kind}`)
      .join(", ");
    wicketsHighlight = `Wickets: ${wicketBalls} fell (${breakdown}).`;
  }

  return {
    summary,
    highlights: [boundaryHighlight, bestOverHighlight, wicketsHighlight],
  };
}

@Injectable()
export class InningsSummaryService {
  constructor(@Inject(PRISMA_CLIENT) private readonly prisma: PrismaClient) {}

  async getSummariesForMatch(
    matchId: string,
  ): Promise<InningsSummariesResponseDto> {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      throw new NotFoundException("Match not found");
    }

    const completedInnings = await this.prisma.innings.findMany({
      where: {
        status: "completed",
        round: { matchId },
      },
      orderBy: [{ round: { roundNo: "desc" } }, { inningsNo: "asc" }],
      take: 6,
      include: {
        round: { select: { roundNo: true } },
        battingTeam: { select: { name: true, shortName: true } },
        summary: true,
      },
    });

    const summaries: InningsSummaryItemDto[] = [];

    for (const innings of completedInnings) {
      let persisted = innings.summary;

      if (!persisted) {
        const balls = await this.prisma.ball.findMany({
          where: {
            over: { inningsId: innings.id },
          },
          select: {
            batRuns: true,
            extraRuns: true,
            isWicket: true,
            dismissalKind: true,
            over: { select: { overNo: true } },
          },
          orderBy: { seq: "asc" },
        });

        const generated = buildDeterministicSummary(
          innings.battingTeam.name,
          innings.runs,
          innings.wickets,
          innings.legalBalls,
          balls,
        );

        try {
          persisted = await this.prisma.inningsSummary.create({
            data: {
              inningsId: innings.id,
              summary: generated.summary,
              highlights: generated.highlights,
            },
          });
        } catch (error) {
          if (isPrismaUniqueError(error)) {
            const existing = await this.prisma.inningsSummary.findUnique({
              where: { inningsId: innings.id },
            });
            if (existing) {
              persisted = existing;
            } else {
              throw error;
            }
          } else {
            throw error;
          }
        }
      }

      summaries.push({
        inningsId: innings.id,
        roundNo: innings.round.roundNo,
        inningsNo: innings.inningsNo,
        teamName: innings.battingTeam.name,
        teamShortName: innings.battingTeam.shortName,
        summary: persisted.summary,
        highlights: persisted.highlights,
        createdAt: persisted.createdAt.toISOString(),
      });
    }

    return {
      matchId,
      summaries,
    };
  }
}
