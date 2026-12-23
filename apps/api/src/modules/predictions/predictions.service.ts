import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { classifyRunsBucket, scorePrediction } from "@krikbuzz/cricket-engine";
import {
  PredictionBucket,
  Prisma,
  type PrismaClient,
  leaderboardRepository,
  matchRepository,
  predictionRepository,
  runInTransaction,
} from "@krikbuzz/database";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import { PRISMA_CLIENT } from "../auth";
import {
  parseRoundNoQuery,
  submitPredictionSchema,
} from "./predictions.schemas";
import type {
  LeaderboardEntryDto,
  LeaderboardResponseDto,
  PredictionBucketWire,
  PredictionDto,
  SettleOverResult,
} from "./predictions.types";

const WIRE_TO_DB_BUCKET: Record<PredictionBucketWire, PredictionBucket> = {
  "0-5": PredictionBucket.ZERO_FIVE,
  "6-10": PredictionBucket.SIX_TEN,
  "11+": PredictionBucket.ELEVEN_PLUS,
};

const DB_TO_WIRE_BUCKET: Record<PredictionBucket, PredictionBucketWire> = {
  [PredictionBucket.ZERO_FIVE]: "0-5",
  [PredictionBucket.SIX_TEN]: "6-10",
  [PredictionBucket.ELEVEN_PLUS]: "11+",
};

function isUniqueConstraintError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2002";
  }
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function readMaxOversFromState(stateJson: unknown, fallback: number): number {
  if (
    typeof stateJson === "object" &&
    stateJson !== null &&
    !Array.isArray(stateJson)
  ) {
    const candidate = (stateJson as Record<string, unknown>).maxOvers;
    if (
      typeof candidate === "number" &&
      Number.isInteger(candidate) &&
      candidate > 0
    ) {
      return candidate;
    }
  }
  return fallback;
}

@Injectable()
export class PredictionsService {
  constructor(
    @Inject(PRISMA_CLIENT) private readonly prisma: PrismaClient,
    @Inject(APP_ENV) private readonly env: AppEnvironment,
  ) {}

  async submitPrediction(
    matchId: string,
    userId: string,
    rawInput: unknown,
  ): Promise<PredictionDto> {
    const parsed = submitPredictionSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException("Invalid prediction request body");
    }
    const input = parsed.data;

