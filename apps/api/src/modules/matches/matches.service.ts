import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  type DeliveryInput,
  type DismissalKind,
  type ExtraType,
  type InningsState,
  applyDelivery,
  computeCurrentRunRate,
  createInnings,
  formatOvers,
  startSecondInnings,
} from "@krikbuzz/cricket-engine";
import {
  type Prisma,
  type PrismaClient,
  matchRepository,
  parseSeqCursor,
  runInTransaction,
  safeSeqToNumber,
} from "@krikbuzz/database";
import { z } from "zod";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import { PRISMA_CLIENT } from "../auth";
import { generateDeliveryInput } from "./delivery-generator";
import { MATCH_OUTBOX_DESTINATIONS } from "./matches.types";
import type {
  AdvanceOptions,
  AdvanceResult,
  BallEventPayload,
  MatchSummaryDto,
  MatchScorecardDto,
  ScorecardBatterDto,
  ScorecardBowlerDto,
  ScorecardInningsDto,
  PredictionEligibilityDto,
  RestartMatchResult,
} from "./matches.types";

const restartRoundSchema = z
  .object({ roundNo: z.number().int().positive() })
  .strict();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

function isInningsState(value: unknown): value is InningsState {
  if (!isRecord(value)) return false;
  return (
    (value.inningsNo === 1 || value.inningsNo === 2) &&
    typeof value.battingTeamId === "string" &&
    typeof value.bowlingTeamId === "string" &&
    typeof value.maxOvers === "number" &&
    typeof value.maxWickets === "number" &&
    (value.target === null || typeof value.target === "number") &&
    typeof value.runs === "number" &&
    typeof value.wickets === "number" &&
    typeof value.legalBalls === "number" &&
    typeof value.extrasTotal === "number" &&
    isRecord(value.extrasBreakdown) &&
    typeof value.currentOverRuns === "number" &&
    typeof value.currentOverLegalBalls === "number" &&
    typeof value.strikerId === "string" &&
    typeof value.nonStrikerId === "string" &&
    typeof value.bowlerId === "string" &&
    typeof value.isFreeHit === "boolean" &&
    (value.status === "active" || value.status === "completed") &&
    isRecord(value.batters) &&
    isRecord(value.bowlers) &&
    isRecord(value.currentPartnership) &&
    Array.isArray(value.completedOvers) &&
    typeof value.deliveryCount === "number"
  );
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function ballNumberInOver(scoreLegalBalls: number, isLegal: boolean): number {
  if (isLegal) {
    if (scoreLegalBalls <= 0) return 0;
    return ((scoreLegalBalls - 1) % 6) + 1;
  }
  return (scoreLegalBalls % 6) + 1;
}

function selectOpenersAndBowler(
  battingPlayerIds: readonly string[],
  bowlingPlayerIds: readonly string[],
): { strikerId: string; nonStrikerId: string; bowlerId: string } {
  const strikerId = battingPlayerIds[0];
  const nonStrikerId = battingPlayerIds[1];
  const bowlerId = bowlingPlayerIds[0];
  if (!strikerId || !nonStrikerId || !bowlerId) {
    throw new Error(
      "Teams must have at least two batters and one bowler to initialize innings",
    );
  }
  return { strikerId, nonStrikerId, bowlerId };
}

function toBallEventPayload(params: {
  seq: bigint;
  matchId: string;
  roundNo: number;
  inningsNo: number;
  overNo: number;
  batRuns: number;
  extraRuns: number;
  extraType: ExtraType | null;
  isLegal: boolean;
  isWicket: boolean;
  dismissalKind: string | null;
  scoreRuns: number;
  scoreWickets: number;
  scoreLegalBalls: number;
  createdAt: Date;
}): BallEventPayload {
  return {
    type: "ball",
    seq: safeSeqToNumber(params.seq),
    matchId: params.matchId,
    roundNo: params.roundNo,
    innings: params.inningsNo,
    over: params.overNo,
    ball: ballNumberInOver(params.scoreLegalBalls, params.isLegal),
    batRuns: params.batRuns,
    extraRuns: params.extraRuns,
    extraType: params.extraType,
    isLegal: params.isLegal,
    isWicket: params.isWicket,
    dismissalKind: params.dismissalKind,
    score: {
      runs: params.scoreRuns,
      wickets: params.scoreWickets,
      overs: formatOvers(params.scoreLegalBalls),
      runRate: computeCurrentRunRate(params.scoreRuns, params.scoreLegalBalls),
    },
    createdAt: params.createdAt.toISOString(),
  };
}

@Injectable()
export class MatchesService {
  constructor(
    @Inject(PRISMA_CLIENT) private readonly prisma: PrismaClient,
    @Inject(APP_ENV) private readonly env: AppEnvironment,
  ) {}

  private async loadPlayerIds(
    tx: Prisma.TransactionClient,
    match: { homeTeamId: string; awayTeamId: string },
  ) {
    const [homePlayers, awayPlayers] = await Promise.all([
      tx.player.findMany({
        where: { teamId: match.homeTeamId },
        orderBy: { id: "asc" },
        select: { id: true },
      }),
      tx.player.findMany({
        where: { teamId: match.awayTeamId },
        orderBy: { id: "asc" },
        select: { id: true },
      }),
    ]);
    return {
      homePlayerIds: homePlayers.map((player) => player.id),
      awayPlayerIds: awayPlayers.map((player) => player.id),
    };
  }

  private async createNextRound(
    tx: Prisma.TransactionClient,
    match: { id: string; homeTeamId: string; awayTeamId: string },
    roundNo: number,
    now: Date,
    maxOvers: number,
    homePlayerIds: string[],
    awayPlayerIds: string[],
  ): Promise<void> {
    const nextRound = await tx.matchRound.create({
      data: { matchId: match.id, roundNo, status: "active", startedAt: now },
    });
    const nextState = createInnings({
      inningsNo: 1,
      battingTeamId: match.homeTeamId,
      bowlingTeamId: match.awayTeamId,
      maxOvers,
      ...selectOpenersAndBowler(homePlayerIds, awayPlayerIds),
    });
    const innings = await tx.innings.create({
      data: {
        roundId: nextRound.id,
        inningsNo: 1,
        battingTeamId: match.homeTeamId,
        status: "active",
        stateJson: toJsonValue(nextState),
      },
    });
    await tx.over.create({
      data: { inningsId: innings.id, overNo: 1, status: "upcoming" },
    });
  }

  async restartRound(
    matchId: string,
    rawInput: unknown,
  ): Promise<RestartMatchResult> {
    const parsed = restartRoundSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException("Invalid restart request body");
    }

    return runInTransaction(this.prisma, async (tx) => {
      const match = await matchRepository.lockMatchForUpdate(tx, matchId);
      if (!match) {
        throw new NotFoundException("Match not found");
      }
      const round = await matchRepository.findActiveRound(tx, matchId);
      if (!round || round.roundNo !== parsed.data.roundNo) {
        throw new ConflictException("Match round has changed");
      }
      const latestBall = await tx.ball.findUnique({
        where: { matchId_seq: { matchId, seq: match.lastSeq } },
        select: {
          over: { select: { innings: { select: { roundId: true } } } },
        },
      });
      if (latestBall?.over.innings.roundId !== round.id) {
        throw new ConflictException("Match round is already at the start");
      }

      const now = new Date();
      const { homePlayerIds, awayPlayerIds } = await this.loadPlayerIds(
        tx,
        match,
      );
      // The interrupted innings and overs retain their actual state. Closing
      // them would misrepresent an unfinished over as a settled one.
      await tx.matchRound.update({
        where: { id: round.id },
        data: {
          status: "completed",
          completedAt: now,
          result: "Abandoned by administrator restart",
        },
      });
      const nextRoundNo = round.roundNo + 1;
      await this.createNextRound(
        tx,
        match,
        nextRoundNo,
        now,
        this.env.matchMaxOvers,
        homePlayerIds,
        awayPlayerIds,
      );

      // Do not postpone an already scheduled delivery or advance lastSeq.
      if (match.nextDueAt === null) {
        await tx.match.update({
          where: { id: matchId },
          data: { nextDueAt: now },
        });
      }
      return {
        matchId,
        roundNo: nextRoundNo,
        lastSeq: safeSeqToNumber(match.lastSeq),
      };
    });
  }

  async listMatches(): Promise<{ matches: MatchSummaryDto[] }> {
    const rows = await this.prisma.match.findMany({
      orderBy: { id: "asc" },
      include: {
        homeTeam: true,
        awayTeam: true,
        rounds: {
          where: { status: "active" },
          orderBy: { roundNo: "desc" },
          take: 1,
          include: {
            innings: {
              orderBy: { inningsNo: "desc" },
              take: 1,
              include: {
                overs: {
                  where: {
                    OR: [
                      { startedAt: { not: null } },
                      { status: { in: ["active", "closed"] } },
                    ],
                  },
                  orderBy: { overNo: "desc" },
                  take: 1,
                  select: { overNo: true },
                },
              },
            },
          },
        },
      },
    });

    const matches: MatchSummaryDto[] = rows.map((match) => {
      const activeRound = match.rounds[0] ?? null;
      const latestInnings = activeRound?.innings[0] ?? null;
      const maxOvers = readMaxOversFromState(
        latestInnings?.stateJson,
        this.env.matchMaxOvers,
      );

      let predictionEligibility: PredictionEligibilityDto | null = null;
      if (activeRound && latestInnings && latestInnings.status === "active") {
        const latestStartedOver = latestInnings.overs[0]?.overNo ?? null;
        const nextOver = latestStartedOver ? latestStartedOver + 1 : 1;
        if (nextOver > maxOvers) {
          predictionEligibility = {
            roundNo: activeRound.roundNo,
            innings: latestInnings.inningsNo,
            over: maxOvers,
            open: false,
          };
        } else {
          predictionEligibility = {
            roundNo: activeRound.roundNo,
            innings: latestInnings.inningsNo,
            over: nextOver,
            open: true,
          };
        }
      }

      return {
        id: match.id,
        series: match.id === "ashes-demo" ? "The Ashes" : undefined,
        homeTeam: {
          id: match.homeTeam.id,
          name: match.homeTeam.name,
          shortName: match.homeTeam.shortName,
        },
        awayTeam: {
          id: match.awayTeam.id,
          name: match.awayTeam.name,
          shortName: match.awayTeam.shortName,
        },
        lastSeq: safeSeqToNumber(match.lastSeq),
        roundNo: activeRound?.roundNo ?? null,
        roundStatus: activeRound?.status ?? null,
        innings: latestInnings
          ? {
              inningsNo: latestInnings.inningsNo,
              battingTeamId: latestInnings.battingTeamId,
              runs: latestInnings.runs,
              wickets: latestInnings.wickets,
              overs: formatOvers(latestInnings.legalBalls),
              runRate: computeCurrentRunRate(
                latestInnings.runs,
                latestInnings.legalBalls,
              ),
              status: latestInnings.status,
              target: latestInnings.target,
            }
          : null,
        maxOvers,
        predictionEligibility,
      };
    });

    return { matches };
  }

  async matchExists(matchId: string): Promise<boolean> {
    const match = await matchRepository.findById(this.prisma, matchId);
    return match !== null;
  }

  async getBallsSince(
    matchId: string,
    sinceRaw?: string,
    limit?: number,
  ): Promise<{ balls: BallEventPayload[] }> {
    let sinceSeq: bigint;
    try {
      sinceSeq = parseSeqCursor(sinceRaw ?? "0");
    } catch {
      throw new BadRequestException("Invalid since cursor");
    }

    const match = await matchRepository.findById(this.prisma, matchId);
    if (!match) {
      throw new NotFoundException("Match not found");
    }

    // Read all deliveries strictly after the cursor in ascending sequence order (no silent truncation).
    const rows = await this.prisma.ball.findMany({
      where: {
        matchId,
        seq: { gt: sinceSeq },
      },
      orderBy: { seq: "asc" },
      take: limit,
      include: {
        over: {
          select: {
            overNo: true,
            innings: {
              select: {
                inningsNo: true,
                round: {
                  select: {
                    roundNo: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    const balls: BallEventPayload[] = rows.map((row) =>
      toBallEventPayload({
        seq: row.seq,
        matchId: row.matchId,
        roundNo: row.over.innings.round.roundNo,
        inningsNo: row.over.innings.inningsNo,
        overNo: row.over.overNo,
        batRuns: row.batRuns,
        extraRuns: row.extraRuns,
        extraType: row.extraType,
        isLegal: row.isLegal,
        isWicket: row.isWicket,
        dismissalKind: row.dismissalKind,
        scoreRuns: row.scoreRuns,
        scoreWickets: row.scoreWickets,
        scoreLegalBalls: row.scoreLegalBalls,
        createdAt: row.createdAt,
      }),
    );

    return { balls };
  }

  async getScorecard(matchId: string): Promise<MatchScorecardDto> {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: {
        homeTeam: { include: { players: true } },
        awayTeam: { include: { players: true } },
      },
    });
    if (!match) throw new NotFoundException("Match not found");

    const roundInclude = {
      innings: {
        orderBy: { inningsNo: "asc" as const },
        include: {
          overs: {
            orderBy: { overNo: "asc" as const },
            include: {
              balls: {
                where: { isWicket: true },
                orderBy: { seq: "asc" as const },
                include: {
                  dismissedPlayer: { select: { name: true } },
                },
              },
            },
          },
        },
      },
    };

    const activeOrLatestRound =
      (await this.prisma.matchRound.findFirst({
        where: { matchId, status: "active" },
        orderBy: { roundNo: "desc" },
        include: roundInclude,
      })) ??
      (await this.prisma.matchRound.findFirst({
        where: { matchId },
        orderBy: { roundNo: "desc" },
        include: roundInclude,
      }));
    if (!activeOrLatestRound) {
      return { matchId, roundNo: null, innings: [] };
    }

    const players = new Map(
      [...match.homeTeam.players, ...match.awayTeam.players].map((player) => [
        player.id,
        player.name,
      ]),
    );
    const missingPlayerIds = new Set<string>();
    for (const inningsRow of activeOrLatestRound.innings) {
      const state = isRecord(inningsRow.stateJson)
        ? inningsRow.stateJson
        : null;
      for (const key of ["batters", "bowlers"] as const) {
        const group = state && isRecord(state[key]) ? state[key] : null;
        if (!group) continue;
        for (const playerId of Object.keys(group)) {
          if (!players.has(playerId)) missingPlayerIds.add(playerId);
        }
      }
      const partnership =
        state && isRecord(state.currentPartnership)
          ? state.currentPartnership
          : null;
      if (partnership && Array.isArray(partnership.batters)) {
        for (const playerId of partnership.batters) {
          if (typeof playerId === "string" && !players.has(playerId)) {
            missingPlayerIds.add(playerId);
          }
        }
      }
    }
    if (missingPlayerIds.size > 0) {
      const extraPlayers = await this.prisma.player.findMany({
        where: { id: { in: [...missingPlayerIds] } },
        select: { id: true, name: true },
      });
      for (const player of extraPlayers) {
        players.set(player.id, player.name);
      }
    }
    const teamFor = (teamId: string) => {
      const team =
        teamId === match.homeTeamId ? match.homeTeam : match.awayTeam;
      return { id: team.id, name: team.name, shortName: team.shortName };
    };
    const number = (value: unknown, fallback = 0): number =>
      typeof value === "number" && Number.isFinite(value) ? value : fallback;
    const record = (value: unknown): Record<string, unknown> | null =>
      isRecord(value) ? value : null;
    const stateStats = (stateJson: unknown, key: "batters" | "bowlers") => {
      const state = record(stateJson);
      const values = record(state?.[key]);
      return values ? Object.entries(values) : [];
    };

    const innings = activeOrLatestRound.innings.map(
      (row): ScorecardInningsDto => {
        const state = record(row.stateJson);
        const batterRows: ScorecardBatterDto[] = stateStats(
          row.stateJson,
          "batters",
        ).map(([playerId, value]) => {
          const stats = record(value) ?? {};
          const balls = number(stats.balls);
          const runs = number(stats.runs);
          return {
            playerId,
            name: players.get(playerId) ?? "Unknown player",
            runs,
            balls,
            fours: number(stats.fours),
            sixes: number(stats.sixes),
            strikeRate:
              balls > 0 ? Number(((runs / balls) * 100).toFixed(1)) : 0,
            dismissal:
              typeof stats.dismissalKind === "string"
                ? stats.dismissalKind.replace(/_/g, " ")
                : "not out",
            isOut: stats.isOut === true,
          };
        });
        const bowlerRows: ScorecardBowlerDto[] = stateStats(
          row.stateJson,
          "bowlers",
        ).map(([playerId, value]) => {
          const stats = record(value) ?? {};
          const legalBalls = number(stats.legalBalls);
          const conceded = number(stats.runsConceded);
          return {
            playerId,
            name: players.get(playerId) ?? "Unknown player",
            overs: formatOvers(legalBalls),
            runs: conceded,
            wickets: number(stats.wickets),
            economy:
              legalBalls > 0
                ? Number(((conceded / legalBalls) * 6).toFixed(2))
                : 0,
          };
        });
        const wickets = row.overs.flatMap((over) =>
          over.balls
            .filter((ball) => ball.isWicket)
            .map((ball) => ({
              wicket: 0,
              score: ball.scoreRuns,
              player: ball.dismissedPlayer?.name ?? "Unknown player",
              over: `${over.overNo - 1}.${ballNumberInOver(ball.scoreLegalBalls, ball.isLegal)}`,
            })),
        );
        wickets.forEach((wicket, index) => {
          wicket.wicket = index + 1;
        });
        const partnership = record(state?.currentPartnership);
        const partnershipBatters = Array.isArray(partnership?.batters)
          ? partnership.batters.filter(
              (id): id is string => typeof id === "string",
            )
          : [];
        return {
          inningsNo: row.inningsNo,
          team: teamFor(row.battingTeamId),
          runs: row.runs,
          wickets: row.wickets,
          overs: formatOvers(row.legalBalls),
          runRate: computeCurrentRunRate(row.runs, row.legalBalls),
          status: row.status,
          batters: batterRows,
          bowlers: bowlerRows,
          fallOfWickets: wickets,
          partnership:
            partnership && partnershipBatters.length > 0
              ? {
                  runs: number(partnership.runs),
                  balls: number(partnership.balls),
                  batters: partnershipBatters.map(
                    (id) => players.get(id) ?? "Unknown player",
                  ),
                }
              : null,
        };
      },
    );
    const sortSquad = (team: {
      id: string;
      name: string;
      shortName: string;
      players: Array<{ id: string; name: string; role: string }>;
    }) => ({
      team: { id: team.id, name: team.name, shortName: team.shortName },
      players: [...team.players]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((player) => ({
          id: player.id,
          name: player.name,
          role: player.role,
        })),
    });

    return {
      matchId,
      roundNo: activeOrLatestRound.roundNo,
      innings,
      squads: {
        home: sortSquad(match.homeTeam),
        away: sortSquad(match.awayTeam),
      },
    };
  }

  async advanceDelivery(
    matchId: string,
    options: AdvanceOptions = {},
  ): Promise<AdvanceResult> {
    const maxOvers = options.maxOvers ?? this.env.matchMaxOvers;

    return runInTransaction(this.prisma, async (tx) => {
      const match = await matchRepository.lockMatchForUpdate(tx, matchId);
      if (!match) {
        throw new NotFoundException("Match not found");
      }

      const now = new Date();
      if (
        options.enforceDueSlot &&
        match.nextDueAt !== null &&
        match.nextDueAt.getTime() > now.getTime()
      ) {
        return {
          advanced: false,
          reason: "not_due",
          nextDueAt: match.nextDueAt,
        } as const;
      }

      // Load active round, or initialize round 1 if none exists.
      let round = await tx.matchRound.findFirst({
        where: { matchId, status: "active" },
        orderBy: { roundNo: "desc" },
      });
      if (!round) {
        const latestRound = await tx.matchRound.findFirst({
          where: { matchId },
          orderBy: { roundNo: "desc" },
        });
        round = await tx.matchRound.create({
          data: {
            matchId,
            roundNo: (latestRound?.roundNo ?? 0) + 1,
            status: "active",
            startedAt: now,
          },
        });
      }

      const { homePlayerIds, awayPlayerIds } = await this.loadPlayerIds(
        tx,
        match,
      );

      // Load active/pending innings, or create innings 1 for the round.
      let innings = await tx.innings.findFirst({
        where: { roundId: round.id, status: { in: ["active", "pending"] } },
        orderBy: { inningsNo: "desc" },
      });
      if (!innings) {
        const starters = selectOpenersAndBowler(homePlayerIds, awayPlayerIds);
        const initialState = createInnings({
          inningsNo: 1,
          battingTeamId: match.homeTeamId,
          bowlingTeamId: match.awayTeamId,
          maxOvers,
          ...starters,
        });
        innings = await tx.innings.create({
          data: {
            roundId: round.id,
            inningsNo: 1,
            battingTeamId: match.homeTeamId,
            status: "active",
            stateJson: toJsonValue(initialState),
          },
        });
      }

      const battingTeamId = innings.battingTeamId;
      const bowlingTeamId =
        battingTeamId === match.homeTeamId
          ? match.awayTeamId
          : match.homeTeamId;
      const battingPlayerIds =
        battingTeamId === match.homeTeamId ? homePlayerIds : awayPlayerIds;
      const bowlingPlayerIds =
        bowlingTeamId === match.homeTeamId ? homePlayerIds : awayPlayerIds;

      let state: InningsState;
      if (isInningsState(innings.stateJson)) {
        state = innings.stateJson;
      } else {
        const starters = selectOpenersAndBowler(
          battingPlayerIds,
          bowlingPlayerIds,
        );
        state = createInnings({
          inningsNo: innings.inningsNo === 2 ? 2 : 1,
          battingTeamId,
          bowlingTeamId,
          maxOvers,
          target: innings.inningsNo === 2 ? (innings.target ?? 1) : null,
          ...starters,
        });
      }

      // Load active/upcoming over, or create the current over row.
      let over = await tx.over.findFirst({
        where: {
          inningsId: innings.id,
          status: { in: ["active", "upcoming"] },
        },
        orderBy: { overNo: "asc" },
      });
      if (!over) {
        const currentOverNo = Math.floor(state.legalBalls / 6) + 1;
        over = await tx.over.create({
          data: {
            inningsId: innings.id,
            overNo: currentOverNo,
            status: "upcoming",
          },
        });
      }

      const delivery: DeliveryInput =
        options.delivery ??
        generateDeliveryInput(state, battingPlayerIds, bowlingPlayerIds);

      const applied = applyDelivery(state, delivery);
      const nextState = applied.state;
      const nextSeq = match.lastSeq + 1n;

      // Opening delivery (even if illegal wide/no-ball) starts and locks the over.
      const overStartedAt = over.startedAt ?? now;
      const overRuns = over.runs + applied.totalRuns;
      const overLegalBalls = over.legalBalls + (applied.isLegal ? 1 : 0);
      const shouldCloseOver = applied.overCompleted || applied.inningsCompleted;

      await tx.ball.create({
        data: {
          matchId,
          overId: over.id,
          seq: nextSeq,
          strikerId: state.strikerId,
          nonStrikerId: state.nonStrikerId,
          bowlerId: state.bowlerId,
          dismissedPlayerId: applied.wicketRecorded
            ? (delivery.dismissedPlayerId ?? state.strikerId)
            : null,
          batRuns: delivery.batRuns,
          extraRuns: delivery.extraRuns,
          extraType: delivery.extraType ?? null,
          isLegal: applied.isLegal,
          isWicket: applied.wicketRecorded,
          dismissalKind: applied.wicketRecorded
            ? ((delivery.dismissalKind ?? null) as DismissalKind | null)
            : null,
          scoreRuns: nextState.runs,
          scoreWickets: nextState.wickets,
          scoreLegalBalls: nextState.legalBalls,
          createdAt: now,
        },
      });

      await tx.over.update({
        where: { id: over.id },
        data: {
          runs: overRuns,
          legalBalls: overLegalBalls,
          startedAt: overStartedAt,
          status: shouldCloseOver ? "closed" : "active",
          closedAt: shouldCloseOver ? now : null,
        },
      });

      await tx.innings.update({
        where: { id: innings.id },
        data: {
          runs: nextState.runs,
          wickets: nextState.wickets,
          legalBalls: nextState.legalBalls,
          status: applied.inningsCompleted ? "completed" : "active",
          stateJson: toJsonValue(nextState),
        },
      });

      let roundRolledOver = false;

      if (applied.overCompleted && !applied.inningsCompleted) {
        await tx.over.upsert({
          where: {
            inningsId_overNo: {
              inningsId: innings.id,
              overNo: over.overNo + 1,
            },
          },
          create: {
            inningsId: innings.id,
            overNo: over.overNo + 1,
            status: "upcoming",
          },
          update: {},
        });
      } else if (applied.inningsCompleted && innings.inningsNo === 1) {
        const secondInningsStarters = selectOpenersAndBowler(
          bowlingPlayerIds,
          battingPlayerIds,
        );
        const secondInningsState = startSecondInnings(nextState, {
          // The format belongs to the active round. Future rounds can use the
          // latest setting, but both innings in this round share the same limit.
          maxOvers: nextState.maxOvers,
          ...secondInningsStarters,
        });
        const secondInnings = await tx.innings.create({
          data: {
            roundId: round.id,
            inningsNo: 2,
            battingTeamId: bowlingTeamId,
            target: nextState.runs + 1,
            status: "active",
            stateJson: toJsonValue(secondInningsState),
          },
        });
        await tx.over.create({
          data: {
            inningsId: secondInnings.id,
            overNo: 1,
            status: "upcoming",
          },
        });
      } else if (applied.inningsCompleted && innings.inningsNo === 2) {
        roundRolledOver = true;
        await tx.matchRound.update({
          where: { id: round.id },
          data: {
            status: "completed",
            completedAt: now,
            result: nextState.result?.summary ?? null,
          },
        });

        await this.createNextRound(
          tx,
          match,
          round.roundNo + 1,
          now,
          maxOvers,
          homePlayerIds,
          awayPlayerIds,
        );
      }

      // Preserve strictly increasing match sequence across rounds.
      await tx.match.update({
        where: { id: matchId },
        data: {
          lastSeq: nextSeq,
          nextDueAt: new Date(now.getTime() + this.env.simulatorIntervalMs),
        },
      });

      const ball = toBallEventPayload({
        seq: nextSeq,
        matchId,
        roundNo: round.roundNo,
        inningsNo: innings.inningsNo,
        overNo: over.overNo,
        batRuns: delivery.batRuns,
        extraRuns: delivery.extraRuns,
        extraType: delivery.extraType ?? null,
        isLegal: applied.isLegal,
        isWicket: applied.wicketRecorded,
        dismissalKind: applied.wicketRecorded
          ? (delivery.dismissalKind ?? null)
          : null,
        scoreRuns: nextState.runs,
        scoreWickets: nextState.wickets,
        scoreLegalBalls: nextState.legalBalls,
        createdAt: now,
      });

      const outboxBase = {
        matchId,
        eventId: `ball:${matchId}:${nextSeq.toString()}`,
        eventType: "ball",
        nextAttemptAt: now,
      };
      const outboxRows: Prisma.OutboxEventCreateManyInput[] = [
        {
          ...outboxBase,
          destination: MATCH_OUTBOX_DESTINATIONS.realtime,
          payload: toJsonValue(ball),
        },
        {
          ...outboxBase,
          destination: MATCH_OUTBOX_DESTINATIONS.commentary,
          payload: toJsonValue(ball),
        },
      ];
      if (shouldCloseOver) {
        outboxRows.push({
          ...outboxBase,
          destination: MATCH_OUTBOX_DESTINATIONS.settlement,
          payload: toJsonValue({ overId: over.id }),
        });
      }
      if (applied.inningsCompleted) {
        outboxRows.push({
          ...outboxBase,
          destination: MATCH_OUTBOX_DESTINATIONS.innings,
          payload: toJsonValue({ inningsId: innings.id }),
        });
      }
      if (ball.isWicket) {
        outboxRows.push({
          ...outboxBase,
          destination: MATCH_OUTBOX_DESTINATIONS.wicket,
          payload: toJsonValue(ball),
        });
      }
      await tx.outboxEvent.createMany({
        data: outboxRows,
      });

      return {
        advanced: true,
        ball,
        roundNo: round.roundNo,
        roundRolledOver,
        inningsCompleted: applied.inningsCompleted,
        overCompleted: applied.overCompleted,
        closedOverId: shouldCloseOver ? over.id : null,
      } as const;
    });
  }
}
