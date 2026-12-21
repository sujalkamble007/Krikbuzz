import { Inject, Injectable, OnModuleDestroy } from "@nestjs/common";
import Redis from "ioredis";
import { Pool } from "pg";
import { APP_ENV, type AppEnvironment } from "../config/environment";

@Injectable()
export class Dependencies implements OnModuleDestroy {
  private readonly postgres: Pool;
  constructor(@Inject(APP_ENV) private readonly env: AppEnvironment) {
    this.postgres = new Pool({
      connectionString: env.databaseUrl,
      max: 5,
      connectionTimeoutMillis: 2000,
      query_timeout: 2000,
    });
    // An idle connection failure is handled by the pool and the next readiness check.
    this.postgres.on("error", () => {});
  }

  async check(): Promise<void> {
    const redis = new Redis(this.env.redisUrl, {
      lazyConnect: true,
      connectTimeout: 2000,
      commandTimeout: 2000,
      retryStrategy: () => null,
      maxRetriesPerRequest: 1,
    });
    redis.on("error", () => {});
    try {
      await Promise.all([this.postgres.query("SELECT 1"), redis.connect()]);
      if ((await redis.ping()) !== "PONG") throw new Error("Redis ping failed");
    } finally {
      redis.disconnect();
    }
  }

  async onModuleDestroy() {
    await this.postgres.end();
  }
}
