import { Prisma, type OutboxEvent } from "@prisma/client";
import type {
  ClaimOutboxBatchInput,
  DbClient,
  EnqueueOutboxInput,
  OutboxRepository,
  ReleaseOutboxInput,
} from "../types";

interface RawOutboxEventRow {
  id: string;
  match_id: string;
  event_id: string;
  event_type: string;
  payload: Prisma.JsonValue;
  destination: string;
  attempt_count: number;
  next_attempt_at: Date;
  claim_token: string | null;
  claim_expires_at: Date | null;
  published_at: Date | null;
  last_error: string | null;
  created_at: Date;
}

function mapRawOutboxRow(row: RawOutboxEventRow): OutboxEvent {
  return {
    id: row.id,
    matchId: row.match_id,
    eventId: row.event_id,
    eventType: row.event_type,
    payload: row.payload,
    destination: row.destination,
    attemptCount: row.attempt_count,
    nextAttemptAt: row.next_attempt_at,
    claimToken: row.claim_token,
    claimExpiresAt: row.claim_expires_at,
    publishedAt: row.published_at,
    lastError: row.last_error,
    createdAt: row.created_at,
  };
}

export class PrismaOutboxRepository implements OutboxRepository {
  async enqueue(db: DbClient, input: EnqueueOutboxInput): Promise<OutboxEvent> {
    return db.outboxEvent.create({
      data: {
        matchId: input.matchId,
        eventId: input.eventId,
        eventType: input.eventType,
        payload: input.payload,
        destination: input.destination,
        nextAttemptAt: input.nextAttemptAt ?? new Date(),
      },
    });
  }

  /**
   * Claim a bounded batch of due, unpublished outbox rows using
   * FOR UPDATE SKIP LOCKED and an expiring lease token.
   */
  async claimBatch(
    tx: Prisma.TransactionClient,
    input: ClaimOutboxBatchInput,
  ): Promise<OutboxEvent[]> {
    if (!Number.isInteger(input.batchSize) || input.batchSize <= 0) {
      throw new RangeError(
        `Outbox claim batchSize must be a positive integer, got ${input.batchSize}`,
      );
    }
    if (
      !Number.isInteger(input.leaseDurationMs) ||
      input.leaseDurationMs <= 0
    ) {
      throw new RangeError(
        `Outbox leaseDurationMs must be a positive integer, got ${input.leaseDurationMs}`,
      );
    }

    const now = input.now ?? new Date();
    const leaseExpiresAt = new Date(now.getTime() + input.leaseDurationMs);
    if (input.destinations?.length === 0) return [];
    const destinationFilter = input.destinations
      ? Prisma.sql`AND destination IN (${Prisma.join(input.destinations)})`
      : Prisma.empty;

    const rows = await tx.$queryRaw<RawOutboxEventRow[]>`
      WITH due AS (
        SELECT id
        FROM outbox_events
        WHERE published_at IS NULL
          ${destinationFilter}
          AND next_attempt_at <= ${now}
          AND (claim_expires_at IS NULL OR claim_expires_at <= ${now})
        ORDER BY next_attempt_at ASC, id ASC
        LIMIT ${input.batchSize}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE outbox_events AS e
      SET
        claim_token = ${input.claimToken},
        claim_expires_at = ${leaseExpiresAt},
        attempt_count = e.attempt_count + 1
      FROM due
      WHERE e.id = due.id
      RETURNING
        e.id,
        e.match_id,
        e.event_id,
        e.event_type,
        e.payload,
        e.destination,
        e.attempt_count,
        e.next_attempt_at,
        e.claim_token,
        e.claim_expires_at,
        e.published_at,
        e.last_error,
        e.created_at
    `;

    return rows.map(mapRawOutboxRow);
  }

  /**
   * Mark an outbox row as published only if the lease token still matches,
   * preventing stale workers from overwriting a newer claim.
   */
  async acknowledge(
    db: DbClient,
    id: string,
    claimToken: string,
    publishedAt: Date = new Date(),
  ): Promise<boolean> {
    const result = await db.outboxEvent.updateMany({
      where: {
        id,
        claimToken,
        publishedAt: null,
      },
      data: {
        publishedAt,
        claimToken: null,
        claimExpiresAt: null,
      },
    });

    return result.count === 1;
  }

  /**
   * Release a claimed row for retry with backoff only if the lease token matches.
   */
  async releaseForRetry(
    db: DbClient,
    input: ReleaseOutboxInput,
  ): Promise<boolean> {
    const result = await db.outboxEvent.updateMany({
      where: {
        id: input.id,
        claimToken: input.claimToken,
        publishedAt: null,
      },
      data: {
        claimToken: null,
        claimExpiresAt: null,
        nextAttemptAt: input.nextAttemptAt,
        lastError: input.lastError,
      },
    });

    return result.count === 1;
  }
}

export const outboxRepository: OutboxRepository = new PrismaOutboxRepository();
