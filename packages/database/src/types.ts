import type {
  Ball,
  ChatMessage,
  Commentary,
  LeaderboardEntry,
  Match,
  MatchRound,
  OutboxEvent,
  Prediction,
  PredictionBucket,
  PredictionSettlement,
  Prisma,
  PrismaClient,
  User,
  UserRole,
} from "@prisma/client";

export type DbClient = PrismaClient | Prisma.TransactionClient;

export interface MatchRepository {
  findById(db: DbClient, matchId: string): Promise<Match | null>;
  list(db: DbClient): Promise<Match[]>;
  lockMatchForUpdate(
    tx: Prisma.TransactionClient,
    matchId: string,
  ): Promise<Match | null>;
  findActiveRound(db: DbClient, matchId: string): Promise<MatchRound | null>;
}

export interface BallRepository {
  getBallsSince(
    db: DbClient,
    matchId: string,
    sinceSeq: bigint,
  ): Promise<Ball[]>;
  getLatestSeq(db: DbClient, matchId: string): Promise<bigint>;
}

export interface CreatePredictionInput {
  userId: string;
  overId: string;
  bucket: PredictionBucket;
}

export interface CreateSettlementInput {
  predictionId: string;
  actualBucket: PredictionBucket;
  points: number;
  settledAt?: Date;
}

export interface SettlementInsertResult {
  inserted: boolean;
  settlement: PredictionSettlement | null;
}

export interface PredictionRepository {
  create(db: DbClient, input: CreatePredictionInput): Promise<Prediction>;
  findByUserAndOver(
    db: DbClient,
    userId: string,
    overId: string,
  ): Promise<Prediction | null>;
  createSettlementIdempotent(
    db: DbClient,
    input: CreateSettlementInput,
  ): Promise<SettlementInsertResult>;
}

export interface LeaderboardIncrementInput {
  roundId: string;
  userId: string;
  pointsDelta: number;
  exactCountDelta: number;
}

export interface LeaderboardRepository {
  incrementEntry(
    db: DbClient,
    input: LeaderboardIncrementInput,
  ): Promise<LeaderboardEntry>;
  getByRound(db: DbClient, roundId: string): Promise<LeaderboardEntry[]>;
}

export interface EnqueueOutboxInput {
  matchId: string;
  eventId: string;
  eventType: string;
  payload: Prisma.InputJsonValue;
  destination: string;
  nextAttemptAt?: Date;
}

export interface ClaimOutboxBatchInput {
  destinations?: readonly string[];
  batchSize: number;
  claimToken: string;
  leaseDurationMs: number;
  now?: Date;
}

export interface ReleaseOutboxInput {
  id: string;
  claimToken: string;
  nextAttemptAt: Date;
  lastError: string;
}

export interface OutboxRepository {
  enqueue(db: DbClient, input: EnqueueOutboxInput): Promise<OutboxEvent>;
  claimBatch(
    tx: Prisma.TransactionClient,
    input: ClaimOutboxBatchInput,
  ): Promise<OutboxEvent[]>;
  acknowledge(
    db: DbClient,
    id: string,
    claimToken: string,
    publishedAt?: Date,
  ): Promise<boolean>;
  releaseForRetry(db: DbClient, input: ReleaseOutboxInput): Promise<boolean>;
}

export interface CreateUserInput {
  emailNormalized: string;
  name: string;
  passwordHash: string;
  role?: UserRole;
}

export interface UserRepository {
  findById(db: DbClient, userId: string): Promise<User | null>;
  findByEmailNormalized(
    db: DbClient,
    emailNormalized: string,
  ): Promise<User | null>;
  create(db: DbClient, input: CreateUserInput): Promise<User>;
}

export interface CreateChatMessageInput {
  matchId: string;
  userId: string;
  text: string;
  moderatedAt: Date;
  idempotencyKey?: string | null;
}

export interface ChatRepository {
  create(db: DbClient, input: CreateChatMessageInput): Promise<ChatMessage>;
  listByMatch(
    db: DbClient,
    matchId: string,
    options?: { limit?: number; beforeCreatedAt?: Date; beforeId?: string },
  ): Promise<ChatMessage[]>;
}

export interface CreateCommentaryInput {
  ballId: string;
  text: string;
}

export interface CommentaryRepository {
  findByBallId(db: DbClient, ballId: string): Promise<Commentary | null>;
  createIdempotent(
    db: DbClient,
    input: CreateCommentaryInput,
  ): Promise<{ inserted: boolean; commentary: Commentary | null }>;
}
