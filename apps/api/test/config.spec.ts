import { parseEnvironment } from "../src/config/environment";

const testJwtSecret = "test_only_jwt_secret_for_jest_suites_1234567890";

const valid = {
  DATABASE_URL: "postgresql://local:local@localhost:15432/krikbuzz",
  REDIS_URL: "redis://localhost:16379",
  CORS_ORIGINS: "http://localhost:3000,http://127.0.0.1:3000",
  JWT_SECRET: testJwtSecret,
  SIMULATOR_ENABLED: "false",
  COMMENTARY_WORKER_ENABLED: "false",
  REDIS_PUBSUB_ENABLED: "false",
};

describe("environment", () => {
  it("parses and normalizes configuration", () => {
    expect(parseEnvironment(valid)).toMatchObject({
      port: 3001,
      origins: ["http://localhost:3000", "http://127.0.0.1:3000"],
      logLevel: "info",
      adminSimulationMatchIds: ["demo"],
    });
  });

  it("allows explicit isolated simulator fixtures", () => {
    expect(
      parseEnvironment({
        ...valid,
        ADMIN_SIMULATION_MATCH_IDS: "demo, fixture",
      }).adminSimulationMatchIds,
    ).toEqual(["demo", "fixture"]);
    expect(() =>
      parseEnvironment({ ...valid, ADMIN_SIMULATION_MATCH_IDS: "demo," }),
    ).toThrow("Invalid environment: ADMIN_SIMULATION_MATCH_IDS");
  });

  it("uses task-specific Groq model defaults", () => {
    const parsed = parseEnvironment(valid);
    expect(parsed.groqModerationModel).toBe("openai/gpt-oss-safeguard-20b");
    expect(parsed.groqCommentaryModel).toBe("openai/gpt-oss-20b");
    expect(parsed.groqAskModel).toBe("qwen/qwen3.8-27b");
    expect(parsed.openRouterApiKey).toBeUndefined();
    expect(parsed.openRouterCommentaryModels).toEqual([
      "google/gemma-4-26b-a4b-it:free",
      "google/gemma-4-31b-it:free",
    ]);
    expect(parsed.geminiApiKey).toBeUndefined();
    expect(parsed.geminiModel).toBe("gemini-3.1-flash-lite");
    expect(parsed.geminiDailyLimit).toBe(10);
    expect(parsed.commentaryAiRatio).toBe(0.25);
  });

  it.each([
    { DATABASE_URL: "https://example.com" },
    { REDIS_URL: undefined },
    { PORT: "not-a-port" },
    { CORS_ORIGINS: "*" },
    { CORS_ORIGINS: "https://example.com/path" },
    { LOG_LEVEL: "verbose" },
    { JWT_SECRET: undefined },
    { JWT_SECRET: "too-short-secret" },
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

  it("redacts short or missing JWT_SECRET values from validation error messages", () => {
    const shortSecret = "short_secret_value_123";
    let caughtShort = "";
    try {
      parseEnvironment({
        ...valid,
        JWT_SECRET: shortSecret,
      });
    } catch (error) {
      caughtShort = error instanceof Error ? error.message : String(error);
    }
    expect(caughtShort).toBe("Invalid environment: JWT_SECRET");
    expect(caughtShort).not.toContain(shortSecret);

    let caughtMissing = "";
    try {
      parseEnvironment({
        ...valid,
        JWT_SECRET: undefined,
      });
    } catch (error) {
      caughtMissing = error instanceof Error ? error.message : String(error);
    }
    expect(caughtMissing).toBe("Invalid environment: JWT_SECRET");
  });
});
