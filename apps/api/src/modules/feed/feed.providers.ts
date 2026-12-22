import { z } from "zod";
import {
  FeedProviderError,
  type FeedMatchDto,
  type FeedMatchStatus,
  type FeedProviderId,
  type FeedScoreDto,
  type FeedTeamDto,
} from "./feed.types";

export const FEED_FETCH_TIMEOUT_MS = 4000;
const MIN_COOLDOWN_MS = 30 * 1000;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 60 * 1000;
const QUOTA_EXHAUSTED_COOLDOWN_MS = 15 * 60 * 1000;
const AUTH_ERROR_COOLDOWN_MS = 5 * 60 * 1000;

export interface FeedProvider {
  readonly id: FeedProviderId;
  fetchMatches(status: FeedMatchStatus): Promise<FeedMatchDto[]>;
}

function clampCooldownMs(ms: number): number {
  return Math.min(QUOTA_EXHAUSTED_COOLDOWN_MS, Math.max(MIN_COOLDOWN_MS, ms));
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const seconds = Number(headerValue.trim());
  if (Number.isFinite(seconds) && seconds > 0) {
    return clampCooldownMs(seconds * 1000);
  }
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - Date.now();
    if (delta > 0) return clampCooldownMs(delta);
  }
  return null;
}

function buildHttpError(
  provider: FeedProviderId,
  response: Response,
): FeedProviderError {
  if (response.status === 429) {
    const retryAfter = parseRetryAfterMs(response.headers.get("retry-after"));
    return new FeedProviderError(
      `Provider ${provider} rate limited (HTTP 429)`,
      {
        provider,
        cooldown: true,
        cooldownMs: retryAfter ?? DEFAULT_RATE_LIMIT_COOLDOWN_MS,
      },
    );
  }
  if (response.status === 401 || response.status === 403) {
    return new FeedProviderError(
      `Provider ${provider} auth failed (HTTP ${response.status})`,
      {
        provider,
        cooldown: true,
        cooldownMs: AUTH_ERROR_COOLDOWN_MS,
      },
    );
  }
  return new FeedProviderError(
    `Provider ${provider} request failed (HTTP ${response.status})`,
    {
      provider,
      cooldown: false,
    },
  );
}

async function fetchJsonWithTimeout(
  provider: FeedProviderId,
  url: string,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FEED_FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      throw buildHttpError(provider, response);
    }
    return await response.json();
  } catch (error) {
    if (error instanceof FeedProviderError) {
      throw error;
    }
    if (error instanceof Error && error.name === "AbortError") {
      throw new FeedProviderError(
        `Provider ${provider} timed out after ${FEED_FETCH_TIMEOUT_MS}ms`,
        { provider, cooldown: false },
      );
    }
    throw new FeedProviderError(`Provider ${provider} network error`, {
      provider,
      cooldown: false,
    });
  } finally {
    clearTimeout(timer);
  }
}

const cricApiTeamInfoSchema = z.object({
  name: z.string(),
  shortname: z.string().nullable().optional(),
});

const cricApiScoreSchema = z.object({
  r: z.number().nullable().optional(),
  w: z.number().nullable().optional(),
  o: z.union([z.number(), z.string()]).nullable().optional(),
  inning: z.string().nullable().optional(),
});

const cricApiMatchSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  matchType: z.string().nullable().optional(),
  status: z.string().optional(),
  venue: z.string().nullable().optional(),
  dateTimeGMT: z.string().nullable().optional(),
  teams: z.array(z.string()).optional(),
  teamInfo: z.array(cricApiTeamInfoSchema).optional(),
  score: z.array(cricApiScoreSchema).optional(),
  matchStarted: z.boolean().optional(),
  matchEnded: z.boolean().optional(),
});

const cricApiResponseSchema = z.object({
  status: z.string().optional(),
  reason: z.string().optional(),
  info: z
    .object({
      hitsToday: z.number().optional(),
      hitsLimit: z.number().optional(),
    })
    .optional(),
  data: z.array(cricApiMatchSchema).optional(),
});

function classifyCricApiState(
  matchStarted: boolean | undefined,
  matchEnded: boolean | undefined,
): FeedMatchStatus {
  if (matchEnded === true) return "recent";
  if (matchStarted === true && !matchEnded) return "live";
  return "upcoming";
}

