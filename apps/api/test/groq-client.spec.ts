import {
  callGroqWithFailover,
  resetGroqKeyStateForTests,
} from "../src/modules/ai/groq-client";

function response(status: number, headers?: HeadersInit): Response {
  return new Response(
    status === 200
      ? JSON.stringify({ choices: [{ message: { content: "ok" } }] })
      : JSON.stringify({ error: "rate_limited" }),
    { status, headers },
  );
}

describe("Groq quota guard", () => {
  const originalInterval = process.env.GROQ_MIN_INTERVAL_MS;

  beforeEach(() => {
    resetGroqKeyStateForTests();
    delete process.env.GROQ_MIN_INTERVAL_MS;
  });

  afterAll(() => {
    if (originalInterval === undefined) delete process.env.GROQ_MIN_INTERVAL_MS;
    else process.env.GROQ_MIN_INTERVAL_MS = originalInterval;
  });

  it("skips all keys during a provider cooldown instead of issuing another request", async () => {
    const fetchFn = jest.fn(async () => response(429));
    const options = {
      apiKeys: ["quota-key-a", "quota-key-b"],
      model: "quota-model",
      messages: [{ role: "user" as const, content: "hello" }],
      fetchFn: fetchFn as typeof fetch,
    };

    await expect(callGroqWithFailover(options)).rejects.toThrow("HTTP 429");
    expect(fetchFn).toHaveBeenCalledTimes(2);

    await expect(callGroqWithFailover(options)).rejects.toThrow("HTTP 429");
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("applies proactive per-key pacing when configured", async () => {
    process.env.GROQ_MIN_INTERVAL_MS = "60000";
    const fetchFn = jest.fn(async () => response(200));
    const options = {
      apiKeys: ["paced-key"],
      model: "paced-model",
      messages: [{ role: "user" as const, content: "hello" }],
      fetchFn: fetchFn as typeof fetch,
    };

    await expect(callGroqWithFailover(options)).resolves.toBe("ok");
    await expect(callGroqWithFailover(options)).rejects.toThrow("HTTP 429");
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("honors a provider Retry-After longer than the local backoff", async () => {
    const fetchFn = jest.fn(async () =>
      response(429, { "retry-after": "120" }),
    );
    const options = {
      apiKeys: ["retry-after-key"],
      model: "retry-after-model",
      messages: [{ role: "user" as const, content: "hello" }],
      fetchFn: fetchFn as typeof fetch,
    };

    await expect(callGroqWithFailover(options)).rejects.toThrow("HTTP 429");
    await expect(callGroqWithFailover(options)).rejects.toThrow("HTTP 429");
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});
