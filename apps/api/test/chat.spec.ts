import {
  type INestApplication,
  ServiceUnavailableException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import Redis from "ioredis";
import { Pool } from "pg";
import request from "supertest";
import { WebSocket } from "ws";
import { createApplication } from "../src/app";
import type {
  ChatEventPayload,
  ChatHistoryResponseDto,
  ChatMessageDto,
  ModerationProvider,
  ModerationResult,
} from "../src/modules/chat";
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
}

interface WsClientCapture {
  socket: WebSocket;
  chatEvents: ChatEventPayload[];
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

class ControlledModerationProvider implements ModerationProvider {
  private handler: (text: string) => Promise<ModerationResult> = async () => ({
    abusive: false,
    reason: "Allowed",
  });

  setHandler(handler: (text: string) => Promise<ModerationResult>): void {
    this.handler = handler;
  }

  reset(): void {
    this.handler = async () => ({ abusive: false, reason: "Allowed" });
  }

  moderate(text: string): Promise<ModerationResult> {
    return this.handler(text);
  }
}

function makeSyntheticEmail(): string {
  return `chat_user_${randomUUID()}@example.com`;
}

async function seedSyntheticMatch(
  pool: Pool,
  prefix: "chat_test_a" | "chat_test_b",
): Promise<SeededMatchFixture> {
  const suffix = randomUUID().slice(0, 8);
  const matchId = `${prefix}_${suffix}`;
  const homeTeamId = `${prefix}_home_${suffix}`;
  const awayTeamId = `${prefix}_away_${suffix}`;

  await pool.query(
    `INSERT INTO teams (id, name, short_name)
     VALUES ($1, $2, $3), ($4, $5, $6)`,
    [
      homeTeamId,
      `Chat Home ${suffix}`,
      "CHM",
      awayTeamId,
      `Chat Away ${suffix}`,
      "CAW",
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

async function signupSyntheticUser(
  app: INestApplication,
  name: string,
  createdEmails: string[],
  createdUserIds: string[],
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
  createdUserIds.push(body.user.id);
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
    chatEvents: [],
    rawFrames: [],
  };

  socket.on("message", (raw) => {
    const parsed: unknown = JSON.parse(raw.toString());
    capture.rawFrames.push(parsed);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "type" in parsed &&
      (parsed as { type?: unknown }).type === "chat"
    ) {
      capture.chatEvents.push(parsed as ChatEventPayload);
    }
  });

  await waitForOpen(socket);
  await waitForCondition(
    () => (hub.getStats().rooms[matchId] ?? 0) >= 1,
    5_000,
    `client registered in room ${matchId}`,
  );

  return capture;
}

describe("Phase 9 Fan Chat, Redis Rate Limit, AI Moderation & Room Isolation", () => {
  let pool: Pool;
  let redis: Redis;
  let app: INestApplication;
  let wsBaseUrl: string;
  let hub: RealtimeHubService;
  const moderationProvider = new ControlledModerationProvider();

  const createdMatches: SeededMatchFixture[] = [];
  const createdEmails: string[] = [];
  const createdUserIds: string[] = [];

  let matchA: SeededMatchFixture;
  let matchB: SeededMatchFixture;

  let validationUser: SyntheticUser;
  let rateLimitUser: SyntheticUser;
  let moderationUser: SyntheticUser;
  let outageUser: SyntheticUser;
  let isolationUser: SyntheticUser;
  let idempotencyUser: SyntheticUser;

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DATABASE_URL });
    redis = new Redis(TEST_REDIS_URL, {
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
    });

    matchA = await seedSyntheticMatch(pool, "chat_test_a");
    createdMatches.push(matchA);
    matchB = await seedSyntheticMatch(pool, "chat_test_b");
    createdMatches.push(matchB);

    app = await createApplication(
      {
        DATABASE_URL: TEST_DATABASE_URL,
        REDIS_URL: TEST_REDIS_URL,
        CORS_ORIGINS: "http://localhost:3000",
        LOG_LEVEL: "silent",
        JWT_SECRET: TEST_JWT_SECRET,
        ADMIN_PROVISION_SECRET: TEST_ADMIN_PROVISION_SECRET,
        SIMULATOR_ENABLED: "false",
        COMMENTARY_WORKER_ENABLED: "false",
        REDIS_PUBSUB_ENABLED: "false",
      },
      {
        moderationProvider,
      },
    );
    await app.listen(0, "127.0.0.1");

    const serverAddress = app.getHttpServer().address() as AddressInfo;
    wsBaseUrl = `ws://127.0.0.1:${serverAddress.port}`;
    hub = app.get(RealtimeHubService);

    validationUser = await signupSyntheticUser(
      app,
      "Chat Validation Fan",
      createdEmails,
      createdUserIds,
    );
    rateLimitUser = await signupSyntheticUser(
      app,
      "Chat RateLimit Fan",
      createdEmails,
      createdUserIds,
    );
    moderationUser = await signupSyntheticUser(
      app,
      "Chat Moderation Fan",
      createdEmails,
      createdUserIds,
    );
    outageUser = await signupSyntheticUser(
      app,
      "Chat Outage Fan",
      createdEmails,
      createdUserIds,
    );
    isolationUser = await signupSyntheticUser(
      app,
      "Chat Isolation Fan",
      createdEmails,
      createdUserIds,
    );
    idempotencyUser = await signupSyntheticUser(
      app,
      "Chat Idempotency Fan",
      createdEmails,
      createdUserIds,
    );
  });

  beforeEach(() => {
    moderationProvider.reset();
  });

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0 && redis) {
        await redis.del(...createdUserIds.map((id) => `chat:rl:${id}`));
      }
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
      await redis?.quit().catch(() => {
        redis?.disconnect();
      });
      await pool?.end();
    }
  });

  describe("1. Auth & validation", () => {
    it("returns 401 for unauthenticated POST /api/matches/:id/chat", async () => {
      await request(app.getHttpServer())
        .post(`/api/matches/${matchA.matchId}/chat`)
        .send({ text: "Hello stadium!" })
        .expect(401);
    });

    it.each([
      { label: "empty message", text: "" },
      { label: "whitespace-only message", text: "   \n\t   " },
      { label: "message longer than 300 characters", text: "a".repeat(301) },
    ])("returns 400 for $label", async ({ text }) => {
      await request(app.getHttpServer())
        .post(`/api/matches/${matchA.matchId}/chat`)
        .set("Authorization", `Bearer ${validationUser.token}`)
        .send({ text })
        .expect(400);
    });
  });

  describe("2. Redis sliding-window rate limit (5 valid messages / 10s)", () => {
    it("allows 5 valid messages (201), rejects the 6th (429), and does not persist the 6th", async () => {
      const rlKey = `chat:rl:${rateLimitUser.id}`;
      await redis.del(rlKey);

      for (let i = 1; i <= 5; i += 1) {
        const res = await request(app.getHttpServer())
          .post(`/api/matches/${matchA.matchId}/chat`)
          .set("Authorization", `Bearer ${rateLimitUser.token}`)
          .send({ text: `Rate limit message #${i}` })
          .expect(201);

        const body = res.body as { message: ChatMessageDto };
        expect(body.message.text).toBe(`Rate limit message #${i}`);
      }

      const rejectedText = `Rate limit blocked #6 ${randomUUID()}`;
      const sixthRes = await request(app.getHttpServer())
        .post(`/api/matches/${matchA.matchId}/chat`)
        .set("Authorization", `Bearer ${rateLimitUser.token}`)
        .send({ text: rejectedText })
        .expect(429);

      const errorBody = sixthRes.body as {
        statusCode?: number;
        message?: string;
      };
      expect(errorBody.statusCode).toBe(429);
      expect(typeof errorBody.message).toBe("string");
      expect((errorBody.message ?? "").length).toBeGreaterThan(0);

      const persistedRes = await pool.query<{ id: string }>(
        `SELECT id FROM chat_messages WHERE match_id = $1 AND text = $2`,
        [matchA.matchId, rejectedText],
      );
      expect(persistedRes.rows).toHaveLength(0);

      const ttlMs = await redis.pttl(rlKey);
      expect(ttlMs).toBeGreaterThan(0);
      expect(ttlMs).toBeLessThanOrEqual(10_000);
      expect(await redis.zcard(rlKey)).toBe(5);
    });
  });

  describe("3. Pre-persistence / pre-broadcast AI moderation (422)", () => {
    it("blocks abusive content with 422 before DB insert, history, or WS broadcast", async () => {
      const flaggedText = `Flagged abusive message ${randomUUID()}`;
      moderationProvider.setHandler(async (text) => {
        if (text === flaggedText) {
          return { abusive: true, reason: "harassment" };
        }
        return { abusive: false, reason: "Allowed" };
      });

      const clientA = await connectMatchSocket(wsBaseUrl, hub, matchA.matchId);
      try {
        await request(app.getHttpServer())
          .post(`/api/matches/${matchA.matchId}/chat`)
          .set("Authorization", `Bearer ${moderationUser.token}`)
          .send({ text: flaggedText })
          .expect(422);

        // Give any erroneous broadcast time to arrive.
        await new Promise((resolve) => setTimeout(resolve, 150));

        const dbRes = await pool.query<{ id: string }>(
          `SELECT id FROM chat_messages WHERE match_id = $1 AND text = $2`,
          [matchA.matchId, flaggedText],
        );
        expect(dbRes.rows).toHaveLength(0);

        const historyRes = await request(app.getHttpServer())
          .get(`/api/matches/${matchA.matchId}/chat`)
          .expect(200);
        const history = historyRes.body as ChatHistoryResponseDto;
        expect(history.messages.some((m) => m.text === flaggedText)).toBe(
          false,
        );

        expect(
          clientA.chatEvents.some((e) => e.message.text === flaggedText),
        ).toBe(false);
      } finally {
        await closeSocket(clientA.socket);
      }
    });
  });

  describe("4. Provider outage / timeout fail-closed (503)", () => {
    it("returns 503 when moderation provider fails and neither persists nor broadcasts", async () => {
      const outageText = `Outage fail-closed message ${randomUUID()}`;
      moderationProvider.setHandler(async () => {
        throw new ServiceUnavailableException("Moderation service unavailable");
      });

      const clientA = await connectMatchSocket(wsBaseUrl, hub, matchA.matchId);
      try {
        await request(app.getHttpServer())
          .post(`/api/matches/${matchA.matchId}/chat`)
          .set("Authorization", `Bearer ${outageUser.token}`)
          .send({ text: outageText })
          .expect(503);

        await new Promise((resolve) => setTimeout(resolve, 150));

        const dbRes = await pool.query<{ id: string }>(
          `SELECT id FROM chat_messages WHERE match_id = $1 AND text = $2`,
          [matchA.matchId, outageText],
        );
        expect(dbRes.rows).toHaveLength(0);

        const historyRes = await request(app.getHttpServer())
          .get(`/api/matches/${matchA.matchId}/chat`)
          .expect(200);
        const history = historyRes.body as ChatHistoryResponseDto;
        expect(history.messages.some((m) => m.text === outageText)).toBe(false);

        expect(
          clientA.chatEvents.some((e) => e.message.text === outageText),
        ).toBe(false);
      } finally {
        await closeSocket(clientA.socket);
      }
    });
  });

  describe("5. Cross-room isolation, reconnect persistence & privacy", () => {
    it("delivers approved messages only to the target match room and exposes no private fields", async () => {
      const approvedText = `What a cover drive! ${randomUUID()}`;
      const clientA = await connectMatchSocket(wsBaseUrl, hub, matchA.matchId);
      const clientB = await connectMatchSocket(wsBaseUrl, hub, matchB.matchId);

      try {
        const postRes = await request(app.getHttpServer())
          .post(`/api/matches/${matchA.matchId}/chat`)
          .set("Authorization", `Bearer ${isolationUser.token}`)
          .send({ text: approvedText })
          .expect(201);

        assertNoPrivateFieldsDeep(postRes.body);
        const posted = (postRes.body as { message: ChatMessageDto }).message;
        expect(posted.matchId).toBe(matchA.matchId);
        expect(posted.userId).toBe(isolationUser.id);
        expect(posted.userName).toBe(isolationUser.name);
        expect(posted.text).toBe(approvedText);

        await waitForCondition(
          () => clientA.chatEvents.some((e) => e.message.id === posted.id),
          5_000,
          "client A to receive approved chat event",
        );

        // Give client B a grace window to catch any accidental cross-room leak.
        await new Promise((resolve) => setTimeout(resolve, 150));

        const eventA = clientA.chatEvents.find(
          (e) => e.message.id === posted.id,
        );
        expect(eventA).toBeDefined();
        expect(eventA).toEqual({
          type: "chat",
          matchId: matchA.matchId,
          message: posted,
        });
        assertNoPrivateFieldsDeep(eventA);

        expect(clientB.chatEvents).toHaveLength(0);

        const historyARes = await request(app.getHttpServer())
          .get(`/api/matches/${matchA.matchId}/chat`)
          .expect(200);
        const historyA = historyARes.body as ChatHistoryResponseDto;
        assertNoPrivateFieldsDeep(historyA);
        expect(historyA.matchId).toBe(matchA.matchId);
        expect(historyA.messages.some((m) => m.id === posted.id)).toBe(true);

        const historyBRes = await request(app.getHttpServer())
          .get(`/api/matches/${matchB.matchId}/chat`)
          .expect(200);
        const historyB = historyBRes.body as ChatHistoryResponseDto;
        assertNoPrivateFieldsDeep(historyB);
        expect(historyB.matchId).toBe(matchB.matchId);
        expect(historyB.messages.some((m) => m.id === posted.id)).toBe(false);
      } finally {
        await Promise.all([
          closeSocket(clientA.socket),
          closeSocket(clientB.socket),
        ]);
      }
    });
  });

  describe("6. Idempotency key", () => {
    it("returns the existing message without creating a duplicate row for repeated idempotencyKey", async () => {
      const idempotencyKey = `idem-${randomUUID()}`;
      const text = `Idempotent cheer ${randomUUID()}`;

      const firstRes = await request(app.getHttpServer())
        .post(`/api/matches/${matchA.matchId}/chat`)
        .set("Authorization", `Bearer ${idempotencyUser.token}`)
        .send({ text, idempotencyKey })
        .expect(201);

      const secondRes = await request(app.getHttpServer())
        .post(`/api/matches/${matchA.matchId}/chat`)
        .set("Authorization", `Bearer ${idempotencyUser.token}`)
        .send({ text, idempotencyKey })
        .expect(201);

      const firstMsg = (firstRes.body as { message: ChatMessageDto }).message;
      const secondMsg = (secondRes.body as { message: ChatMessageDto }).message;
      expect(secondMsg.id).toBe(firstMsg.id);
      expect(secondMsg.text).toBe(text);

      const rowsRes = await pool.query<{ id: string }>(
        `SELECT id FROM chat_messages
         WHERE match_id = $1 AND user_id = $2 AND idempotency_key = $3`,
        [matchA.matchId, idempotencyUser.id, idempotencyKey],
      );
      expect(rowsRes.rows).toHaveLength(1);
    });
  });
});
