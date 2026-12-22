import { HttpException, type INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { WebSocket } from "ws";
import { createApplication } from "../src/app";
import { AskController } from "../src/modules/ai/ask.controller";
import type { AskService } from "../src/modules/ai/ask.service";
import { parseRoundNoQuery } from "../src/modules/predictions/predictions.schemas";
import { pubSubEnvelopeSchema } from "../src/modules/realtime/redis-pubsub-bus.service";

const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://krikbuzz:krikbuzz_local@127.0.0.1:15432/krikbuzz";
const TEST_REDIS_URL = process.env.REDIS_URL ?? "redis://127.0.0.1:16379";

const FORBIDDEN_SECRET_KEYS = new Set([
  "jwtsecret",
  "groqapikey",
  "databaseurl",
  "redisurl",
]);

function collectKeys(value: unknown, keys: string[] = []): string[] {
  if (value === null || typeof value !== "object") {
    return keys;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectKeys(item, keys);
    }
    return keys;
  }
  for (const [key, nested] of Object.entries(value)) {
    keys.push(key);
    collectKeys(nested, keys);
  }
  return keys;
}

function createValidBallEnvelope(overrides?: {
  matchId?: string;
  payloadMatchId?: string;
  seq?: number;
}) {
  const matchId = overrides?.matchId ?? "demo";
  const payloadMatchId = overrides?.payloadMatchId ?? matchId;
  return {
    instanceId: "instance-1",
    kind: "ball" as const,
    matchId,
    payload: {
      type: "ball" as const,
      seq: overrides?.seq ?? 1,
      matchId: payloadMatchId,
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
      score: {
        runs: 4,
        wickets: 0,
        overs: "0.1",
        runRate: 24,
      },
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  };
}

describe("Phase 13 hardening", () => {
  describe("HTTP security headers, metrics, and WebSocket upgrade hardening", () => {
    let app: INestApplication;
    let address: string;

    beforeAll(async () => {
      app = await createApplication({
        DATABASE_URL: TEST_DATABASE_URL,
        REDIS_URL: TEST_REDIS_URL,
        CORS_ORIGINS: "http://localhost:3000",
        LOG_LEVEL: "silent",
        JWT_SECRET: "test_only_jwt_secret_for_jest_suites_1234567890",
        SIMULATOR_ENABLED: "false",
        COMMENTARY_WORKER_ENABLED: "false",
        REDIS_PUBSUB_ENABLED: "false",
      });
      await app.listen(0, "127.0.0.1");
      const serverAddress = app.getHttpServer().address() as AddressInfo;
      address = "ws://127.0.0.1:" + serverAddress.port;
    });

    afterAll(async () => {
      await app?.close();
    });

    it("sets security headers and exact body on GET /api/health", async () => {
      const response = await request(app.getHttpServer())
        .get("/api/health")
        .expect(200, { status: "ok" });

      expect(response.headers["x-content-type-options"]).toBe("nosniff");
      expect(response.headers["referrer-policy"]).toBe("no-referrer");
      expect(response.headers["x-frame-options"]).toBe("DENY");
      expect(response.headers["x-powered-by"]).toBeUndefined();
    });

    it("returns safe operational metrics on GET /api/metrics with no-store", async () => {
      const response = await request(app.getHttpServer())
        .get("/api/metrics")
        .expect(200);

      expect(response.headers["cache-control"]).toBe("no-store");

      const body = response.body as {
        uptimeSec: unknown;
        memoryRssBytes: unknown;
        eventLoopLagMs: unknown;
        realtime: {
          totalClients: unknown;
          rooms: unknown;
          pubsubReady: unknown;
        };
      };

      expect(typeof body.uptimeSec).toBe("number");
      expect(body.uptimeSec).toBeGreaterThanOrEqual(0);
      expect(typeof body.memoryRssBytes).toBe("number");
      expect(body.memoryRssBytes).toBeGreaterThan(0);
      expect(typeof body.eventLoopLagMs).toBe("number");
      expect(body.eventLoopLagMs).toBeGreaterThanOrEqual(0);

      expect(body.realtime).toBeDefined();
      expect(typeof body.realtime.totalClients).toBe("number");
      expect(body.realtime.totalClients).toBeGreaterThanOrEqual(0);
      expect(body.realtime.rooms).not.toBeNull();
      expect(typeof body.realtime.rooms).toBe("object");
      expect(Array.isArray(body.realtime.rooms)).toBe(false);
      expect(typeof body.realtime.pubsubReady).toBe("boolean");

      const allKeys = collectKeys(response.body).map((key) =>
        key.toLowerCase(),
      );
      for (const key of allKeys) {
        expect(FORBIDDEN_SECRET_KEYS.has(key)).toBe(false);
      }
    });

    it("rejects WebSocket upgrade with explicit empty Origin header", async () => {
      const socket = new WebSocket(address + "/ws?matchId=demo&since=0", {
        headers: { Origin: "" },
      });
      try {
        const code = await new Promise<number | undefined>(
          (resolve, reject) => {
            socket.once("unexpected-response", (_req, response) => {
              response.resume();
              resolve(response.statusCode);
            });
            socket.once("error", reject);
          },
        );
        expect(code).toBe(403);
      } finally {
        socket.on("error", () => {});
        socket.terminate();
      }
    });

    it("rejects WebSocket upgrade with whitespace-padded matchId", async () => {
      const socket = new WebSocket(address + "/ws?matchId=%20demo%20&since=0", {
        origin: "http://localhost:3000",
      });
      try {
        const code = await new Promise<number | undefined>(
          (resolve, reject) => {
            socket.once("unexpected-response", (_req, response) => {
              response.resume();
              resolve(response.statusCode);
            });
            socket.once("error", reject);
          },
        );
        expect(code).toBe(400);
      } finally {
        socket.on("error", () => {});
        socket.terminate();
      }
    });
  });

  describe("parseRoundNoQuery", () => {
    it("accepts undefined and valid positive integer strings", () => {
      expect(parseRoundNoQuery(undefined)).toBeUndefined();
      expect(parseRoundNoQuery("1")).toBe(1);
      expect(parseRoundNoQuery("42")).toBe(42);
    });

    it.each([
      ["0"],
      ["-1"],
      ["abc"],
      [["1", "2"]],
      [123],
      [true],
      [null],
      [{}],
    ])("rejects invalid roundNo value %p", (invalidValue) => {
      expect(() =>
        parseRoundNoQuery(invalidValue as unknown as string),
      ).toThrow();
    });
  });

  describe("pubSubEnvelopeSchema", () => {
    it("accepts a valid ball envelope", () => {
      const result = pubSubEnvelopeSchema.safeParse(createValidBallEnvelope());
      expect(result.success).toBe(true);
    });

    it.each([
      ["zero seq", { seq: 0 }],
      ["negative seq", { seq: -5 }],
      ["non-integer seq", { seq: 1.5 }],
      ["unsafe integer seq", { seq: Number.MAX_SAFE_INTEGER + 1 }],
      ["mismatched matchId", { matchId: "demo", payloadMatchId: "other" }],
    ])("rejects %s", (_label, overrides) => {
      const result = pubSubEnvelopeSchema.safeParse(
        createValidBallEnvelope(overrides),
      );
      expect(result.success).toBe(false);
    });
  });

  describe("AskController rate limiting", () => {
    it("allows 20 requests per IP, rejects the 21st with 429, and permits a different IP", async () => {
      const answerQuestion = jest.fn().mockResolvedValue({
        answer: "Current score is 10/0.",
        grounded: true,
      });
      const stubAskService = { answerQuestion } as unknown as AskService;
      const controller = new AskController(stubAskService);

      const makeReq = (ip: string) => ({
        ip,
        headers: {},
        socket: { remoteAddress: ip },
      });

      const body = { question: "What is the score?" };
      const callAsk = (ip: string) =>
        (
          controller.ask as (
            id: string,
            payload: unknown,
            req: ReturnType<typeof makeReq>,
          ) => unknown
        )("demo", body, makeReq(ip));

      for (let i = 0; i < 20; i += 1) {
        await Promise.resolve(callAsk("203.0.113.10"));
      }
      expect(answerQuestion).toHaveBeenCalledTimes(20);

      let caught: unknown;
      try {
        await Promise.resolve(callAsk("203.0.113.10"));
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(HttpException);
      expect((caught as HttpException).getStatus()).toBe(429);

      await Promise.resolve(callAsk("203.0.113.20"));
      expect(answerQuestion).toHaveBeenCalledTimes(21);
    });
  });
});
