import type { Ball } from "@prisma/client";
import type { BallRepository, DbClient } from "../types";

export class PrismaBallRepository implements BallRepository {
  /**
   * Return every committed ball with seq > sinceSeq in ascending sequence order.
   * Never silently truncates replay history.
   */
  async getBallsSince(
    db: DbClient,
    matchId: string,
    sinceSeq: bigint,
  ): Promise<Ball[]> {
    return db.ball.findMany({
      where: {
        matchId,
        seq: { gt: sinceSeq },
      },
      orderBy: { seq: "asc" },
    });
  }

  async getLatestSeq(db: DbClient, matchId: string): Promise<bigint> {
    const latest = await db.ball.findFirst({
      where: { matchId },
      orderBy: { seq: "desc" },
      select: { seq: true },
    });

    return latest?.seq ?? 0n;
  }
}

export const ballRepository: BallRepository = new PrismaBallRepository();
