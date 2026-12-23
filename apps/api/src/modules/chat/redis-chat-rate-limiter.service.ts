import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  type OnModuleDestroy,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import {
  RedisCommandBudget,
  RedisFailoverPool,
} from "../../infrastructure/redis-failover";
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
  private readonly pool: RedisFailoverPool;
  private readonly windowMs = CHAT_RATE_LIMIT_WINDOW_MS;
  private readonly limit = CHAT_RATE_LIMIT_MAX_MESSAGES;

  constructor(@Inject(APP_ENV) env: AppEnvironment) {
    // Independent Redis providers do not share the sliding-window counters.
    // Keep all chat writers on the same authoritative store.
    this.pool = new RedisFailoverPool(
      [env.redisUrl],
      new RedisCommandBudget(env.redisDailyCommandLimit),
    );
  }

  async consume(userId: string): Promise<ChatRateLimitResult> {
    const key = `chat:rl:${userId}`;
    const now = Date.now();
    const member = `${now}-${randomUUID()}`;

    try {
      const raw = await this.pool.execute(
        (client) =>
          client.eval(
            SLIDING_WINDOW_LUA,
            1,
            key,
            String(now),
            String(this.windowMs),
            String(this.limit),
            member,
          ),
        2,
      );

      if (!Array.isArray(raw) || raw.length < 2) {
        throw new Error("Unexpected rate limiter response");
      }

      const allowed = Number(raw[0]) === 1;
      const retryAfterMs = Math.max(0, Number(raw[1]) || 0);
      return { allowed, retryAfterMs };
    } catch {
      this.logger.warn(
        "Redis chat rate limiter unavailable or budget reached; rejecting chat submission",
      );
      throw new ServiceUnavailableException("Chat temporarily unavailable.");
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.pool.disconnect();
  }
}
