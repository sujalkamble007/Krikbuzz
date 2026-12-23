import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { PrismaClient } from "@krikbuzz/database";
import { createECDH, randomBytes } from "node:crypto";
import { parseEnvironment } from "../src/config/environment";
import { PushService } from "../src/modules/push/push.service";

const config = {
  DATABASE_URL: "postgresql://test:test@localhost:5432/test",
  REDIS_URL: "redis://localhost:6379",
  CORS_ORIGINS: "http://localhost:3000",
  JWT_SECRET: "test_only_jwt_secret_for_jest_suites_1234567890",
};

describe("authenticated push subscription service", () => {
  const endpoint = "https://fcm.googleapis.com/fcm/send/example";
  const keypair = createECDH("prime256v1");
  keypair.generateKeys();
  const keys = {
    p256dh: keypair.getPublicKey().toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  };
  const db = {
    $queryRaw: jest.fn(),
    match: { findUnique: jest.fn().mockResolvedValue({ lastSeq: 10n }) },
    pushSubscription: {
      findUnique: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
      upsert: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const prisma = {
    ...db,
    $transaction: async (fn: (tx: typeof db) => unknown) => fn(db),
  } as unknown as PrismaClient;
  const env = parseEnvironment({
    ...config,
    VAPID_PUBLIC_KEY: keypair.getPublicKey().toString("base64url"),
    VAPID_PRIVATE_KEY: Buffer.from(
      keypair.getPrivateKey().toString("hex").padStart(64, "0"),
      "hex",
    ).toString("base64url"),
    VAPID_SUBJECT: "mailto:fan@example.com",
  });
  const push = new PushService(prisma, env);

  beforeEach(() => jest.clearAllMocks());

  it("reports unavailable when VAPID is not configured", () => {
    expect(() =>
      new PushService(prisma, parseEnvironment(config)).publicKey(),
    ).toThrow(ServiceUnavailableException);
  });

  it.each([
    "http://fcm.googleapis.com/path",
    "https://127.0.0.1/path",
    "https://fcm.googleapis.com.attacker.test/path",
  ])("rejects unsafe endpoint %s", async (unsafeEndpoint) => {
    await expect(
      push.subscribe("fan-a", { endpoint: unsafeEndpoint, keys }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.pushSubscription.upsert).not.toHaveBeenCalled();
  });

  it("does not transfer a device registered to someone else", async () => {
    db.pushSubscription.upsert.mockResolvedValueOnce({ userId: "fan-b" });
    await expect(
      push.subscribe("fan-a", { endpoint, keys }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.pushSubscription.updateMany).not.toHaveBeenCalled();
  });

  it("rejects invalid elliptic-curve keys before persistence", async () => {
    await expect(
      push.subscribe("fan-a", {
        endpoint,
        keys: { ...keys, p256dh: "A".repeat(87) },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.pushSubscription.upsert).not.toHaveBeenCalled();
  });

  it("enforces a maximum of five devices per fan", async () => {
    db.pushSubscription.count.mockResolvedValueOnce(5);
    await expect(
      push.subscribe("fan-a", { endpoint, keys }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.pushSubscription.upsert).not.toHaveBeenCalled();
  });

  it("starts a new subscription at the committed demo sequence", async () => {
    db.pushSubscription.upsert.mockResolvedValueOnce({ userId: "fan-a" });
    await expect(push.subscribe("fan-a", { endpoint, keys })).resolves.toEqual({
      subscribed: true,
    });
    expect(db.pushSubscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { endpoint, userId: "fan-a", ...keys, lastSeq: 10n },
      }),
    );
  });

  it("scope unsubscribe to the authenticated user", async () => {
    await expect(push.unsubscribe("fan-a", { endpoint })).resolves.toEqual({
      subscribed: false,
    });
    expect(db.pushSubscription.deleteMany).toHaveBeenCalledWith({
      where: { endpoint, userId: "fan-a" },
    });
  });
});
