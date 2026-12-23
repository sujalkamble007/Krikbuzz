import type {
  ClaimOutboxBatchInput,
  DbClient,
  EnqueueOutboxInput,
  OutboxEvent,
  OutboxRepository,
  Prisma,
  PrismaClient,
  ReleaseOutboxInput,
} from "@krikbuzz/database";
import { OutboxRelayService } from "../src/modules/realtime/outbox-relay.service";
import { pubSubEnvelopeSchema } from "../src/modules/realtime/redis-pubsub-bus.service";

class InMemoryOutboxRepository implements OutboxRepository {
  readonly rows = new Map<string, OutboxEvent>();
  readonly acknowledgeCalls: Array<{
    id: string;
    claimToken: string;
    publishedAt?: Date;
  }> = [];
  readonly releaseCalls: ReleaseOutboxInput[] = [];
  claimCount = 0;
  private onBeforeClaim?: () => Promise<void>;

  seed(event: OutboxEvent): void {
    this.rows.set(event.id, { ...event });
  }

  setBeforeClaim(hook?: () => Promise<void>): void {
    this.onBeforeClaim = hook;
  }

  async enqueue(
    _db: DbClient,
    input: EnqueueOutboxInput,
  ): Promise<OutboxEvent> {
    const created: OutboxEvent = {
      id: `outbox-${this.rows.size + 1}`,
      matchId: input.matchId,
      eventId: input.eventId,
      eventType: input.eventType,
      payload: input.payload as Prisma.JsonValue,
      destination: input.destination,
      attemptCount: 0,
      nextAttemptAt: input.nextAttemptAt ?? new Date(),
      claimToken: null,
      claimExpiresAt: null,
      publishedAt: null,
      lastError: null,
      createdAt: new Date(),
    };
    this.rows.set(created.id, created);
    return { ...created };
  }

  async claimBatch(
    _tx: Prisma.TransactionClient,
    input: ClaimOutboxBatchInput,
  ): Promise<OutboxEvent[]> {
    this.claimCount += 1;
    if (this.onBeforeClaim) {
      await this.onBeforeClaim();
    }

    const now = input.now ?? new Date();
    const leaseExpiresAt = new Date(now.getTime() + input.leaseDurationMs);
    const due = [...this.rows.values()]
      .filter(
        (row) =>
          row.publishedAt === null &&
          (input.destinations === undefined ||
            input.destinations.includes(row.destination)) &&
          row.nextAttemptAt <= now &&
          (row.claimExpiresAt === null || row.claimExpiresAt <= now),
      )
      .sort(
        (a, b) =>
          a.nextAttemptAt.getTime() - b.nextAttemptAt.getTime() ||
          a.id.localeCompare(b.id),
      )
      .slice(0, input.batchSize);

    return due.map((row) => {
      row.claimToken = input.claimToken;
      row.claimExpiresAt = leaseExpiresAt;
      row.attemptCount += 1;
      return { ...row };
    });
  }

  async acknowledge(
    _db: DbClient,
    id: string,
    claimToken: string,
    publishedAt: Date = new Date(),
  ): Promise<boolean> {
    this.acknowledgeCalls.push({ id, claimToken, publishedAt });
    const row = this.rows.get(id);
    if (!row || row.publishedAt !== null || row.claimToken !== claimToken) {
      return false;
    }

    row.publishedAt = publishedAt;
    row.claimToken = null;
    row.claimExpiresAt = null;
    return true;
  }

  async releaseForRetry(
    _db: DbClient,
    input: ReleaseOutboxInput,
  ): Promise<boolean> {
    this.releaseCalls.push({ ...input });
    const row = this.rows.get(input.id);
    if (
      !row ||
      row.publishedAt !== null ||
      row.claimToken !== input.claimToken
    ) {
      return false;
    }

    row.claimToken = null;
    row.claimExpiresAt = null;
    row.nextAttemptAt = input.nextAttemptAt;
    row.lastError = input.lastError;
    return true;
  }
}

