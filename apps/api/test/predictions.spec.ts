import { type INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { createApplication } from "../src/app";
import { MatchesService } from "../src/modules/matches/matches.service";
import { PredictionsService } from "../src/modules/predictions/predictions.service";

const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://krikbuzz:krikbuzz_local@127.0.0.1:15432/krikbuzz";
const TEST_REDIS_URL = process.env.REDIS_URL ?? "redis://127.0.0.1:16379";
const TEST_JWT_SECRET = "test_only_jwt_secret_for_jest_suites_1234567890";
const TEST_ADMIN_PROVISION_SECRET =
  "test_only_admin_provision_secret_1234567890";
const TEST_PASSWORD = "ExamplePassword123!";

type Bucket = "0-5" | "6-10" | "11+";

interface AuthResponse {
  token: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
}

interface SyntheticUser {
  id: string;
  email: string;
  name: string;
  token: string;
}

interface SeededMatchFixture {
  matchId: string;
  homeTeamId: string;
  awayTeamId: string;
  roundId: string;
  inningsId: string;
  over1Id: string;
}

interface LeaderboardEntryDto {
  userId: string;
  name?: string;
  rank: number;
  points: number;
  exactCount?: number;
  [key: string]: unknown;
}

interface LeaderboardResponse {
  matchId: string;
  roundNo: number;
  entries: LeaderboardEntryDto[];
}

interface SettlementRow {
  prediction_id: string;
  actual_bucket: string;
  points: number;
}

interface LeaderboardRow {
  round_id: string;
  user_id: string;
  points: number;
  exact_count: number;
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

function makeSyntheticEmail(): string {
  return `pred_user_${randomUUID()}@example.com`;
}

function makeSyntheticMatchId(): string {
  return `pred_test_${randomUUID().slice(0, 8)}`;
}

async function seedSyntheticMatch(pool: Pool): Promise<SeededMatchFixture> {
  const matchId = makeSyntheticMatchId();
  const suffix = randomUUID().slice(0, 8);
  const homeTeamId = `pred_home_${suffix}`;
  const awayTeamId = `pred_away_${suffix}`;

  await pool.query(
    `INSERT INTO teams (id, name, short_name)
     VALUES ($1, $2, $3), ($4, $5, $6)`,
    [
      homeTeamId,
      `Pred Home ${suffix}`,
      "PHM",
      awayTeamId,
      `Pred Away ${suffix}`,
      "PAW",
    ],
  );

  for (const [teamId, prefix] of [
    [homeTeamId, "Home"],
    [awayTeamId, "Away"],
  ] as const) {
    for (let i = 0; i < 11; i += 1) {
      await pool.query(
        `INSERT INTO players (id, team_id, name, role)
         VALUES ($1, $2, $3, $4)`,
        [randomUUID(), teamId, `${prefix} Player ${i + 1}`, PLAYER_ROLES[i]],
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

  const over1Id = randomUUID();
  await pool.query(
    `INSERT INTO overs (id, innings_id, over_no, runs, legal_balls, status)
     VALUES ($1, $2, 1, 0, 0, 'upcoming')`,
    [over1Id, inningsId],
  );

  return { matchId, homeTeamId, awayTeamId, roundId, inningsId, over1Id };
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

async function signupSyntheticUser(
  app: INestApplication,
  name: string,
  createdEmails: string[],
): Promise<SyntheticUser> {
  const email = makeSyntheticEmail();
  createdEmails.push(email.toLowerCase());

  const res = await request(app.getHttpServer())
    .post("/api/auth/signup")
    .send({
      name,
      email,
      password: TEST_PASSWORD,
    })
    .expect(201);

  const body = res.body as AuthResponse;
  return {
    id: body.user.id,
    email: body.user.email,
    name: body.user.name,
    token: body.token,
  };
}

function assertNoPrivateFieldsDeep(value: unknown, path = "$"): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      assertNoPrivateFieldsDeep(item, `${path}[${index}]`);
    });
    return;
  }
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    const forbiddenKeys = [
      "email",
      "passwordHash",
      "password_hash",
      "password",
    ];
    for (const key of Object.keys(record)) {
      expect({
        path: `${path}.${key}`,
        forbidden: forbiddenKeys.includes(key),
      }).toEqual({
        path: `${path}.${key}`,
        forbidden: false,
      });
      assertNoPrivateFieldsDeep(record[key], `${path}.${key}`);
    }
  }
}

describe("Phase 8 Predictions, Scoring Matrix, Settlement Idempotency & Leaderboard", () => {
  let pool: Pool;
  let app: INestApplication;
  let matchesService: MatchesService;
  let predictionsService: PredictionsService;

  const createdEmails: string[] = [];
  const createdMatches: SeededMatchFixture[] = [];

  let validationMatch: SeededMatchFixture;
  let cutoffMatch: SeededMatchFixture;
  let matrixMatch: SeededMatchFixture;
  let idempotencyMatch: SeededMatchFixture;
  let leaderboardMatch: SeededMatchFixture;
  let maxOversMatch: SeededMatchFixture;

  let fan1: SyntheticUser;
  let fan2: SyntheticUser;
  let fan3: SyntheticUser;
  let raceFan: SyntheticUser;

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DATABASE_URL });

    validationMatch = await seedSyntheticMatch(pool);
    createdMatches.push(validationMatch);

    cutoffMatch = await seedSyntheticMatch(pool);
    createdMatches.push(cutoffMatch);

    matrixMatch = await seedSyntheticMatch(pool);
    createdMatches.push(matrixMatch);

    idempotencyMatch = await seedSyntheticMatch(pool);
    createdMatches.push(idempotencyMatch);

    leaderboardMatch = await seedSyntheticMatch(pool);
    createdMatches.push(leaderboardMatch);

    maxOversMatch = await seedSyntheticMatch(pool);
    createdMatches.push(maxOversMatch);

    app = await createApplication({
      DATABASE_URL: TEST_DATABASE_URL,
      REDIS_URL: TEST_REDIS_URL,
      CORS_ORIGINS: "http://localhost:3000",
      LOG_LEVEL: "silent",
      JWT_SECRET: TEST_JWT_SECRET,
      ADMIN_PROVISION_SECRET: TEST_ADMIN_PROVISION_SECRET,
      SIMULATOR_ENABLED: "false",
      COMMENTARY_WORKER_ENABLED: "false",
      REDIS_PUBSUB_ENABLED: "false",
    });
    await app.init();

    matchesService = app.get(MatchesService);
    predictionsService = app.get(PredictionsService);

    fan1 = await signupSyntheticUser(app, "Pred Fan One", createdEmails);
    fan2 = await signupSyntheticUser(app, "Pred Fan Two", createdEmails);
    fan3 = await signupSyntheticUser(app, "Pred Fan Three", createdEmails);
    raceFan = await signupSyntheticUser(app, "Pred Race Fan", createdEmails);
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

  describe("1. Authentication & validation", () => {
    it("returns 401 for unauthenticated POST /api/matches/:id/predictions", async () => {
      await request(app.getHttpServer())
        .post(`/api/matches/${validationMatch.matchId}/predictions`)
        .send({ innings: 1, over: 1, bucket: "6-10" })
        .expect(401);
    });

    it.each([
      {
        label: "invalid bucket '12+'",
        payload: { innings: 1, over: 1, bucket: "12+" },
      },
      {
        label: "invalid over 0",
        payload: { innings: 1, over: 0, bucket: "0-5" },
      },
      {
        label: "invalid innings 3",
        payload: { innings: 3, over: 1, bucket: "0-5" },
      },
    ])("returns 400 for $label", async ({ payload }) => {
      await request(app.getHttpServer())
        .post(`/api/matches/${validationMatch.matchId}/predictions`)
        .set("Authorization", `Bearer ${fan1.token}`)
        .send(payload)
        .expect(400);
    });

    it("returns 400 for a more distant future over (over 3 when over 1 has not started)", async () => {
      await request(app.getHttpServer())
        .post(`/api/matches/${validationMatch.matchId}/predictions`)
        .set("Authorization", `Bearer ${fan1.token}`)
        .send({ innings: 1, over: 3, bucket: "6-10" })
        .expect(400);
    });

    it("rejects a stale round even when the innings and over match", async () => {
      await request(app.getHttpServer())
        .post(`/api/matches/${validationMatch.matchId}/predictions`)
        .set("Authorization", `Bearer ${fan1.token}`)
        .send({ innings: 1, over: 1, bucket: "6-10", roundNo: 2 })
        .expect(409);
    });
  });

  describe("2. Next-over prediction & concurrent duplicate race", () => {
    it("creates a valid prediction for upcoming over 1 with status 201", async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/matches/${validationMatch.matchId}/predictions`)
        .set("Authorization", `Bearer ${fan1.token}`)
        .send({ innings: 1, over: 1, bucket: "6-10" })
        .expect(201);

      const body = res.body as { prediction: Record<string, unknown> };
      expect(body.prediction).toMatchObject({
        innings: 1,
        over: 1,
        bucket: "6-10",
      });
    });

    it("allows exactly 1 success (201) and 1 conflict (409) for simultaneous duplicate submissions", async () => {
      const results = await Promise.allSettled([
        request(app.getHttpServer())
          .post(`/api/matches/${validationMatch.matchId}/predictions`)
          .set("Authorization", `Bearer ${raceFan.token}`)
          .send({ innings: 1, over: 1, bucket: "0-5" }),
        request(app.getHttpServer())
          .post(`/api/matches/${validationMatch.matchId}/predictions`)
          .set("Authorization", `Bearer ${raceFan.token}`)
          .send({ innings: 1, over: 1, bucket: "0-5" }),
      ]);

      const fulfilledStatuses = results
        .filter(
          (result): result is PromiseFulfilledResult<request.Response> =>
            result.status === "fulfilled",
        )
        .map((result) => result.value.status)
        .sort((a, b) => a - b);

      expect(fulfilledStatuses).toEqual([201, 409]);

      const persisted = await pool.query<{ id: string }>(
        `SELECT id FROM predictions WHERE user_id = $1 AND over_id = $2`,
        [raceFan.id, validationMatch.over1Id],
      );
      expect(persisted.rows).toHaveLength(1);
    });
  });

  describe("3. Cutoff lock on opening wide / no-ball", () => {
    it("sets started_at on opening wide with legal_balls === 0, rejects over 1 with 409, and accepts over 2 with 201", async () => {
      const advance = await matchesService.advanceDelivery(
        cutoffMatch.matchId,
        {
          delivery: { batRuns: 0, extraRuns: 1, extraType: "wide" },
        },
      );
      expect(advance.advanced).toBe(true);

      const overRowRes = await pool.query<{
        started_at: Date | null;
        legal_balls: number;
      }>("SELECT started_at, legal_balls FROM overs WHERE id = $1", [
        cutoffMatch.over1Id,
      ]);
      expect(overRowRes.rows).toHaveLength(1);
      expect(overRowRes.rows[0]?.started_at).not.toBeNull();
      expect(overRowRes.rows[0]?.legal_balls).toBe(0);

      await request(app.getHttpServer())
        .post(`/api/matches/${cutoffMatch.matchId}/predictions`)
        .set("Authorization", `Bearer ${fan1.token}`)
        .send({ innings: 1, over: 1, bucket: "6-10" })
        .expect(409);

      await request(app.getHttpServer())
        .post(`/api/matches/${cutoffMatch.matchId}/predictions`)
        .set("Authorization", `Bearer ${fan1.token}`)
        .send({ innings: 1, over: 2, bucket: "6-10" })
        .expect(201);
    });
  });

  describe("4. Full 3×3 scoring matrix with boundary totals (0, 5, 6, 10, 11)", () => {
    const cases: ReadonlyArray<{
      overNo: number;
      runs: number;
      expectedActualBucket: Bucket;
      expectedPointsByBucket: Record<Bucket, number>;
    }> = [
      {
        overNo: 1,
        runs: 0,
        expectedActualBucket: "0-5",
        expectedPointsByBucket: { "0-5": 10, "6-10": 3, "11+": 0 },
      },
      {
        overNo: 2,
        runs: 5,
        expectedActualBucket: "0-5",
        expectedPointsByBucket: { "0-5": 10, "6-10": 3, "11+": 0 },
      },
      {
        overNo: 3,
        runs: 6,
        expectedActualBucket: "6-10",
        expectedPointsByBucket: { "0-5": 3, "6-10": 10, "11+": 3 },
      },
      {
        overNo: 4,
        runs: 10,
        expectedActualBucket: "6-10",
        expectedPointsByBucket: { "0-5": 3, "6-10": 10, "11+": 3 },
      },
      {
        overNo: 5,
        runs: 11,
        expectedActualBucket: "11+",
        expectedPointsByBucket: { "0-5": 0, "6-10": 3, "11+": 10 },
      },
    ];

    it.each(cases)(
      "settles over $overNo ($runs runs → $expectedActualBucket) across all 3 predicted buckets",
      async ({
        overNo,
        runs,
        expectedActualBucket,
        expectedPointsByBucket,
      }) => {
        let overId: string;
        if (overNo === 1) {
          overId = matrixMatch.over1Id;
          await pool.query(
            `UPDATE overs
             SET runs = $1, legal_balls = 6, started_at = NOW() - INTERVAL '1 minute', closed_at = NOW(), status = 'closed'
             WHERE id = $2`,
            [runs, overId],
          );
        } else {
          overId = randomUUID();
          await pool.query(
            `INSERT INTO overs (id, innings_id, over_no, runs, legal_balls, started_at, closed_at, status)
             VALUES ($1, $2, $3, $4, 6, NOW() - INTERVAL '1 minute', NOW(), 'closed')`,
            [overId, matrixMatch.inningsId, overNo, runs],
          );
        }

        const predictions: ReadonlyArray<{
          id: string;
          userId: string;
          bucket: Bucket;
        }> = [
          { id: randomUUID(), userId: fan1.id, bucket: "0-5" },
          { id: randomUUID(), userId: fan2.id, bucket: "6-10" },
          { id: randomUUID(), userId: fan3.id, bucket: "11+" },
        ];

        for (const pred of predictions) {
          await pool.query(
            `INSERT INTO predictions (id, user_id, over_id, bucket)
             VALUES ($1, $2, $3, $4::prediction_bucket)`,
            [pred.id, pred.userId, overId, pred.bucket],
          );
        }

        await predictionsService.settleOver(overId);

        const settlementsRes = await pool.query<SettlementRow>(
          `SELECT prediction_id, actual_bucket::text AS actual_bucket, points
           FROM prediction_settlements
           WHERE prediction_id = ANY($1::uuid[])`,
          [predictions.map((p) => p.id)],
        );

        expect(settlementsRes.rows).toHaveLength(3);
        for (const pred of predictions) {
          const settlement = settlementsRes.rows.find(
            (row) => row.prediction_id === pred.id,
          );
          expect(settlement).toBeDefined();
          expect(settlement?.actual_bucket).toBe(expectedActualBucket);
          expect(settlement?.points).toBe(expectedPointsByBucket[pred.bucket]);
        }
      },
    );
  });

  describe("5. Settlement retry idempotency", () => {
    it("leaves leaderboard_entries.points and exact_count unchanged on repeated and concurrent settleOver calls", async () => {
      const overId = idempotencyMatch.over1Id;
      await pool.query(
        `UPDATE overs
         SET runs = 8, legal_balls = 6, started_at = NOW() - INTERVAL '1 minute', closed_at = NOW(), status = 'closed'
         WHERE id = $1`,
        [overId],
      );

      const exactPredId = randomUUID();
      const adjacentPredId = randomUUID();
      await pool.query(
        `INSERT INTO predictions (id, user_id, over_id, bucket)
         VALUES ($1, $2, $3, '6-10'::prediction_bucket),
                ($4, $5, $3, '0-5'::prediction_bucket)`,
        [exactPredId, fan1.id, overId, adjacentPredId, fan2.id],
      );

      await predictionsService.settleOver(overId);
      await predictionsService.settleOver(overId);
      await Promise.all([
        predictionsService.settleOver(overId),
        predictionsService.settleOver(overId),
      ]);

      const settlementsRes = await pool.query<{ prediction_id: string }>(
        `SELECT prediction_id
         FROM prediction_settlements
         WHERE prediction_id = ANY($1::uuid[])`,
        [[exactPredId, adjacentPredId]],
      );
      expect(settlementsRes.rows).toHaveLength(2);

      const entriesRes = await pool.query<LeaderboardRow>(
        `SELECT round_id, user_id, points, exact_count
         FROM leaderboard_entries
         WHERE round_id = $1`,
        [idempotencyMatch.roundId],
      );
      expect(entriesRes.rows).toHaveLength(2);

      const fan1Entry = entriesRes.rows.find((row) => row.user_id === fan1.id);
      const fan2Entry = entriesRes.rows.find((row) => row.user_id === fan2.id);

      expect(fan1Entry).toMatchObject({ points: 10, exact_count: 1 });
      expect(fan2Entry).toMatchObject({ points: 3, exact_count: 0 });
    });
  });

  describe("6. Leaderboard contract, tie-breaking, round isolation & privacy", () => {
    it("returns { matchId, roundNo, entries } with tied ranks (1, 1, 3), no private fields, and isolates round 2", async () => {
      // Seed Round 1 leaderboard with a tie at rank 1 (fan1 & fan2 both 10 pts, 1 exact; fan3 3 pts, 0 exact).
      await pool.query(
        `INSERT INTO leaderboard_entries (id, round_id, user_id, points, exact_count)
         VALUES ($1, $4, $5, 10, 1),
                ($2, $4, $6, 10, 1),
                ($3, $4, $7, 3, 0)`,
        [
          randomUUID(),
          randomUUID(),
          randomUUID(),
          leaderboardMatch.roundId,
          fan1.id,
          fan2.id,
          fan3.id,
        ],
      );

      const round1Res = await request(app.getHttpServer())
        .get(`/api/matches/${leaderboardMatch.matchId}/leaderboard`)
        .expect(200);

      const round1Body = round1Res.body as LeaderboardResponse;
      expect(round1Body.matchId).toBe(leaderboardMatch.matchId);
      expect(round1Body.roundNo).toBe(1);
      expect(Array.isArray(round1Body.entries)).toBe(true);
      expect(round1Body.entries).toHaveLength(3);
      expect(round1Body.entries.map((entry) => entry.rank)).toEqual([1, 1, 3]);
      expect(round1Body.entries.map((entry) => entry.points)).toEqual([
        10, 10, 3,
      ]);

      assertNoPrivateFieldsDeep(round1Body);

      // Transition match to Round 2 and verify Round 1 points do NOT leak into Round 2.
      await pool.query(
        `UPDATE match_rounds
         SET status = 'completed', completed_at = NOW(), result = 'Test round complete'
         WHERE id = $1`,
        [leaderboardMatch.roundId],
      );
      const round2Id = randomUUID();
      await pool.query(
        `INSERT INTO match_rounds (id, match_id, round_no, status, started_at)
         VALUES ($1, $2, 2, 'active', NOW())`,
        [round2Id, leaderboardMatch.matchId],
      );

      const round2Res = await request(app.getHttpServer())
        .get(`/api/matches/${leaderboardMatch.matchId}/leaderboard`)
        .expect(200);

      const round2Body = round2Res.body as LeaderboardResponse;
      expect(round2Body.matchId).toBe(leaderboardMatch.matchId);
      expect(round2Body.roundNo).toBe(2);
      expect(round2Body.entries).toEqual([]);
      assertNoPrivateFieldsDeep(round2Body);
    });
  });

  describe("7. M4 maxOvers boundary & next-innings eligibility", () => {
    it("rejects over maxOvers + 1, closes eligibility once final over starts, and opens over 1 for innings 2", async () => {
      const matchesResInitial = await request(app.getHttpServer())
        .get("/api/matches")
        .expect(200);
      const initialMatches = (
        matchesResInitial.body as {
          matches: Array<{
            id: string;
            maxOvers?: number;
            predictionEligibility?: {
              roundNo: number;
              innings: number;
              over: number;
              open: boolean;
            } | null;
          }>;
        }
      ).matches;
      const initialEntry = initialMatches.find(
        (m) => m.id === maxOversMatch.matchId,
      );
      expect(initialEntry?.maxOvers).toBe(20);
      expect(initialEntry?.predictionEligibility).toEqual({
        roundNo: 1,
        innings: 1,
        over: 1,
        open: true,
      });

      // Submitting over 21 in a 20-over innings must be rejected with 400.
      await request(app.getHttpServer())
        .post(`/api/matches/${maxOversMatch.matchId}/predictions`)
        .set("Authorization", `Bearer ${fan1.token}`)
        .send({ innings: 1, over: 21, bucket: "6-10" })
        .expect(400);

      // Complete overs 1–19 and start the final over (over 20) of innings 1.
      for (let overNo = 1; overNo <= 19; overNo += 1) {
        if (overNo === 1) {
          await pool.query(
            `UPDATE overs
             SET runs = 6, legal_balls = 6, started_at = NOW() - INTERVAL '2 minutes', closed_at = NOW() - INTERVAL '1 minute', status = 'closed'
             WHERE id = $1`,
            [maxOversMatch.over1Id],
          );
        } else {
          await pool.query(
            `INSERT INTO overs (id, innings_id, over_no, runs, legal_balls, started_at, closed_at, status)
             VALUES ($1, $2, $3, 6, 6, NOW() - INTERVAL '2 minutes', NOW() - INTERVAL '1 minute', 'closed')`,
            [randomUUID(), maxOversMatch.inningsId, overNo],
          );
        }
      }
      await pool.query(
        `UPDATE innings SET runs = 114, legal_balls = 114 WHERE id = $1`,
        [maxOversMatch.inningsId],
      );
      await pool.query(
        `INSERT INTO overs (id, innings_id, over_no, runs, legal_balls, started_at, status)
         VALUES ($1, $2, 20, 0, 0, NOW(), 'active')`,
        [randomUUID(), maxOversMatch.inningsId],
      );

      // Once the final over starts, GET /api/matches must report open === false and never over 21.
      const finalOverMatchesRes = await request(app.getHttpServer())
        .get("/api/matches")
        .expect(200);
      const finalOverEntry = (
        finalOverMatchesRes.body as {
          matches: Array<{
            id: string;
            maxOvers?: number;
            predictionEligibility?: {
              roundNo: number;
              innings: number;
              over: number;
              open: boolean;
            } | null;
          }>;
        }
      ).matches.find((m) => m.id === maxOversMatch.matchId);
      expect(finalOverEntry?.predictionEligibility).toEqual({
        roundNo: 1,
        innings: 1,
        over: 20,
        open: false,
      });

      // Over 20 (already started) returns 409 Conflict; over 21 (beyond maxOvers) returns 400 Bad Request.
      await request(app.getHttpServer())
        .post(`/api/matches/${maxOversMatch.matchId}/predictions`)
        .set("Authorization", `Bearer ${fan1.token}`)
        .send({ innings: 1, over: 20, bucket: "6-10" })
        .expect(409);

      await request(app.getHttpServer())
        .post(`/api/matches/${maxOversMatch.matchId}/predictions`)
        .set("Authorization", `Bearer ${fan1.token}`)
        .send({ innings: 1, over: 21, bucket: "6-10" })
        .expect(400);

      // Advance innings 1 to completion and open innings 2 (before ball 1).
      await pool.query(
        `UPDATE overs SET status = 'closed', closed_at = NOW(), legal_balls = 6, runs = 6
         WHERE innings_id = $1 AND over_no = 20`,
        [maxOversMatch.inningsId],
      );
      await pool.query(
        `UPDATE innings SET status = 'completed', runs = 120, legal_balls = 120 WHERE id = $1`,
        [maxOversMatch.inningsId],
      );
      const innings2Id = randomUUID();
      await pool.query(
        `INSERT INTO innings (id, round_id, innings_no, batting_team_id, runs, wickets, legal_balls, target, status)
         VALUES ($1, $2, 2, $3, 0, 0, 0, 121, 'active')`,
        [innings2Id, maxOversMatch.roundId, maxOversMatch.awayTeamId],
      );
      await pool.query(
        `INSERT INTO overs (id, innings_id, over_no, runs, legal_balls, status)
         VALUES ($1, $2, 1, 0, 0, 'upcoming')`,
        [randomUUID(), innings2Id],
      );

      // Immediately after innings 2 opens, over 1 is eligible and accepted (201).
      const inn2MatchesRes = await request(app.getHttpServer())
        .get("/api/matches")
        .expect(200);
      const inn2Entry = (
        inn2MatchesRes.body as {
          matches: Array<{
            id: string;
            maxOvers?: number;
            predictionEligibility?: {
              roundNo: number;
              innings: number;
              over: number;
              open: boolean;
            } | null;
          }>;
        }
      ).matches.find((m) => m.id === maxOversMatch.matchId);
      expect(inn2Entry?.predictionEligibility).toEqual({
        roundNo: 1,
        innings: 2,
        over: 1,
        open: true,
      });

      const predRes = await request(app.getHttpServer())
        .post(`/api/matches/${maxOversMatch.matchId}/predictions`)
        .set("Authorization", `Bearer ${fan1.token}`)
        .send({ innings: 2, over: 1, bucket: "0-5" })
        .expect(201);

      expect(
        (predRes.body as { prediction: Record<string, unknown> }).prediction,
      ).toMatchObject({
        matchId: maxOversMatch.matchId,
        roundNo: 1,
        innings: 2,
        over: 1,
        bucket: "0-5",
      });
    });
  });
});
