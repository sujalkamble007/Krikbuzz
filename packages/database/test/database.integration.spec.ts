import { randomUUID } from "node:crypto";
import {
  InningsStatus,
  MatchRoundStatus,
  OverStatus,
  PredictionBucket,
  Prisma,
  PrismaClient,
  UserRole,
} from "@prisma/client";

const DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://krikbuzz:krikbuzz_local@127.0.0.1:15432/krikbuzz";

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

interface TrackedFixtures {
  outboxEventIds: string[];
  inningsSummaryIds: string[];
  commentaryIds: string[];
  chatMessageIds: string[];
  leaderboardEntryIds: string[];
  predictionSettlementIds: string[];
  predictionIds: string[];
  ballIds: string[];
  overIds: string[];
  inningsIds: string[];
  roundIds: string[];
  matchIds: string[];
  playerIds: string[];
  teamIds: string[];
  userIds: string[];
}

function emptyFixtures(): TrackedFixtures {
  return {
    outboxEventIds: [],
    inningsSummaryIds: [],
    commentaryIds: [],
    chatMessageIds: [],
    leaderboardEntryIds: [],
    predictionSettlementIds: [],
    predictionIds: [],
    ballIds: [],
    overIds: [],
    inningsIds: [],
    roundIds: [],
    matchIds: [],
    playerIds: [],
    teamIds: [],
    userIds: [],
  };
}

function testTag(): string {
  return `test_${randomUUID()}`;
}

function isPrismaKnownError(
  error: unknown,
  code: string,
): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}