function createMockPrisma(): PrismaClient {
  return {
    $transaction: async <T>(
      callback: (tx: Prisma.TransactionClient) => Promise<T>,
    ): Promise<T> => callback({} as Prisma.TransactionClient),
  } as unknown as PrismaClient;
}

function makeEvent(overrides: Partial<OutboxEvent> = {}): OutboxEvent {
  return {
    id: "evt-1",
    matchId: "demo",
    eventId: "ball-1",
    eventType: "ball.recorded",
    payload: { seq: 1 },
    destination: "realtime",
    attemptCount: 0,
    nextAttemptAt: new Date("2026-12-23T06:00:00.000Z"),
    claimToken: null,
    claimExpiresAt: null,
    publishedAt: null,
    lastError: null,
    createdAt: new Date("2026-12-23T06:00:00.000Z"),
    ...overrides,
  };
}

describe("OutboxRelayService", () => {
  const activatedAt = new Date("2026-12-23T06:00:00.000Z");
  const now = new Date("2026-12-23T06:01:00.000Z");

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("processes a due active row and acknowledges with matching claim token", async () => {
    const repo = new InMemoryOutboxRepository();
    const event = makeEvent();
    repo.seed(event);

    const relay = new OutboxRelayService({
      prisma: createMockPrisma(),
      outboxRepository: repo,
      activatedAt,
      logger: {},
    });

    const handled: string[] = [];
    relay.registerHandler("realtime", async (row) => {
      handled.push(row.id);
      expect(row.claimToken).toBeTruthy();
    });

    const cycle = await relay.drainOnce(now);

    expect(handled).toEqual(["evt-1"]);
    expect(cycle).toEqual({
      claimed: 1,
      published: 1,
      retried: 0,
      deadLettered: 0,
      skippedHistorical: 0,
    });
    expect(relay.getStats()).toEqual(cycle);
    expect(repo.acknowledgeCalls).toHaveLength(1);
    expect(repo.acknowledgeCalls[0]?.id).toBe("evt-1");
    expect(repo.acknowledgeCalls[0]?.publishedAt).toEqual(now);

    const stored = repo.rows.get("evt-1");
    expect(stored?.publishedAt).toEqual(now);
    expect(stored?.claimToken).toBeNull();
    expect(stored?.claimExpiresAt).toBeNull();
  });

  it("claims only the configured destination and preserves historical and other worker rows", async () => {
    const repo = new InMemoryOutboxRepository();
    repo.seed(makeEvent({ id: "legacy", destination: "realtime" }));
    repo.seed(makeEvent({ id: "ai", destination: "commentary.v2" }));
    repo.seed(makeEvent({ id: "live", destination: "realtime.v2" }));
    const relay = new OutboxRelayService({
      prisma: createMockPrisma(),
      outboxRepository: repo,
      activatedAt,
      destinations: ["realtime.v2"],
      logger: {},
    });
    const handler = jest.fn(async () => undefined);
    relay.registerHandler("realtime.v2", handler);
    expect((await relay.drainOnce(now)).published).toBe(1);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(repo.rows.get("live")?.publishedAt).toEqual(now);
    expect(repo.rows.get("legacy")?.attemptCount).toBe(0);
    expect(repo.rows.get("ai")?.attemptCount).toBe(0);
  });

  it("skips historical rows before activatedAt without calling handler or setting publishedAt", async () => {
    const repo = new InMemoryOutboxRepository();
    repo.seed(
      makeEvent({
        id: "evt-old",
        createdAt: new Date("2026-12-22T23:59:59.000Z"),
        nextAttemptAt: new Date("2026-12-22T23:59:59.000Z"),
      }),
    );

    const relay = new OutboxRelayService({
      prisma: createMockPrisma(),
      outboxRepository: repo,
      activatedAt,
      logger: {},
    });

    const handler = jest.fn(async () => undefined);
    relay.registerHandler("realtime", handler);

    const cycle = await relay.drainOnce(now);

    expect(handler).not.toHaveBeenCalled();
    expect(cycle.skippedHistorical).toBe(1);
    expect(cycle.published).toBe(0);
    expect(relay.getStats().skippedHistorical).toBe(1);

    const stored = repo.rows.get("evt-old");
    expect(stored?.publishedAt).toBeNull();
    expect(stored?.nextAttemptAt.getTime()).toBeGreaterThan(
      now.getTime() + 300 * 24 * 60 * 60 * 1000,
    );

    // Subsequent drain should not re-claim the deferred historical row.
    const secondCycle = await relay.drainOnce(new Date(now.getTime() + 60_000));
    expect(secondCycle.claimed).toBe(0);
  });

  it("retries failed rows with exponential backoff and sanitized error messages", async () => {
    const repo = new InMemoryOutboxRepository();
    repo.seed(makeEvent({ id: "evt-retry", attemptCount: 0 }));

    const relay = new OutboxRelayService({
      prisma: createMockPrisma(),
      outboxRepository: repo,
      activatedAt,
      maxAttempts: 5,
      baseRetryDelayMs: 1_000,
      maxRetryDelayMs: 30_000,
      logger: {},
    });

    const longSecretMessage = `Failed Bearer secret-jwt-token password=supersecret ${"x".repeat(250)}`;
    relay.registerHandler("realtime", async () => {
      throw new Error(longSecretMessage);
    });

    // Attempt 1 -> delay 1000ms
    const cycle1 = await relay.drainOnce(now);
    expect(cycle1.retried).toBe(1);
    expect(repo.releaseCalls[0]?.nextAttemptAt).toEqual(
      new Date(now.getTime() + 1_000),
    );
    expect(repo.releaseCalls[0]?.lastError.length).toBeLessThanOrEqual(200);
    expect(repo.releaseCalls[0]?.lastError).not.toContain("secret-jwt-token");
    expect(repo.releaseCalls[0]?.lastError).not.toContain("supersecret");

    // Attempt 2 -> delay 2000ms
    const attempt2At = new Date(now.getTime() + 1_000);
    const cycle2 = await relay.drainOnce(attempt2At);
    expect(cycle2.retried).toBe(1);
    expect(repo.releaseCalls[1]?.nextAttemptAt).toEqual(
      new Date(attempt2At.getTime() + 2_000),
    );

    // Attempt 3 -> delay 4000ms
    const attempt3At = new Date(attempt2At.getTime() + 2_000);
    const cycle3 = await relay.drainOnce(attempt3At);
    expect(cycle3.retried).toBe(1);
    expect(repo.releaseCalls[2]?.nextAttemptAt).toEqual(
      new Date(attempt3At.getTime() + 4_000),
    );

    expect(relay.getStats().retried).toBe(3);
  });

  it("caps retries at maxAttempts and increments deadLettered", async () => {
    const repo = new InMemoryOutboxRepository();
    repo.seed(makeEvent({ id: "evt-dead", attemptCount: 2 }));

    const relay = new OutboxRelayService({
      prisma: createMockPrisma(),
      outboxRepository: repo,
      activatedAt,
      maxAttempts: 3,
      logger: {},
    });

    relay.registerHandler("realtime", async () => {
      throw new Error("boom");
    });

    const cycle = await relay.drainOnce(now);

    expect(cycle.deadLettered).toBe(1);
    expect(cycle.retried).toBe(0);
    expect(relay.getStats().deadLettered).toBe(1);
    const stored = repo.rows.get("evt-dead");
    expect(stored?.publishedAt).toBeNull();
    expect(stored?.lastError).toBe("boom");
    expect(stored?.nextAttemptAt.getTime()).toBeGreaterThan(
      now.getTime() + 300 * 24 * 60 * 60 * 1000,
    );
  });

  it("handles missing destination handlers safely with backoff", async () => {
    const repo = new InMemoryOutboxRepository();
    repo.seed(makeEvent({ id: "evt-unknown", destination: "unknown.dest" }));

    const relay = new OutboxRelayService({
      prisma: createMockPrisma(),
      outboxRepository: repo,
      activatedAt,
      baseRetryDelayMs: 1_500,
      logger: {},
    });

    const cycle = await relay.drainOnce(now);

    expect(cycle.retried).toBe(1);
    expect(cycle.published).toBe(0);
    expect(repo.releaseCalls).toHaveLength(1);
    expect(repo.releaseCalls[0]?.lastError).toBe(
      "No handler registered for destination",
    );
    expect(repo.releaseCalls[0]?.nextAttemptAt).toEqual(
      new Date(now.getTime() + 1_500),
    );
  });

  it("prevents overlapping drainOnce calls and cleans up timers on stop", async () => {
    jest.useFakeTimers();
    const repo = new InMemoryOutboxRepository();
    repo.seed(makeEvent({ id: "evt-overlap" }));

    let resolveClaim!: () => void;
    const claimGate = new Promise<void>((resolve) => {
      resolveClaim = resolve;
    });
    repo.setBeforeClaim(async () => {
      await claimGate;
    });

    const relay = new OutboxRelayService({
      prisma: createMockPrisma(),
      outboxRepository: repo,
      activatedAt,
      pollIntervalMs: 1_000,
      logger: {},
    });
    relay.registerHandler("realtime", async () => undefined);

    relay.start();
    // Duplicate start should not register a second interval.
    relay.start();

    jest.advanceTimersByTime(1_000);
    // Second tick while first drain is still in flight must be ignored.
    jest.advanceTimersByTime(1_000);
    // Direct overlapping call must also be ignored.
    const overlapping = await relay.drainOnce(now);
    expect(overlapping.claimed).toBe(0);
    expect(repo.claimCount).toBe(1);

    resolveClaim();
    await Promise.resolve();
    await Promise.resolve();

    relay.stop();
    jest.advanceTimersByTime(5_000);
    expect(repo.claimCount).toBe(1);
  });
});

