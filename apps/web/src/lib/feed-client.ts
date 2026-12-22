import type { MatchSummaryDto } from "./matches-client";

export type FeedMatchStatus = "live" | "upcoming" | "recent";

export interface FeedTeamDto {
  name: string;
  shortName: string;
  img?: string | null;
}

export interface FeedScoreDto {
  inning: string;
  runs: number;
  wickets: number;
  overs: string | number;
}

export interface FeedMatchDto {
  id: string;
  name: string;
  matchType: string;
  status: string;
  state: FeedMatchStatus;
  venue: string | null;
  dateTimeGmt: string | null;
  teams: FeedTeamDto[];
  scores: FeedScoreDto[];
  countries: string[];
  source: string;
}

export interface FeedResponseDto {
  status: FeedMatchStatus;
  matches: FeedMatchDto[];
  featured: MatchSummaryDto | null;
  countries: string[];
  configured: boolean;
  stale: boolean;
  cached: boolean;
  provider: string | null;
  updatedAt: string | null;
  message: string | null;
}

export class FeedApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "FeedApiError";
  }
}

export const PRIORITY_COUNTRIES = [
  "India",
  "Australia",
  "England",
  "Pakistan",
  "South Africa",
  "New Zealand",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFeedMatchStatus(value: unknown): value is FeedMatchStatus {
  return value === "live" || value === "upcoming" || value === "recent";
}

function deriveShortName(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "TM";
  const words = cleaned.split(/\s+/).filter(Boolean);
  const firstWord = words[0];
  if (words.length === 1 && firstWord) {
    return firstWord.slice(0, 3).toUpperCase();
  }
  return words
    .map((word) => word[0] ?? "")
    .join("")
    .slice(0, 3)
    .toUpperCase();
}

function parseTeam(value: unknown): FeedTeamDto | null {
  if (typeof value === "string" && value.trim()) {
    const name = value.trim();
    return { name, shortName: deriveShortName(name), img: null };
  }
  if (!isRecord(value) || typeof value.name !== "string") return null;
  const name = value.name.trim();
  if (!name) return null;
  const shortName =
    typeof value.shortName === "string" && value.shortName.trim()
      ? value.shortName.trim()
      : deriveShortName(name);
  const rawImg =
    typeof value.img === "string" && value.img.trim() ? value.img.trim() : null;
  let img: string | null = null;
  if (rawImg && URL.canParse(rawImg)) {
    const parsedUrl = new URL(rawImg);
    if (parsedUrl.protocol === "https:" || parsedUrl.protocol === "http:") {
      img = parsedUrl.toString();
    }
  }
  return { name, shortName, img };
}

function parseScore(value: unknown): FeedScoreDto | null {
  if (!isRecord(value)) return null;
  const inning = typeof value.inning === "string" ? value.inning : "";
  const runs =
    typeof value.runs === "number"
      ? value.runs
      : typeof value.r === "number"
        ? value.r
        : null;
  const wickets =
    typeof value.wickets === "number"
      ? value.wickets
      : typeof value.w === "number"
        ? value.w
        : null;
  const oversRaw =
    value.overs !== undefined
      ? value.overs
      : value.o !== undefined
        ? value.o
        : null;
  const overs =
    typeof oversRaw === "string" || typeof oversRaw === "number"
      ? oversRaw
      : null;
  if (runs === null || wickets === null || overs === null) return null;
  return { inning, runs, wickets, overs };
}

function parseFeedMatch(
  value: unknown,
  fallbackStatus: FeedMatchStatus,
): FeedMatchDto | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  const name =
    typeof value.name === "string" && value.name.trim()
      ? value.name.trim()
      : "Cricket Match";
  const matchType =
    typeof value.matchType === "string" && value.matchType.trim()
      ? value.matchType.trim()
      : "match";
  const status =
    typeof value.statusText === "string"
      ? value.statusText.trim()
      : typeof value.status === "string"
        ? value.status.trim()
        : "";
  const state = isFeedMatchStatus(value.state)
    ? value.state
    : isFeedMatchStatus(value.category)
      ? value.category
      : fallbackStatus;
  const venue =
    typeof value.venue === "string" && value.venue.trim()
      ? value.venue.trim()
      : null;
  const dateTimeGmt =
    typeof value.dateTimeGMT === "string" && value.dateTimeGMT.trim()
      ? value.dateTimeGMT.trim()
      : typeof value.dateTimeGmt === "string" && value.dateTimeGmt.trim()
        ? value.dateTimeGmt.trim()
        : null;
  const teams = Array.isArray(value.teams)
    ? value.teams.map(parseTeam).filter((t): t is FeedTeamDto => t !== null)
    : [];
  const rawScores = Array.isArray(value.score)
    ? value.score
    : Array.isArray(value.scores)
      ? value.scores
      : [];
  const scores = rawScores
    .map(parseScore)
    .filter((s): s is FeedScoreDto => s !== null);
  const countries = Array.isArray(value.countries)
    ? value.countries.filter(
        (c): c is string => typeof c === "string" && c.trim().length > 0,
      )
    : [];
  const source =
    typeof value.provider === "string"
      ? value.provider
      : typeof value.source === "string"
        ? value.source
        : "feed";

  return {
    id: value.id,
    name,
    matchType,
    status,
    state,
    venue,
    dateTimeGmt,
    teams,
    scores,
    countries,
    source,
  };
}

