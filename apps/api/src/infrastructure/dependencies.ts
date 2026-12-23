import { Inject, Injectable, OnModuleDestroy } from "@nestjs/common";
import { Pool } from "pg";
import { APP_ENV, type AppEnvironment } from "../config/environment";
import { RedisCommandBudget, RedisFailoverPool } from "./redis-failover";

@Injectable()
export class Dependencies implements OnModuleDestroy {
  private readonly postgres: Pool;
  private readonly redisPool: RedisFailoverPool;
  constructor(@Inject(APP_ENV) private readonly env: AppEnvironment) {
    this.postgres = new Pool({
      connectionString: env.databaseUrl,
      max: 5,
      connectionTimeoutMillis: 2000,
      query_timeout: 2000,
    });
    // An idle connection failure is handled by the pool and the next readiness check.
    this.postgres.on("error", () => {});
    const urls =
      env.redisUrls && env.redisUrls.length > 0
        ? env.redisUrls
        : [env.redisUrl];
    this.redisPool = new RedisFailoverPool(
      urls,
      new RedisCommandBudget(env.redisDailyCommandLimit),
      { retryStrategy: () => null },
    );
  }

  async check(): Promise<void> {
    await Promise.all([
      this.postgres.query("SELECT 1"),
      this.redisPool.execute(async (redis) => {
        if ((await redis.ping()) !== "PONG") {
          throw new Error("Redis ping failed");
        }
      }),
    ]);
  }

  async onModuleDestroy() {
    this.redisPool.disconnect();
    await this.postgres.end();
  }
}
