import { randomUUID } from "node:crypto";
import {
  PredictionBucket,
  type Prediction,
  type PredictionSettlement,
} from "@prisma/client";
import type {
  CreatePredictionInput,
  CreateSettlementInput,
  DbClient,
  PredictionRepository,
  SettlementInsertResult,
} from "../types";

type DbPredictionBucket = "0-5" | "6-10" | "11+";

const PREDICTION_BUCKET_TO_DB: Record<PredictionBucket, DbPredictionBucket> = {
  [PredictionBucket.ZERO_FIVE]: "0-5",
  [PredictionBucket.SIX_TEN]: "6-10",
  [PredictionBucket.ELEVEN_PLUS]: "11+",
};

const DB_TO_PREDICTION_BUCKET: Record<DbPredictionBucket, PredictionBucket> = {
  "0-5": PredictionBucket.ZERO_FIVE,
  "6-10": PredictionBucket.SIX_TEN,
  "11+": PredictionBucket.ELEVEN_PLUS,
};

interface RawSettlementRow {
  id: string;
  prediction_id: string;
  actual_bucket: DbPredictionBucket;
  points: number;
  settled_at: Date;
}

function mapRawSettlementRow(row: RawSettlementRow): PredictionSettlement {
  return {
    id: row.id,
    predictionId: row.prediction_id,
    actualBucket: DB_TO_PREDICTION_BUCKET[row.actual_bucket],
    points: row.points,
    settledAt: row.settled_at,
  };
}

export class PrismaPredictionRepository implements PredictionRepository {
  /**
   * Create a prediction row and allow the UNIQUE(user_id, over_id) database
   * constraint to arbitrate concurrent duplicates.
   */
  async create(
    db: DbClient,
    input: CreatePredictionInput,
  ): Promise<Prediction> {
    return db.prediction.create({
      data: {
        userId: input.userId,
        overId: input.overId,
        bucket: input.bucket,
      },
    });
  }

  async findByUserAndOver(
    db: DbClient,
    userId: string,
    overId: string,
  ): Promise<Prediction | null> {
    return db.prediction.findUnique({
      where: {
        userId_overId: {
          userId,
          overId,
        },
      },
    });
  }

  /**
   * Insert a prediction settlement idempotently using ON CONFLICT DO NOTHING.
   * Callers should increment leaderboard totals only when `inserted` is true.
   */
  async createSettlementIdempotent(
    db: DbClient,
    input: CreateSettlementInput,
  ): Promise<SettlementInsertResult> {
    const id = randomUUID();
    const settledAt = input.settledAt ?? new Date();
    const actualBucketDb = PREDICTION_BUCKET_TO_DB[input.actualBucket];

    const rows = await db.$queryRaw<RawSettlementRow[]>`
      INSERT INTO prediction_settlements (
        id,
        prediction_id,
        actual_bucket,
        points,
        settled_at
      )
      VALUES (
        ${id}::uuid,
        ${input.predictionId}::uuid,
        ${actualBucketDb}::prediction_bucket,
        ${input.points},
        ${settledAt}
      )
      ON CONFLICT (prediction_id) DO NOTHING
      RETURNING id, prediction_id, actual_bucket, points, settled_at
    `;

    const row = rows[0];
    if (!row) {
      return { inserted: false, settlement: null };
    }

    return { inserted: true, settlement: mapRawSettlementRow(row) };
  }
}

export const predictionRepository: PredictionRepository =
  new PrismaPredictionRepository();
