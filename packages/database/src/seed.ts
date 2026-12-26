import type { PrismaClient } from "@prisma/client";
import { createPrismaClient, runInTransaction } from "./client";

interface SeedTeam {
  id: string;
  name: string;
  shortName: string;
}

interface SeedPlayer {
  id: string;
  teamId: string;
  name: string;
  role: string;
}

const DEMO_MATCH_ID = "demo";
const ASHES_MATCH_ID = "ashes-demo";

const DEMO_TEAMS: readonly SeedTeam[] = [
  { id: "ind", name: "India", shortName: "IND" },
  { id: "aus", name: "Australia", shortName: "AUS" },
  { id: "eng", name: "England", shortName: "ENG" },
];

// Deterministic UUIDs ensure repeat seed runs never duplicate players.
const DEMO_PLAYERS: readonly SeedPlayer[] = [
  // India XI
  {
    id: "10000000-0000-4000-8000-000000000001",
    teamId: "ind",
    name: "Rohit Sharma",
    role: "batter",
  },
  {
    id: "10000000-0000-4000-8000-000000000002",
    teamId: "ind",
    name: "Virat Kohli",
    role: "batter",
  },
  {
    id: "10000000-0000-4000-8000-000000000003",
    teamId: "ind",
    name: "Suryakumar Yadav",
    role: "batter",
  },
  {
    id: "10000000-0000-4000-8000-000000000004",
    teamId: "ind",
    name: "Rishabh Pant",
    role: "wicketkeeper",
  },
  {
    id: "10000000-0000-4000-8000-000000000005",
    teamId: "ind",
    name: "Hardik Pandya",
    role: "all_rounder",
  },
  {
    id: "10000000-0000-4000-8000-000000000006",
    teamId: "ind",
    name: "Ravindra Jadeja",
    role: "all_rounder",
  },
  {
    id: "10000000-0000-4000-8000-000000000007",
    teamId: "ind",
    name: "Axar Patel",
    role: "all_rounder",
  },
  {
    id: "10000000-0000-4000-8000-000000000008",
    teamId: "ind",
    name: "Kuldeep Yadav",
    role: "bowler",
  },
  {
    id: "10000000-0000-4000-8000-000000000009",
    teamId: "ind",
    name: "Jasprit Bumrah",
    role: "bowler",
  },
  {
    id: "10000000-0000-4000-8000-000000000010",
    teamId: "ind",
    name: "Arshdeep Singh",
    role: "bowler",
  },
  {
    id: "10000000-0000-4000-8000-000000000011",
    teamId: "ind",
    name: "Mohammed Siraj",
    role: "bowler",
  },
  // Australia XI
  {
    id: "20000000-0000-4000-8000-000000000001",
    teamId: "aus",
    name: "Travis Head",
    role: "batter",
  },
  {
    id: "20000000-0000-4000-8000-000000000002",
    teamId: "aus",
    name: "David Warner",
    role: "batter",
  },
  {
    id: "20000000-0000-4000-8000-000000000003",
    teamId: "aus",
    name: "Mitchell Marsh",
    role: "all_rounder",
  },
  {
    id: "20000000-0000-4000-8000-000000000004",
    teamId: "aus",
    name: "Glenn Maxwell",
    role: "all_rounder",
  },
  {
    id: "20000000-0000-4000-8000-000000000005",
    teamId: "aus",
    name: "Marcus Stoinis",
    role: "all_rounder",
  },
  {
    id: "20000000-0000-4000-8000-000000000006",
    teamId: "aus",
    name: "Tim David",
    role: "batter",
  },
  {
    id: "20000000-0000-4000-8000-000000000007",
    teamId: "aus",
    name: "Matthew Wade",
    role: "wicketkeeper",
  },
  {
    id: "20000000-0000-4000-8000-000000000008",
    teamId: "aus",
    name: "Pat Cummins",
    role: "bowler",
  },
  {
    id: "20000000-0000-4000-8000-000000000009",
    teamId: "aus",
    name: "Mitchell Starc",
    role: "bowler",
  },
  {
    id: "20000000-0000-4000-8000-000000000010",
    teamId: "aus",
    name: "Adam Zampa",
    role: "bowler",
  },
  {
    id: "20000000-0000-4000-8000-000000000011",
    teamId: "aus",
    name: "Josh Hazlewood",
    role: "bowler",
  },
  // England XI for the Ashes fixture catalogue.
  {
    id: "30000000-0000-4000-8000-000000000001",
    teamId: "eng",
    name: "Ben Duckett",
    role: "batter",
  },
  {
    id: "30000000-0000-4000-8000-000000000002",
    teamId: "eng",
    name: "Zak Crawley",
    role: "batter",
  },
  {
    id: "30000000-0000-4000-8000-000000000003",
    teamId: "eng",
    name: "Joe Root",
    role: "batter",
  },
  {
    id: "30000000-0000-4000-8000-000000000004",
    teamId: "eng",
    name: "Harry Brook",
    role: "batter",
  },
  {
    id: "30000000-0000-4000-8000-000000000005",
    teamId: "eng",
    name: "Ben Stokes",
    role: "all_rounder",
  },
  {
    id: "30000000-0000-4000-8000-000000000006",
    teamId: "eng",
    name: "Jos Buttler",
    role: "wicketkeeper",
  },
  {
    id: "30000000-0000-4000-8000-000000000007",
    teamId: "eng",
    name: "Chris Woakes",
    role: "all_rounder",
  },
  {
    id: "30000000-0000-4000-8000-000000000008",
    teamId: "eng",
    name: "Jofra Archer",
    role: "bowler",
  },
  {
    id: "30000000-0000-4000-8000-000000000009",
    teamId: "eng",
    name: "Mark Wood",
    role: "bowler",
  },
  {
    id: "30000000-0000-4000-8000-000000000010",
    teamId: "eng",
    name: "Adil Rashid",
    role: "bowler",
  },
  {
    id: "30000000-0000-4000-8000-000000000011",
    teamId: "eng",
    name: "Gus Atkinson",
    role: "bowler",
  },
];

