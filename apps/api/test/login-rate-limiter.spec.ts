import { InMemoryLoginRateLimiter } from "../src/modules/auth/login-rate-limiter.service";

describe("InMemoryLoginRateLimiter", () => {
  afterEach(() => jest.restoreAllMocks());

  it("rejects new keys at capacity without evicting existing rate limits", () => {
    jest.spyOn(Date, "now").mockReturnValue(0);
    const limiter = new InMemoryLoginRateLimiter(1, 60_000, 2);
    expect(limiter.consume("first")).toBe(true);
    expect(limiter.consume("second")).toBe(true);
    expect(limiter.consume("third")).toBe(false);
    expect(limiter.consume("first")).toBe(false);
  });

  it("allows new keys after stale entries are pruned", () => {
    const clock = jest.spyOn(Date, "now").mockReturnValue(0);
    const limiter = new InMemoryLoginRateLimiter(1, 60_000, 1);
    expect(limiter.consume("first")).toBe(true);
    expect(limiter.consume("second")).toBe(false);
    clock.mockReturnValue(60_001);
    expect(limiter.consume("second")).toBe(true);
  });
});