function parseFeaturedMatch(value: unknown): MatchSummaryDto | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  if (!isRecord(value.homeTeam) || !isRecord(value.awayTeam)) return null;
  if (
    typeof value.homeTeam.id !== "string" ||
    typeof value.homeTeam.name !== "string" ||
    typeof value.homeTeam.shortName !== "string" ||
    typeof value.awayTeam.id !== "string" ||
    typeof value.awayTeam.name !== "string" ||
    typeof value.awayTeam.shortName !== "string" ||
    typeof value.lastSeq !== "number"
  ) {
    return null;
  }

  let innings: MatchSummaryDto["innings"] = null;
  if (isRecord(value.innings)) {
    if (
      typeof value.innings.inningsNo === "number" &&
      typeof value.innings.battingTeamId === "string" &&
      typeof value.innings.runs === "number" &&
      typeof value.innings.wickets === "number" &&
      typeof value.innings.overs === "string" &&
      typeof value.innings.status === "string"
    ) {
      innings = {
        inningsNo: value.innings.inningsNo,
        battingTeamId: value.innings.battingTeamId,
        runs: value.innings.runs,
        wickets: value.innings.wickets,
        overs: value.innings.overs,
        runRate:
          typeof value.innings.runRate === "number"
            ? value.innings.runRate
            : null,
        status: value.innings.status,
        target:
          typeof value.innings.target === "number"
            ? value.innings.target
            : null,
      };
    }
  }

  return {
    id: value.id,
    homeTeam: {
      id: value.homeTeam.id,
      name: value.homeTeam.name,
      shortName: value.homeTeam.shortName,
    },
    awayTeam: {
      id: value.awayTeam.id,
      name: value.awayTeam.name,
      shortName: value.awayTeam.shortName,
    },
    lastSeq: value.lastSeq,
    roundNo: typeof value.roundNo === "number" ? value.roundNo : null,
    roundStatus:
      typeof value.roundStatus === "string" ? value.roundStatus : null,
    innings,
  };
}

export async function fetchFeedMatches(
  status: FeedMatchStatus,
  country?: string,
  signal?: AbortSignal,
): Promise<FeedResponseDto> {
  const params = new URLSearchParams({ status });
  const trimmedCountry = country?.trim();
  if (trimmedCountry && trimmedCountry !== "All") {
    params.set("country", trimmedCountry);
  }

  const response = await fetch(`/api/feed/matches?${params.toString()}`, {
    method: "GET",
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    throw new FeedApiError(
      response.status,
      `Unable to load fixtures (HTTP ${response.status}).`,
    );
  }

  const data: unknown = await response.json();
  if (!isRecord(data)) {
    throw new FeedApiError(500, "Unexpected feed response format.");
  }

  const rawMatches = Array.isArray(data.matches) ? data.matches : [];
  const matches = rawMatches
    .map((item) => parseFeedMatch(item, status))
    .filter((m): m is FeedMatchDto => m !== null);

  const countries = Array.isArray(data.countries)
    ? data.countries.filter(
        (c): c is string => typeof c === "string" && c.trim().length > 0,
      )
    : [];

  const meta = isRecord(data.meta) ? data.meta : null;
  const metaSource =
    meta && typeof meta.source === "string" ? meta.source : null;
  const configured =
    typeof data.configured === "boolean"
      ? data.configured
      : metaSource !== "unconfigured";
  const stale =
    typeof data.stale === "boolean" ? data.stale : Boolean(meta?.stale);
  const cached =
    typeof data.cached === "boolean" ? data.cached : metaSource === "cache";
  const provider =
    typeof data.provider === "string" ? data.provider : metaSource;
  const updatedAt =
    typeof data.updatedAt === "string"
      ? data.updatedAt
      : meta && typeof meta.fetchedAt === "string"
        ? meta.fetchedAt
        : null;

  return {
    status: isFeedMatchStatus(data.status) ? data.status : status,
    matches,
    featured: parseFeaturedMatch(data.featured),
    countries,
    configured,
    stale,
    cached,
    provider,
    updatedAt,
    message: typeof data.message === "string" ? data.message : null,
  };
}

/**
 * Deduplicate countries and prioritize major cricketing nations first.
 */
export function orderCountryChips(countries: readonly string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const country of countries) {
    const trimmed = country.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(trimmed);
  }

  const priorityIndex = new Map<string, number>(
    PRIORITY_COUNTRIES.map((name, idx) => [name.toLowerCase(), idx]),
  );

  return unique.sort((a, b) => {
    const aIdx = priorityIndex.get(a.toLowerCase());
    const bIdx = priorityIndex.get(b.toLowerCase());
    if (aIdx !== undefined && bIdx !== undefined) return aIdx - bIdx;
    if (aIdx !== undefined) return -1;
    if (bIdx !== undefined) return 1;
    return a.localeCompare(b);
  });
}

export function formatFeedOvers(overs: string | number): string {
  if (typeof overs === "number") {
    return Number.isInteger(overs) ? String(overs) : overs.toFixed(1);
  }
  return overs.trim();
}

export function formatKickoffLocal(dateTimeGmt: string | null): string | null {
  if (!dateTimeGmt) return null;
  const parsed = new Date(dateTimeGmt);
  if (Number.isNaN(parsed.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(parsed);
  } catch {
    return parsed.toUTCString();
  }
}

export function findTeamScore(
  team: FeedTeamDto,
  scores: readonly FeedScoreDto[],
): FeedScoreDto | null {
  if (scores.length === 0) return null;
  const nameLower = team.name.toLowerCase();
  const shortLower = team.shortName.toLowerCase();
  const matches = scores.filter((score) => {
    const inning = score.inning.toLowerCase();
    return (
      inning.includes(nameLower) ||
      (shortLower.length >= 2 && inning.startsWith(shortLower))
    );
  });
  return matches[matches.length - 1] ?? null;
}