/**
 * Idempotently seed the `demo` match catalogue and initial active round.
 * Existing match state (lastSeq, nextDueAt) and active round/innings/over state
 * are strictly preserved on repeat runs.
 */
export async function seedDemoData(prisma: PrismaClient): Promise<void> {
  for (const team of DEMO_TEAMS) {
    await prisma.team.upsert({
      where: { id: team.id },
      create: {
        id: team.id,
        name: team.name,
        shortName: team.shortName,
      },
      update: {
        name: team.name,
        shortName: team.shortName,
      },
    });
  }

  for (const player of DEMO_PLAYERS) {
    await prisma.player.upsert({
      where: { id: player.id },
      create: {
        id: player.id,
        teamId: player.teamId,
        name: player.name,
        role: player.role,
      },
      update: {
        teamId: player.teamId,
        name: player.name,
        role: player.role,
      },
    });
  }

  // Never reset lastSeq or nextDueAt if `demo` already exists.
  await prisma.match.upsert({
    where: { id: DEMO_MATCH_ID },
    create: {
      id: DEMO_MATCH_ID,
      homeTeamId: "ind",
      awayTeamId: "aus",
      lastSeq: 0n,
      nextDueAt: null,
    },
    update: {},
  });

  // Keep the existing India v Australia demo history intact and expose an
  // additive Ashes fixture for the new match catalogue and future simulator.
  await prisma.match.upsert({
    where: { id: ASHES_MATCH_ID },
    create: {
      id: ASHES_MATCH_ID,
      homeTeamId: "eng",
      awayTeamId: "aus",
      lastSeq: 0n,
      nextDueAt: null,
    },
    update: {
      homeTeamId: "eng",
      awayTeamId: "aus",
    },
  });

  await runInTransaction(prisma, async (tx) => {
    const activeRound = await tx.matchRound.findFirst({
      where: {
        matchId: DEMO_MATCH_ID,
        status: "active",
      },
    });

    if (activeRound) {
      return;
    }

    const latestRound = await tx.matchRound.findFirst({
      where: { matchId: DEMO_MATCH_ID },
      orderBy: { roundNo: "desc" },
      select: { roundNo: true },
    });

    const nextRoundNo = (latestRound?.roundNo ?? 0) + 1;

    const round = await tx.matchRound.create({
      data: {
        matchId: DEMO_MATCH_ID,
        roundNo: nextRoundNo,
        status: "active",
        startedAt: new Date(),
      },
    });

    const innings = await tx.innings.create({
      data: {
        roundId: round.id,
        inningsNo: 1,
        battingTeamId: "ind",
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        status: "active",
      },
    });

    await tx.over.create({
      data: {
        inningsId: innings.id,
        overNo: 1,
        runs: 0,
        legalBalls: 0,
        status: "upcoming",
      },
    });
  });
}

if (typeof require !== "undefined" && require.main === module) {
  void (async () => {
    await import("dotenv/config");
    const prisma = createPrismaClient();
    try {
      await seedDemoData(prisma);
    } finally {
      await prisma.$disconnect();
    }
  })().catch((err: unknown) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  });
}
