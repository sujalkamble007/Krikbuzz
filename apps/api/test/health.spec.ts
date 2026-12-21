import { type ArgumentsHost, type INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { WebSocket } from "ws";
import { createApplication } from "../src/app";
import { SafeExceptionFilter } from "../src/http/exception.filter";
import { Dependencies } from "../src/infrastructure/dependencies";

describe("Phase 1 API contract", () => {
  let app: INestApplication;
  let address: string;
  beforeAll(async () => {
    app = await createApplication({
      DATABASE_URL: "postgresql://local:local@127.0.0.1:15432/krikbuzz",
      REDIS_URL: "redis://127.0.0.1:16379",
      CORS_ORIGINS: "http://localhost:3000",
      LOG_LEVEL: "silent",
      JWT_SECRET: "test_only_jwt_secret_for_jest_suites_1234567890",
      SIMULATOR_ENABLED: "false",
    });
    await app.listen(0, "127.0.0.1");
    const serverAddress = app.getHttpServer().address() as AddressInfo;
    address = "ws://127.0.0.1:" + serverAddress.port;
  });
  afterAll(async () => {
    await app?.close();
  });

  it("returns the exact health body", async () => {
    await request(app.getHttpServer())
      .get("/api/health")
      .expect(200, { status: "ok" });
  });
  it("only allows the configured browser origins", async () => {
    const allowed = await request(app.getHttpServer())
      .get("/api/health")
      .set("Origin", "http://localhost:3000");
    expect(allowed.headers["access-control-allow-origin"]).toBe(
      "http://localhost:3000",
    );
    const denied = await request(app.getHttpServer())
      .get("/api/health")
      .set("Origin", "https://unknown.example");
    expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
  });
  it("returns safe errors", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/missing")
      .expect(404);
    expect(response.body).toEqual({ statusCode: 404, message: "Not Found" });
  });
  it("reports dependency failures without credentials", async () => {
    const probe = jest
      .spyOn(app.get(Dependencies), "check")
      .mockRejectedValueOnce(new Error("internal connection detail"));
    try {
      await request(app.getHttpServer())
        .get("/api/ready")
        .expect(503, { statusCode: 503, message: "Service Unavailable" });
    } finally {
      probe.mockRestore();
    }
  });
  it("accepts a native WebSocket upgrade on the contract path", async () => {
    const socket = new WebSocket(address + "/ws?matchId=demo&since=0", {
      origin: "http://localhost:3000",
    });
    try {
      const message = await new Promise<string>((resolve, reject) => {
        socket.once("message", (data) => resolve(data.toString()));
        socket.once("error", reject);
      });
      expect(JSON.parse(message)).toEqual({ type: "ready" });
    } finally {
      socket.terminate();
    }
  });
  it("permits a native WebSocket upgrade without an Origin header", async () => {
    const socket = new WebSocket(address + "/ws?matchId=demo&since=0");
    try {
      const message = await new Promise<string>((resolve, reject) => {
        socket.once("message", (data) => resolve(data.toString()));
        socket.once("error", reject);
      });
      expect(JSON.parse(message)).toEqual({ type: "ready" });
    } finally {
      socket.terminate();
    }
  });
  it("masks unexpected non-HTTP exceptions without leaking details", () => {
    const filter = new SafeExceptionFilter();
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ headersSent: false, status }),
      }),
    } as unknown as ArgumentsHost;
    filter.catch(new Error("postgresql://secret:pass@db/internal"), host);
    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      message: "Internal Server Error",
    });
  });
  it.each([
    ["/ws?matchId=demo&since=-1", "http://localhost:3000", 400],
    ["/ws?matchId=unknown&since=0", "http://localhost:3000", 400],
    ["/ws?matchId=demo&since=0", "https://unknown.example", 403],
    ["/other?matchId=demo&since=0", "http://localhost:3000", 404],
  ])("rejects invalid upgrades for %s", async (path, origin, status) => {
    const socket = new WebSocket(address + path, { origin });
    try {
      const code = await new Promise<number | undefined>((resolve, reject) => {
        socket.once("unexpected-response", (_req, response) => {
          response.resume();
          resolve(response.statusCode);
        });
        socket.once("error", reject);
      });
      expect(code).toBe(status);
    } finally {
      socket.on("error", () => {});
      socket.terminate();
    }
  });
});
