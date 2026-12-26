import type { AppEnvironment } from "../src/config/environment";
import type { MatchesService } from "../src/modules/matches";
import type { MatchSummaryDto } from "../src/modules/matches/matches.types";
import {
  CricApiProvider,
  FeedProviderError,
  FeedService,
  SportmonksProvider,
} from "../src/modules/feed";

const SYNTHETIC_CRICAPI_KEY = "synthetic_cricapi_key_do_not_leak_987654"; // gitleaks:allow
const SYNTHETIC_SPORTMONKS_TOKEN =
  "synthetic_sportmonks_token_do_not_leak_123456"; // gitleaks:allow
const LIVE_TTL_MS = 15 * 60 * 1000;

const demoMatch: MatchSummaryDto = {
  id: "demo",
  homeTeam: { id: "team-ind", name: "India", shortName: "IND" },
  awayTeam: { id: "team-aus", name: "Australia", shortName: "AUS" },
  lastSeq: 12,
  roundNo: 1,
  roundStatus: "live",
  innings: {
    inningsNo: 1,
    battingTeamId: "team-ind",
    runs: 24,
    wickets: 0,
    overs: "2.0",
    runRate: 12,
    status: "live",
    target: null,
  },
};

function makeResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  const headerMap = new Map(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => headerMap.get(name.toLowerCase()) ?? null,
    },
    json: async () => body,
  } as unknown as Response;
}

function makeEnv(overrides: {
  cricApiKey?: string;
  sportmonksApiToken?: string;
}): AppEnvironment {
  return {
    port: 3001,
    trustLoopbackProxy: false,
    databaseUrl: "postgresql://local:local@localhost:15432/krikbuzz",
    redisUrl: "",
    redisFallbackUrl: undefined,
    redisUrls: [],
    redisDailyCommandLimit: 15000,
    origins: ["http://localhost:3000"],
    logLevel: "silent",
    jwtSecret: "test_only_jwt_secret_for_jest_suites_1234567890",
    jwtExpiresIn: "1h",
    adminProvisionSecret: undefined,
    adminSimulationMatchIds: ["demo"],
    simulatorEnabled: false,
    simulatorIntervalMs: 2000,
    matchMaxOvers: 5,
    commentaryWorkerEnabled: false,
    commentaryQueueMode: "bullmq",
    commentaryAiRatio: 1,
    groqApiKey: undefined,
    groqApiKeys: [],
    groqModel: "qwen/qwen3.8-27b",
    groqModerationModel: "openai/gpt-oss-safeguard-20b",
    groqCommentaryModel: "qwen/qwen3.8-27b",
    groqAskModel: "qwen/qwen3.8-27b",
    geminiApiKey: undefined,
    geminiModel: "gemini-3.1-flash-lite",
    geminiDailyLimit: 10,
    openRouterApiKey: undefined,
    openRouterCommentaryModels: ["google/gemma-4-26b-a4b-it:free"],
    redisPubSubEnabled: false,
    vapidPublicKey: undefined,
    vapidPrivateKey: undefined,
    vapidSubject: undefined,
    ...overrides,
  } as AppEnvironment;
}

function makeMatchesService(
  featured: MatchSummaryDto | null = demoMatch,
): MatchesService {
  return {
    listMatches: jest.fn(async () => ({
      matches: featured ? [featured] : [],
    })),
  } as unknown as MatchesService;
}

function cricApiPayload(
  matches: Array<Record<string, unknown>>,
  info?: Record<string, unknown>,
) {
  return {
    status: "success",
    info: info ?? { hitsToday: 10, hitsLimit: 100 },
    data: matches,
  };
}

const mixedCricApiMatches = [
  {
    id: "live-1",
    name: "India vs Australia",
    matchType: "t20",
    status: "India opt to bat",
    venue: "Wankhede Stadium, Mumbai",
    dateTimeGMT: "2026-12-22T14:00:00",
    teams: ["India", "Australia"],
    teamInfo: [
      { name: "India", shortname: "IND" },
      { name: "Australia", shortname: "AUS" },
    ],
    score: [{ r: 142, w: 3, o: 16.2, inning: "India Inning 1" }],
    matchStarted: true,
    matchEnded: false,
  },
  {
    id: "upcoming-1",
    name: "England vs South Africa",
    matchType: "odi",
    status: "Match not started",
    venue: "Lord's, London",
    dateTimeGMT: "2026-12-23T10:00:00",
    teams: ["England", "South Africa"],
    matchStarted: false,
    matchEnded: false,
  },
  {
    id: "recent-1",
    name: "New Zealand vs Pakistan",
    matchType: "test",
    status: "New Zealand won by 5 wickets",
    venue: "Basin Reserve, Wellington",
    dateTimeGMT: "2026-12-20T00:00:00",
    teams: ["New Zealand", "Pakistan"],
    score: [{ r: 310, w: 5, o: 84.4, inning: "New Zealand Inning 1" }],
    matchStarted: true,
    matchEnded: true,
  },
];

