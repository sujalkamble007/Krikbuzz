import { Prisma, PrismaClient } from "@prisma/client";

const MAX_SAFE_SEQ = BigInt(Number.MAX_SAFE_INTEGER);
const UNSIGNED_INT_PATTERN = /^\d+$/;

export interface TransactionOptions {
  maxWait?: number;
  timeout?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
}

/**
 * Create a PrismaClient configured with an explicit database URL when supplied,
 * otherwise falling back to DATABASE_URL from the environment. Never logs secrets.
 */
export function createPrismaClient(databaseUrl?: string): PrismaClient {
  const resolvedUrl = databaseUrl ?? process.env.DATABASE_URL;

  if (resolvedUrl !== undefined && resolvedUrl.trim().length > 0) {
    return new PrismaClient({
      datasources: {
        db: { url: resolvedUrl },
      },
    });
  }

  return new PrismaClient();
}

/**
 * Execute work inside a database transaction.
 */
export async function runInTransaction<T>(
  prisma: PrismaClient,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: TransactionOptions,
): Promise<T> {
  return prisma.$transaction(fn, options);
}

/**
 * Convert a PostgreSQL BIGINT sequence to a safe JSON integer.
 * Throws RangeError if negative or outside Number.MAX_SAFE_INTEGER.
 */
export function safeSeqToNumber(seq: bigint): number {
  if (seq < 0n || seq > MAX_SAFE_SEQ) {
    throw new RangeError(
      `Sequence value ${seq.toString()} is outside the safe integer range [0, ${Number.MAX_SAFE_INTEGER}]`,
    );
  }
  return Number(seq);
}

/**
 * Strictly parse a non-negative integer sequence cursor from string or number.
 * Rejects negative values, decimals, scientific notation, whitespace padding,
 * non-finite numbers, and unsafe JS integers.
 */
export function parseSeqCursor(raw: string | number): bigint {
  if (typeof raw === "number") {
    if (!Number.isInteger(raw) || !Number.isSafeInteger(raw) || raw < 0) {
      throw new RangeError(
        `Invalid sequence cursor number: ${String(raw)}. Expected a safe non-negative integer.`,
      );
    }
    return BigInt(raw);
  }

  if (typeof raw !== "string" || !UNSIGNED_INT_PATTERN.test(raw)) {
    throw new RangeError(
      `Invalid sequence cursor string: "${raw}". Expected a non-negative base-10 integer.`,
    );
  }

  const value = BigInt(raw);
  if (value > MAX_SAFE_SEQ) {
    throw new RangeError(
      `Invalid sequence cursor string: "${raw}". Expected a safe non-negative integer <= ${MAX_SAFE_SEQ.toString()}.`,
    );
  }
  return value;
}