function mapCricApiTeams(
  match: z.infer<typeof cricApiMatchSchema>,
): FeedTeamDto[] {
  if (match.teamInfo && match.teamInfo.length > 0) {
    return match.teamInfo
      .map((team) => ({
        name: team.name.trim(),
        shortName: team.shortname?.trim() || null,
      }))
      .filter((team) => team.name.length > 0);
  }
  return (match.teams ?? [])
    .map((name) => ({ name: name.trim(), shortName: null }))
    .filter((team) => team.name.length > 0);
}

function mapCricApiScores(
  match: z.infer<typeof cricApiMatchSchema>,
): FeedScoreDto[] {
  return (match.score ?? []).map((entry) => ({
    runs: entry.r ?? null,
    wickets: entry.w ?? null,
    overs: entry.o !== undefined && entry.o !== null ? String(entry.o) : null,
    inning: entry.inning ?? null,
  }));
}

export class CricApiProvider implements FeedProvider {
  readonly id: FeedProviderId = "cricapi";

  constructor(private readonly apiKey: string) {}

  async fetchMatches(status: FeedMatchStatus): Promise<FeedMatchDto[]> {
    const endpoint = status === "live" ? "currentMatches" : "matches";
    const url = new URL(`https://api.cricapi.com/v1/${endpoint}`);
    url.searchParams.set("apikey", this.apiKey);
    url.searchParams.set("offset", "0");

    const raw = await fetchJsonWithTimeout(this.id, url.toString());
    const parsed = cricApiResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new FeedProviderError("Provider cricapi returned invalid payload", {
        provider: this.id,
        cooldown: false,
      });
    }

    const { info, data, status: apiStatus, reason } = parsed.data;
    if (
      info &&
      typeof info.hitsToday === "number" &&
      typeof info.hitsLimit === "number" &&
      info.hitsLimit > 0 &&
      info.hitsToday >= info.hitsLimit
    ) {
      throw new FeedProviderError("Provider cricapi quota exhausted", {
        provider: this.id,
        cooldown: true,
        cooldownMs: QUOTA_EXHAUSTED_COOLDOWN_MS,
      });
    }

    if (apiStatus && apiStatus.toLowerCase() !== "success") {
      const normalizedReason = (reason ?? "").toLowerCase();
      const isQuotaOrAuth =
        normalizedReason.includes("limit") ||
        normalizedReason.includes("quota") ||
        normalizedReason.includes("blocked") ||
        normalizedReason.includes("invalid") ||
        normalizedReason.includes("apikey");
      throw new FeedProviderError(
        `Provider cricapi returned non-success status`,
        {
          provider: this.id,
          cooldown: isQuotaOrAuth,
          cooldownMs: isQuotaOrAuth
            ? QUOTA_EXHAUSTED_COOLDOWN_MS
            : DEFAULT_RATE_LIMIT_COOLDOWN_MS,
        },
      );
    }

    const matches: FeedMatchDto[] = (data ?? []).map((match) => ({
      id: `cricapi:${match.id}`,
      name: match.name,
      matchType: match.matchType ?? null,
      statusText: match.status?.trim() || "Scheduled",
      state: classifyCricApiState(match.matchStarted, match.matchEnded),
      venue: match.venue?.trim() || null,
      dateTimeGMT: match.dateTimeGMT ?? null,
      teams: mapCricApiTeams(match),
      score: mapCricApiScores(match),
      provider: this.id,
    }));

    return matches.filter((match) => match.state === status);
  }
}

const sportmonksTeamSchema = z.object({
  id: z.number().optional(),
  name: z.string().min(1),
  code: z.string().nullable().optional(),
});

const sportmonksRunSchema = z.object({
  team_id: z.number().nullable().optional(),
  inning: z.number().nullable().optional(),
  score: z.number().nullable().optional(),
  wickets: z.number().nullable().optional(),
  overs: z.union([z.number(), z.string()]).nullable().optional(),
});

const sportmonksVenueSchema = z.object({
  name: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
});

const sportmonksFixtureSchema = z.object({
  id: z.union([z.number(), z.string()]),
  type: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  starting_at: z.string().nullable().optional(),
  localteam: sportmonksTeamSchema.nullable().optional(),
  visitorteam: sportmonksTeamSchema.nullable().optional(),
  runs: z.array(sportmonksRunSchema).nullable().optional(),
  venue: sportmonksVenueSchema.nullable().optional(),
});

