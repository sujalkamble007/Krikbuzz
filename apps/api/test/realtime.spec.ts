import { type INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { Pool } from "pg";
import { WebSocket } from "ws";
import { createApplication } from "../src/app";
import { MatchesService } from "../src/modules/matches/matches.service";
import type { BallEventPayload } from "../src/modules/matches/matches.types";
import { RealtimeHubService } from "../src/modules/realtime/realtime-hub.service";

const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://krikbuzz:krikbuzz_local@127.0.0.1:15432/krikbuzz";
const TEST_REDIS_URL = process.env.REDIS_URL ?? "redis://127.0.0.1:16379";
const TEST_JWT_SECRET = "test_only_jwt_secret_for_jest_suites_1234567890";

interface SeededMatchFixture {
  matchId: string;
  homeTeamId: string;
  awayTeamId: string;
}

interface ClientCapture {
  socket: WebSocket;
  received: BallEventPayload[];
  latenciesMs: number[];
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

async function seedSyntheticMatch(pool: Pool): Promise<SeededMatchFixture> {
  const suffix = randomUUID().slice(0, 8);
  const matchId = `ws_test_${suffix}`;
  const homeTeamId = `ws_home_${suffix}`;
  const awayTeamId = `ws_away_${suffix}`;

  await pool.query(
    `INSERT INTO teams (id, name, short_name)
     VALUES ($1, $2, $3), ($4, $5, $6)`,
    [
      homeTeamId,
      `WS Home ${suffix}`,
      "WHM",
      awayTeamId,
      `WS Away ${suffix}`,
      "WAW",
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

function makeSyntheticBall(matchId: string, seq: number): BallEventPayload {
  const over = Math.floor((seq - 1) / 6) + 1;
  const ballInOver = ((seq - 1) % 6) + 1;
  const oversText = `${Math.floor(seq / 6)}.${seq % 6}`;

  return {
    type: "ball",
    seq,
    matchId,
    roundNo: 1,
    innings: 1,
    over,
    ball: ballInOver,
    batRuns: 1,
    extraRuns: 0,
    extraType: null,
    isLegal: true,
    isWicket: false,
    dismissalKind: null,
    score: {
      runs: seq,
      wickets: 0,
      overs: oversText,
      runRate: 6,
    },
    createdAt: new Date().toISOString(),
  };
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

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) {
    return 0;
  }
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[index] ?? 0;
}

describe("Phase 6 Real-Time WebSocket Infrastructure", () => {
  let pool: Pool;
  let app: INestApplication;
  let wsBaseUrl: string;
  let hub: RealtimeHubService;
  let matchesService: MatchesService;

  const createdMatches: SeededMatchFixture[] = [];
  let loadMatch: SeededMatchFixture;
  let replayMatch: SeededMatchFixture;
  let cleanupMatch: SeededMatchFixture;

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DATABASE_URL });

    loadMatch = await seedSyntheticMatch(pool);
    createdMatches.push(loadMatch);
    replayMatch = await seedSyntheticMatch(pool);
    createdMatches.push(replayMatch);
    cleanupMatch = await seedSyntheticMatch(pool);
    createdMatches.push(cleanupMatch);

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

    const serverAddress = app.getHttpServer().address() as AddressInfo;
    wsBaseUrl = `ws://127.0.0.1:${serverAddress.port}`;
    hub = app.get(RealtimeHubService);
    matchesService = app.get(MatchesService);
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

  it("fans out 100 consecutive balls to 50 concurrent clients with 0 missing, 0 duplicates, 0 out-of-order, and max latency < 1000ms", async () => {
    const CLIENT_COUNT = 50;
    const BALL_COUNT = 100;
    const sendTimestamps = new Map<number, number>();
    const captures: ClientCapture[] = [];

    try {
      for (let i = 0; i < CLIENT_COUNT; i += 1) {
        const socket = new WebSocket(
          `${wsBaseUrl}/ws?matchId=${loadMatch.matchId}&since=0`,
          { origin: "http://localhost:3000" },
        );
        const capture: ClientCapture = {
          socket,
          received: [],
          latenciesMs: [],
        };
        socket.on("message", (raw) => {
          const receivedAt = Date.now();
          const parsed = JSON.parse(raw.toString()) as BallEventPayload;
          capture.received.push(parsed);
          const sentAt = sendTimestamps.get(parsed.seq);
          if (sentAt !== undefined) {
            capture.latenciesMs.push(receivedAt - sentAt);
          }
        });
        captures.push(capture);
      }

      await Promise.all(captures.map((c) => waitForOpen(c.socket)));

      // Ensure all 50 sockets have transitioned into the room before broadcasting.
      await waitForCondition(
        () => (hub.getStats().rooms[loadMatch.matchId] ?? 0) === CLIENT_COUNT,
        5_000,
        "all 50 clients registered in match room",
      );

      for (let seq = 1; seq <= BALL_COUNT; seq += 1) {
        const ball = makeSyntheticBall(loadMatch.matchId, seq);
        sendTimestamps.set(seq, Date.now());
        hub.broadcastBall(loadMatch.matchId, ball);
      }

      await waitForCondition(
        () => captures.every((c) => c.received.length >= BALL_COUNT),
        10_000,
        "all 50 clients to receive all 100 balls",
      );

      // Brief grace period to surface any stray duplicate frames.
      await new Promise((resolve) => setTimeout(resolve, 100));

      const allLatencies: number[] = [];
      let totalReceipts = 0;

      for (let i = 0; i < captures.length; i += 1) {
        const capture = captures[i];
        if (!capture) {
          continue;
        }
        const seen = new Set<number>();
        let duplicates = 0;
        let outOfOrder = 0;
        let prevSeq = 0;

        for (const frame of capture.received) {
          expect(frame.type).toBe("ball");
          expect(Number.isInteger(frame.seq)).toBe(true);

          if (seen.has(frame.seq)) {
            duplicates += 1;
          } else {
            seen.add(frame.seq);
          }

          if (frame.seq <= prevSeq) {
            outOfOrder += 1;
          }
          prevSeq = frame.seq;
        }

        let missing = 0;
        for (let seq = 1; seq <= BALL_COUNT; seq += 1) {
          if (!seen.has(seq)) {
            missing += 1;
          }
        }

        expect(capture.received).toHaveLength(BALL_COUNT);
        expect(missing).toBe(0);
        expect(duplicates).toBe(0);
        expect(outOfOrder).toBe(0);

        totalReceipts += capture.received.length;
        allLatencies.push(...capture.latenciesMs);
      }

      expect(totalReceipts).toBe(CLIENT_COUNT * BALL_COUNT);

      allLatencies.sort((a, b) => a - b);
      const p50 = percentile(allLatencies, 50);
      const p95 = percentile(allLatencies, 95);
      const max = allLatencies[allLatencies.length - 1] ?? 0;

      console.info(
        `[50x100 WS Fan-Out] receipts=${totalReceipts} p50=${p50}ms p95=${p95}ms max=${max}ms`,
      );
      expect(max).toBeLessThan(1_000);
    } finally {
      await Promise.all(captures.map((c) => closeSocket(c.socket)));
    }
  }, 30_000);

  it("replays missed persisted balls strictly before live frames and deduplicates overlapping deliveries", async () => {
    for (let i = 0; i < 10; i += 1) {
      const outcome = await matchesService.advanceDelivery(replayMatch.matchId);
      expect(outcome.advanced).toBe(true);
    }

    const receivedSeqs: number[] = [];
    const socket = new WebSocket(
      `${wsBaseUrl}/ws?matchId=${replayMatch.matchId}&since=5`,
      { origin: "http://localhost:3000" },
    );

    socket.on("message", (raw) => {
      const frame = JSON.parse(raw.toString()) as BallEventPayload;
      expect(frame.type).toBe("ball");
      expect(Number.isInteger(frame.seq)).toBe(true);
      receivedSeqs.push(frame.seq);
    });

    try {
      await waitForOpen(socket);

      // Broadcast overlapping duplicate (seq 8), new live balls (11, 12), and duplicate live (11).
      hub.broadcastBall(
        replayMatch.matchId,
        makeSyntheticBall(replayMatch.matchId, 8),
      );
      hub.broadcastBall(
        replayMatch.matchId,
        makeSyntheticBall(replayMatch.matchId, 11),
      );
      hub.broadcastBall(
        replayMatch.matchId,
        makeSyntheticBall(replayMatch.matchId, 11),
      );
      hub.broadcastBall(
        replayMatch.matchId,
        makeSyntheticBall(replayMatch.matchId, 12),
      );

      await waitForCondition(
        () => receivedSeqs.includes(12),
        5_000,
        "client to receive replayed and live deliveries through seq 12",
      );

      // Allow any erroneous duplicate or late frames to arrive before asserting.
      await new Promise((resolve) => setTimeout(resolve, 150));

      expect(receivedSeqs).toEqual([6, 7, 8, 9, 10, 11, 12]);
    } finally {
      await closeSocket(socket);
    }
  }, 15_000);

  it("pages long socket history before queued live balls without duplicates", async () => {
    const history = Array.from({ length: 300 }, (_, i) =>
      makeSyntheticBall(cleanupMatch.matchId, i + 1),
    );
    const read = jest
      .spyOn(matchesService, "getBallsSince")
      .mockImplementation(async (_id, since, limit) => {
        if (since === "0") {
          hub.broadcastBall(
            cleanupMatch.matchId,
            makeSyntheticBall(cleanupMatch.matchId, 301),
          );
        }
        return {
          balls: history
            .filter((ball) => ball.seq > Number(since ?? "0"))
            .slice(0, limit),
        };
      });
    const received: number[] = [];
    const socket = new WebSocket(
      `${wsBaseUrl}/ws?matchId=${cleanupMatch.matchId}&since=0`,
      { origin: "http://localhost:3000" },
    );
    socket.on("message", (raw) => {
      const frame = JSON.parse(raw.toString()) as BallEventPayload;
      if (frame.type === "ball") received.push(frame.seq);
    });
    try {
      await waitForOpen(socket);
      await waitForCondition(
        () => received.includes(301),
        5000,
        "all history pages and live ball",
      );
      expect(received).toEqual(Array.from({ length: 301 }, (_, i) => i + 1));
      expect(read.mock.calls.map(([, since, limit]) => [since, limit])).toEqual(
        [
          ["0", 128],
          ["128", 128],
          ["256", 128],
        ],
      );
    } finally {
      read.mockRestore();
      await closeSocket(socket);
    }
  });

  it("removes disconnected clients and cleans up empty room entries", async () => {
    const CLIENT_COUNT = 5;
    const sockets: WebSocket[] = [];

    try {
      for (let i = 0; i < CLIENT_COUNT; i += 1) {
        const socket = new WebSocket(
          `${wsBaseUrl}/ws?matchId=${cleanupMatch.matchId}&since=0`,
          { origin: "http://localhost:3000" },
        );
        sockets.push(socket);
      }

      await Promise.all(sockets.map((s) => waitForOpen(s)));

      await waitForCondition(
        () => hub.getStats().rooms[cleanupMatch.matchId] === CLIENT_COUNT,
        5_000,
        "5 clients connected to cleanup match room",
      );

      await Promise.all(sockets.map((s) => closeSocket(s)));

      await waitForCondition(
        () => {
          const stats = hub.getStats();
          return (
            stats.totalClients === 0 && !(cleanupMatch.matchId in stats.rooms)
          );
        },
        5_000,
        "hub stats to report 0 totalClients and removed room entry",
      );

      const stats = hub.getStats();
      expect(stats.totalClients).toBe(0);
      expect(stats.rooms[cleanupMatch.matchId]).toBeUndefined();
    } finally {
      await Promise.all(sockets.map((s) => closeSocket(s)));
    }
  });
});
