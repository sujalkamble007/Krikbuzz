import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Query,
} from "@nestjs/common";
import { FeedService } from "./feed.service";
import type { FeedMatchStatus, FeedResponseDto } from "./feed.types";

const VALID_STATUSES = new Set<FeedMatchStatus>(["live", "upcoming", "recent"]);

function parseStatus(raw: unknown): FeedMatchStatus {
  if (raw === undefined || raw === "") return "live";
  if (typeof raw !== "string") {
    throw new BadRequestException("status must be a single string");
  }
  const normalized = raw.trim().toLowerCase() as FeedMatchStatus;
  if (!VALID_STATUSES.has(normalized)) {
    throw new BadRequestException(
      "status must be one of: live, upcoming, recent",
    );
  }
  return normalized;
}

function parseCountry(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string") {
    throw new BadRequestException("country must be a single string");
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

@Controller("feed")
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Get("matches")
  @Header("Cache-Control", "public, max-age=30")
  getMatches(
    @Query("status") rawStatus?: unknown,
    @Query("country") rawCountry?: unknown,
  ): Promise<FeedResponseDto> {
    const status = parseStatus(rawStatus);
    const country = parseCountry(rawCountry);
    return this.feed.getMatches(status, country);
  }
}
