import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
} from "@nestjs/common";
import Redis from "ioredis";
import { randomUUID } from "node:crypto";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import type { ChatRateLimitResult, ChatRateLimiter } from "./chat.types";

export const CHAT_RATE_LIMIT_WINDOW_MS = 10_000;
export const CHAT_RATE_LIMIT_MAX_MESSAGES = 5;

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window_ms)
local count = redis.call('ZCARD', key)
if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry_after_ms = window_ms
  if oldest[2] then
    local oldest_ts = tonumber(oldest[2])
    retry_after_ms = math.max(1, (oldest_ts + window_ms) - now)
  end
  return {0, retry_after_ms}
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window_ms)
return {1, 0}
`;

@Injectable()
export class RedisChatRateLimiter implements ChatRateLimiter, OnModuleDestroy {
  private readonly logger = new Logger(RedisChatRateLimiter.name);
  private readonly client: Redis;
  private readonly windowMs = CHAT_RATE_LIMIT_WINDOW_MS;
  private readonly limit = CHAT_RATE_LIMIT_MAX_MESSAGES;
  private readonly fallbackWindows = new Map<string, number[]>();

  constructor(@Inject(APP_ENV) env: AppEnvironment) {
    this.client = new Redis(env.redisUrl, {
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
    });
    // Prevent unhandled 'error' events from crashing the process when Redis is temporarily down.
    this.client.on("error", () => {});
  }

  private consumeFallback(userId: string, now: number): ChatRateLimitResult {
    const cutoff = now - this.windowMs;
    if (this.fallbackWindows.size > 10_000) {
      for (const [key, timestamps] of this.fallbackWindows.entries()) {
        const recent = timestamps.filter((ts) => ts > cutoff);
        if (recent.length === 0) {
          this.fallbackWindows.delete(key);
        } else {
          this.fallbackWindows.set(key, recent);
        }
      }
    }

    const recent = (this.fallbackWindows.get(userId) ?? []).filter(
      (ts) => ts > cutoff,
    );
    if (recent.length >= this.limit) {
      const oldestTs = recent[0] ?? now;
      const retryAfterMs = Math.max(1, oldestTs + this.windowMs - now);
      this.fallbackWindows.set(userId, recent);
      return { allowed: false, retryAfterMs };
    }

    recent.push(now);
    this.fallbackWindows.set(userId, recent);
    return { allowed: true, retryAfterMs: 0 };
  }

  async consume(userId: string): Promise<ChatRateLimitResult> {
    const key = `chat:rl:${userId}`;
    const now = Date.now();
    const member = `${now}-${randomUUID()}`;

    try {
      if (this.client.status === "wait") {
        await this.client.connect();
      }
      const raw = await this.client.eval(
        SLIDING_WINDOW_LUA,
        1,
        key,
        String(now),
        String(this.windowMs),
        String(this.limit),
        member,
      );

      if (!Array.isArray(raw) || raw.length < 2) {
        throw new Error("Unexpected rate limiter response");
      }

      const allowed = Number(raw[0]) === 1;
      const retryAfterMs = Math.max(0, Number(raw[1]) || 0);
      return { allowed, retryAfterMs };
    } catch {
      this.logger.warn(
        "Redis chat rate limiter unavailable; falling back to in-memory sliding window",
      );
      return this.consumeFallback(userId, now);
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      if (this.client.status === "end" || this.client.status === "wait") {
        this.client.disconnect();
        return;
      }
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }
}
