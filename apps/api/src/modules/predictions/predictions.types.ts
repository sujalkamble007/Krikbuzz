export type PredictionBucketWire = "0-5" | "6-10" | "11+";

export interface PredictionDto {
  id: string;
  matchId: string;
  roundNo: number;
  innings: number;
  over: number;
  bucket: PredictionBucketWire;
  createdAt: string;
}

export interface LeaderboardEntryDto {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactCount: number;
}

export interface LeaderboardResponseDto {
  matchId: string;
  roundNo: number | null;
  entries: LeaderboardEntryDto[];
}

export type LeaderboardEventPayload = {
  type: "leaderboard";
  matchId: string;
  roundNo: number;
  entries: LeaderboardEntryDto[];
};

export type SettleOverResult =
  | {
      settled: false;
      reason: "over_not_found" | "over_not_closed";
      awardedCount: 0;
    }
  | {
      settled: true;
      matchId: string;
      roundNo: number;
      actualBucket: PredictionBucketWire;
      awardedCount: number;
    };
