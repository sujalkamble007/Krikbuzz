import type { Match, MatchRound, Prisma } from "@prisma/client";
import type { DbClient, MatchRepository } from "../types";

interface RawMatchRow {
  id: string;
  home_team_id: string;
  away_team_id: string;
  last_seq: bigint;
  next_due_at: Date | null;
}

function mapRawMatchRow(row: RawMatchRow): Match {
  return {
    id: row.id,
    homeTeamId: row.home_team_id,
    awayTeamId: row.away_team_id,
    lastSeq: row.last_seq,
    nextDueAt: row.next_due_at,
  };
}

export class PrismaMatchRepository implements MatchRepository {
  async findById(db: DbClient, matchId: string): Promise<Match | null> {
    return db.match.findUnique({
      where: { id: matchId },
    });
  }

  async list(db: DbClient): Promise<Match[]> {
    return db.match.findMany({
      orderBy: { id: "asc" },
    });
  }

  async lockMatchForUpdate(
    tx: Prisma.TransactionClient,
    matchId: string,
  ): Promise<Match | null> {
    const rows = await tx.$queryRaw<RawMatchRow[]>`
      SELECT id, home_team_id, away_team_id, last_seq, next_due_at
      FROM matches
      WHERE id = ${matchId}
      FOR UPDATE
    `;

    const row = rows[0];
    return row ? mapRawMatchRow(row) : null;
  }

  async findActiveRound(
    db: DbClient,
    matchId: string,
  ): Promise<MatchRound | null> {
    return db.matchRound.findFirst({
      where: {
        matchId,
        status: "active",
      },
      orderBy: { roundNo: "desc" },
    });
  }
}

export const matchRepository: MatchRepository = new PrismaMatchRepository();
