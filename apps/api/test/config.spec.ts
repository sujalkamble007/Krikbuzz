import { parseEnvironment } from "../src/config/environment";

const valid = {
  DATABASE_URL: "postgresql://local:local@localhost:15432/krikbuzz",
  REDIS_URL: "redis://localhost:16379",
  CORS_ORIGINS: "http://localhost:3000,http://127.0.0.1:3000",
};

describe("environment", () => {
  it("parses and normalizes configuration", () => {
    expect(parseEnvironment(valid)).toMatchObject({
      port: 3001,
      origins: ["http://localhost:3000", "http://127.0.0.1:3000"],
      logLevel: "info",
    });
  });

  it.each([
    { DATABASE_URL: "https://example.com" },
    { REDIS_URL: undefined },
    { PORT: "not-a-port" },
    { CORS_ORIGINS: "*" },
    { CORS_ORIGINS: "https://example.com/path" },
    { LOG_LEVEL: "verbose" },
  ])("rejects invalid configuration (%j)", (override) => {
    expect(() => parseEnvironment({ ...valid, ...override })).toThrow(
      "Invalid environment",
    );
  });

  it("redacts sensitive values from validation error messages", () => {
    const secret = "super-secret-value";
    let caught = "";
    try {
      parseEnvironment({
        ...valid,
        DATABASE_URL: "https://user:" + secret + "@example.com/db",
      });
    } catch (error) {
      caught = error instanceof Error ? error.message : String(error);
    }
    expect(caught).toBe("Invalid environment: DATABASE_URL");
    expect(caught).not.toContain(secret);
  });
});
