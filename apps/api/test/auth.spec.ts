import { type INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { Pool } from "pg";
import request from "supertest";
import { createApplication } from "../src/app";

const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://krikbuzz:krikbuzz_local@127.0.0.1:15432/krikbuzz";
const TEST_REDIS_URL = process.env.REDIS_URL ?? "redis://127.0.0.1:16379";
const TEST_JWT_SECRET = "test_only_jwt_secret_for_jest_suites_1234567890";
const TEST_ADMIN_PROVISION_SECRET =
  "test_only_admin_provision_secret_1234567890";
const TEST_PASSWORD = "ExamplePassword123!";

interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
  [key: string]: unknown;
}

interface AuthResponse {
  token: string;
  user: AuthUser;
  [key: string]: unknown;
}

interface UserRow {
  id: string;
  email_normalized: string;
  name: string;
  password_hash: string;
  role: string;
}

function makeSyntheticEmail(): string {
  return `auth_test_${randomUUID()}@example.com`;
}

function assertNoSensitiveUserFields(obj: Record<string, unknown>): void {
  expect(obj).not.toHaveProperty("password");
  expect(obj).not.toHaveProperty("passwordHash");
  expect(obj).not.toHaveProperty("password_hash");
}

describe("Phase 3 Authentication and Authorization contract", () => {
  let app: INestApplication;
  let pool: Pool;
  const createdEmails: string[] = [];

  const trackEmail = (email: string): string => {
    createdEmails.push(email.trim().toLowerCase());
    return email;
  };

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DATABASE_URL });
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
  });

  afterAll(async () => {
    try {
      if (createdEmails.length > 0) {
        await pool.query(
          "DELETE FROM users WHERE email_normalized = ANY($1::text[])",
          [createdEmails],
        );
      }
    } finally {
      await pool?.end();
      await app?.close();
    }
  });

  describe("POST /api/auth/signup", () => {
    it("creates a fan user, returns { token, user } without secrets, and stores an argon2id hash", async () => {
      const email = trackEmail(makeSyntheticEmail());
      const res = await request(app.getHttpServer())
        .post("/api/auth/signup")
        .send({
          name: "Test Fan",
          email,
          password: TEST_PASSWORD,
        })
        .expect(201);

      const body = res.body as AuthResponse;
      expect(typeof body.token).toBe("string");
      expect(body.token.length).toBeGreaterThan(20);
      expect(body.user).toMatchObject({
        name: "Test Fan",
        email: email.toLowerCase(),
        role: "fan",
      });
      expect(typeof body.user.id).toBe("string");
      assertNoSensitiveUserFields(body);
      assertNoSensitiveUserFields(body.user);

      const dbResult = await pool.query<UserRow>(
        "SELECT id, email_normalized, name, password_hash, role FROM users WHERE email_normalized = $1",
        [email.toLowerCase()],
      );
      expect(dbResult.rows).toHaveLength(1);
      const row = dbResult.rows[0];
      expect(row).toBeDefined();
      expect(row?.role).toBe("fan");
      expect(row?.password_hash.startsWith("$argon2id$")).toBe(true);
      expect(row?.password_hash).not.toContain(TEST_PASSWORD);
    });

    it.each([
      {
        label: "invalid email",
        payload: {
          name: "Bad Email",
          email: "not-an-email",
          password: TEST_PASSWORD,
        },
      },
      {
        label: "short password (<8 chars)",
        payload: {
          name: "Short Password",
          email: makeSyntheticEmail(),
          password: "short",
        },
      },
      {
        label: "missing name",
        payload: {
          email: makeSyntheticEmail(),
          password: TEST_PASSWORD,
        },
      },
    ])("rejects $label with 400", async ({ payload }) => {
      await request(app.getHttpServer())
        .post("/api/auth/signup")
        .send(payload)
        .expect(400);
    });

    it("rejects duplicate email including uppercase variant with 409", async () => {
      const email = trackEmail(makeSyntheticEmail());
      await request(app.getHttpServer())
        .post("/api/auth/signup")
        .send({
          name: "First User",
          email,
          password: TEST_PASSWORD,
        })
        .expect(201);

      await request(app.getHttpServer())
        .post("/api/auth/signup")
        .send({
          name: "Duplicate User",
          email: email.toUpperCase(),
          password: TEST_PASSWORD,
        })
        .expect(409);
    });

    it("prevents self-promotion when role: 'admin' is supplied on signup", async () => {
      const email = trackEmail(makeSyntheticEmail());
      const res = await request(app.getHttpServer())
        .post("/api/auth/signup")
        .send({
          name: "Attempted Admin",
          email,
          password: TEST_PASSWORD,
          role: "admin",
        })
        .expect(201);

      const body = res.body as AuthResponse;
      expect(body.user.role).toBe("fan");
      assertNoSensitiveUserFields(body.user);

      const dbResult = await pool.query<UserRow>(
        "SELECT id, email_normalized, name, password_hash, role FROM users WHERE email_normalized = $1",
        [email.toLowerCase()],
      );
      expect(dbResult.rows[0]?.role).toBe("fan");
    });
  });

  describe("POST /api/auth/login", () => {
    it("authenticates valid credentials and returns 200 with { token, user } without secrets", async () => {
      const email = trackEmail(makeSyntheticEmail());
      await request(app.getHttpServer())
        .post("/api/auth/signup")
        .send({
          name: "Login Fan",
          email,
          password: TEST_PASSWORD,
        })
        .expect(201);

      const res = await request(app.getHttpServer())
        .post("/api/auth/login")
        .send({
          email,
          password: TEST_PASSWORD,
        })
        .expect(200);

      const body = res.body as AuthResponse;
      expect(typeof body.token).toBe("string");
      expect(body.user).toMatchObject({
        name: "Login Fan",
        email: email.toLowerCase(),
        role: "fan",
      });
      assertNoSensitiveUserFields(body);
      assertNoSensitiveUserFields(body.user);
    });

    it("returns 401 with the same generic message for wrong password and unknown email", async () => {
      const email = trackEmail(makeSyntheticEmail());
      await request(app.getHttpServer())
        .post("/api/auth/signup")
        .send({
          name: "Enum Check Fan",
          email,
          password: TEST_PASSWORD,
        })
        .expect(201);

      const wrongPasswordRes = await request(app.getHttpServer())
        .post("/api/auth/login")
        .send({
          email,
          password: "WrongPassword123!",
        })
        .expect(401);

      const unknownEmailRes = await request(app.getHttpServer())
        .post("/api/auth/login")
        .send({
          email: makeSyntheticEmail(),
          password: TEST_PASSWORD,
        })
        .expect(401);

      expect(wrongPasswordRes.body).toEqual(unknownEmailRes.body);
    });
  });

  describe("GET /api/auth/me and JWT guard", () => {
    let fanToken: string;
    let fanEmail: string;

    beforeAll(async () => {
      fanEmail = trackEmail(makeSyntheticEmail());
      const res = await request(app.getHttpServer())
        .post("/api/auth/signup")
        .send({
          name: "Me Fan",
          email: fanEmail,
          password: TEST_PASSWORD,
        })
        .expect(201);
      fanToken = (res.body as AuthResponse).token;
    });

    it("returns 401 when Authorization header is missing", async () => {
      await request(app.getHttpServer()).get("/api/auth/me").expect(401);
    });

    it("returns 401 for malformed or tampered tokens", async () => {
      await request(app.getHttpServer())
        .get("/api/auth/me")
        .set("Authorization", "Bearer not-a-valid-jwt")
        .expect(401);

      const tampered = `${fanToken.slice(0, -1)}X`;
      await request(app.getHttpServer())
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${tampered}`)
        .expect(401);
    });

    it("returns 401 for an expired token", async () => {
      const expiredToken = jwt.sign(
        {
          sub: randomUUID(),
          email: fanEmail,
          role: "fan",
          exp: Math.floor(Date.now() / 1000) - 60,
        },
        TEST_JWT_SECRET,
      );

      await request(app.getHttpServer())
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${expiredToken}`)
        .expect(401);
    });

    it("returns 200 with { user } and no passwordHash for a valid bearer token", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${fanToken}`)
        .expect(200);

      const body = res.body as { user: AuthUser };
      expect(body.user).toMatchObject({
        name: "Me Fan",
        email: fanEmail.toLowerCase(),
        role: "fan",
      });
      assertNoSensitiveUserFields(body.user);
    });
  });

  describe("Role guard and protected admin provisioning", () => {
    let fanToken: string;

    beforeAll(async () => {
      const email = trackEmail(makeSyntheticEmail());
      const res = await request(app.getHttpServer())
        .post("/api/auth/signup")
        .send({
          name: "Role Check Fan",
          email,
          password: TEST_PASSWORD,
        })
        .expect(201);
      fanToken = (res.body as AuthResponse).token;
    });

    it("returns 401 on GET /api/auth/admin/ping when unauthenticated", async () => {
      await request(app.getHttpServer())
        .get("/api/auth/admin/ping")
        .expect(401);
    });

    it("returns 403 on GET /api/auth/admin/ping for a valid fan token", async () => {
      await request(app.getHttpServer())
        .get("/api/auth/admin/ping")
        .set("Authorization", `Bearer ${fanToken}`)
        .expect(403);
    });

    it("rejects POST /api/auth/admin/provision without or with wrong secret (403)", async () => {
      const emailWithoutSecret = trackEmail(makeSyntheticEmail());
      await request(app.getHttpServer())
        .post("/api/auth/admin/provision")
        .send({
          name: "Blocked Admin",
          email: emailWithoutSecret,
          password: TEST_PASSWORD,
        })
        .expect(403);

      const emailWithWrongSecret = trackEmail(makeSyntheticEmail());
      await request(app.getHttpServer())
        .post("/api/auth/admin/provision")
        .set("x-admin-provision-secret", "wrong_provision_secret")
        .send({
          name: "Blocked Admin",
          email: emailWithWrongSecret,
          password: TEST_PASSWORD,
        })
        .expect(403);

      const result = await pool.query<UserRow>(
        "SELECT id FROM users WHERE email_normalized = ANY($1::text[])",
        [[emailWithoutSecret, emailWithWrongSecret]],
      );
      expect(result.rows).toHaveLength(0);
    });

    it("provisions an admin with valid secret whose login token receives 200 on GET /api/auth/admin/ping", async () => {
      const adminEmail = trackEmail(makeSyntheticEmail());
      const provisionRes = await request(app.getHttpServer())
        .post("/api/auth/admin/provision")
        .set("x-admin-provision-secret", TEST_ADMIN_PROVISION_SECRET)
        .send({
          name: "Provisioned Admin",
          email: adminEmail,
          password: TEST_PASSWORD,
        })
        .expect(200);

      const provisionBody = provisionRes.body as { user: AuthUser };
      expect(provisionBody.user).toMatchObject({
        name: "Provisioned Admin",
        email: adminEmail.toLowerCase(),
        role: "admin",
      });
      assertNoSensitiveUserFields(provisionBody.user);

      const loginRes = await request(app.getHttpServer())
        .post("/api/auth/login")
        .send({
          email: adminEmail,
          password: TEST_PASSWORD,
        })
        .expect(200);

      const loginBody = loginRes.body as AuthResponse;
      expect(loginBody.user).toEqual(provisionBody.user);
      assertNoSensitiveUserFields(loginBody);
      assertNoSensitiveUserFields(loginBody.user);
      const adminToken = loginBody.token;
      await request(app.getHttpServer())
        .get("/api/auth/admin/ping")
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(200, { status: "ok", role: "admin" });
      await request(app.getHttpServer())
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(200, { user: provisionBody.user });
    });

    it.each(["fan", "admin"] as const)(
      "rejects provisioning an existing %s email without changing the account",
      async (role) => {
        const email = trackEmail(makeSyntheticEmail());
        const original = {
          email,
          name: "Existing User",
          password: TEST_PASSWORD,
        };
        const createRequest = request(app.getHttpServer()).post(
          role === "admin" ? "/api/auth/admin/provision" : "/api/auth/signup",
        );
        if (role === "admin") {
          createRequest.set(
            "x-admin-provision-secret",
            TEST_ADMIN_PROVISION_SECRET,
          );
        }
        const created = await createRequest
          .send(original)
          .expect(role === "admin" ? 200 : 201);
        const originalUser = (created.body as { user: AuthUser }).user;

        const replacementPassword = "ReplacementPassword123!";
        await request(app.getHttpServer())
          .post("/api/auth/admin/provision")
          .set("x-admin-provision-secret", TEST_ADMIN_PROVISION_SECRET)
          .send({
            email: email.toUpperCase(),
            name: "Replacement Admin",
            password: replacementPassword,
          })
          .expect(409);

        const login = await request(app.getHttpServer())
          .post("/api/auth/login")
          .send({ email, password: TEST_PASSWORD })
          .expect(200);
        expect((login.body as AuthResponse).user).toEqual(originalUser);
        await request(app.getHttpServer())
          .post("/api/auth/login")
          .send({ email, password: replacementPassword })
          .expect(401);
      },
    );

    it("allows only one concurrent provision request for a new email", async () => {
      const email = trackEmail(makeSyntheticEmail());
      const results = await Promise.all(
        ["First Admin", "Second Admin"].map((name) =>
          request(app.getHttpServer())
            .post("/api/auth/admin/provision")
            .set("x-admin-provision-secret", TEST_ADMIN_PROVISION_SECRET)
            .send({ email, name, password: TEST_PASSWORD }),
        ),
      );
      expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
      const winner = results.find((result) => result.status === 200);
      const login = await request(app.getHttpServer())
        .post("/api/auth/login")
        .send({ email, password: TEST_PASSWORD })
        .expect(200);
      expect((login.body as AuthResponse).user).toEqual(
        (winner?.body as { user: AuthUser }).user,
      );
    });
  });

  // Kept last in case the login rate limiter is keyed by client IP.
  describe("POST /api/auth/login rate limiting", () => {
    it("returns 429 after exceeding max login attempts", async () => {
      const email = makeSyntheticEmail();
      let sawRateLimit = false;

      for (let attempt = 0; attempt < 30; attempt += 1) {
        const res = await request(app.getHttpServer())
          .post("/api/auth/login")
          .send({
            email,
            password: "WrongPassword123!",
          });

        if (res.status === 429) {
          sawRateLimit = true;
          break;
        }
        expect(res.status).toBe(401);
      }

      expect(sawRateLimit).toBe(true);
    });
  });
});
