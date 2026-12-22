import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
} from "@nestjs/common";
import Redis from "ioredis";
import { APP_ENV, type AppEnvironment } from "../../config/environment";
import { MatchesService } from "../matches";
import type { MatchSummaryDto } from "../matches/matches.types";
import {
  CricApiProvider,
  type FeedProvider,
  SportmonksProvider,
  extractCountries,
} from "./feed.providers";
import {
  FeedProviderError,
  type FeedMatchDto,
  type FeedMatchStatus,
  type FeedProviderId,
  type FeedResponseDto,
} from "./feed.types";

const LIVE_CACHE_TTL_MS = 15 * 60 * 1000;
const NON_LIVE_CACHE_TTL_MS = 60 * 60 * 1000;
const STALE_REDIS_TTL_SECONDS = 24 * 60 * 60;
const CACHE_KEY_PREFIX = "krikbuzz:feed:matches:";

interface CachedFeedEntry {
  matches: FeedMatchDto[];
  countries: string[];
  source: FeedProviderId;
  fetchedAt: string;
  expiresAt: number;
}

function getCacheTtlMs(status: FeedMatchStatus): number {
  return status === "live" ? LIVE_CACHE_TTL_MS : NON_LIVE_CACHE_TTL_MS;
}

function filterMatchesByCountry(
  matches: readonly FeedMatchDto[],
  country?: string,
): FeedMatchDto[] {
  const query = country?.trim().toLowerCase();
  if (!query) return [...matches];
  return matches.filter(
    (match) =>
      match.name.toLowerCase().includes(query) ||
      match.teams.some(
        (team) =>
          team.name.toLowerCase().includes(query) ||
          (team.shortName?.toLowerCase().includes(query) ?? false),
      ),
  );
}

function isCachedFeedEntry(value: unknown): value is CachedFeedEntry {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<CachedFeedEntry>;
  return (
    Array.isArray(candidate.matches) &&
    Array.isArray(candidate.countries) &&
    (candidate.source === "cricapi" || candidate.source === "sportmonks") &&
    typeof candidate.fetchedAt === "string" &&
    typeof candidate.expiresAt === "number"
  );
}

