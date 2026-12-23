import { Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type {
  OutboxEvent,
  OutboxRepository,
  PrismaClient,
} from "@krikbuzz/database";

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_ERROR_LENGTH = 200;
const MISSING_HANDLER_ERROR = "No handler registered for destination";
const HISTORICAL_SKIP_ERROR =
  "Skipped historical outbox event before activation checkpoint";

const SECRET_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\b(?:postgres(?:ql)?|rediss?|mongodb(?:\+srv)?):\/\/[^\s]+/gi,
  /\b(?:password|passwd|secret|token|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi,
  /\bsk-[A-Za-z0-9_-]{8,}\b/g,
];

export type OutboxEventHandler = (event: OutboxEvent) => Promise<void>;

export interface OutboxRelayLogger {
  log?(message: string): void;
  warn?(message: string): void;
  error?(message: string): void;
}

export interface OutboxRelayOptions {
  prisma: PrismaClient;
  outboxRepository: OutboxRepository;
  batchSize?: number;
  leaseDurationMs?: number;
  maxAttempts?: number;
  baseRetryDelayMs?: number;
  maxRetryDelayMs?: number;
  pollIntervalMs?: number;
  destinations?: readonly string[];
  concurrentHandlers?: boolean;
  activatedAt?: Date;
  shouldProcess?: (event: OutboxEvent) => boolean;
  logger?: OutboxRelayLogger;
}

export interface OutboxRelayStats {
  claimed: number;
  published: number;
  retried: number;
  deadLettered: number;
  skippedHistorical: number;
}

function sanitizeErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "Outbox handler failed";

  // Collapse whitespace so stack lines or multi-line messages cannot leak extra context.
  let sanitized = raw.replace(/\s+/g, " ").trim();
  for (const pattern of SECRET_PATTERNS) {
    sanitized = sanitized.replace(pattern, "[REDACTED]");
  }

  if (sanitized.length === 0) {
    return "Outbox handler failed";
  }

  if (sanitized.length <= MAX_ERROR_LENGTH) {
    return sanitized;
  }

  return `${sanitized.slice(0, MAX_ERROR_LENGTH - 3)}...`;
}

export class OutboxRelayService {
  private readonly prisma: PrismaClient;
  private readonly outboxRepository: OutboxRepository;
  private readonly batchSize: number;
  private readonly leaseDurationMs: number;
  private readonly maxAttempts: number;
  private readonly baseRetryDelayMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly pollIntervalMs: number;
  private readonly destinations?: readonly string[];
  private readonly concurrentHandlers: boolean;
  private readonly activatedAt: Date;
  private readonly shouldProcess: (event: OutboxEvent) => boolean;
  private readonly logger: OutboxRelayLogger;

  private readonly handlers = new Map<string, OutboxEventHandler>();
  private readonly stats: OutboxRelayStats = {
    claimed: 0,
    published: 0,
    retried: 0,
    deadLettered: 0,
    skippedHistorical: 0,
  };

  private timer: NodeJS.Timeout | null = null;
  private draining = false;
  private pendingWake = false;
  private wakeRunning: Promise<void> | null = null;

  constructor(options: OutboxRelayOptions) {
    this.prisma = options.prisma;
    this.outboxRepository = options.outboxRepository;
    this.batchSize = options.batchSize ?? 20;
    this.leaseDurationMs = options.leaseDurationMs ?? 15_000;
    this.maxAttempts = options.maxAttempts ?? 5;
    this.baseRetryDelayMs = options.baseRetryDelayMs ?? 1_000;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 30_000;
    this.pollIntervalMs = options.pollIntervalMs ?? 5_000;
    this.destinations = options.destinations;
    this.concurrentHandlers = options.concurrentHandlers ?? false;
    this.activatedAt = options.activatedAt ?? new Date();
    this.shouldProcess =
      options.shouldProcess ??
      ((event: OutboxEvent) => event.createdAt >= this.activatedAt);
    this.logger = options.logger ?? new Logger(OutboxRelayService.name);
  }

  registerHandler(destination: string, handler: OutboxEventHandler): void {
    this.handlers.set(destination, handler);
  }

  getStats(): OutboxRelayStats {
    return { ...this.stats };
  }

  start(): void {
    if (this.timer !== null) {
      return;
    }

    this.timer = setInterval(() => {
      this.wake();
    }, this.pollIntervalMs);

    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer === null) {
      return;
    }