const mixedSportmonksPayload = {
  data: [
    {
      id: 101,
      type: "T20I",
      status: "1st Innings",
      note: "England batting",
      starting_at: "2026-12-22T15:00:00.000000Z",
      localteam: { id: 1, name: "England", code: "ENG" },
      visitorteam: { id: 2, name: "India", code: "IND" },
      runs: [{ team_id: 1, inning: 1, score: 88, wickets: 2, overs: 10.3 }],
      venue: { name: "Edgbaston", city: "Birmingham" },
    },
    {
      id: 102,
      type: "ODI",
      status: "NS",
      note: null,
      starting_at: "2026-12-24T09:00:00.000000Z",
      localteam: { id: 3, name: "Sri Lanka", code: "SL" },
      visitorteam: { id: 4, name: "West Indies", code: "WI" },
      runs: [],
      venue: { name: "R. Premadasa Stadium", city: "Colombo" },
    },
    {
      id: 103,
      type: "T20I",
      status: "Finished",
      note: "Australia won by 12 runs",
      starting_at: "2026-12-21T12:00:00.000000Z",
      localteam: { id: 5, name: "Australia", code: "AUS" },
      visitorteam: { id: 6, name: "New Zealand", code: "NZ" },
      runs: [{ team_id: 5, inning: 1, score: 190, wickets: 6, overs: 20 }],
      venue: { name: "MCG", city: "Melbourne" },
    },
  ],
};

