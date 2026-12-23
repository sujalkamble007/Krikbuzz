import { type INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { Pool } from "pg";
import request from "supertest";
import { WebSocket } from "ws";
import { createApplication } from "../src/app";
import {
  type CommentaryBallInput,
  type CommentaryEventPayload,
  type CommentaryGenerator,
  type CommentaryResponseDto,
  CommentaryService,
  FactualCommentaryGenerator,
  GroqCommentaryGenerator,
  resetGroqKeyStateForTests,
  type GeneratedCommentary,
  toCommentaryInput,
  validateCommentaryFacts,
  validateCommentaryLine,
} from "../src/modules/ai";
import { MatchesService } from "../src/modules/matches/matches.service";
import { RealtimeHubService } from "../src/modules/realtime";

const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://krikbuzz:krikbuzz_local@127.0.0.1:15432/krikbuzz";
const TEST_REDIS_URL = process.env.REDIS_URL ?? "redis://127.0.0.1:16379";
const TEST_JWT_SECRET = "test_only_jwt_secret_for_jest_suites_1234567890";
const TEST_ADMIN_PROVISION_SECRET =
  "test_only_admin_provision_secret_1234567890";
const TEST_PASSWORD = "ExamplePassword123!";

interface AuthResponse {
  token: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
}

interface SeededMatchFixture {
  matchId: string;
  homeTeamId: string;
  awayTeamId: string;
}

interface WsClientCapture {
  socket: WebSocket;
  commentaryEvents: CommentaryEventPayload[];
  rawFrames: unknown[];
}

const PLAYER_ROLES = [
  "batter",
  "batter",
  "batter",
  "wicketkeeper",
  "all_rounder",
  "all_rounder",
  "all_rounder",
  "bowler",
  "bowler",
  "bowler",
  "bowler",
] as const;

class ControlledCommentaryGenerator implements CommentaryGenerator {
  calls = 0;
  private handler: (ball: CommentaryBallInput) => Promise<GeneratedCommentary> =
    async (ball) => ({
      text: `Score moves to ${ball.scoreRuns}/${ball.scoreWickets} after ball ${ball.seq}.`,
      source: "ai",
    });

  setHandler(
    handler: (ball: CommentaryBallInput) => Promise<GeneratedCommentary>,
  ): void {
    this.handler = handler;
  }

  reset(): void {
    this.calls = 0;
    this.handler = async (ball) => ({
      text: `Score moves to ${ball.scoreRuns}/${ball.scoreWickets} after ball ${ball.seq}.`,
      source: "ai",
    });
  }

  generate(ball: CommentaryBallInput): Promise<GeneratedCommentary> {
    this.calls += 1;
    return this.handler(ball);
  }
}

function makeSyntheticEmail(): string {
  return `comm_admin_${randomUUID()}@example.com`;
}

async function seedSyntheticMatch(pool: Pool): Promise<SeededMatchFixture> {
  const suffix = randomUUID().slice(0, 8);
  const matchId = `comm_test_${suffix}`;
  const homeTeamId = `comm_home_${suffix}`;
  const awayTeamId = `comm_away_${suffix}`;

  await pool.query(
    `INSERT INTO teams (id, name, short_name)
     VALUES ($1, $2, $3), ($4, $5, $6)`,
    [
      homeTeamId,
      `Comm Home ${suffix}`,
      "CMH",
      awayTeamId,
      `Comm Away ${suffix}`,
      "CMA",
    ],
  );

  for (const [teamId, rolePrefix] of [
    [homeTeamId, "Home"],
    [awayTeamId, "Away"],
  ] as const) {
    for (let i = 0; i < 11; i += 1) {
      await pool.query(
        `INSERT INTO players (id, team_id, name, role)
         VALUES ($1, $2, $3, $4)`,
        [
          randomUUID(),
          teamId,
          `${rolePrefix} Player ${i + 1}`,
          PLAYER_ROLES[i],
        ],
      );
    }
  }

  await pool.query(
    `INSERT INTO matches (id, home_team_id, away_team_id, last_seq, next_due_at)
     VALUES ($1, $2, $3, 0, NULL)`,
    [matchId, homeTeamId, awayTeamId],
  );

  const roundId = randomUUID();
  await pool.query(
    `INSERT INTO match_rounds (id, match_id, round_no, status, started_at)
     VALUES ($1, $2, 1, 'active', NOW())`,
    [roundId, matchId],
  );

  const inningsId = randomUUID();
  await pool.query(
    `INSERT INTO innings (id, round_id, innings_no, batting_team_id, runs, wickets, legal_balls, status)
     VALUES ($1, $2, 1, $3, 0, 0, 0, 'active')`,
    [inningsId, roundId, homeTeamId],
  );

  await pool.query(
    `INSERT INTO overs (id, innings_id, over_no, runs, legal_balls, status)
     VALUES ($1, $2, 1, 0, 0, 'upcoming')`,
    [randomUUID(), inningsId],
  );

  return { matchId, homeTeamId, awayTeamId };
}

async function cleanupSyntheticMatch(
  pool: Pool,
  fixture: SeededMatchFixture,
): Promise<void> {
  const { matchId, homeTeamId, awayTeamId } = fixture;
  const teamIds = [homeTeamId, awayTeamId];

  // Delete in strict reverse foreign-key order (all FKs use ON DELETE RESTRICT).
  await pool.query("DELETE FROM outbox_events WHERE match_id = $1", [matchId]);
  await pool.query(
    `DELETE FROM commentaries
     WHERE ball_id IN (SELECT id FROM balls WHERE match_id = $1)`,
    [matchId],
  );
  await pool.query("DELETE FROM balls WHERE match_id = $1", [matchId]);
  await pool.query(
    `DELETE FROM prediction_settlements
     WHERE prediction_id IN (
       SELECT p.id
       FROM predictions p
       JOIN overs o ON p.over_id = o.id
       JOIN innings i ON o.innings_id = i.id
       JOIN match_rounds r ON i.round_id = r.id
       WHERE r.match_id = $1
     )`,
    [matchId],
  );
  await pool.query(
    `DELETE FROM predictions
     WHERE over_id IN (
       SELECT o.id
       FROM overs o
       JOIN innings i ON o.innings_id = i.id
       JOIN match_rounds r ON i.round_id = r.id
       WHERE r.match_id = $1
     )`,
    [matchId],
  );
  await pool.query(
    `DELETE FROM overs
     WHERE innings_id IN (
       SELECT i.id
       FROM innings i
       JOIN match_rounds r ON i.round_id = r.id
       WHERE r.match_id = $1
     )`,
    [matchId],
  );
  await pool.query(
    `DELETE FROM innings_summaries
     WHERE innings_id IN (
       SELECT i.id
       FROM innings i
       JOIN match_rounds r ON i.round_id = r.id
       WHERE r.match_id = $1
     )`,
    [matchId],
  );
  await pool.query(
    `DELETE FROM innings
     WHERE round_id IN (SELECT id FROM match_rounds WHERE match_id = $1)`,
    [matchId],
  );
  await pool.query(
    `DELETE FROM leaderboard_entries
     WHERE round_id IN (SELECT id FROM match_rounds WHERE match_id = $1)`,
    [matchId],
  );
  await pool.query("DELETE FROM match_rounds WHERE match_id = $1", [matchId]);
  await pool.query("DELETE FROM chat_messages WHERE match_id = $1", [matchId]);
  await pool.query("DELETE FROM matches WHERE id = $1", [matchId]);
  await pool.query("DELETE FROM players WHERE team_id = ANY($1::text[])", [
    teamIds,
  ]);
  await pool.query("DELETE FROM teams WHERE id = ANY($1::text[])", [teamIds]);
}

function waitForOpen(socket: WebSocket, timeoutMs = 5_000): Promise<void> {
  if (socket.readyState === WebSocket.OPEN) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Timed out waiting for WebSocket open"));
    }, timeoutMs);

    socket.once("open", () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    socket.once("unexpected-response", (_req, res) => {
      clearTimeout(timer);
      res.resume();
      reject(
        new Error(`Unexpected WebSocket upgrade status: ${res.statusCode}`),
      );
    });
  });
}

