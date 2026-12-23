import { ServiceUnavailableException } from "@nestjs/common";
import { GroqModerationProvider } from "../src/modules/chat/moderation.provider";
import { RedisChatRateLimiter } from "../src/modules/chat/redis-chat-rate-limiter.service";
import { RedisFailoverPool } from "../src/infrastructure/redis-failover";
import { parseEnvironment } from "../src/config/environment";

describe("chat moderation provider failure", () => {
  it("fails closed when the provider returns an error", async () => {
    const fetchFn = jest.fn(
      async () => new Response("unavailable", { status: 503 }),
    );
    const provider = new GroqModerationProvider(
      "test-key",
      "test-model",
      1000,
      fetchFn as unknown as typeof fetch,
    );

    await expect(
      provider.moderate("ordinary cricket message"),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("fails closed when the provider returns malformed JSON", async () => {
    const fetchFn = jest.fn(
      async () =>
        new Response(
          JSON.stringify({ choices: [{ message: { content: "{}" } }] }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          },
        ),
    );
    const provider = new GroqModerationProvider(
      "test-key",
      "test-model",
      1000,
      fetchFn as unknown as typeof fetch,
    );

    await expect(
      provider.moderate("ordinary cricket message"),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("rejects chat when the shared Redis counter is unavailable", async () => {
    const execute = jest
      .spyOn(RedisFailoverPool.prototype, "execute")
      .mockRejectedValue(new Error("Redis unavailable"));
    const env = parseEnvironment({
      DATABASE_URL: "postgresql://test:test@localhost:5432/test",
      REDIS_URL: "redis://localhost:6379",
      CORS_ORIGINS: "http://localhost:3000",
      JWT_SECRET: "test_only_jwt_secret_for_jest_suites_1234567890",
    });
    const limiter = new RedisChatRateLimiter(env);
    try {
      await expect(limiter.consume("fan-1")).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    } finally {
      await limiter.onModuleDestroy();
      execute.mockRestore();
    }
  });

  it("does not switch chat counters to an independent fallback Redis", async () => {
    const constructor = jest.spyOn(RedisFailoverPool.prototype, "execute");
    constructor.mockImplementation(async function (this: RedisFailoverPool) {
      const urls = Reflect.get(this, "urls") as string[];
      expect(urls).toEqual(["redis://localhost:6379"]);
      return [1, 0] as never;
    });
    const env = parseEnvironment({
      DATABASE_URL: "postgresql://test:test@localhost:5432/test",
      REDIS_URL: "redis://localhost:6379",
      REDIS_FALLBACK_URL: "redis://localhost:6380",
      CORS_ORIGINS: "http://localhost:3000",
      JWT_SECRET: "test_only_jwt_secret_for_jest_suites_1234567890",
    });
    const limiter = new RedisChatRateLimiter(env);
    try {
      await expect(limiter.consume("fan-1")).resolves.toEqual({
        allowed: true,
        retryAfterMs: 0,
      });
    } finally {
      await limiter.onModuleDestroy();
      constructor.mockRestore();
    }
  });
});
