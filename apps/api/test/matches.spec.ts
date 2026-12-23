import { type INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { createApplication } from "../src/app";
import { MatchesService } from "../src/modules/matches/matches.service";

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

interface MatchListItem {
  id: string;
  [key: string]: unknown;
}

interface MatchesResponse {
  matches: MatchListItem[];
}

interface BallRecord {
  type: string;
  matchId: string;
  seq: number;
  round: number;
  innings: number;
  over: number;
  ball: number;
  runs: number;
  isLegal: boolean;
  isWicket: boolean;
  [key: string]: unknown;
}

interface BallsResponse {
  balls: BallRecord[];
}

interface SeededMatchFixture {
  matchId: string;
  homeTeamId: string;
  awayTeamId: string;
}

interface RoundRow {
  id: string;
  round_no: number;
  status: string;
  result: string | null;
}

interface BallRow {
  seq: string;
  round_no: number;
}

interface OutboxRow {
  event_type: string;
  destination: string;
  payload: Record<string, unknown>;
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
  return `sim_test_${randomUUID()}@example.com`;
}

async function seedSyntheticMatch(pool: Pool): Promise<SeededMatchFixture> {
  const suffix = randomUUID().slice(0, 8);
  const matchId = `sim_test_${suffix}`;
  const homeTeamId = `sim_home_${suffix}`;
  const awayTeamId = `sim_away_${suffix}`;

  await pool.query(
    `INSERT INTO teams (id, name, short_name)
     VALUES ($1, $2, $3), ($4, $5, $6)`,
    [
      homeTeamId,
      `Sim Home ${suffix}`,
      "SHM",
      awayTeamId,
      `Sim Away ${suffix}`,
      "SAW",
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

describe("Phase 5 Always-Live Ball Simulator and Match API contract", () => {
  let pool: Pool;
  let app: INestApplication;
  let rolloverApp: INestApplication;
  let fanToken: string;
  let adminToken: string;
  const createdEmails: string[] = [];
  const createdMatches: SeededMatchFixture[] = [];

  let mainMatch: SeededMatchFixture;
  let rolloverMatch: SeededMatchFixture;
  let concurrencyMatch: SeededMatchFixture;

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DATABASE_URL });

    mainMatch = await seedSyntheticMatch(pool);
    createdMatches.push(mainMatch);
    rolloverMatch = await seedSyntheticMatch(pool);
    createdMatches.push(rolloverMatch);
    concurrencyMatch = await seedSyntheticMatch(pool);
    createdMatches.push(concurrencyMatch);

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

    rolloverApp = await createApplication({
      DATABASE_URL: TEST_DATABASE_URL,
      REDIS_URL: TEST_REDIS_URL,
      CORS_ORIGINS: "http://localhost:3000",
      LOG_LEVEL: "silent",
      JWT_SECRET: TEST_JWT_SECRET,
      ADMIN_PROVISION_SECRET: TEST_ADMIN_PROVISION_SECRET,
      SIMULATOR_ENABLED: "false",
      COMMENTARY_WORKER_ENABLED: "false",
      REDIS_PUBSUB_ENABLED: "false",
      MATCH_MAX_OVERS: "1",
    });
    await rolloverApp.init();

    const fanEmail = makeSyntheticEmail();
    createdEmails.push(fanEmail.toLowerCase());
    const fanRes = await request(app.getHttpServer())
      .post("/api/auth/signup")
      .send({
        name: "Sim Test Fan",
        email: fanEmail,
        password: TEST_PASSWORD,
      })
      .expect(201);
    fanToken = (fanRes.body as AuthResponse).token;

    const adminEmail = makeSyntheticEmail();
    createdEmails.push(adminEmail.toLowerCase());
    await request(app.getHttpServer())
      .post("/api/auth/admin/provision")
      .set("x-admin-provision-secret", TEST_ADMIN_PROVISION_SECRET)
      .send({
        name: "Sim Test Admin",
        email: adminEmail,
        password: TEST_PASSWORD,
      })
      .expect(200);

    const adminLoginRes = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({
        email: adminEmail,
        password: TEST_PASSWORD,
      })
      .expect(200);
    adminToken = (adminLoginRes.body as AuthResponse).token;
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
      await rolloverApp?.close();
      await app?.close();
      await pool?.end();
    }
  });

  describe("GET /api/matches", () => {
    it("returns 200 with { matches } including the synthetic match and demo if seeded", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/matches")
        .expect(200);

      const body = res.body as MatchesResponse;
      expect(Array.isArray(body.matches)).toBe(true);
      const matchIds = body.matches.map((m) => m.id);
      expect(matchIds).toContain(mainMatch.matchId);

      const demoResult = await pool.query<{ id: string }>(
        "SELECT id FROM matches WHERE id = 'demo'",
      );
      if (demoResult.rows.length > 0) {
        expect(matchIds).toContain("demo");
      }
    });
  });

  describe("GET /api/matches/:id/balls", () => {
    it("returns 200 with { balls: [] } initially for a fresh match", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/matches/${mainMatch.matchId}/balls?since=0`)
        .expect(200);

      expect(res.body).toEqual({ balls: [] });
    });

    it.each([
      "-1",
      "abc",
      "1.5",
      "",
      "9007199254740992",
      "99999999999999999999",
    ])("returns 400 for invalid since cursor (%s)", async (badCursor) => {
      await request(app.getHttpServer())
        .get(`/api/matches/${mainMatch.matchId}/balls?since=${badCursor}`)
        .expect(400);
    });

    it("returns 404 for an unknown match", async () => {
      await request(app.getHttpServer())
        .get("/api/matches/nonexistent_match_id_xyz/balls?since=0")
        .expect(404);
    });
  });

  describe("POST /api/matches/:id/simulate authorization and persistence", () => {
    it("returns 401 when unauthenticated", async () => {
      await request(app.getHttpServer())
        .post(`/api/matches/${mainMatch.matchId}/simulate`)
        .expect(401);
    });

    it("returns 403 for a valid fan bearer token", async () => {
      await request(app.getHttpServer())
        .post(`/api/matches/${mainMatch.matchId}/simulate`)
        .set("Authorization", `Bearer ${fanToken}`)
        .expect(403);
    });

    it("returns 200 for an admin token, advancing seq: 1 in balls and outbox_events", async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/matches/${mainMatch.matchId}/simulate`)
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(200);

      expect(res.body).toBeDefined();

      const ballsResult = await pool.query<{ seq: string }>(
        "SELECT seq FROM balls WHERE match_id = $1 ORDER BY seq ASC",
        [mainMatch.matchId],
      );
      expect(ballsResult.rows).toHaveLength(1);
      expect(Number(ballsResult.rows[0]?.seq)).toBe(1);

      const outboxResult = await pool.query<OutboxRow>(
        `SELECT event_type, destination, payload
         FROM outbox_events
         WHERE match_id = $1 AND event_type = 'ball' AND destination = 'realtime.v2'`,
        [mainMatch.matchId],
      );
      expect(outboxResult.rows).toHaveLength(1);
      const commentaryRows = await pool.query<OutboxRow>(
        `SELECT event_type, destination, payload FROM outbox_events
         WHERE match_id = $1 AND destination = 'commentary.v2'`,
        [mainMatch.matchId],
      );
      expect(commentaryRows.rows).toHaveLength(1);
      expect(commentaryRows.rows[0]?.payload).toEqual(
        outboxResult.rows[0]?.payload,
      );
    });
  });

  describe("Sequential advancement and cursor replay", () => {
    it("advances to 5 deliveries and replays strictly greater seq values", async () => {
      // Delivery seq 1 was already committed in the previous test.
      for (let i = 0; i < 4; i += 1) {
        await request(app.getHttpServer())
          .post(`/api/matches/${mainMatch.matchId}/simulate`)
          .set("Authorization", `Bearer ${adminToken}`)
          .expect(200);
      }

      const allRes = await request(app.getHttpServer())
        .get(`/api/matches/${mainMatch.matchId}/balls?since=0`)
        .expect(200);
      const allBody = allRes.body as BallsResponse;
      expect(allBody.balls.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5]);

      const replayRes = await request(app.getHttpServer())
        .get(`/api/matches/${mainMatch.matchId}/balls?since=3`)
        .expect(200);
      const replayBody = replayRes.body as BallsResponse;
      expect(replayBody.balls.map((b) => b.seq)).toEqual([4, 5]);

      const emptyRes = await request(app.getHttpServer())
        .get(`/api/matches/${mainMatch.matchId}/balls?since=5`)
        .expect(200);
      expect(emptyRes.body).toEqual({ balls: [] });
    });
  });

  describe("Round rollover and monotonic seq continuity", () => {
    it("rolls over from round 1 to round 2 without resetting seq", async () => {
      const maxDeliveries = 60;
      let sawRound2Active = false;

      for (let step = 0; step < maxDeliveries; step += 1) {
        await request(rolloverApp.getHttpServer())
          .post(`/api/matches/${rolloverMatch.matchId}/simulate`)
          .set("Authorization", `Bearer ${adminToken}`)
          .expect(200);

        const roundsResult = await pool.query<RoundRow>(
          `SELECT id, round_no, status, result
           FROM match_rounds
           WHERE match_id = $1
           ORDER BY round_no ASC`,
          [rolloverMatch.matchId],
        );

        const round2 = roundsResult.rows.find((r) => r.round_no === 2);
        if (round2?.status === "active") {
          sawRound2Active = true;
          break;
        }
      }

      expect(sawRound2Active).toBe(true);

      const roundsResult = await pool.query<RoundRow>(
        `SELECT id, round_no, status, result
         FROM match_rounds
         WHERE match_id = $1
         ORDER BY round_no ASC`,
        [rolloverMatch.matchId],
      );
      const round1 = roundsResult.rows.find((r) => r.round_no === 1);
      const round2 = roundsResult.rows.find((r) => r.round_no === 2);
      expect(round1?.status).toBe("completed");
      expect(round1?.result).toBeTruthy();
      expect(round2?.status).toBe("active");

      // Ensure at least one ball is committed in Round 2.
      const existingRound2Balls = await pool.query<BallRow>(
        `SELECT b.seq, r.round_no
         FROM balls b
         JOIN overs o ON b.over_id = o.id
         JOIN innings i ON o.innings_id = i.id
         JOIN match_rounds r ON i.round_id = r.id
         WHERE b.match_id = $1 AND r.round_no = 2
         ORDER BY b.seq ASC`,
        [rolloverMatch.matchId],
      );
      if (existingRound2Balls.rows.length === 0) {
        await request(rolloverApp.getHttpServer())
          .post(`/api/matches/${rolloverMatch.matchId}/simulate`)
          .set("Authorization", `Bearer ${adminToken}`)
          .expect(200);
      }

      const allBallRows = await pool.query<BallRow>(
        `SELECT b.seq, r.round_no
         FROM balls b
         JOIN overs o ON b.over_id = o.id
         JOIN innings i ON o.innings_id = i.id
         JOIN match_rounds r ON i.round_id = r.id
         WHERE b.match_id = $1
         ORDER BY b.seq ASC`,
        [rolloverMatch.matchId],
      );
      const round1Seqs = allBallRows.rows
        .filter((row) => row.round_no === 1)
        .map((row) => Number(row.seq));
      const round2Seqs = allBallRows.rows
        .filter((row) => row.round_no === 2)
        .map((row) => Number(row.seq));

      expect(round1Seqs.length).toBeGreaterThan(0);
      expect(round2Seqs.length).toBeGreaterThan(0);

      const lastRound1Seq = round1Seqs[round1Seqs.length - 1] ?? 0;
      expect(round2Seqs[0]).toBe(lastRound1Seq + 1);

      const historyRes = await request(rolloverApp.getHttpServer())
        .get(`/api/matches/${rolloverMatch.matchId}/balls?since=0`)
        .expect(200);
      const historyBody = historyRes.body as BallsResponse;
      expect(historyBody.balls.length).toBe(allBallRows.rows.length);

      for (let i = 0; i < historyBody.balls.length; i += 1) {
        expect(historyBody.balls[i]?.seq).toBe(i + 1);
      }
    });
  });

  describe("Competing scheduler concurrency", () => {
    it("keeps the persisted over limit through both innings after configuration changes", async () => {
      const fixture = await seedSyntheticMatch(pool);
      createdMatches.push(fixture);
      const simulator = app.get(MatchesService);
      for (let ball = 0; ball < 6; ball += 1) {
        const outcome = await simulator.advanceDelivery(fixture.matchId, {
          maxOvers: ball === 0 ? 1 : 20,
          delivery: { batRuns: 1, extraRuns: 0, isWicket: false },
        });
        expect(outcome.advanced).toBe(true);
      }
      const { matches } = await simulator.listMatches();
      const current = matches.find((match) => match.id === fixture.matchId);
      expect(current?.maxOvers).toBe(1);
      expect(current?.predictionEligibility).toEqual({
        roundNo: 1,
        innings: 2,
        over: 1,
        open: true,
      });
    });

    it("allows exactly one concurrent tick to advance when enforceDueSlot is true", async () => {
      await pool.query(
        `UPDATE matches
         SET next_due_at = NOW() - INTERVAL '5 seconds'
         WHERE id = $1`,
        [concurrencyMatch.matchId],
      );

      const simulator = app.get(MatchesService);
      const [first, second] = await Promise.all([
        simulator.advanceDelivery(concurrencyMatch.matchId, {
          enforceDueSlot: true,
        }),
        simulator.advanceDelivery(concurrencyMatch.matchId, {
          enforceDueSlot: true,
        }),
      ]);

      const outcomes = [first, second];
      const advancedCount = outcomes.filter((o) => o.advanced).length;
      const skippedCount = outcomes.filter((o) => !o.advanced).length;
      expect(advancedCount).toBe(1);
      expect(skippedCount).toBe(1);

      const ballsResult = await pool.query<{ seq: string }>(
        "SELECT seq FROM balls WHERE match_id = $1",
        [concurrencyMatch.matchId],
      );
      expect(ballsResult.rows).toHaveLength(1);
      expect(Number(ballsResult.rows[0]?.seq)).toBe(1);
    });
  });
});
