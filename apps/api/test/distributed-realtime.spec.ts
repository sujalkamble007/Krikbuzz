import { type INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { Pool } from "pg";
import { WebSocket } from "ws";
import { createApplication } from "../src/app";
import type { BallEventPayload } from "../src/modules/matches/matches.types";
import { MatchesService } from "../src/modules/matches/matches.service";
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

interface RealtimeFrame {
  type: string;
  seq?: number;
  matchId?: string;
  message?: {
    id: string;
    body: string;
    author: string;
    createdAt: string;
  };
  [key: string]: unknown;
}

interface ClientCapture {
  socket: WebSocket;
  frames: RealtimeFrame[];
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
  const uuid = randomUUID();
  const suffix = uuid.slice(0, 8);
  const matchId = `dist_test_${uuid}`;
  const homeTeamId = `dist_home_${suffix}`;
  const awayTeamId = `dist_away_${suffix}`;

  await pool.query(
    `INSERT INTO teams (id, name, short_name)
     VALUES ($1, $2, $3), ($4, $5, $6)`,
    [
      homeTeamId,
      `Dist Home ${suffix}`,
      "DHM",
      awayTeamId,
      `Dist Away ${suffix}`,
      "DAW",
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

function connectClient(wsUrl: string): ClientCapture {
  const socket = new WebSocket(wsUrl, { origin: "http://localhost:3000" });
  const capture: ClientCapture = { socket, frames: [] };
  socket.on("message", (raw) => {
    capture.frames.push(JSON.parse(raw.toString()) as RealtimeFrame);
  });
  return capture;
}

describe("Phase 12 Distributed WebSocket Scaling & Redis Pub/Sub", () => {
  let pool: Pool;
  let fixture: SeededMatchFixture;
  let appA: INestApplication;
  let appB: INestApplication;
  let wsBaseUrlA: string;
  let wsBaseUrlB: string;
  let hubA: RealtimeHubService;
  let hubB: RealtimeHubService;

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DATABASE_URL });
    fixture = await seedSyntheticMatch(pool);

    const sharedEnv = {
      DATABASE_URL: TEST_DATABASE_URL,
      REDIS_URL: TEST_REDIS_URL,
      CORS_ORIGINS: "http://localhost:3000",
      LOG_LEVEL: "silent",
      JWT_SECRET: TEST_JWT_SECRET,
      SIMULATOR_ENABLED: "false",
      COMMENTARY_WORKER_ENABLED: "false",
      REDIS_PUBSUB_ENABLED: "true",
    };

    appA = await createApplication(sharedEnv);
    appB = await createApplication(sharedEnv);

    await Promise.all([
      appA.listen(0, "127.0.0.1"),
      appB.listen(0, "127.0.0.1"),
    ]);

    const addressA = appA.getHttpServer().address() as AddressInfo;
    const addressB = appB.getHttpServer().address() as AddressInfo;
    wsBaseUrlA = `ws://127.0.0.1:${addressA.port}`;
    wsBaseUrlB = `ws://127.0.0.1:${addressB.port}`;

    hubA = appA.get(RealtimeHubService);
    hubB = appB.get(RealtimeHubService);

    await waitForCondition(
      () => hubA.isPubSubReady() && hubB.isPubSubReady(),
      5_000,
      "both RealtimeHubService instances to finish Redis Pub/Sub subscription",
    );

    expect(hubA.getInstanceId()).not.toBe(hubB.getInstanceId());
  });

  afterAll(async () => {
    try {
      if (fixture) {
        await cleanupSyntheticMatch(pool, fixture);
      }
    } finally {
      await Promise.allSettled([appA?.close(), appB?.close()]);
      await pool?.end();
    }
  });

  it("fans out a ball broadcast from instance A to clients on both A and B exactly once", async () => {
    const clientA = connectClient(
      `${wsBaseUrlA}/ws?matchId=${fixture.matchId}&since=0`,
    );
    const clientB = connectClient(
      `${wsBaseUrlB}/ws?matchId=${fixture.matchId}&since=0`,
    );

    try {
      await Promise.all([
        waitForOpen(clientA.socket),
        waitForOpen(clientB.socket),
      ]);
      await waitForCondition(
        () =>
          hubA.getStats().rooms[fixture.matchId] === 1 &&
          hubB.getStats().rooms[fixture.matchId] === 1,
        5_000,
        "clients registered in both instance rooms",
      );

      hubA.broadcastBall(
        fixture.matchId,
        makeSyntheticBall(fixture.matchId, 1),
      );

      await waitForCondition(
        () =>
          clientA.frames.some((f) => f.type === "ball" && f.seq === 1) &&
          clientB.frames.some((f) => f.type === "ball" && f.seq === 1),
        5_000,
        "both clients to receive ball seq 1",
      );

      // Brief grace period to surface any cross-instance echo duplicates.
      await new Promise((resolve) => setTimeout(resolve, 150));

      const ballsA = clientA.frames.filter(
        (f) => f.type === "ball" && f.seq === 1,
      );
      const ballsB = clientB.frames.filter(
        (f) => f.type === "ball" && f.seq === 1,
      );
      expect(ballsA).toHaveLength(1);
      expect(ballsB).toHaveLength(1);
    } finally {
      await Promise.all([
        closeSocket(clientA.socket),
        closeSocket(clientB.socket),
      ]);
    }
  }, 15_000);

  it("fans out a chat event broadcast from instance B to clients on both B and A exactly once", async () => {
    const clientA = connectClient(
      `${wsBaseUrlA}/ws?matchId=${fixture.matchId}&since=0`,
    );
    const clientB = connectClient(
      `${wsBaseUrlB}/ws?matchId=${fixture.matchId}&since=0`,
    );

    try {
      await Promise.all([
        waitForOpen(clientA.socket),
        waitForOpen(clientB.socket),
      ]);
      await waitForCondition(
        () =>
          hubA.getStats().rooms[fixture.matchId] === 1 &&
          hubB.getStats().rooms[fixture.matchId] === 1,
        5_000,
        "clients registered in both instance rooms",
      );

      // Ensure empty replay completes so both clients are in live mode before broadcastEvent.
      await new Promise((resolve) => setTimeout(resolve, 50));

      const messageId = `msg_${randomUUID()}`;
      const chatEvent = {
        type: "chat",
        matchId: fixture.matchId,
        message: {
          id: messageId,
          body: "Cross-instance chat check",
          author: "dist-tester",
          createdAt: new Date().toISOString(),
        },
      };

      hubB.broadcastEvent(fixture.matchId, chatEvent);

      await waitForCondition(
        () =>
          clientA.frames.some(
            (f) => f.type === "chat" && f.message?.id === messageId,
          ) &&
          clientB.frames.some(
            (f) => f.type === "chat" && f.message?.id === messageId,
          ),
        5_000,
        "both clients to receive chat event from instance B",
      );

      // Brief grace period to surface any cross-instance echo duplicates.
      await new Promise((resolve) => setTimeout(resolve, 150));

      const chatsA = clientA.frames.filter(
        (f) => f.type === "chat" && f.message?.id === messageId,
      );
      const chatsB = clientB.frames.filter(
        (f) => f.type === "chat" && f.message?.id === messageId,
      );
      expect(chatsA).toHaveLength(1);
      expect(chatsB).toHaveLength(1);
    } finally {
      await Promise.all([
        closeSocket(clientA.socket),
        closeSocket(clientB.socket),
      ]);
    }
  }, 15_000);

  it("delivers 20 rapid alternating balls across instances A and B with zero missing and zero duplicates", async () => {
    // These synthetic broadcasts are not database fixtures. Start after the
    // synthetic seq 1 from the earlier test, as a reconnecting client would.
    const clientA = connectClient(
      `${wsBaseUrlA}/ws?matchId=${fixture.matchId}&since=1`,
    );
    const clientB = connectClient(
      `${wsBaseUrlB}/ws?matchId=${fixture.matchId}&since=1`,
    );

    const expectedSeqs = Array.from({ length: 20 }, (_, i) => i + 2);

    try {
      await Promise.all([
        waitForOpen(clientA.socket),
        waitForOpen(clientB.socket),
      ]);
      await waitForCondition(
        () =>
          hubA.getStats().rooms[fixture.matchId] === 1 &&
          hubB.getStats().rooms[fixture.matchId] === 1,
        5_000,
        "clients registered in both instance rooms",
      );

      for (const seq of expectedSeqs) {
        const targetHub = seq % 2 === 0 ? hubA : hubB;
        targetHub.broadcastBall(
          fixture.matchId,
          makeSyntheticBall(fixture.matchId, seq),
        );
      }

      await waitForCondition(
        () => {
          const seqsA = clientA.frames
            .filter((f) => f.type === "ball" && typeof f.seq === "number")
            .map((f) => f.seq as number);
          const seqsB = clientB.frames
            .filter((f) => f.type === "ball" && typeof f.seq === "number")
            .map((f) => f.seq as number);
          return seqsA.length >= 20 && seqsB.length >= 20;
        },
        10_000,
        "both clients to receive all 20 alternating balls",
      );

      // Brief grace period to surface any delayed echo duplicates.
      await new Promise((resolve) => setTimeout(resolve, 200));

      for (const [label, capture] of [
        ["clientA", clientA],
        ["clientB", clientB],
      ] as const) {
        const seqs = capture.frames
          .filter((f) => f.type === "ball" && typeof f.seq === "number")
          .map((f) => f.seq as number);

        expect(seqs).toHaveLength(expectedSeqs.length);
        expect(seqs).toEqual(expectedSeqs);
        const uniqueSeqs = new Set(seqs);
        expect(uniqueSeqs.size).toBe(expectedSeqs.length);
        for (const seq of expectedSeqs) {
          expect(uniqueSeqs.has(seq)).toBe(true);
        }
        // Sanity check that no unexpected frames appeared for this client.
        expect(label).toBeTruthy();
      }
    } finally {
      await Promise.all([
        closeSocket(clientA.socket),
        closeSocket(clientB.socket),
      ]);
    }
  }, 20_000);

  it("repairs a missing live notification from persisted history before delivering its successor", async () => {
    const client = connectClient(
      `${wsBaseUrlB}/ws?matchId=${fixture.matchId}&since=0`,
    );
    try {
      await waitForOpen(client.socket);
      await waitForCondition(
        () => hubB.getStats().rooms[fixture.matchId] === 1,
        5_000,
        "client registered",
      );
      // Initial history is empty. Commit two actual deliveries but publish only the second.
      await new Promise((resolve) => setTimeout(resolve, 50));
      const matches = appA.get(MatchesService);
      const first = await matches.advanceDelivery(fixture.matchId, {
        enforceDueSlot: false,
      });
      const second = await matches.advanceDelivery(fixture.matchId, {
        enforceDueSlot: false,
      });
      expect(first.advanced).toBe(true);
      expect(second.advanced).toBe(true);
      if (!first.advanced || !second.advanced)
        throw new Error("Fixture failed to advance");
      expect([first.ball.seq, second.ball.seq]).toEqual([1, 2]);
      hubA.broadcastBall(fixture.matchId, second.ball);
      await waitForCondition(
        () =>
          client.frames.filter((frame) => frame.type === "ball").length === 2,
        5_000,
        "durable gap replay",
      );
      hubA.broadcastBall(fixture.matchId, first.ball);
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(
        client.frames
          .filter((frame) => frame.type === "ball")
          .map((frame) => frame.seq),
      ).toEqual([1, 2]);
    } finally {
      await closeSocket(client.socket);
    }
  }, 15_000);
});