describe("Database schema and constraint integration", () => {
  let prisma: PrismaClient;
  let fixtures: TrackedFixtures;

  async function cleanupFixtures(): Promise<void> {
    const f = fixtures;
    fixtures = emptyFixtures();

    if (f.outboxEventIds.length > 0) {
      await prisma.outboxEvent.deleteMany({
        where: { id: { in: f.outboxEventIds } },
      });
    }
    if (f.inningsSummaryIds.length > 0) {
      await prisma.inningsSummary.deleteMany({
        where: { id: { in: f.inningsSummaryIds } },
      });
    }
    if (f.commentaryIds.length > 0) {
      await prisma.commentary.deleteMany({
        where: { id: { in: f.commentaryIds } },
      });
    }
    if (f.chatMessageIds.length > 0) {
      await prisma.chatMessage.deleteMany({
        where: { id: { in: f.chatMessageIds } },
      });
    }
    if (f.leaderboardEntryIds.length > 0) {
      await prisma.leaderboardEntry.deleteMany({
        where: { id: { in: f.leaderboardEntryIds } },
      });
    }
    if (f.predictionSettlementIds.length > 0) {
      await prisma.predictionSettlement.deleteMany({
        where: { id: { in: f.predictionSettlementIds } },
      });
    }
    if (f.predictionIds.length > 0) {
      await prisma.prediction.deleteMany({
        where: { id: { in: f.predictionIds } },
      });
    }
    if (f.ballIds.length > 0) {
      await prisma.ball.deleteMany({
        where: { id: { in: f.ballIds } },
      });
    }
    if (f.overIds.length > 0) {
      await prisma.over.deleteMany({
        where: { id: { in: f.overIds } },
      });
    }
    if (f.inningsIds.length > 0) {
      await prisma.innings.deleteMany({
        where: { id: { in: f.inningsIds } },
      });
    }
    if (f.roundIds.length > 0) {
      await prisma.matchRound.deleteMany({
        where: { id: { in: f.roundIds } },
      });
    }
    if (f.matchIds.length > 0) {
      await prisma.match.deleteMany({
        where: { id: { in: f.matchIds } },
      });
    }
    if (f.playerIds.length > 0) {
      await prisma.player.deleteMany({
        where: { id: { in: f.playerIds } },
      });
    }
    if (f.teamIds.length > 0) {
      await prisma.team.deleteMany({
        where: { id: { in: f.teamIds } },
      });
    }
    if (f.userIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: f.userIds } },
      });
    }
  }

  async function createMatchGraph() {
    const tag = testTag();
    const homeTeam = await prisma.team.create({
      data: { id: `${tag}_home`, name: "Home XI", shortName: "HOM" },
    });
    fixtures.teamIds.push(homeTeam.id);

    const awayTeam = await prisma.team.create({
      data: { id: `${tag}_away`, name: "Away XI", shortName: "AWY" },
    });
    fixtures.teamIds.push(awayTeam.id);

    const striker = await prisma.player.create({
      data: { teamId: homeTeam.id, name: "Striker", role: "batter" },
    });
    const nonStriker = await prisma.player.create({
      data: { teamId: homeTeam.id, name: "Non Striker", role: "batter" },
    });
    const bowler = await prisma.player.create({
      data: { teamId: awayTeam.id, name: "Bowler", role: "bowler" },
    });
    fixtures.playerIds.push(striker.id, nonStriker.id, bowler.id);

    const match = await prisma.match.create({
      data: {
        id: `${tag}_match`,
        homeTeamId: homeTeam.id,
        awayTeamId: awayTeam.id,
        lastSeq: 0n,
      },
    });
    fixtures.matchIds.push(match.id);

    const round = await prisma.matchRound.create({
      data: {
        matchId: match.id,
        roundNo: 1,
        status: MatchRoundStatus.active,
        startedAt: new Date(),
      },
    });
    fixtures.roundIds.push(round.id);

    const innings = await prisma.innings.create({
      data: {
        roundId: round.id,
        inningsNo: 1,
        battingTeamId: homeTeam.id,
        status: InningsStatus.active,
      },
    });
    fixtures.inningsIds.push(innings.id);

    const over = await prisma.over.create({
      data: {
        inningsId: innings.id,
        overNo: 1,
        status: OverStatus.upcoming,
      },
    });
    fixtures.overIds.push(over.id);

    const user = await prisma.user.create({
      data: {
        emailNormalized: `${tag}@example.test`,
        name: "Test Fan",
        passwordHash: "not-a-real-hash",
        role: UserRole.fan,
      },
    });
    fixtures.userIds.push(user.id);

    return {
      tag,
      homeTeam,
      awayTeam,
      striker,
      nonStriker,
      bowler,
      match,
      round,
      innings,
      over,
      user,
    };
  }

  async function createBall(
    graph: Awaited<ReturnType<typeof createMatchGraph>>,
    seq: bigint,
  ) {
    const ball = await prisma.ball.create({
      data: {
        matchId: graph.match.id,
        overId: graph.over.id,
        seq,
        strikerId: graph.striker.id,
        nonStrikerId: graph.nonStriker.id,
        bowlerId: graph.bowler.id,
        batRuns: 1,
        extraRuns: 0,
        isLegal: true,
        isWicket: false,
        scoreRuns: 1,
        scoreWickets: 0,
        scoreLegalBalls: 1,
      },
    });
    fixtures.ballIds.push(ball.id);
    return ball;
  }

  beforeAll(async () => {
    fixtures = emptyFixtures();
    prisma = new PrismaClient({
      datasources: { db: { url: DATABASE_URL } },
    });
    await prisma.$connect();
  });

  afterEach(async () => {
    await cleanupFixtures();
  });

  afterAll(async () => {
    await cleanupFixtures();
    await prisma.$disconnect();
  });

  it("contains all 16 domain tables in information_schema.tables", async () => {
    const rows = await prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
    `;
    const actualTables = new Set(rows.map((r) => r.table_name));
    for (const table of EXPECTED_TABLES) {
      expect(actualTables.has(table)).toBe(true);
    }
  });

  it("contains both PostgreSQL-native partial indexes in pg_indexes", async () => {
    const rows = await prisma.$queryRaw<
      Array<{ indexname: string; indexdef: string }>
    >`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN (
          'match_rounds_one_active_per_match',
          'outbox_events_pending_idx'
        )
    `;

    const indexMap = new Map(rows.map((r) => [r.indexname, r.indexdef]));
    expect(indexMap.get("match_rounds_one_active_per_match")).toContain(
      "WHERE (status = 'active'::match_round_status)",
    );
    expect(indexMap.get("outbox_events_pending_idx")).toContain(
      "WHERE (published_at IS NULL)",
    );
  });

  describe("required uniqueness constraints", () => {
    it("rejects duplicate balls (match_id, seq)", async () => {
      const g = await createMatchGraph();
      await createBall(g, 1n);

      await expect(
        prisma.ball.create({
          data: {
            matchId: g.match.id,
            overId: g.over.id,
            seq: 1n,
            strikerId: g.striker.id,
            nonStrikerId: g.nonStriker.id,
            bowlerId: g.bowler.id,
            batRuns: 0,
            extraRuns: 0,
            isLegal: true,
            scoreRuns: 1,
            scoreWickets: 0,
            scoreLegalBalls: 2,
          },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
    });

    it("rejects duplicate predictions (user_id, over_id)", async () => {
      const g = await createMatchGraph();
      const pred = await prisma.prediction.create({
        data: {
          userId: g.user.id,
          overId: g.over.id,
          bucket: PredictionBucket.ZERO_FIVE,
        },
      });
      fixtures.predictionIds.push(pred.id);

      await expect(
        prisma.prediction.create({
          data: {
            userId: g.user.id,
            overId: g.over.id,
            bucket: PredictionBucket.SIX_TEN,
          },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
    });

    it("rejects duplicate prediction_settlements (prediction_id)", async () => {
      const g = await createMatchGraph();
      const pred = await prisma.prediction.create({
        data: {
          userId: g.user.id,
          overId: g.over.id,
          bucket: PredictionBucket.SIX_TEN,
        },
      });
      fixtures.predictionIds.push(pred.id);

      const settlement = await prisma.predictionSettlement.create({
        data: {
          predictionId: pred.id,
          actualBucket: PredictionBucket.SIX_TEN,
          points: 10,
        },
      });
      fixtures.predictionSettlementIds.push(settlement.id);

      await expect(
        prisma.predictionSettlement.create({
          data: {
            predictionId: pred.id,
            actualBucket: PredictionBucket.SIX_TEN,
            points: 10,
          },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
    });

    it("rejects duplicate leaderboard_entries (round_id, user_id)", async () => {
      const g = await createMatchGraph();
      const entry = await prisma.leaderboardEntry.create({
        data: {
          roundId: g.round.id,
          userId: g.user.id,
          points: 10,
          exactCount: 1,
        },
      });
      fixtures.leaderboardEntryIds.push(entry.id);

      await expect(
        prisma.leaderboardEntry.create({
          data: {
            roundId: g.round.id,
            userId: g.user.id,
            points: 3,
            exactCount: 0,
          },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
    });

    it("rejects duplicate commentaries (ball_id)", async () => {
      const g = await createMatchGraph();
      const ball = await createBall(g, 1n);

      const commentary = await prisma.commentary.create({
        data: { ballId: ball.id, text: "Driven cleanly for a single." },
      });
      fixtures.commentaryIds.push(commentary.id);

      await expect(
        prisma.commentary.create({
          data: { ballId: ball.id, text: "Duplicate commentary line." },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
    });
  });

  describe("additional constraints and checks", () => {
    it("rejects duplicate users.email_normalized", async () => {
      const email = `${testTag()}@example.test`;
      const user = await prisma.user.create({
        data: {
          emailNormalized: email,
          name: "First User",
          passwordHash: "hash",
        },
      });
      fixtures.userIds.push(user.id);

      await expect(
        prisma.user.create({
          data: {
            emailNormalized: email,
            name: "Second User",
            passwordHash: "hash",
          },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
    });

    it("rejects a second active round for the same match", async () => {
      const g = await createMatchGraph();
      await expect(
        prisma.matchRound.create({
          data: {
            matchId: g.match.id,
            roundNo: 2,
            status: MatchRoundStatus.active,
            startedAt: new Date(),
          },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
    });

    it("rejects matches where home_team_id equals away_team_id", async () => {
      const g = await createMatchGraph();
      await expect(
        prisma.match.create({
          data: {
            id: `${g.tag}_same_team`,
            homeTeamId: g.homeTeam.id,
            awayTeamId: g.homeTeam.id,
          },
        }),
      ).rejects.toThrow();
    });

    it("rejects balls with seq <= 0", async () => {
      const g = await createMatchGraph();
      await expect(createBall(g, 0n)).rejects.toThrow();
    });

    it("rejects innings with wickets = 11", async () => {
      const g = await createMatchGraph();
      await expect(
        prisma.innings.create({
          data: {
            roundId: g.round.id,
            inningsNo: 2,
            battingTeamId: g.awayTeam.id,
            wickets: 11,
            status: InningsStatus.pending,
          },
        }),
      ).rejects.toThrow();
    });

    it("rejects overs with legal_balls = 7", async () => {
      const g = await createMatchGraph();
      await expect(
        prisma.over.create({
          data: {
            inningsId: g.innings.id,
            overNo: 2,
            legalBalls: 7,
            status: OverStatus.active,
          },
        }),
      ).rejects.toThrow();
    });

    it("rejects prediction_settlements with points = 5", async () => {
      const g = await createMatchGraph();
      const pred = await prisma.prediction.create({
        data: {
          userId: g.user.id,
          overId: g.over.id,
          bucket: PredictionBucket.ZERO_FIVE,
        },
      });
      fixtures.predictionIds.push(pred.id);

      await expect(
        prisma.predictionSettlement.create({
          data: {
            predictionId: pred.id,
            actualBucket: PredictionBucket.SIX_TEN,
            points: 5,
          },
        }),
      ).rejects.toThrow();
    });

    it("rejects innings_summaries with highlights length != 3", async () => {
      const g = await createMatchGraph();
      await expect(
        prisma.inningsSummary.create({
          data: {
            inningsId: g.innings.id,
            summary: "Short summary",
            highlights: ["One", "Two"],
          },
        }),
      ).rejects.toThrow();
    });

    it("rejects duplicate outbox_events (event_id, destination)", async () => {
      const g = await createMatchGraph();
      const eventId = `${g.tag}_evt`;
      const row = await prisma.outboxEvent.create({
        data: {
          matchId: g.match.id,
          eventId,
          eventType: "ball.committed",
          payload: { seq: 1 },
          destination: "redis",
          nextAttemptAt: new Date(),
        },
      });
      fixtures.outboxEventIds.push(row.id);

      await expect(
        prisma.outboxEvent.create({
          data: {
            matchId: g.match.id,
            eventId,
            eventType: "ball.committed",
            payload: { seq: 1 },
            destination: "redis",
            nextAttemptAt: new Date(),
          },
        }),
      ).rejects.toMatchObject({ code: "P2002" });
    });
  });

  describe("foreign key Restrict behavior", () => {
    it("prevents deleting a match with committed rounds/balls", async () => {
      const g = await createMatchGraph();
      await createBall(g, 1n);

      await expect(
        prisma.match.delete({ where: { id: g.match.id } }),
      ).rejects.toMatchObject({ code: "P2003" });
    });

    it("prevents deleting an over with committed balls", async () => {
      const g = await createMatchGraph();
      await createBall(g, 1n);

      await expect(
        prisma.over.delete({ where: { id: g.over.id } }),
      ).rejects.toMatchObject({ code: "P2003" });
    });
  });

  describe("transactions and concurrency", () => {
    it("rolls back both last_seq increment and ball insert when transaction throws", async () => {
      const g = await createMatchGraph();

      await expect(
        prisma.$transaction(async (tx) => {
          await tx.match.update({
            where: { id: g.match.id },
            data: { lastSeq: { increment: 1n } },
          });
          await tx.ball.create({
            data: {
              matchId: g.match.id,
              overId: g.over.id,
              seq: 1n,
              strikerId: g.striker.id,
              nonStrikerId: g.nonStriker.id,
              bowlerId: g.bowler.id,
              batRuns: 4,
              extraRuns: 0,
              isLegal: true,
              scoreRuns: 4,
              scoreWickets: 0,
              scoreLegalBalls: 1,
            },
          });
          throw new Error("Simulated failure after writes");
        }),
      ).rejects.toThrow("Simulated failure after writes");

      const refreshedMatch = await prisma.match.findUniqueOrThrow({
        where: { id: g.match.id },
      });
      const ballCount = await prisma.ball.count({
        where: { matchId: g.match.id },
      });

      expect(refreshedMatch.lastSeq).toBe(0n);
      expect(ballCount).toBe(0);
    });

    it("allows exactly 1 of 2 concurrent ball inserts with the same (match_id, seq)", async () => {
      const g = await createMatchGraph();

      const results = await Promise.allSettled([
        prisma.$transaction((tx) =>
          tx.ball.create({
            data: {
              matchId: g.match.id,
              overId: g.over.id,
              seq: 1n,
              strikerId: g.striker.id,
              nonStrikerId: g.nonStriker.id,
              bowlerId: g.bowler.id,
              batRuns: 1,
              extraRuns: 0,
              isLegal: true,
              scoreRuns: 1,
              scoreWickets: 0,
              scoreLegalBalls: 1,
            },
          }),
        ),
        prisma.$transaction((tx) =>
          tx.ball.create({
            data: {
              matchId: g.match.id,
              overId: g.over.id,
              seq: 1n,
              strikerId: g.striker.id,
              nonStrikerId: g.nonStriker.id,
              bowlerId: g.bowler.id,
              batRuns: 2,
              extraRuns: 0,
              isLegal: true,
              scoreRuns: 2,
              scoreWickets: 0,
              scoreLegalBalls: 1,
            },
          }),
        ),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const winner = fulfilled[0];
      if (winner) {
        fixtures.ballIds.push(winner.value.id);
      }

      const loser = rejected[0];
      expect(loser && isPrismaKnownError(loser.reason, "P2002")).toBe(true);
    });

    it("allows exactly 1 of 2 concurrent predictions with the same (user_id, over_id)", async () => {
      const g = await createMatchGraph();

      const results = await Promise.allSettled([
        prisma.$transaction((tx) =>
          tx.prediction.create({
            data: {
              userId: g.user.id,
              overId: g.over.id,
              bucket: PredictionBucket.ZERO_FIVE,
            },
          }),
        ),
        prisma.$transaction((tx) =>
          tx.prediction.create({
            data: {
              userId: g.user.id,
              overId: g.over.id,
              bucket: PredictionBucket.ELEVEN_PLUS,
            },
          }),
        ),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const winner = fulfilled[0];
      if (winner) {
        fixtures.predictionIds.push(winner.value.id);
      }

      const loser = rejected[0];
      expect(loser && isPrismaKnownError(loser.reason, "P2002")).toBe(true);
    });

    it("preserves existing last_seq on idempotent match upsert", async () => {
      const g = await createMatchGraph();

      await prisma.match.update({
        where: { id: g.match.id },
        data: { lastSeq: 42n },
      });

      const upserted = await prisma.match.upsert({
        where: { id: g.match.id },
        create: {
          id: g.match.id,
          homeTeamId: g.homeTeam.id,
          awayTeamId: g.awayTeam.id,
          lastSeq: 0n,
        },
        update: {},
      });

      expect(upserted.lastSeq).toBe(42n);
    });
  });
});