describe("Innings summary relay event", () => {
  it("accepts a grounded three-highlight AI summary in its own match room", () => {
    const envelope = {
      instanceId: "instance-a",
      kind: "event",
      matchId: "demo",
      payload: {
        type: "summary",
        matchId: "demo",
        summary: {
          inningsId: "completed-innings",
          roundNo: 1,
          inningsNo: 1,
          teamName: "India",
          teamShortName: "IND",
          summary: "India scored 25 runs.",
          highlights: ["25 runs", "1 wicket", "5 overs"],
          createdAt: "2026-12-23T06:01:00.000Z",
          source: "ai",
        },
      },
    };
    expect(pubSubEnvelopeSchema.safeParse(envelope).success).toBe(true);
    expect(
      pubSubEnvelopeSchema.safeParse({ ...envelope, matchId: "other" }).success,
    ).toBe(false);
    expect(
      pubSubEnvelopeSchema.safeParse({
        ...envelope,
        payload: {
          ...envelope.payload,
          summary: { ...envelope.payload.summary, highlights: ["one"] },
        },
      }).success,
    ).toBe(false);
  });

  it("accepts a grounded deterministic fallback summary when the provider is unavailable", () => {
    const envelope = {
      instanceId: "instance-a",
      kind: "event" as const,
      matchId: "demo",
      payload: {
        type: "summary",
        matchId: "demo",
        summary: {
          inningsId: "completed-innings",
          roundNo: 4,
          inningsNo: 1,
          teamName: "India",
          teamShortName: "IND",
          summary: "India scored 25/1 in 4.0 overs.",
          highlights: [
            "25/1 total",
            "Best over: Over 2 yielded 9 runs",
            "Wickets: 1 fell",
          ],
          createdAt: "2026-12-23T06:00:00.000Z",
          source: "fallback",
        },
      },
    };

    expect(pubSubEnvelopeSchema.parse(envelope)).toEqual(envelope);
  });
});
