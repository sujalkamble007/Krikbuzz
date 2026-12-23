import {
  ExtraType,
  InningsStatus,
  MatchRoundStatus,
  OverStatus,
  PredictionBucket,
  Prisma,
  PrismaClient,
  UserRole,
} from "@prisma/client";

const EXPECTED_TABLES = [
  "users",
  "teams",
  "players",
  "matches",
  "match_rounds",
  "innings",
  "overs",
  "balls",
  "predictions",
  "prediction_settlements",
  "leaderboard_entries",
  "chat_messages",
  "commentaries",
  "innings_summaries",
  "outbox_events",
  "push_subscriptions",
] as const;

const EXPECTED_MODEL_NAMES = [
  "User",
  "Team",
  "Player",
  "Match",
  "MatchRound",
  "Innings",
  "Over",
  "Ball",
  "Prediction",
  "PredictionSettlement",
  "LeaderboardEntry",
  "ChatMessage",
  "Commentary",
  "InningsSummary",
  "OutboxEvent",
  "PushSubscription",
] as const;

const EXPECTED_DELEGATES = [
  "user",
  "team",
  "player",
  "match",
  "matchRound",
  "innings",
  "over",
  "ball",
  "prediction",
  "predictionSettlement",
  "leaderboardEntry",
  "chatMessage",
  "commentary",
  "inningsSummary",
  "outboxEvent",
  "pushSubscription",
] as const;

describe("Prisma schema contract", () => {
  it("exposes all 16 domain models on Prisma.ModelName and PrismaClient", () => {
    const modelNames = Object.values(Prisma.ModelName).sort();
    expect(modelNames).toEqual([...EXPECTED_MODEL_NAMES].sort());

    const client = new PrismaClient({
      datasources: {
        db: { url: "postgresql://unused:unused@127.0.0.1:5432/unused" },
      },
    });

    for (const delegate of EXPECTED_DELEGATES) {
      expect(client[delegate]).toBeDefined();
      expect(typeof client[delegate].findMany).toBe("function");
    }
  });

  it("maps all 16 Prisma models to the exact table names from DATABASE_DESIGN.md", () => {
    const dbTableNames = Prisma.dmmf.datamodel.models
      .map((model) => model.dbName ?? model.name)
      .sort();

    expect(dbTableNames).toEqual([...EXPECTED_TABLES].sort());
  });

  it("defines prediction_bucket enum values matching the wire contract", () => {
    expect(Object.values(PredictionBucket).sort()).toEqual(
      ["ELEVEN_PLUS", "SIX_TEN", "ZERO_FIVE"].sort(),
    );

    const bucketEnum = Prisma.dmmf.datamodel.enums.find(
      (item) => item.name === "PredictionBucket",
    );
    expect(bucketEnum).toBeDefined();
    expect(bucketEnum?.dbName).toBe("prediction_bucket");

    const dbValues = bucketEnum?.values.map((v) => v.dbName ?? v.name);
    expect(dbValues).toEqual(["0-5", "6-10", "11+"]);
  });

  it("defines the remaining domain enums with expected values", () => {
    expect(Object.values(UserRole).sort()).toEqual(["admin", "fan"]);
    expect(Object.values(MatchRoundStatus).sort()).toEqual([
      "active",
      "completed",
    ]);
    expect(Object.values(InningsStatus).sort()).toEqual([
      "active",
      "completed",
      "pending",
    ]);
    expect(Object.values(OverStatus).sort()).toEqual([
      "active",
      "closed",
      "upcoming",
    ]);
    expect(Object.values(ExtraType).sort()).toEqual([
      "bye",
      "leg_bye",
      "no_ball",
      "wide",
    ]);
  });
});
