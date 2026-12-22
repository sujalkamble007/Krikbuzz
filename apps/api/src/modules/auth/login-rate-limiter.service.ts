import { Injectable } from "@nestjs/common";
import type { LoginRateLimiter } from "./auth.types";

const DEFAULT_MAX_ATTEMPTS = 10;
const DEFAULT_WINDOW_MS = 60_000;
const PRUNE_THRESHOLD = 1_000;
const DEFAULT_MAX_KEYS = 10_000;
const PRUNE_INTERVAL_MS = 1_000;

@Injectable()
export class InMemoryLoginRateLimiter implements LoginRateLimiter {
  private readonly attempts = new Map<string, number[]>();
  private nextPruneAt = 0;

  constructor(
    private readonly maxAttempts = DEFAULT_MAX_ATTEMPTS,
    private readonly windowMs = DEFAULT_WINDOW_MS,
    private readonly maxKeys = DEFAULT_MAX_KEYS,
  ) {}

  consume(key: string): boolean {
    const now = Date.now();
    const cutoff = now - this.windowMs;

    if (
      this.attempts.size >= Math.min(PRUNE_THRESHOLD, this.maxKeys) &&
      now >= this.nextPruneAt
    ) {
      this.prune(cutoff);
      this.nextPruneAt = now + PRUNE_INTERVAL_MS;
    }

    // Reject new keys at capacity without evicting another key's rate limit.
    if (!this.attempts.has(key) && this.attempts.size >= this.maxKeys) {
      return false;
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
      this.nextPruneAt = 0;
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
