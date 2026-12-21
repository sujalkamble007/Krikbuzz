import type { LeaderboardEntry } from "@prisma/client";
import type {
  DbClient,
  LeaderboardIncrementInput,
  LeaderboardRepository,
} from "../types";

export class PrismaLeaderboardRepository implements LeaderboardRepository {
  /**
   * Atomically create or increment a fan's round leaderboard totals.
   * Avoids read-modify-write races during concurrent settlements.
   */
  async incrementEntry(
    db: DbClient,
    input: LeaderboardIncrementInput,
  ): Promise<LeaderboardEntry> {
    return db.leaderboardEntry.upsert({
      where: {
        roundId_userId: {
          roundId: input.roundId,
          userId: input.userId,
        },
      },
      create: {
        roundId: input.roundId,
        userId: input.userId,
        points: input.pointsDelta,
        exactCount: input.exactCountDelta,
      },
      update: {
        points: { increment: input.pointsDelta },
        exactCount: { increment: input.exactCountDelta },
      },
    });
  }

  async getByRound(db: DbClient, roundId: string): Promise<LeaderboardEntry[]> {
    return db.leaderboardEntry.findMany({
      where: { roundId },
      orderBy: [{ points: "desc" }, { exactCount: "desc" }, { userId: "asc" }],
    });
  }
}

export const leaderboardRepository: LeaderboardRepository =
  new PrismaLeaderboardRepository();
