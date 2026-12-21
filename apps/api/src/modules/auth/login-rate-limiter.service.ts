import { Injectable } from "@nestjs/common";
import type { LoginRateLimiter } from "./auth.types";

const DEFAULT_MAX_ATTEMPTS = 10;
const DEFAULT_WINDOW_MS = 60_000;
const PRUNE_THRESHOLD = 1_000;

@Injectable()
export class InMemoryLoginRateLimiter implements LoginRateLimiter {
  private readonly attempts = new Map<string, number[]>();

  constructor(
    private readonly maxAttempts = DEFAULT_MAX_ATTEMPTS,
    private readonly windowMs = DEFAULT_WINDOW_MS,
  ) {}

  consume(key: string): boolean {
    const now = Date.now();
    const cutoff = now - this.windowMs;

    if (this.attempts.size > PRUNE_THRESHOLD) {
      this.prune(cutoff);
    }

    const recent = (this.attempts.get(key) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= this.maxAttempts) {
      this.attempts.set(key, recent);
      return false;
    }

    recent.push(now);
    this.attempts.set(key, recent);
    return true;
  }

  reset(key?: string): void {
    if (key === undefined) {
      this.attempts.clear();
      return;
    }
    this.attempts.delete(key);
  }

  private prune(cutoff: number): void {
    for (const [key, timestamps] of this.attempts) {
      const recent = timestamps.filter((ts) => ts > cutoff);
      if (recent.length === 0) {
        this.attempts.delete(key);
      } else {
        this.attempts.set(key, recent);
      }
    }
  }
}