const sportmonksResponseSchema = z.object({
  data: z.array(sportmonksFixtureSchema).optional(),
  message: z.string().optional(),
});

function classifySportmonksState(
  rawStatus: string | null | undefined,
): FeedMatchStatus {
  const normalized = (rawStatus ?? "").trim().toLowerCase();
  if (
    normalized === "finished" ||
    normalized === "aban." ||
    normalized === "abandoned" ||
    normalized === "cancl." ||
    normalized === "cancelled"
  ) {
    return "recent";
  }
  if (
    normalized === "ns" ||
    normalized === "not started" ||
    normalized === ""
  ) {
    return "upcoming";
  }
  return "live";
}

function formatSportmonksVenue(
  venue: z.infer<typeof sportmonksVenueSchema> | null | undefined,
): string | null {
  if (!venue) return null;
  const parts = [venue.name?.trim(), venue.city?.trim()].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? parts.join(", ") : null;
}

export class SportmonksProvider implements FeedProvider {
  readonly id: FeedProviderId = "sportmonks";

  constructor(private readonly apiToken: string) {}

  async fetchMatches(status: FeedMatchStatus): Promise<FeedMatchDto[]> {
    const endpoint = status === "live" ? "livescores" : "fixtures";
    const url = new URL(`https://cricket.sportmonks.com/api/v2.0/${endpoint}`);
    url.searchParams.set("api_token", this.apiToken);
    url.searchParams.set("include", "localteam,visitorteam,runs,venue");
    if (endpoint === "fixtures") {
      url.searchParams.set("sort", "-starting_at");
    }

    const raw = await fetchJsonWithTimeout(this.id, url.toString());
    const parsed = sportmonksResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new FeedProviderError(
        "Provider sportmonks returned invalid payload",
        {
          provider: this.id,
          cooldown: false,
        },
      );
    }

    const matches: FeedMatchDto[] = (parsed.data.data ?? []).map((fixture) => {
      const teams: FeedTeamDto[] = [];
      const teamNameById = new Map<number, string>();
      if (fixture.localteam) {
        teams.push({
          name: fixture.localteam.name.trim(),
          shortName: fixture.localteam.code?.trim() || null,
        });
        if (fixture.localteam.id !== undefined) {
          teamNameById.set(fixture.localteam.id, fixture.localteam.name.trim());
        }
      }
      if (fixture.visitorteam) {
        teams.push({
          name: fixture.visitorteam.name.trim(),
          shortName: fixture.visitorteam.code?.trim() || null,
        });
        if (fixture.visitorteam.id !== undefined) {
          teamNameById.set(
            fixture.visitorteam.id,
            fixture.visitorteam.name.trim(),
          );
        }
      }

      const score: FeedScoreDto[] = (fixture.runs ?? []).map((run) => {
        const teamLabel =
          run.team_id !== undefined && run.team_id !== null
            ? teamNameById.get(run.team_id)
            : undefined;
        const inningLabel =
          teamLabel && run.inning
            ? `${teamLabel} Inning ${run.inning}`
            : teamLabel
              ? teamLabel
              : run.inning
                ? `Inning ${run.inning}`
                : null;
        return {
          runs: run.score ?? null,
          wickets: run.wickets ?? null,
          overs:
            run.overs !== undefined && run.overs !== null
              ? String(run.overs)
              : null,
          inning: inningLabel,
        };
      });

      const matchName =
        teams.length >= 2
          ? `${teams[0]!.name} vs ${teams[1]!.name}`
          : teams[0]?.name || `Match ${String(fixture.id)}`;

      return {
        id: `sportmonks:${String(fixture.id)}`,
        name: matchName,
        matchType: fixture.type ?? null,
        statusText:
          fixture.note?.trim() || fixture.status?.trim() || "Scheduled",
        state: classifySportmonksState(fixture.status),
        venue: formatSportmonksVenue(fixture.venue),
        dateTimeGMT: fixture.starting_at ?? null,
        teams,
        score,
        provider: this.id,
      };
    });

    return matches.filter((match) => match.state === status);
  }
}

export function extractCountries(matches: readonly FeedMatchDto[]): string[] {
  const seen = new Map<string, string>();
  for (const match of matches) {
    for (const team of match.teams) {
      const cleaned = team.name.trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, cleaned);
      }
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}
