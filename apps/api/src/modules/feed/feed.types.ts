import type { MatchSummaryDto } from "../matches/matches.types";

export type FeedMatchStatus = "live" | "upcoming" | "recent";
export type FeedProviderId = "cricapi" | "sportmonks";
export type FeedSource = FeedProviderId | "cache" | "unconfigured";

export interface FeedTeamDto {
  name: string;
  shortName: string | null;
}

export interface FeedScoreDto {
  runs: number | null;
  wickets: number | null;
  overs: string | null;
  inning: string | null;
}

export interface FeedMatchDto {
  id: string;
  name: string;
  matchType: string | null;
  statusText: string;
  state: FeedMatchStatus;
  venue: string | null;
  dateTimeGMT: string | null;
  teams: FeedTeamDto[];
  score: FeedScoreDto[];
  provider: FeedProviderId;
}

export interface FeedMetaDto {
  source: FeedSource;
  stale: boolean;
  fetchedAt: string | null;
}

export interface FeedResponseDto {
  featured: MatchSummaryDto | null;
  matches: FeedMatchDto[];
  countries: string[];
  meta: FeedMetaDto;
}

export class FeedProviderError extends Error {
  readonly provider: FeedProviderId;
  readonly cooldown: boolean;
  readonly cooldownMs: number;

  constructor(
    message: string,
    options: {
      provider: FeedProviderId;
      cooldown?: boolean;
      cooldownMs?: number;
    },
  ) {
    super(message);
    this.name = "FeedProviderError";
    this.provider = options.provider;
    this.cooldown = options.cooldown ?? false;
    this.cooldownMs = options.cooldownMs ?? 0;
  }
}
