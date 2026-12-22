import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Req,
} from "@nestjs/common";
import { AskService } from "./ask.service";

const ASK_RATE_LIMIT_WINDOW_MS = 60_000;
const ASK_RATE_LIMIT_MAX_REQUESTS = 20;
const ASK_RATE_LIMIT_MAX_KEYS = 10_000;

@Controller("matches")
export class AskController {
  private readonly requestsByIp = new Map<string, number[]>();

  constructor(private readonly askService: AskService) {}

  resetRateLimitForTests(): void {
    this.requestsByIp.clear();
  }

  @Post(":id/ask")
  @HttpCode(200)
  ask(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() req?: { ip?: string; socket?: { remoteAddress?: string } },
  ) {
    const clientIp = req?.ip ?? req?.socket?.remoteAddress ?? "unknown";
    this.enforceRateLimit(clientIp);
    return this.askService.answerQuestion(id, body);
  }

  private enforceRateLimit(key: string): void {
    const now = Date.now();
    const cutoff = now - ASK_RATE_LIMIT_WINDOW_MS;

    const existing = this.requestsByIp.get(key);
    const recent = existing ? existing.filter((ts) => ts > cutoff) : [];

    if (recent.length >= ASK_RATE_LIMIT_MAX_REQUESTS) {
      this.requestsByIp.set(key, recent);
      throw new HttpException(
        "Too many questions. Please wait a moment.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!existing && this.requestsByIp.size >= ASK_RATE_LIMIT_MAX_KEYS) {
      this.pruneExpiredEntries(cutoff);
      if (this.requestsByIp.size >= ASK_RATE_LIMIT_MAX_KEYS) {
        const oldestKey = this.requestsByIp.keys().next().value;
        if (oldestKey !== undefined) {
          this.requestsByIp.delete(oldestKey);
        }
      }
    }

    recent.push(now);
    this.requestsByIp.set(key, recent);
  }

  private pruneExpiredEntries(cutoff: number): void {
    for (const [key, timestamps] of this.requestsByIp) {
      const recent = timestamps.filter((ts) => ts > cutoff);
      if (recent.length === 0) {
        this.requestsByIp.delete(key);
      } else if (recent.length !== timestamps.length) {
        this.requestsByIp.set(key, recent);
      }
    }
  }
}