    clearInterval(this.timer);
    this.timer = null;
    this.pendingWake = false;
  }

  // Coalesce ticks that arrive during a slow handler and immediately look for
  // more work when a batch was full. The poll timer also repairs missed wakes.
  wake(): void {
    if (this.timer === null) return;
    this.pendingWake = true;
    if (this.wakeRunning) return;
    this.wakeRunning = this.drainPending().finally(() => {
      this.wakeRunning = null;
    });
  }

  async stopAndWait(): Promise<void> {
    this.stop();
    await this.wakeRunning;
  }

  private async drainPending(): Promise<void> {
    try {
      // Bound the number of consecutive batches per wake so other tasks can progress.
      for (
        let batch = 0;
        batch < 10 && this.pendingWake && this.timer !== null;
        batch += 1
      ) {
        this.pendingWake = false;
        const result = await this.drainOnce();
        if (result.claimed === this.batchSize) this.pendingWake = true;
      }
    } catch (error: unknown) {
      this.logger.error?.(
        `Outbox relay poll failed: ${sanitizeErrorMessage(error)}`,
      );
    }
  }

  async drainOnce(now: Date = new Date()): Promise<OutboxRelayStats> {
    const cycle: OutboxRelayStats = {
      claimed: 0,
      published: 0,
      retried: 0,
      deadLettered: 0,
      skippedHistorical: 0,
    };

    if (this.draining) {
      return cycle;
    }

    this.draining = true;
    try {
      const claimToken = randomUUID();
      const rows = await this.prisma.$transaction((tx) =>
        this.outboxRepository.claimBatch(tx, {
          batchSize: this.batchSize,
          claimToken,
          leaseDurationMs: this.leaseDurationMs,
          destinations: this.destinations,
          now,
        }),
      );

      cycle.claimed = rows.length;
      this.stats.claimed += rows.length;

      if (this.concurrentHandlers) {
        const results = await Promise.allSettled(
          rows.map((row) => this.processRow(row, claimToken, now, cycle)),
        );
        const failure = results.find((result) => result.status === "rejected");
        if (failure?.status === "rejected") throw failure.reason;
      } else {
        for (const row of rows) {
          await this.processRow(row, claimToken, now, cycle);
        }
      }

      return cycle;
    } finally {
      this.draining = false;
    }
  }

  private async processRow(
    row: OutboxEvent,
    claimToken: string,
    now: Date,
    cycle: OutboxRelayStats,
  ): Promise<void> {
    // OutboxRepository.claimBatch selects all due rows with published_at IS NULL.
    // Pre-activation rows are deferred far into the future instead of being
    // acknowledged so historical DB rows stay unmodified (published_at remains
    // NULL) while avoiding mass replay and hot-loop re-claiming on rollout.
    if (!this.shouldProcess(row)) {
      const deferredAt = new Date(now.getTime() + ONE_YEAR_MS);
      await this.outboxRepository.releaseForRetry(this.prisma, {
        id: row.id,
        claimToken,
        nextAttemptAt: deferredAt,
        lastError: HISTORICAL_SKIP_ERROR,
      });
      cycle.skippedHistorical += 1;
      this.stats.skippedHistorical += 1;
      return;
    }

    const handler = this.handlers.get(row.destination);
    if (!handler) {
      await this.releaseFailure(
        row,
        claimToken,
        now,
        MISSING_HANDLER_ERROR,
        cycle,
      );
      return;
    }

    try {
      await handler(row);
      await this.outboxRepository.acknowledge(
        this.prisma,
        row.id,
        claimToken,
        now,
      );
      cycle.published += 1;
      this.stats.published += 1;
    } catch (error: unknown) {
      const safeError = sanitizeErrorMessage(error);
      await this.releaseFailure(row, claimToken, now, safeError, cycle);
    }
  }

  private async releaseFailure(
    row: OutboxEvent,
    claimToken: string,
    now: Date,
    lastError: string,
    cycle: OutboxRelayStats,
  ): Promise<void> {
    if (row.attemptCount >= this.maxAttempts) {
      const terminalAt = new Date(now.getTime() + ONE_YEAR_MS);
      await this.outboxRepository.releaseForRetry(this.prisma, {
        id: row.id,
        claimToken,
        nextAttemptAt: terminalAt,
        lastError,
      });
      cycle.deadLettered += 1;
      this.stats.deadLettered += 1;
      this.logger.warn?.(
        `Outbox event ${row.id} (${row.destination}) reached maxAttempts=${this.maxAttempts}: ${lastError}`,
      );
      return;
    }

    const delayMs = this.computeBackoffMs(row.attemptCount);
    const nextAttemptAt = new Date(now.getTime() + delayMs);
    await this.outboxRepository.releaseForRetry(this.prisma, {
      id: row.id,
      claimToken,
      nextAttemptAt,
      lastError,
    });
    cycle.retried += 1;
    this.stats.retried += 1;
  }

  private computeBackoffMs(attemptCount: number): number {
    const exponent = Math.max(0, attemptCount - 1);
    const delay = this.baseRetryDelayMs * Math.pow(2, exponent);
    return Math.min(this.maxRetryDelayMs, delay);
  }
}