@Injectable()
export class FeedService implements OnModuleDestroy {
  private readonly logger = new Logger(FeedService.name);
  private readonly providers: FeedProvider[];
  private readonly cooldownUntil = new Map<FeedProviderId, number>();
  private readonly memoryCache = new Map<FeedMatchStatus, CachedFeedEntry>();
  private readonly inFlight = new Map<
    FeedMatchStatus,
    Promise<CachedFeedEntry | null>
  >();
  private nextProviderIndex = 0;
  private redisClient: Redis | null = null;
  private redisFailed = false;
  private destroyed = false;

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnvironment,
    private readonly matches: MatchesService,
  ) {
    this.providers = [];
    if (env.cricApiKey) {
      this.providers.push(new CricApiProvider(env.cricApiKey));
    }
    if (env.sportmonksApiToken) {
      this.providers.push(new SportmonksProvider(env.sportmonksApiToken));
    }
  }

  async getMatches(
    status: FeedMatchStatus,
    country?: string,
  ): Promise<FeedResponseDto> {
    const featured = await this.getFeaturedDemoMatch();

    if (this.providers.length === 0) {
      return {
        featured,
        matches: [],
        countries: [],
        meta: {
          source: "unconfigured",
          stale: false,
          fetchedAt: null,
        },
      };
    }

    const cached = await this.readCache(status);
    const now = Date.now();
    if (cached && cached.expiresAt > now) {
      return {
        featured,
        matches: filterMatchesByCountry(cached.matches, country),
        countries: cached.countries,
        meta: {
          source: cached.source,
          stale: false,
          fetchedAt: cached.fetchedAt,
        },
      };
    }

    const fetched = await this.fetchSingleFlight(status);
    if (fetched) {
      return {
        featured,
        matches: filterMatchesByCountry(fetched.matches, country),
        countries: fetched.countries,
        meta: {
          source: fetched.source,
          stale: false,
          fetchedAt: fetched.fetchedAt,
        },
      };
    }

    if (cached) {
      return {
        featured,
        matches: filterMatchesByCountry(cached.matches, country),
        countries: cached.countries,
        meta: {
          source: "cache",
          stale: true,
          fetchedAt: cached.fetchedAt,
        },
      };
    }

    return {
      featured,
      matches: [],
      countries: [],
      meta: {
        source: "cache",
        stale: true,
        fetchedAt: null,
      },
    };
  }

  private async getFeaturedDemoMatch(): Promise<MatchSummaryDto | null> {
    const list = await this.matches.listMatches();
    return list.matches.find((match) => match.id === "demo") ?? null;
  }

  private fetchSingleFlight(
    status: FeedMatchStatus,
  ): Promise<CachedFeedEntry | null> {
    const existing = this.inFlight.get(status);
    if (existing) return existing;

    const promise = this.fetchFromProviders(status).finally(() => {
      this.inFlight.delete(status);
    });
    this.inFlight.set(status, promise);
    return promise;
  }

  private async fetchFromProviders(
    status: FeedMatchStatus,
  ): Promise<CachedFeedEntry | null> {
    const count = this.providers.length;
    if (count === 0) return null;

    const startIndex = this.nextProviderIndex % count;
    this.nextProviderIndex = (startIndex + 1) % count;

    for (let offset = 0; offset < count; offset += 1) {
      const provider = this.providers[(startIndex + offset) % count]!;
      const now = Date.now();
      const blockedUntil = this.cooldownUntil.get(provider.id) ?? 0;
      if (blockedUntil > now) {
        continue;
      }

      try {
        const matches = await provider.fetchMatches(status);
        const entry: CachedFeedEntry = {
          matches,
          countries: extractCountries(matches),
          source: provider.id,
          fetchedAt: new Date().toISOString(),
          expiresAt: Date.now() + getCacheTtlMs(status),
        };
        await this.writeCache(status, entry);
        return entry;
      } catch (error) {
        if (error instanceof FeedProviderError) {
          if (error.cooldown && error.cooldownMs > 0) {
            this.cooldownUntil.set(provider.id, Date.now() + error.cooldownMs);
          }
          this.logger.warn(
            `${error.message}${error.cooldown ? ` (cooldown ${Math.round(error.cooldownMs / 1000)}s)` : ""}`,
          );
        } else {
          this.logger.warn(`Provider ${provider.id} failed unexpectedly`);
        }
      }
    }

    return null;
  }

  private getRedisClient(): Redis | null {
    if (this.destroyed || this.redisFailed || !this.env.redisUrl) {
      return null;
    }
    if (!this.redisClient) {
      const client = new Redis(this.env.redisUrl, {
        lazyConnect: true,
        connectTimeout: 2000,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
      });
      client.on("error", () => {
        this.redisFailed = true;
      });
      this.redisClient = client;
    }
    return this.redisClient;
  }

  private async readCache(
    status: FeedMatchStatus,
  ): Promise<CachedFeedEntry | null> {
    const memory = this.memoryCache.get(status);
    if (memory && memory.expiresAt > Date.now()) {
      return memory;
    }

    const client = this.getRedisClient();
    if (client) {
      try {
        if (client.status === "wait") {
          await client.connect();
        }
        const raw = await client.get(`${CACHE_KEY_PREFIX}${status}`);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (isCachedFeedEntry(parsed)) {
            this.memoryCache.set(status, parsed);
            return parsed;
          }
        }
      } catch {
        this.redisFailed = true;
      }
    }

    return memory ?? null;
  }

  private async writeCache(
    status: FeedMatchStatus,
    entry: CachedFeedEntry,
  ): Promise<void> {
    this.memoryCache.set(status, entry);
    const client = this.getRedisClient();
    if (!client) return;
    try {
      if (client.status === "wait") {
        await client.connect();
      }
      await client.set(
        `${CACHE_KEY_PREFIX}${status}`,
        JSON.stringify(entry),
        "EX",
        STALE_REDIS_TTL_SECONDS,
      );
    } catch {
      this.redisFailed = true;
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.destroyed = true;
    if (!this.redisClient) return;
    const client = this.redisClient;
    this.redisClient = null;
    try {
      client.disconnect();
    } catch {
      // Ignore disconnect errors during shutdown.
    }
  }
}