describe("CricApiProvider", () => {
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    fetchMock = jest.spyOn(global, "fetch");
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("parses currentMatches JSON and classifies live, upcoming, and recent matches", async () => {
    fetchMock.mockImplementation(async () =>
      makeResponse(cricApiPayload(mixedCricApiMatches)),
    );
    const provider = new CricApiProvider(SYNTHETIC_CRICAPI_KEY);

    const live = await provider.fetchMatches("live");
    expect(live).toHaveLength(1);
    expect(live[0]).toEqual({
      id: "cricapi:live-1",
      name: "India vs Australia",
      matchType: "t20",
      statusText: "India opt to bat",
      state: "live",
      venue: "Wankhede Stadium, Mumbai",
      dateTimeGMT: "2026-12-22T14:00:00",
      teams: [
        { name: "India", shortName: "IND" },
        { name: "Australia", shortName: "AUS" },
      ],
      score: [
        { runs: 142, wickets: 3, overs: "16.2", inning: "India Inning 1" },
      ],
      provider: "cricapi",
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      "/v1/currentMatches",
    );

    const upcoming = await provider.fetchMatches("upcoming");
    expect(upcoming).toHaveLength(1);
    expect(upcoming[0]).toMatchObject({
      id: "cricapi:upcoming-1",
      state: "upcoming",
      matchType: "odi",
      teams: [
        { name: "England", shortName: null },
        { name: "South Africa", shortName: null },
      ],
      score: [],
    });

    const recent = await provider.fetchMatches("recent");
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({
      id: "cricapi:recent-1",
      state: "recent",
      matchType: "test",
      score: [
        {
          runs: 310,
          wickets: 5,
          overs: "84.4",
          inning: "New Zealand Inning 1",
        },
      ],
    });
  });

  it("flags cooldown: true when hitsToday >= hitsLimit", async () => {
    fetchMock.mockResolvedValue(
      makeResponse(
        cricApiPayload(mixedCricApiMatches, { hitsToday: 100, hitsLimit: 100 }),
      ),
    );
    const provider = new CricApiProvider(SYNTHETIC_CRICAPI_KEY);

    await expect(provider.fetchMatches("live")).rejects.toMatchObject({
      name: "FeedProviderError",
      provider: "cricapi",
      cooldown: true,
    });
  });

  it("flags cooldown: true on HTTP 429", async () => {
    fetchMock.mockResolvedValue(
      makeResponse({ status: "failure" }, 429, { "retry-after": "120" }),
    );
    const provider = new CricApiProvider(SYNTHETIC_CRICAPI_KEY);

    let caught: unknown;
    try {
      await provider.fetchMatches("live");
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(FeedProviderError);
    expect(caught).toMatchObject({
      provider: "cricapi",
      cooldown: true,
      cooldownMs: 120_000,
    });
  });
});

describe("SportmonksProvider", () => {
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    fetchMock = jest.spyOn(global, "fetch");
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("parses livescores JSON with teams, runs, venue, and status classification", async () => {
    fetchMock.mockImplementation(async () =>
      makeResponse(mixedSportmonksPayload),
    );
    const provider = new SportmonksProvider(SYNTHETIC_SPORTMONKS_TOKEN);

    const live = await provider.fetchMatches("live");
    expect(live).toHaveLength(1);
    expect(live[0]).toEqual({
      id: "sportmonks:101",
      name: "England vs India",
      matchType: "T20I",
      statusText: "England batting",
      state: "live",
      venue: "Edgbaston, Birmingham",
      dateTimeGMT: "2026-12-22T15:00:00.000000Z",
      teams: [
        { name: "England", shortName: "ENG" },
        { name: "India", shortName: "IND" },
      ],
      score: [
        {
          runs: 88,
          wickets: 2,
          overs: "10.3",
          inning: "England Inning 1",
        },
      ],
      provider: "sportmonks",
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      "/api/v2.0/livescores",
    );

    const upcoming = await provider.fetchMatches("upcoming");
    expect(upcoming).toHaveLength(1);
    expect(upcoming[0]).toMatchObject({
      id: "sportmonks:102",
      state: "upcoming",
      venue: "R. Premadasa Stadium, Colombo",
    });

    const recent = await provider.fetchMatches("recent");
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({
      id: "sportmonks:103",
      state: "recent",
      statusText: "Australia won by 12 runs",
    });
  });

  it.each([429, 401, 403])(
    "flags cooldown: true on HTTP %d",
    async (statusCode) => {
      fetchMock.mockResolvedValue(
        makeResponse({ message: "error" }, statusCode),
      );
      const provider = new SportmonksProvider(SYNTHETIC_SPORTMONKS_TOKEN);

      let caught: unknown;
      try {
        await provider.fetchMatches("live");
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(FeedProviderError);
      expect(caught).toMatchObject({
        provider: "sportmonks",
        cooldown: true,
      });
      expect((caught as FeedProviderError).cooldownMs).toBeGreaterThan(0);
    },
  );
});

describe("FeedService", () => {
  let fetchMock: jest.SpyInstance;
  let nowMs: number;
  let services: FeedService[];

  beforeEach(() => {
    nowMs = Date.parse("2026-12-22T12:00:00.000Z");
    jest.spyOn(Date, "now").mockImplementation(() => nowMs);
    fetchMock = jest.spyOn(global, "fetch");
    services = [];
  });

  afterEach(async () => {
    for (const service of services) {
      await service.onModuleDestroy();
    }
    jest.restoreAllMocks();
  });

  function createService(overrides: {
    cricApiKey?: string;
    sportmonksApiToken?: string;
  }): FeedService {
    const service = new FeedService(makeEnv(overrides), makeMatchesService());
    services.push(service);
    return service;
  }

  it("alternates round-robin between cricapi and sportmonks across cache refreshes", async () => {
    fetchMock.mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("api.cricapi.com")) {
        return makeResponse(cricApiPayload([mixedCricApiMatches[0]!]));
      }
      return makeResponse(mixedSportmonksPayload);
    });

    const service = createService({
      cricApiKey: SYNTHETIC_CRICAPI_KEY,
      sportmonksApiToken: SYNTHETIC_SPORTMONKS_TOKEN,
    });

    const first = await service.getMatches("live");
    expect(first.meta.source).toBe("cricapi");
    expect(first.meta.stale).toBe(false);

    nowMs += LIVE_TTL_MS + 1;
    const second = await service.getMatches("live");
    expect(second.meta.source).toBe("sportmonks");
    expect(second.meta.stale).toBe(false);

    nowMs += LIVE_TTL_MS + 1;
    const third = await service.getMatches("live");
    expect(third.meta.source).toBe("cricapi");
    expect(third.meta.stale).toBe(false);

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("fails over seamlessly to the alternate provider on HTTP 429 cooldown", async () => {
    fetchMock.mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("api.cricapi.com")) {
        return makeResponse({ status: "failure" }, 429);
      }
      return makeResponse(mixedSportmonksPayload);
    });

    const service = createService({
      cricApiKey: SYNTHETIC_CRICAPI_KEY,
      sportmonksApiToken: SYNTHETIC_SPORTMONKS_TOKEN,
    });

    const result = await service.getMatches("live");
    expect(result.meta.source).toBe("sportmonks");
    expect(result.meta.stale).toBe(false);
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0]?.id).toBe("sportmonks:101");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("deduplicates 10 concurrent calls for status=live into a single upstream fetch", async () => {
    let resolveFetch: ((value: Response) => void) | undefined;
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const service = createService({
      cricApiKey: SYNTHETIC_CRICAPI_KEY,
    });

    const pending = Array.from({ length: 10 }, () =>
      service.getMatches("live"),
    );
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch?.(makeResponse(cricApiPayload([mixedCricApiMatches[0]!])));
    const results = await Promise.all(pending);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results).toHaveLength(10);
    for (const res of results) {
      expect(res.meta.source).toBe("cricapi");
      expect(res.matches).toHaveLength(1);
      expect(res.matches[0]?.id).toBe("cricapi:live-1");
    }
  });

  it("returns cached result on repeated calls within TTL without refetching", async () => {
    fetchMock.mockResolvedValue(
      makeResponse(cricApiPayload([mixedCricApiMatches[0]!])),
    );

    const service = createService({
      cricApiKey: SYNTHETIC_CRICAPI_KEY,
    });

    const first = await service.getMatches("live");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    nowMs += LIVE_TTL_MS - 1_000;
    const second = await service.getMatches("live");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.meta).toEqual(first.meta);
    expect(second.matches).toEqual(first.matches);
  });

  it("filters matches case-insensitively by country and returns sorted countries", async () => {
    fetchMock.mockResolvedValue(
      makeResponse(
        cricApiPayload([
          {
            id: "m1",
            name: "England vs South Africa",
            matchType: "t20",
            status: "Live",
            teams: ["South Africa", "England"],
            matchStarted: true,
            matchEnded: false,
          },
          {
            id: "m2",
            name: "Australia vs India",
            matchType: "t20",
            status: "Live",
            teams: ["India", "Australia"],
            matchStarted: true,
            matchEnded: false,
          },
        ]),
      ),
    );

    const service = createService({
      cricApiKey: SYNTHETIC_CRICAPI_KEY,
    });

    const result = await service.getMatches("live", "india");
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0]?.id).toBe("cricapi:m2");
    expect(result.countries).toEqual([
      "Australia",
      "England",
      "India",
      "South Africa",
    ]);
  });

  it("returns unconfigured fallback cleanly without throwing when neither API key is set", async () => {
    const service = createService({});

    const result = await service.getMatches("live");
    expect(result).toEqual({
      featured: demoMatch,
      matches: [],
      countries: [],
      meta: {
        source: "unconfigured",
        stale: false,
        fetchedAt: null,
      },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never leaks synthetic API keys or tokens in serialized responses", async () => {
    const service = createService({
      cricApiKey: SYNTHETIC_CRICAPI_KEY,
      sportmonksApiToken: SYNTHETIC_SPORTMONKS_TOKEN,
    });

    fetchMock.mockImplementationOnce(async () =>
      makeResponse({ status: "failure" }, 429),
    );
    fetchMock.mockImplementationOnce(async () =>
      makeResponse(mixedSportmonksPayload),
    );

    const failoverResponse = await service.getMatches("live");
    const serializedFailover = JSON.stringify(failoverResponse);
    expect(serializedFailover).not.toContain(SYNTHETIC_CRICAPI_KEY);
    expect(serializedFailover).not.toContain(SYNTHETIC_SPORTMONKS_TOKEN);

    nowMs += LIVE_TTL_MS + 1;
    fetchMock.mockResolvedValue(makeResponse({ message: "unauthorized" }, 401));
    const staleResponse = await service.getMatches("live");
    const serializedStale = JSON.stringify(staleResponse);
    expect(serializedStale).not.toContain(SYNTHETIC_CRICAPI_KEY);
    expect(serializedStale).not.toContain(SYNTHETIC_SPORTMONKS_TOKEN);
  });
});
