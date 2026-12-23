import { type INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { type PrismaClient } from "@krikbuzz/database";
import { Pool } from "pg";
import request from "supertest";
import { createApplication } from "../src/app";
import { resetGroqKeyStateForTests } from "../src/modules/ai/groq-client";
import {
  GroqInningsSummaryGenerator,
  InningsSummaryService,
  type GeneratedInningsSummary,
  type InningsSummaryGenerator,
  type InningsSummaryStats,
} from "../src/modules/ai/innings-summary.service";

const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://krikbuzz:krikbuzz_local@127.0.0.1:15432/krikbuzz";
const TEST_REDIS_URL = process.env.REDIS_URL ?? "redis://127.0.0.1:16379";
const TEST_JWT_SECRET = "test_only_jwt_secret_for_jest_suites_1234567890";

interface InningsSummaryItem {
  inningsId?: string;
  inningsNo?: number;
  summary: string;
  highlights: string[];
  createdAt: string;
}

interface MatchSummariesResponse {
  matchId: string;
  summaries: InningsSummaryItem[];
}

interface SeededMatchFixture {
  matchId: string;
  homeTeamId: string;
  awayTeamId: string;
  roundId: string;
  inningsId?: string;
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

async function seedBaseMatch(pool: Pool): Promise<{
  fixture: SeededMatchFixture;
  homePlayerIds: string[];
  awayPlayerIds: string[];
}> {
  const suffix = randomUUID().slice(0, 8);
  const matchId = `isum_test_${suffix}`;
  const homeTeamId = `isum_home_${suffix}`;
  const awayTeamId = `isum_away_${suffix}`;

  await pool.query(
    `INSERT INTO teams (id, name, short_name)
     VALUES ($1, $2, $3), ($4, $5, $6)`,
    [
      homeTeamId,
      `Summary Home ${suffix}`,
      "SMH",
      awayTeamId,
      `Summary Away ${suffix}`,
      "SMA",
    ],
  );

  const homePlayerIds: string[] = [];
  const awayPlayerIds: string[] = [];

  for (const [teamId, rolePrefix, target] of [
    [homeTeamId, "Home", homePlayerIds],
    [awayTeamId, "Away", awayPlayerIds],
  ] as const) {
    for (let i = 0; i < 11; i += 1) {
      const playerId = randomUUID();
      await pool.query(
        `INSERT INTO players (id, team_id, name, role)
         VALUES ($1, $2, $3, $4)`,
        [playerId, teamId, `${rolePrefix} Player ${i + 1}`, PLAYER_ROLES[i]],
      );
      target.push(playerId);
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

  return {
    fixture: { matchId, homeTeamId, awayTeamId, roundId },
    homePlayerIds,
    awayPlayerIds,
  };
}

async function seedCompletedInningsWithOver(
  pool: Pool,
): Promise<SeededMatchFixture> {
  const { fixture, homePlayerIds, awayPlayerIds } = await seedBaseMatch(pool);
  const inningsId = randomUUID();
  const overId = randomUUID();

  const striker1 = homePlayerIds[0]!;
  const nonStriker = homePlayerIds[1]!;
  const striker2 = homePlayerIds[2]!;
  const bowler = awayPlayerIds[7]!;

  // 6 legal deliveries: 0, 4, 1, W (bowled), 6, 2 => 13/1 in 1.0 over (6 legal balls)
  await pool.query(
    `INSERT INTO innings (id, round_id, innings_no, batting_team_id, runs, wickets, legal_balls, status)
     VALUES ($1, $2, 1, $3, 13, 1, 6, 'completed')`,
    [inningsId, fixture.roundId, fixture.homeTeamId],
  );

  await pool.query(
    `INSERT INTO overs (id, innings_id, over_no, runs, legal_balls, started_at, closed_at, status)
     VALUES ($1, $2, 1, 13, 6, NOW(), NOW(), 'closed')`,
    [overId, inningsId],
  );

  const deliveries = [
    {
      seq: 1,
      strikerId: striker1,
      nonStrikerId: nonStriker,
      batRuns: 0,
      isWicket: false,
      dismissalKind: null,
      dismissedPlayerId: null,
      scoreRuns: 0,
      scoreWickets: 0,
      scoreLegalBalls: 1,
    },
    {
      seq: 2,
      strikerId: striker1,
      nonStrikerId: nonStriker,
      batRuns: 4,
      isWicket: false,
      dismissalKind: null,
      dismissedPlayerId: null,
      scoreRuns: 4,
      scoreWickets: 0,
      scoreLegalBalls: 2,
    },
    {
      seq: 3,
      strikerId: striker1,
      nonStrikerId: nonStriker,
      batRuns: 1,
      isWicket: false,
      dismissalKind: null,
      dismissedPlayerId: null,
      scoreRuns: 5,
      scoreWickets: 0,
      scoreLegalBalls: 3,
    },
    {
      seq: 4,
      strikerId: nonStriker,
      nonStrikerId: striker1,
      batRuns: 0,
      isWicket: true,
      dismissalKind: "bowled",
      dismissedPlayerId: nonStriker,
      scoreRuns: 5,
      scoreWickets: 1,
      scoreLegalBalls: 4,
    },
    {
      seq: 5,
      strikerId: striker2,
      nonStrikerId: striker1,
      batRuns: 6,
      isWicket: false,
      dismissalKind: null,
      dismissedPlayerId: null,
      scoreRuns: 11,
      scoreWickets: 1,
      scoreLegalBalls: 5,
    },
    {
      seq: 6,
      strikerId: striker2,
      nonStrikerId: striker1,
      batRuns: 2,
      isWicket: false,
      dismissalKind: null,
      dismissedPlayerId: null,
      scoreRuns: 13,
      scoreWickets: 1,
      scoreLegalBalls: 6,
    },
  ];

  for (const ball of deliveries) {
    await pool.query(
      `INSERT INTO balls (
         id, match_id, over_id, seq, striker_id, non_striker_id, bowler_id,
         dismissed_player_id, bat_runs, extra_runs, extra_type, is_legal,
         is_wicket, dismissal_kind, score_runs, score_wickets, score_legal_balls
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, NULL, true, $10, $11, $12, $13, $14)`,
      [
        randomUUID(),
        fixture.matchId,
        overId,
        ball.seq,
        ball.strikerId,
        ball.nonStrikerId,
        bowler,
        ball.dismissedPlayerId,
        ball.batRuns,
        ball.isWicket,
        ball.dismissalKind,
        ball.scoreRuns,
        ball.scoreWickets,
        ball.scoreLegalBalls,
      ],
    );
  }

  await pool.query(`UPDATE matches SET last_seq = 6 WHERE id = $1`, [
    fixture.matchId,
  ]);

  return { ...fixture, inningsId };
}

async function cleanupSyntheticMatch(
  pool: Pool,
  fixture: SeededMatchFixture,
): Promise<void> {
  const { matchId, homeTeamId, awayTeamId } = fixture;
  const teamIds = [homeTeamId, awayTeamId];

  // Reverse FK order (all FKs use ON DELETE RESTRICT).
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
  await pool.query(`DELETE FROM balls WHERE match_id = $1`, [matchId]);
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
    `DELETE FROM innings
     WHERE round_id IN (SELECT id FROM match_rounds WHERE match_id = $1)`,
    [matchId],
  );
  await pool.query(`DELETE FROM match_rounds WHERE match_id = $1`, [matchId]);
  await pool.query(`DELETE FROM matches WHERE id = $1`, [matchId]);
  await pool.query(`DELETE FROM players WHERE team_id = ANY($1::text[])`, [
    teamIds,
  ]);
  await pool.query(`DELETE FROM teams WHERE id = ANY($1::text[])`, [teamIds]);
}

describe("Phase 14 G2 Innings Summaries", () => {
  let pool: Pool;
  let app: INestApplication;
  const createdMatches: SeededMatchFixture[] = [];

  let emptyMatch: SeededMatchFixture;
  let completedMatch: SeededMatchFixture;

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DATABASE_URL });

    const emptySeed = await seedBaseMatch(pool);
    emptyMatch = emptySeed.fixture;
    createdMatches.push(emptyMatch);

    completedMatch = await seedCompletedInningsWithOver(pool);
    createdMatches.push(completedMatch);

    app = await createApplication({
      DATABASE_URL: TEST_DATABASE_URL,
      REDIS_URL: TEST_REDIS_URL,
      CORS_ORIGINS: "http://localhost:3000",
      LOG_LEVEL: "silent",
      JWT_SECRET: TEST_JWT_SECRET,
      SIMULATOR_ENABLED: "false",
      COMMENTARY_WORKER_ENABLED: "false",
      REDIS_PUBSUB_ENABLED: "false",
    });
    await app.listen(0, "127.0.0.1");
  });

  afterAll(async () => {
    try {
      for (const fixture of createdMatches) {
        await cleanupSyntheticMatch(pool, fixture);
      }
    } finally {
      await app?.close();
      await pool?.end();
    }
  });

  it("returns 404 for an unknown match", async () => {
    await request(app.getHttpServer())
      .get("/api/matches/does-not-exist-xyz/summaries")
      .expect(404);
  });

  it("returns 200 with an empty summaries array when a match has 0 completed innings", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/matches/${emptyMatch.matchId}/summaries`)
      .expect(200);

    expect(res.body).toEqual({
      matchId: emptyMatch.matchId,
      summaries: [],
    });
  });

  it("returns 1 grounded summary with exact score, 3 highlights, and valid ISO createdAt for a completed innings", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/matches/${completedMatch.matchId}/summaries`)
      .expect(200);

    const body = res.body as MatchSummariesResponse;
    expect(body.matchId).toBe(completedMatch.matchId);
    expect(body.summaries).toHaveLength(1);

    const item = body.summaries[0]!;
    expect(typeof item.summary).toBe("string");
    expect(item.summary.trim().length).toBeGreaterThan(0);
    expect(item.summary).toContain("13/1");

    expect(Array.isArray(item.highlights)).toBe(true);
    expect(item.highlights).toHaveLength(3);
    for (const highlight of item.highlights) {
      expect(typeof highlight).toBe("string");
      expect(highlight.trim().length).toBeGreaterThan(0);
    }

    expect(typeof item.createdAt).toBe("string");
    const parsedDate = Date.parse(item.createdAt);
    expect(Number.isNaN(parsedDate)).toBe(false);
    expect(new Date(parsedDate).toISOString()).toBe(item.createdAt);
  });

  it("persists and returns the exact same summary row on repeat and concurrent calls with zero duplicates", async () => {
    const firstRes = await request(app.getHttpServer())
      .get(`/api/matches/${completedMatch.matchId}/summaries`)
      .expect(200);
    const firstBody = firstRes.body as MatchSummariesResponse;
    expect(firstBody.summaries).toHaveLength(1);
    const firstSummary = firstBody.summaries[0]!;

    const secondRes = await request(app.getHttpServer())
      .get(`/api/matches/${completedMatch.matchId}/summaries`)
      .expect(200);
    const secondBody = secondRes.body as MatchSummariesResponse;
    expect(secondBody).toEqual(firstBody);

    const concurrentResponses = await Promise.all([
      request(app.getHttpServer())
        .get(`/api/matches/${completedMatch.matchId}/summaries`)
        .expect(200),
      request(app.getHttpServer())
        .get(`/api/matches/${completedMatch.matchId}/summaries`)
        .expect(200),
      request(app.getHttpServer())
        .get(`/api/matches/${completedMatch.matchId}/summaries`)
        .expect(200),
    ]);

    for (const res of concurrentResponses) {
      const body = res.body as MatchSummariesResponse;
      expect(body.summaries).toHaveLength(1);
      expect(body.summaries[0]).toEqual(firstSummary);
    }

    const countRes = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count
       FROM innings_summaries
       WHERE innings_id = $1`,
      [completedMatch.inningsId],
    );
    expect(Number(countRes.rows[0]?.count)).toBe(1);
  });
});

function createSampleStats(): InningsSummaryStats {
  return {
    teamName: "Blue Hawks",
    runs: 13,
    wickets: 1,
    overs: "1.0",
    runRate: 13,
    fours: 1,
    sixes: 1,
    extras: 0,
    bestOver: { overNo: 1, runs: 13, fours: 1, sixes: 1 },
    wicketBreakdown: "1 bowled",
  };
}

function createGroqJsonResponse(content: string, status = 200): Response {
  if (status !== 200) {
    return new Response(JSON.stringify({ error: { message: "rate limit" } }), {
      status,
      headers: { "content-type": "application/json" },
    });
  }
  return new Response(
    JSON.stringify({
      choices: [{ message: { content } }],
    }),
    {
      status: 200,
      headers: { "content-type": "application/json" },
    },
  );
}

function createMockPrismaForSummary() {
  const inningsId = "inn-unit-1";
  const createdAt = new Date("2026-12-23T00:00:00.000Z");
  let storedSummary: {
    inningsId: string;
    summary: string;
    highlights: string[];
    source: string;
    createdAt: Date;
  } | null = null;

  const prisma = {
    match: {
      findUnique: jest.fn().mockResolvedValue({ id: "match-unit-1" }),
    },
    innings: {
      findFirst: jest.fn().mockImplementation(async () => ({
        id: inningsId,
        inningsNo: 1,
        runs: 13,
        wickets: 1,
        legalBalls: 6,
        status: "completed",
        round: { roundNo: 1 },
        battingTeam: { name: "Blue Hawks", shortName: "BLH" },
        summary: storedSummary,
      })),
      findMany: jest.fn().mockImplementation(async () => [
        {
          id: inningsId,
          inningsNo: 1,
          runs: 13,
          wickets: 1,
          legalBalls: 6,
          status: "completed",
          round: { roundNo: 1 },
          battingTeam: { name: "Blue Hawks", shortName: "BLH" },
          summary: storedSummary,
        },
      ]),
    },
    ball: {
      findMany: jest.fn().mockResolvedValue([
        {
          batRuns: 4,
          extraRuns: 0,
          isWicket: false,
          dismissalKind: null,
          over: { overNo: 1 },
        },
        {
          batRuns: 6,
          extraRuns: 0,
          isWicket: false,
          dismissalKind: null,
          over: { overNo: 1 },
        },
        {
          batRuns: 3,
          extraRuns: 0,
          isWicket: true,
          dismissalKind: "bowled",
          over: { overNo: 1 },
        },
      ]),
    },
    inningsSummary: {
      create: jest.fn().mockImplementation(
        async ({
          data,
        }: {
          data: {
            inningsId: string;
            summary: string;
            highlights: string[];
            source: string;
          };
        }) => {
          storedSummary = { ...data, createdAt };
          return storedSummary;
        },
      ),
      updateMany: jest
        .fn()
        .mockImplementation(
          async ({
            data,
          }: {
            data: { summary: string; highlights: string[]; source: string };
          }) => {
            if (storedSummary?.source !== "fallback") return { count: 0 };
            storedSummary = { ...storedSummary, ...data };
            return { count: 1 };
          },
        ),
      findUnique: jest.fn().mockImplementation(async () => storedSummary),
    },
  };

  return prisma as unknown as PrismaClient;
}

describe("Phase 19.3 GroqInningsSummaryGenerator and fallback", () => {
  beforeEach(() => {
    resetGroqKeyStateForTests();
  });

  it("generates a completed innings without a history request and upgrades a fallback on retry", async () => {
    const generated: GeneratedInningsSummary = {
      summary: "Blue Hawks finished on 13/1 after 1.0 overs.",
      highlights: [
        "1 four and 1 six hit with 0 extras.",
        "Over 1 yielded 13 runs.",
        "1 wicket lost (bowled).",
      ],
      source: "ai",
    };
    const generate = jest
      .fn()
      .mockRejectedValueOnce(new Error("Provider unavailable"))
      .mockResolvedValue(generated);
    const prisma = createMockPrismaForSummary();
    const service = new InningsSummaryService(prisma, { generate });
    const first = await service.processCompletedInnings("inn-unit-1");
    expect(first?.source).toBe("fallback");
    expect(first?.highlights).toHaveLength(3);
    const second = await service.processCompletedInnings("inn-unit-1");
    expect(second).toMatchObject(generated);
    expect(await service.processCompletedInnings("inn-unit-1")).toEqual(second);
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it("returns a valid 3-highlight AI summary from GroqInningsSummaryGenerator", async () => {
    const validPayload = JSON.stringify({
      summary: "Blue Hawks posted 13/1 in 1.0 overs at a run rate of 13.00.",
      highlights: [
        "Boundaries included 1 four and 1 six with 0 extras.",
        "Best over was Over 1 with 13 runs scored.",
        "One wicket fell in the innings via bowled dismissal.",
      ],
    });

    const mockFetch = jest
      .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
      .mockResolvedValue(createGroqJsonResponse(validPayload));

    const generator = new GroqInningsSummaryGenerator(
      ["test-key-1"],
      "llama-3.3-70b-versatile",
      4000,
      mockFetch,
    );

    const prisma = createMockPrismaForSummary();
    const service = new InningsSummaryService(prisma, generator);

    const response = await service.getSummariesForMatch("match-unit-1");
    expect(response.summaries).toHaveLength(1);
    const item = response.summaries[0]!;
    expect(item.source).toBe("ai");
    expect(item.summary).toContain("13/1");
    expect(item.highlights).toHaveLength(3);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("rejects AI output with wrong score, mismatched ratio, duplicate highlights, or missing highlights and falls back deterministically", async () => {
    const invalidCases: Array<{ name: string; content: string }> = [
      {
        name: "missing exact score",
        content: JSON.stringify({
          summary: "Blue Hawks batted well in 1.0 overs.",
          highlights: [
            "Hit 1 four and 1 six.",
            "Over 1 produced 13 runs.",
            "Lost 1 wicket (bowled).",
          ],
        }),
      },
      {
        name: "mismatched score ratio in highlight",
        content: JSON.stringify({
          summary: "Blue Hawks finished on 13/1 in 1.0 overs.",
          highlights: [
            "Improved from 12/2 to finish strong.",
            "Over 1 produced 13 runs.",
            "Lost 1 wicket (bowled).",
          ],
        }),
      },
      {
        name: "duplicate highlights",
        content: JSON.stringify({
          summary: "Blue Hawks finished on 13/1 in 1.0 overs.",
          highlights: [
            "Over 1 produced 13 runs.",
            "over 1 produced 13 runs.",
            "Lost 1 wicket (bowled).",
          ],
        }),
      },
      {
        name: "fewer than 3 highlights",
        content: JSON.stringify({
          summary: "Blue Hawks finished on 13/1 in 1.0 overs.",
          highlights: ["Over 1 produced 13 runs.", "Lost 1 wicket (bowled)."],
        }),
      },
      {
        name: "fabricated sixes with correct score",
        content: JSON.stringify({
          summary: "Blue Hawks finished on 13/1 in 1.0 overs.",
          highlights: [
            "Hit 99 sixes.",
            "Over 1 produced 13 runs.",
            "Lost 1 wicket (bowled).",
          ],
        }),
      },
      {
        name: "fabricated run rate with correct score",
        content: JSON.stringify({
          summary: "Blue Hawks finished on 13/1 at a run rate of 99.00.",
          highlights: [
            "Hit 1 four and 1 six.",
            "Over 1 produced 13 runs.",
            "Lost 1 wicket (bowled).",
          ],
        }),
      },
    ];

    for (const testCase of invalidCases) {
      resetGroqKeyStateForTests();
      const mockFetch = jest
        .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
        .mockResolvedValue(createGroqJsonResponse(testCase.content));

      const generator = new GroqInningsSummaryGenerator(
        ["test-key-1"],
        "llama-3.3-70b-versatile",
        4000,
        mockFetch,
      );

      await expect(generator.generate(createSampleStats())).rejects.toThrow();

      const prisma = createMockPrismaForSummary();
      const service = new InningsSummaryService(prisma, generator);
      const result = await service.getSummariesForMatch("match-unit-1");

      expect(result.summaries).toHaveLength(1);
      const item = result.summaries[0]!;
      expect(item.source).toBe("fallback");
      expect(item.summary).toContain("13/1");
      expect(item.highlights).toHaveLength(3);
      expect(new Set(item.highlights).size).toBe(3);
    }

    // Also verify service-level validation catches invalid output from any injected generator.
    const badCustomGenerator: InningsSummaryGenerator = {
      generate: async () => ({
        summary: "Blue Hawks scored 99/9 in 1.0 overs.",
        highlights: ["Same highlight", "Same highlight", "Third highlight"],
        source: "ai",
      }),
    };
    const prisma = createMockPrismaForSummary();
    const service = new InningsSummaryService(prisma, badCustomGenerator);
    const result = await service.getSummariesForMatch("match-unit-1");
    expect(result.summaries[0]?.source).toBe("fallback");
    expect(result.summaries[0]?.summary).toContain("13/1");
    expect(result.summaries[0]?.highlights).toHaveLength(3);
  });

  it("applies per-model 429 cooldown and falls back to allam-2-7b", async () => {
    const requestedModels: string[] = [];
    const validPayload = JSON.stringify({
      summary: "Blue Hawks finished on 13/1 after 1.0 overs.",
      highlights: [
        "1 four and 1 six hit with 0 extras.",
        "Over 1 yielded 13 runs.",
        "1 wicket lost (bowled).",
      ],
    });

    const mockFetch = jest
      .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
      .mockImplementation(async (_url, init) => {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as {
          model?: string;
        };
        const model = parsed.model ?? "";
        requestedModels.push(model);

        if (model === "llama-3.3-70b-versatile") {
          return createGroqJsonResponse("", 429);
        }
        return createGroqJsonResponse(validPayload, 200);
      });

    const generator = new GroqInningsSummaryGenerator(
      ["test-key-1"],
      "llama-3.3-70b-versatile",
      4000,
      mockFetch,
    );

    const first = await generator.generate(createSampleStats());
    expect(first.source).toBe("ai");
    expect(requestedModels).toEqual(["llama-3.3-70b-versatile", "allam-2-7b"]);

    // Second call should skip the cooled-down primary model and call allam-2-7b directly.
    requestedModels.length = 0;
    const second = await generator.generate(createSampleStats());
    expect(second.source).toBe("ai");
    expect(requestedModels).toEqual(["allam-2-7b"]);
  });
});