function closeSocket(socket: WebSocket): Promise<void> {
  if (socket.readyState === WebSocket.CLOSED) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      socket.terminate();
      resolve();
    }, 2_000);

    socket.once("close", () => {
      clearTimeout(timer);
      resolve();
    });
    socket.on("error", () => {});
    socket.close();
  });
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs: number,
  description: string,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for: ${description}`);
}

async function connectMatchSocket(
  wsBaseUrl: string,
  hub: RealtimeHubService,
  matchId: string,
): Promise<WsClientCapture> {
  const socket = new WebSocket(`${wsBaseUrl}/ws?matchId=${matchId}&since=0`, {
    origin: "http://localhost:3000",
  });
  const capture: WsClientCapture = {
    socket,
    commentaryEvents: [],
    rawFrames: [],
  };

  socket.on("message", (raw) => {
    const parsed: unknown = JSON.parse(raw.toString());
    capture.rawFrames.push(parsed);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "type" in parsed &&
      (parsed as { type?: unknown }).type === "commentary"
    ) {
      capture.commentaryEvents.push(parsed as CommentaryEventPayload);
    }
  });

  await waitForOpen(socket);
  await waitForCondition(
    () => {
      const rooms = (
        hub as unknown as {
          rooms?: Map<string, Set<{ mode?: string }>>;
        }
      ).rooms;
      const room = rooms?.get(matchId);
      if (!room || room.size === 0) return false;
      for (const client of room) {
        if (client.mode === "live") return true;
      }
      return false;
    },
    5_000,
    `client live in room ${matchId}`,
  );

  return capture;
}

describe("Phase 10 Asynchronous AI Commentary (M6a)", () => {
  describe("1. Unit grounding validator (validateCommentaryLine)", () => {
    it("collapses multi-line and extra whitespace into one clean line", () => {
      const cleaned = validateCommentaryLine(
        "  Four   runs!\n\tScore   12/0.  ",
      );
      expect(cleaned).toBe("Four runs! Score 12/0.");
    });

    it("rejects empty and whitespace-only strings", () => {
      expect(() => validateCommentaryLine("")).toThrow(
        "Commentary line is empty",
      );
      expect(() => validateCommentaryLine("   \n\t   ")).toThrow(
        "Commentary line is empty",
      );
    });

    it("rejects JSON object responses", () => {
      expect(() => validateCommentaryLine('{"text":"hi"}')).toThrow(
        "Commentary line must not be a JSON object",
      );
      expect(() =>
        validateCommentaryLine('  {"commentary": "Four!"}  '),
      ).toThrow("Commentary line must not be a JSON object");
    });

    it("rejects lines longer than 200 characters and accepts exact 200", () => {
      expect(() => validateCommentaryLine("a".repeat(201))).toThrow(
        "Commentary line exceeds 200 characters",
      );
      expect(validateCommentaryLine("a".repeat(200))).toBe("a".repeat(200));
    });
  });

  describe("GroqCommentaryGenerator model chain (Phase 19.3 regression)", () => {
    const ball: CommentaryBallInput = {
      matchId: "comm_unit_test",
      seq: 42,
      roundNo: 1,
      innings: 1,
      over: 3,
      ball: 2,
      batRuns: 4,
      extraRuns: 0,
      extraType: null,
      isLegal: true,
      isWicket: false,
      dismissalKind: null,
      scoreRuns: 42,
      scoreWickets: 1,
      scoreOvers: "3.2",
    };

    function fakeResponse(status: number, content?: string): Response {
      return {
        ok: status >= 200 && status < 300,
        status,
        headers: { get: () => null },
        json: async () =>
          content === undefined
            ? { error: { message: "rate limited" } }
            : { choices: [{ message: { content } }] },
      } as unknown as Response;
    }

    beforeEach(() => resetGroqKeyStateForTests());

    it("falls through a 429-exhausted primary to gpt-oss-20b with reasoning budget", async () => {
      const bodies: Array<Record<string, unknown>> = [];
      const fetchFn = (async (_url: unknown, init?: { body?: string }) => {
        const body = JSON.parse(init?.body ?? "{}") as Record<string, unknown>;
        bodies.push(body);
        if (body.model === "qwen/qwen3.8-27b") {
          return fakeResponse(429);
        }
        return fakeResponse(
          200,
          "Four runs off the bat, score now 42/1 after 3.2 overs.",
        );
      }) as unknown as typeof fetch;

      const generator = new GroqCommentaryGenerator(
        "test-key-chain",
        "qwen/qwen3.8-27b",
        4000,
        fetchFn,
      );
      const result = await generator.generate(ball);

      expect(result.source).toBe("ai");
      expect(bodies[0]?.model).toBe("qwen/qwen3.8-27b");
      expect(bodies[0]?.reasoning_effort).toBeUndefined();
      expect(bodies[1]?.model).toBe("openai/gpt-oss-20b");
      expect(bodies[1]?.reasoning_effort).toBe("low");
      expect(Number(bodies[1]?.max_tokens)).toBeGreaterThanOrEqual(512);
    });

    it("falls through exhausted Groq models to an OpenRouter free model", async () => {
      const calls: Array<{ url: string; model: string }> = [];
      const fetchFn = (async (url: unknown, init?: { body?: string }) => {
        const body = JSON.parse(init?.body ?? "{}") as Record<string, unknown>;
        const target = String(url);
        calls.push({ url: target, model: String(body.model) });
        if (target.includes("openrouter.ai")) {
          return fakeResponse(
            200,
            "Four runs off the bat, bringing the score to 42/1.",
          );
        }
        return fakeResponse(429);
      }) as unknown as typeof fetch;

      const generator = new GroqCommentaryGenerator(
        "test-key-openrouter",
        "openai/gpt-oss-20b",
        4000,
        fetchFn,
        {
          apiKey: "test-openrouter-key",
          models: ["google/gemma-4-26b-a4b-it:free"],
        },
      );
      const result = await generator.generate(ball);

      expect(result.source).toBe("ai");
      expect(calls[0]?.url).toContain("api.groq.com");
      expect(calls[1]?.url).toContain("openrouter.ai");
      expect(calls[1]?.model).toBe("google/gemma-4-26b-a4b-it:free");
    });

    it("uses Gemini first and enforces its daily request cap without extra HTTP calls", async () => {
      const urls: string[] = [];
      const fetchFn = (async (url: unknown) => {
        const target = String(url);
        urls.push(target);
        if (target.includes("generativelanguage.googleapis.com")) {
          return fakeResponse(
            200,
            "Four runs off the bat, bringing the score to 42/1.",
          );
        }
        return fakeResponse(429);
      }) as unknown as typeof fetch;

      const generator = new GroqCommentaryGenerator(
        [],
        "openai/gpt-oss-20b",
        4000,
        fetchFn,
        undefined,
        {
          apiKey: "test-gemini-key",
          model: "gemini-3.1-flash-lite",
          dailyLimit: 2,
        },
      );

      const r1 = await generator.generate(ball);
      const r2 = await generator.generate(ball);
      const r3 = await generator.generate(ball);

      expect(r1.source).toBe("ai");
      expect(r2.source).toBe("ai");
      expect(r3.source).toBe("fallback");
      expect(urls).toHaveLength(2);
      expect(urls[0]).toContain("generativelanguage.googleapis.com");
      expect(urls[1]).toContain("generativelanguage.googleapis.com");
    });

    it.each([
      "The batsman kept out the yorker, no wicket fell, score 21/1.",
      "Without losing a wicket, the score moves to 21/1.",
      "A dot ball, delivery bowled at good length, score 21/1.",
      "Out of the middle of the bat but only a single, score 21/1.",
    ])("accepts non-dismissal phrasing on a non-wicket ball: %s", (text) => {
      expect(() =>
        validateCommentaryFacts(text, { ...ball, scoreRuns: 21 }),
      ).not.toThrow();
    });

    it("still rejects a genuine false dismissal claim", () => {
      expect(() =>
        validateCommentaryFacts("The batsman was out bowled, score 21/1.", {
          ...ball,
          scoreRuns: 21,
        }),
      ).toThrow(/falsely claims dismissal/);
    });

    it.each([
      "Six runs off the bat, score 42/1.",
      "Four runs off the bat, score 42/1 after 8.2 overs.",
      "A cover drive races through mid-off for four, score 42/1.",
      "A wide adds a run, score 42/1.",
    ])(
      "falls back when provider output invents delivery facts: %s",
      async (line) => {
        const fetchFn = (async () =>
          fakeResponse(200, line)) as unknown as typeof fetch;
        const generator = new GroqCommentaryGenerator(
          "test-key-facts",
          "openai/gpt-oss-20b",
          4000,
          fetchFn,
        );
        const result = await generator.generate(ball);
        expect(result.source).toBe("fallback");
        expect(result.text).toContain("42/1");
      },
    );

    it("returns factual fallback when every model fails", async () => {
      const fetchFn = (async () =>
        fakeResponse(429)) as unknown as typeof fetch;
      const generator = new GroqCommentaryGenerator(
        "test-key-allfail",
        "openai/gpt-oss-20b",
        4000,
        fetchFn,
      );
      const result = await generator.generate(ball);
      expect(result.source).toBe("fallback");
      expect(result.text).toContain("42/1");
    });
  });

  describe("2. Factual fallback grounding (FactualCommentaryGenerator)", () => {
    const generator = new FactualCommentaryGenerator();
    const forbiddenFabricatedPhrases = [
      "cover drive",
      "mid-off",
      "mid-on",
      "extra cover",
      "long-on",
      "long-off",
      "deep square",
      "fine leg",
      "slip",
      "gully",
      "point",
      "crowd",
      "stadium",
      "roar",
      "stands",
    ];

    it.each<CommentaryBallInput>([
      {
        matchId: "comm_unit_test",
        seq: 1,
        roundNo: 1,
        innings: 1,
        over: 1,
        ball: 1,
        batRuns: 4,
        extraRuns: 0,
        extraType: null,
        isLegal: true,
        isWicket: false,
        dismissalKind: null,
        scoreRuns: 4,
        scoreWickets: 0,
        scoreOvers: "0.1",
      },
      {
        matchId: "comm_unit_test",
        seq: 2,
        roundNo: 1,
        innings: 1,
        over: 1,
        ball: 2,
        batRuns: 0,
        extraRuns: 0,
        extraType: null,
        isLegal: true,
        isWicket: true,
        dismissalKind: "bowled",
        scoreRuns: 4,
        scoreWickets: 1,
        scoreOvers: "0.2",
      },
      {
        matchId: "comm_unit_test",
        seq: 3,
        roundNo: 1,
        innings: 1,
        over: 1,
        ball: 3,
        batRuns: 0,
        extraRuns: 1,
        extraType: "wide",
        isLegal: false,
        isWicket: false,
        dismissalKind: null,
        scoreRuns: 5,
        scoreWickets: 1,
        scoreOvers: "0.2",
      },
    ])(
      "produces a grounded single-line fallback for seq $seq (runs=$batRuns, wicket=$isWicket, extra=$extraType)",
      async (input) => {
        const result = await generator.generate(input);
        expect(result.source).toBe("fallback");
        expect(result.text).not.toContain("\n");
        expect(result.text.length).toBeGreaterThan(0);
        expect(result.text.length).toBeLessThanOrEqual(200);
        expect(result.text).toContain(
          `${input.scoreRuns}/${input.scoreWickets}`,
        );

        const lower = result.text.toLowerCase();
        for (const phrase of forbiddenFabricatedPhrases) {
          expect(lower).not.toContain(phrase);
        }
        if (input.isWicket) {
          expect(lower).toContain("wicket");
        }
        if (input.extraType === "wide") {
          expect(lower).toContain("wide");
        }
        if (input.batRuns === 4) {
          expect(lower).toMatch(/4|four/);
        }
      },
    );
  });

  describe("3. Integration: deduplication, WS broadcast, REST history & non-blocking feed", () => {
    let pool: Pool;
    let app: INestApplication;
    let wsBaseUrl: string;
    let hub: RealtimeHubService;
    let matchesService: MatchesService;
    let commentaryService: CommentaryService;
    let adminToken: string;

    const commentaryGenerator = new ControlledCommentaryGenerator();
    const createdMatches: SeededMatchFixture[] = [];
    const createdEmails: string[] = [];

    let dedupMatch: SeededMatchFixture;
    let wsMatch: SeededMatchFixture;
    let nonBlockingMatch: SeededMatchFixture;

    beforeAll(async () => {
      pool = new Pool({ connectionString: TEST_DATABASE_URL });

      dedupMatch = await seedSyntheticMatch(pool);
      createdMatches.push(dedupMatch);
      wsMatch = await seedSyntheticMatch(pool);
      createdMatches.push(wsMatch);
      nonBlockingMatch = await seedSyntheticMatch(pool);
      createdMatches.push(nonBlockingMatch);

      app = await createApplication(
        {
          DATABASE_URL: TEST_DATABASE_URL,
          REDIS_URL: TEST_REDIS_URL,
          CORS_ORIGINS: "http://localhost:3000",
          LOG_LEVEL: "silent",
          JWT_SECRET: TEST_JWT_SECRET,
          ADMIN_PROVISION_SECRET: TEST_ADMIN_PROVISION_SECRET,
          ADMIN_SIMULATION_MATCH_IDS: nonBlockingMatch.matchId,
          SIMULATOR_ENABLED: "false",
          COMMENTARY_WORKER_ENABLED: "false",
          REDIS_PUBSUB_ENABLED: "false",
        },
        {
          commentaryGenerator,
        },
      );
      await app.listen(0, "127.0.0.1");

      const serverAddress = app.getHttpServer().address() as AddressInfo;
      wsBaseUrl = `ws://127.0.0.1:${serverAddress.port}`;
      hub = app.get(RealtimeHubService);
      matchesService = app.get(MatchesService);
      commentaryService = app.get(CommentaryService);

      const adminEmail = makeSyntheticEmail();
      createdEmails.push(adminEmail.toLowerCase());
      await request(app.getHttpServer())
        .post("/api/auth/admin/provision")
        .set("x-admin-provision-secret", TEST_ADMIN_PROVISION_SECRET)
        .send({
          name: "Comm Test Admin",
          email: adminEmail,
          password: TEST_PASSWORD,
        })
        .expect(200);

      const loginRes = await request(app.getHttpServer())
        .post("/api/auth/login")
        .send({
          email: adminEmail,
          password: TEST_PASSWORD,
        })
        .expect(200);
      adminToken = (loginRes.body as AuthResponse).token;
    });

    beforeEach(() => {
      commentaryGenerator.reset();
    });

    afterAll(async () => {
      try {
        for (const fixture of createdMatches) {
          await cleanupSyntheticMatch(pool, fixture);
        }
        if (createdEmails.length > 0) {
          await pool.query(
            "DELETE FROM users WHERE email_normalized = ANY($1::text[])",
            [createdEmails],
          );
        }
      } finally {
        await app?.close();
        await pool?.end();
      }
    });

    it("enforces one commentary line per ball via UNIQUE(ball_id) on sequential and concurrent calls", async () => {
      const outcome = await matchesService.advanceDelivery(dedupMatch.matchId, {
        delivery: { batRuns: 4, extraRuns: 0 },
      });
      expect(outcome.advanced).toBe(true);
      if (!outcome.advanced) {
        return;
      }

      const input = toCommentaryInput(outcome.ball);

      commentaryGenerator.setHandler(async () => ({
        text: `Boundary scored! Total ${input.scoreRuns}/${input.scoreWickets}.`,
        source: "ai",
      }));

      const first = await commentaryService.processBallCommentary(input);
      expect(first).not.toBeNull();
      const second = await commentaryService.processBallCommentary(input);
      const concurrent = await Promise.all([
        commentaryService.processBallCommentary(input),
        commentaryService.processBallCommentary(input),
      ]);

      expect(second?.ballId).toBe(first?.ballId);
      for (const item of concurrent) {
        expect(item?.ballId).toBe(first?.ballId);
      }

      const rowsRes = await pool.query<{ id: string; text: string }>(
        "SELECT id, text FROM commentaries WHERE ball_id = $1",
        [first?.ballId],
      );
      expect(rowsRes.rows).toHaveLength(1);
      expect(rowsRes.rows[0]?.text).toBe(
        `Boundary scored! Total ${input.scoreRuns}/${input.scoreWickets}.`,
      );
    });

    it("upgrades a persisted factual fallback exactly once when AI recovers", async () => {
      const outcome = await matchesService.advanceDelivery(dedupMatch.matchId, {
        delivery: { batRuns: 4, extraRuns: 0 },
      });
      if (!outcome.advanced) throw new Error("Delivery did not advance");
      const input = toCommentaryInput(outcome.ball);
      const fallback = await new FactualCommentaryGenerator().generate(input);
      commentaryGenerator.setHandler(async () => fallback);
      const first = await commentaryService.processBallCommentary(input);
      expect(first?.source).toBe("fallback");

      const aiText = `Four runs off the bat, score ${input.scoreRuns}/${input.scoreWickets}.`;
      commentaryGenerator.setHandler(async () => ({
        text: aiText,
        source: "ai",
      }));
      const client = await connectMatchSocket(
        wsBaseUrl,
        hub,
        dedupMatch.matchId,
      );
      try {
        const upgraded = await Promise.all([
          commentaryService.processBallCommentary(input),
          commentaryService.processBallCommentary(input),
        ]);
        for (const item of upgraded) {
          expect(item).toMatchObject({
            ballId: first?.ballId,
            text: aiText,
            source: "ai",
            status: "generated",
          });
        }
        await waitForCondition(
          () => client.commentaryEvents.length >= 1,
          5000,
          "AI commentary upgrade",
        );
        expect(
          client.commentaryEvents.filter((event) => event.seq === input.seq),
        ).toHaveLength(1);
        commentaryGenerator.setHandler(async () => fallback);
        expect(
          await commentaryService.processBallCommentary(input),
        ).toMatchObject({ source: "ai", text: aiText });
        const rows = await pool.query(
          "SELECT source, status, text FROM commentaries WHERE ball_id = $1",
          [first?.ballId],
        );
        expect(rows.rows).toEqual([
          { source: "ai", status: "generated", text: aiText },
        ]);
      } finally {
        await closeSocket(client.socket);
      }
    });

    it("broadcasts { type: 'commentary', matchId, seq, ballId, text, source } live and hydrates REST history ordered by seq ASC", async () => {
      const client = await connectMatchSocket(wsBaseUrl, hub, wsMatch.matchId);
      try {
        const firstOutcome = await matchesService.advanceDelivery(
          wsMatch.matchId,
          { delivery: { batRuns: 1, extraRuns: 0 } },
        );
        expect(firstOutcome.advanced).toBe(true);
        if (!firstOutcome.advanced) {
          return;
        }
        const firstInput = toCommentaryInput(firstOutcome.ball);

        const secondOutcome = await matchesService.advanceDelivery(
          wsMatch.matchId,
          { delivery: { batRuns: 6, extraRuns: 0 } },
        );
        expect(secondOutcome.advanced).toBe(true);
        if (!secondOutcome.advanced) {
          return;
        }
        const secondInput = toCommentaryInput(secondOutcome.ball);

        commentaryGenerator.setHandler(async (ball) => ({
          text:
            ball.seq === firstInput.seq
              ? `Single taken, score ${ball.scoreRuns}/${ball.scoreWickets}.`
              : `Six scored, score ${ball.scoreRuns}/${ball.scoreWickets}.`,
          source: "ai",
        }));

        const firstSaved =
          await commentaryService.processBallCommentary(firstInput);
        const secondSaved =
          await commentaryService.processBallCommentary(secondInput);
        expect(firstSaved).not.toBeNull();
        expect(secondSaved).not.toBeNull();

        await waitForCondition(
          () => client.commentaryEvents.length >= 2,
          5_000,
          "WS client to receive 2 commentary events",
        );

        expect(client.commentaryEvents[0]).toEqual({
          type: "commentary",
          matchId: wsMatch.matchId,
          seq: firstInput.seq,
          ballId: firstSaved?.ballId,
          text: `Single taken, score ${firstInput.scoreRuns}/${firstInput.scoreWickets}.`,
          source: "ai",
          createdAt: firstSaved?.createdAt,
        });
        expect(client.commentaryEvents[1]).toEqual({
          type: "commentary",
          matchId: wsMatch.matchId,
          seq: secondInput.seq,
          ballId: secondSaved?.ballId,
          text: `Six scored, score ${secondInput.scoreRuns}/${secondInput.scoreWickets}.`,
          source: "ai",
          createdAt: secondSaved?.createdAt,
        });

        const historyRes = await request(app.getHttpServer())
          .get(`/api/matches/${wsMatch.matchId}/commentary`)
          .expect(200);
        const history = historyRes.body as CommentaryResponseDto;
        expect(history.matchId).toBe(wsMatch.matchId);
        expect(history.items.map((item) => item.seq)).toEqual([
          firstInput.seq,
          secondInput.seq,
        ]);
        expect(history.items[0]?.ballId).toBe(firstSaved?.ballId);
        expect(history.items[1]?.ballId).toBe(secondSaved?.ballId);

        await request(app.getHttpServer())
          .get("/api/matches/nonexistent_commentary_match_xyz/commentary")
          .expect(404);
      } finally {
        await closeSocket(client.socket);
      }
    });

    it("keeps live delivery commits and POST /api/matches/:id/simulate fast (200) when AI generator fails or is slow", async () => {
      commentaryGenerator.setHandler(async () => {
        await new Promise((resolve) => setTimeout(resolve, 250));
        throw new Error("Groq timeout");
      });

      const directStart = Date.now();
      const outcome = await matchesService.advanceDelivery(
        nonBlockingMatch.matchId,
        { delivery: { batRuns: 2, extraRuns: 0 } },
      );
      const directElapsedMs = Date.now() - directStart;
      expect(outcome.advanced).toBe(true);
      expect(directElapsedMs).toBeLessThan(1_000);

      const httpStart = Date.now();
      await request(app.getHttpServer())
        .post(`/api/matches/${nonBlockingMatch.matchId}/simulate`)
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(200);
      const httpElapsedMs = Date.now() - httpStart;
      expect(httpElapsedMs).toBeLessThan(1_000);

      const ballsRes = await pool.query<{ seq: string }>(
        "SELECT seq FROM balls WHERE match_id = $1 ORDER BY seq ASC",
        [nonBlockingMatch.matchId],
      );
      expect(ballsRes.rows.map((r) => Number(r.seq))).toEqual([1, 2]);
    });
  });
});