    return runInTransaction(this.prisma, async (tx) => {
      const match = await matchRepository.lockMatchForUpdate(tx, matchId);
      if (!match) {
        throw new NotFoundException("Match not found");
      }

      const round = await tx.matchRound.findFirst({
        where: { matchId, status: "active" },
        orderBy: { roundNo: "desc" },
      });
      if (!round) {
        throw new ConflictException("No active round for this match");
      }
      if (input.roundNo !== undefined && input.roundNo !== round.roundNo) {
        throw new ConflictException("Prediction round has changed");
      }

      const activeInnings = await tx.innings.findFirst({
        where: { roundId: round.id, status: "active" },
        orderBy: { inningsNo: "desc" },
      });
      if (!activeInnings) {
        throw new ConflictException("No active innings for this match");
      }

      if (input.innings !== activeInnings.inningsNo) {
        throw new ConflictException(
          "Predictions are only allowed for the active innings",
        );
      }

      const maxOvers = readMaxOversFromState(
        activeInnings.stateJson,
        this.env.matchMaxOvers,
      );

      if (input.over > maxOvers) {
        throw new BadRequestException("Over exceeds match maximum overs");
      }

      // Determine the single eligible upcoming over:
      // once an over has started (including via wide/no-ball), only overNo + 1 is open.
      const latestStartedOver = await tx.over.findFirst({
        where: {
          inningsId: activeInnings.id,
          OR: [
            { startedAt: { not: null } },
            { status: { in: ["active", "closed"] } },
          ],
        },
        orderBy: { overNo: "desc" },
      });
      const eligibleOverNo = latestStartedOver
        ? latestStartedOver.overNo + 1
        : 1;

      if (eligibleOverNo > maxOvers) {
        throw new ConflictException("No upcoming over remains in this innings");
      }

      if (input.over < eligibleOverNo) {
        throw new ConflictException("Over has already started or closed");
      }
      if (input.over > eligibleOverNo) {
        throw new BadRequestException(
          "Predictions are only allowed for the next upcoming over",
        );
      }

      const overRow = await tx.over.upsert({
        where: {
          inningsId_overNo: {
            inningsId: activeInnings.id,
            overNo: input.over,
          },
        },
        create: {
          inningsId: activeInnings.id,
          overNo: input.over,
          status: "upcoming",
        },
        update: {},
      });

      if (overRow.startedAt !== null || overRow.status !== "upcoming") {
        throw new ConflictException("Over has already started");
      }

      let prediction;
      try {
        prediction = await predictionRepository.create(tx, {
          userId,
          overId: overRow.id,
          bucket: WIRE_TO_DB_BUCKET[input.bucket],
        });
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          throw new ConflictException(
            "Prediction already submitted for this over",
          );
        }
        throw error;
      }

      return {
        id: prediction.id,
        matchId,
        roundNo: round.roundNo,
        innings: activeInnings.inningsNo,
        over: overRow.overNo,
        bucket: DB_TO_WIRE_BUCKET[prediction.bucket],
        createdAt: prediction.createdAt.toISOString(),
      };
    });
  }

  async settleOver(overId: string): Promise<SettleOverResult> {
    const over = await this.prisma.over.findUnique({
      where: { id: overId },
      include: {
        innings: {
          select: {
            roundId: true,
            round: {
              select: {
                matchId: true,
                roundNo: true,
              },
            },
          },
        },
      },
    });

    if (!over) {
      return { settled: false, reason: "over_not_found", awardedCount: 0 };
    }
    if (over.status !== "closed") {
      return { settled: false, reason: "over_not_closed", awardedCount: 0 };
    }

    const roundId = over.innings.roundId;
    const matchId = over.innings.round.matchId;
    const roundNo = over.innings.round.roundNo;

    return runInTransaction(this.prisma, async (tx) => {
      const actualBucket = classifyRunsBucket(over.runs);
      const actualBucketDb = WIRE_TO_DB_BUCKET[actualBucket];

      // Order by userId ascending so concurrent transactions acquire leaderboard locks consistently.
      const predictions = await tx.prediction.findMany({
        where: { overId },
        orderBy: { userId: "asc" },
      });

      let awardedCount = 0;

      for (const prediction of predictions) {
        const predictedWire = DB_TO_WIRE_BUCKET[prediction.bucket];
        const points = scorePrediction(predictedWire, actualBucket);

        const { inserted } =
          await predictionRepository.createSettlementIdempotent(tx, {
            predictionId: prediction.id,
            actualBucket: actualBucketDb,
            points,
          });

        if (inserted) {
          await leaderboardRepository.incrementEntry(tx, {
            roundId,
            userId: prediction.userId,
            pointsDelta: points,
            exactCountDelta: points === 10 ? 1 : 0,
          });
          awardedCount += 1;
        }
      }

      return {
        settled: true,
        matchId,
        roundNo,
        actualBucket,
        awardedCount,
      };
    });
  }

  async getLeaderboard(
    matchId: string,
    roundNoRaw?: string,
  ): Promise<LeaderboardResponseDto> {
    const requestedRoundNo = parseRoundNoQuery(roundNoRaw);

    const match = await matchRepository.findById(this.prisma, matchId);
    if (!match) {
      throw new NotFoundException("Match not found");
    }

    let round;
    if (requestedRoundNo !== undefined) {
      round = await this.prisma.matchRound.findUnique({
        where: {
          matchId_roundNo: {
            matchId,
            roundNo: requestedRoundNo,
          },
        },
        select: { id: true, roundNo: true },
      });
      if (!round) {
        return { matchId, roundNo: requestedRoundNo, entries: [] };
      }
    } else {
      round =
        (await this.prisma.matchRound.findFirst({
          where: { matchId, status: "active" },
          orderBy: { roundNo: "desc" },
          select: { id: true, roundNo: true },
        })) ??
        (await this.prisma.matchRound.findFirst({
          where: { matchId },
          orderBy: { roundNo: "desc" },
          select: { id: true, roundNo: true },
        }));

      if (!round) {
        return { matchId, roundNo: null, entries: [] };
      }
    }

    // Explicitly select only public display name; never return email or passwordHash.
    const rows = await this.prisma.leaderboardEntry.findMany({
      where: { roundId: round.id },
      orderBy: [{ points: "desc" }, { exactCount: "desc" }, { userId: "asc" }],
      select: {
        userId: true,
        points: true,
        exactCount: true,
        user: {
          select: {
            name: true,
          },
        },
      },
    });

    // Standard competition ranking (1, 1, 3) when (points, exactCount) tie.
    let prevPoints: number | null = null;
    let prevExactCount: number | null = null;
    let prevRank = 0;

    const entries: LeaderboardEntryDto[] = rows.map((row, index) => {
      const rank =
        prevPoints === row.points && prevExactCount === row.exactCount
          ? prevRank
          : index + 1;
      prevPoints = row.points;
      prevExactCount = row.exactCount;
      prevRank = rank;
      return {
        rank,
        userId: row.userId,
        name: row.user.name,
        points: row.points,
        exactCount: row.exactCount,
      };
    });

    return {
      matchId,
      roundNo: round.roundNo,
      entries,
    };
  }
}
