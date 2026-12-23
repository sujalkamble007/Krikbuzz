import Redis, { type RedisOptions } from "ioredis";

export const DEFAULT_REDIS_DAILY_COMMAND_LIMIT = 15_000;
export const REDIS_QUOTA_COOLDOWN_MS = 10 * 60 * 1000;
export const REDIS_TRANSIENT_COOLDOWN_MS = 30 * 1000;

const QUOTA_ERROR_PATTERN =
  /max\s+requests\s+limit|request\s+limit\s+exceeded|monthly\s+limit|quota|too\s+many\s+requests|\bOOM\b/i;

export function isRedisQuotaError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  return QUOTA_ERROR_PATTERN.test(message);
}

function currentUtcDay(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Lightweight per-process daily Redis command guard so free-tier Redis
 * (e.g., Upstash 500k/month) cannot be silently exhausted.
 */
export class RedisCommandBudget {
  private day = currentUtcDay();
  private used = 0;

  constructor(
    private readonly dailyLimit: number = DEFAULT_REDIS_DAILY_COMMAND_LIMIT,
  ) {}

  private rolloverIfNeeded(): void {
    const today = currentUtcDay();
    if (today !== this.day) {
      this.day = today;
      this.used = 0;
    }
  }

  canConsume(cost = 1): boolean {
    this.rolloverIfNeeded();
    return this.used + cost <= this.dailyLimit;
  }

  record(cost = 1): void {
    this.rolloverIfNeeded();
    this.used += cost;
  }

  getSnapshot(): { day: string; used: number; limit: number } {
    this.rolloverIfNeeded();
    return { day: this.day, used: this.used, limit: this.dailyLimit };
  }
}

export class RedisFailoverPool {
  private readonly clients = new Map<string, Redis>();
  private readonly cooldownUntil = new Map<string, number>();

  constructor(
    private readonly urls: readonly string[],
    private readonly budget: RedisCommandBudget,
    private readonly options: RedisOptions = {},
    private readonly clientFactory?: (
      url: string,
      options: RedisOptions,
    ) => Redis,
  ) {}

  getBudget(): RedisCommandBudget {
    return this.budget;
  }

  private getOrCreateClient(url: string): Redis {
    let client = this.clients.get(url);
    if (!client) {
      const mergedOptions: RedisOptions = {
        connectTimeout: 2000,
        commandTimeout: 2000,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        lazyConnect: true,
        ...this.options,
      };
      client = this.clientFactory
        ? this.clientFactory(url, mergedOptions)
        : new Redis(url, mergedOptions);
      client.on("error", () => {});
      this.clients.set(url, client);
    }
    return client;
  }

  async execute<T>(
    operation: (client: Redis) => Promise<T>,
    commandCost = 1,
  ): Promise<T> {
    if (!this.budget.canConsume(commandCost)) {
      throw new Error("Redis daily command budget reached");
    }

    const now = Date.now();
    let lastError: unknown = new Error("No Redis endpoints available");

    for (const url of this.urls) {
      const blockedUntil = this.cooldownUntil.get(url) ?? 0;
      if (now < blockedUntil) {
        continue;
      }

      const client = this.getOrCreateClient(url);
      try {
        if (client.status === "wait") {
          await client.connect();
        }
        const result = await operation(client);
        this.budget.record(commandCost);
        this.cooldownUntil.delete(url);
        return result;
      } catch (error) {
        lastError = error;
        const cooldownMs = isRedisQuotaError(error)
          ? REDIS_QUOTA_COOLDOWN_MS
          : REDIS_TRANSIENT_COOLDOWN_MS;
        this.cooldownUntil.set(url, Date.now() + cooldownMs);
      }
    }

    throw lastError;
  }

  disconnect(): void {
    for (const client of this.clients.values()) {
      try {
        client.disconnect();
      } catch {
        // Ignore disconnect errors during shutdown.
      }
    }
    this.clients.clear();
  }
}
