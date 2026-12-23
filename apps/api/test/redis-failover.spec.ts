import type Redis from "ioredis";
import {
  isRedisQuotaError,
  RedisCommandBudget,
  RedisFailoverPool,
} from "../src/infrastructure/redis-failover";
import { parseEnvironment } from "../src/config/environment";

function createFakeRedis(url: string) {
  return {
    url,
    status: "ready",
    on: jest.fn(),
    connect: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn(),
  } as unknown as Redis;
}

describe("Redis failover and command budget", () => {
  it("detects Upstash/Redis quota exhaustion errors", () => {
    expect(
      isRedisQuotaError(new Error("ERR max requests limit exceeded.")),
    ).toBe(true);
    expect(isRedisQuotaError(new Error("OOM command not allowed"))).toBe(true);
    expect(isRedisQuotaError(new Error("connect ECONNREFUSED"))).toBe(false);
  });

  it("enforces daily command budget", () => {
    const budget = new RedisCommandBudget(3);
    expect(budget.canConsume(2)).toBe(true);
    budget.record(2);
    expect(budget.canConsume(1)).toBe(true);
    expect(budget.canConsume(2)).toBe(false);
    budget.record(1);
    expect(budget.canConsume(1)).toBe(false);
    expect(budget.getSnapshot().used).toBe(3);
  });

  it("fails over from primary to backup when primary hits quota limit", async () => {
    const pool = new RedisFailoverPool(
      ["rediss://primary.invalid:6379", "rediss://backup.invalid:6379"],
      new RedisCommandBudget(5),
      {},
      (url) => createFakeRedis(url),
    );
    const seenUrls: string[] = [];

    const result = await pool.execute(async (client) => {
      const url = (client as unknown as { url: string }).url;
      seenUrls.push(url);
      if (url.includes("primary")) {
        throw new Error("ERR max requests limit exceeded.");
      }
      return "PONG";
    });

    expect(result).toBe("PONG");
    expect(seenUrls).toEqual([
      "rediss://primary.invalid:6379",
      "rediss://backup.invalid:6379",
    ]);

    // Subsequent call skips primary during quota cooldown and goes straight to backup.
    seenUrls.length = 0;
    const second = await pool.execute(async (client) => {
      seenUrls.push((client as unknown as { url: string }).url);
      return "PONG";
    });
    expect(second).toBe("PONG");
    expect(seenUrls).toEqual(["rediss://backup.invalid:6379"]);
    pool.disconnect();
  });

  it("rejects execution immediately once daily budget is exhausted", async () => {
    const budget = new RedisCommandBudget(1);
    budget.record(1);
    const pool = new RedisFailoverPool(
      ["rediss://primary.invalid:6379"],
      budget,
      {},
      (url) => createFakeRedis(url),
    );

    await expect(pool.execute(async () => "PONG")).rejects.toThrow(
      "Redis daily command budget reached",
    );
    pool.disconnect();
  });

  it("parses optional REDIS_FALLBACK_URL and REDIS_DAILY_COMMAND_LIMIT", () => {
    const env = parseEnvironment({
      DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/db",
      REDIS_URL: "rediss://default:primary@example.upstash.io:6379",
      REDIS_FALLBACK_URL: "rediss://default:backup@backup.upstash.io:6379",
      REDIS_DAILY_COMMAND_LIMIT: "12000",
      CORS_ORIGINS: "http://localhost:3000",
      JWT_SECRET: "a".repeat(32),
    });

    expect(env.redisUrls).toEqual([
      "rediss://default:primary@example.upstash.io:6379",
      "rediss://default:backup@backup.upstash.io:6379",
    ]);
    expect(env.redisDailyCommandLimit).toBe(12000);
  });
});
