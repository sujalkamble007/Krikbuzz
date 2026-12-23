import test from "node:test";
import assert from "node:assert/strict";
import {
  AuthApiError,
  fetchMeRequest,
  getTokenExpiryMs,
  isTokenExpired,
  loginRequest,
  signupRequest,
} from "../src/lib/auth-client.ts";

const fan = {
  id: "fan-id",
  name: "Fan",
  email: "fan@example.com",
  role: "fan",
};
const admin = {
  id: "admin-id",
  name: "Admin",
  email: "admin@example.com",
  role: "admin",
};

test("both roles use the same login contract and retain the server-assigned role", async (t) => {
  const expectedUsers = [admin, fan];
  let callIndex = 0;
  const fetchMock = t.mock.method(
    globalThis,
    "fetch",
    async (path, options) => {
      assert.equal(path, "/api/auth/login");
      assert.equal(options.method, "POST");
      const expectedUser = expectedUsers[callIndex++];
      assert.deepEqual(JSON.parse(options.body), {
        email: expectedUser.email,
        password: "example password",
      });
      return Response.json({ token: "token", user: expectedUser });
    },
  );
  for (const user of expectedUsers) {
    const result = await loginRequest({
      email: ` ${user.email.toUpperCase()} `,
      password: "example password",
      role: "admin",
    });
    assert.deepEqual(result.user, user);
    assert.equal(result.token, "token");
  }
  assert.equal(fetchMock.mock.callCount(), 2);
});

test("public signup sends only name, email and password", async (t) => {
  t.mock.method(globalThis, "fetch", async (path, options) => {
    assert.equal(path, "/api/auth/signup");
    assert.equal(options.method, "POST");
    assert.deepEqual(JSON.parse(options.body), {
      name: fan.name,
      email: fan.email,
      password: "example password",
    });
    return Response.json({ token: "token", user: fan }, { status: 201 });
  });
  const response = await signupRequest({
    name: " Fan ",
    email: " FAN@example.com ",
    password: "example password",
    role: "admin",
  });
  assert.deepEqual(response.user, fan);
});

test("session hydration gets the verified role from the server", async (t) => {
  t.mock.method(globalThis, "fetch", async (path, options) => {
    assert.equal(path, "/api/auth/me");
    assert.equal(options.method, "GET");
    assert.equal(options.headers.Authorization, "Bearer token");
    return Response.json({ user: admin });
  });
  assert.deepEqual(await fetchMeRequest("token"), admin);
});

test("unknown server roles are rejected", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ token: "token", user: { ...admin, role: "owner" } }),
  );
  await assert.rejects(
    loginRequest({ email: admin.email, password: "example password" }),
    { name: "AuthApiError", status: 500 },
  );
});

test("client expiry checks reject expired and malformed tokens", () => {
  const tokenWithExpiry = (exp) =>
    `header.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.signature`;
  const nowSeconds = Math.floor(Date.now() / 1000);
  const validToken = tokenWithExpiry(nowSeconds + 60);
  assert.equal(getTokenExpiryMs(validToken), (nowSeconds + 60) * 1000);
  assert.equal(isTokenExpired(validToken), false);
  assert.equal(isTokenExpired(tokenWithExpiry(nowSeconds)), true);
  assert.equal(isTokenExpired("not-a-token"), true);
});

test("401 responses produce safe login and expired session messages", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ message: "Sensitive backend diagnostic" }, { status: 401 }),
  );
  await assert.rejects(
    loginRequest({ email: admin.email, password: "wrong" }),
    (error) =>
      error instanceof AuthApiError &&
      error.status === 401 &&
      error.message === "Invalid email or password.",
  );
  await assert.rejects(
    fetchMeRequest("expired"),
    (error) =>
      error instanceof AuthApiError &&
      error.status === 401 &&
      error.message === "Your session has expired. Please log in again.",
  );
});
