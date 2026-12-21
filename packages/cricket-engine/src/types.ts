export type ExtraType = "wide" | "no_ball" | "bye" | "leg_bye";

export type DismissalKind =
  "bowled" | "caught" | "lbw" | "run_out" | "stumped" | "hit_wicket";

export type InningsStatus = "active" | "completed";

export type MatchResultKind = "win_runs" | "win_wickets" | "tie";

export interface MatchResult {
  readonly kind: MatchResultKind;
  readonly winnerTeamId: string | null;
  readonly margin: number | null;
  readonly summary: string;
}

export interface DeliveryInput {
  /** Runs scored off the bat (0–6). Must be 0 for wide/bye/leg_bye. */
  readonly batRuns: number;
  /** Additional runs awarded as extras (e.g., >=1 for wide/no_ball/bye/leg_bye). */
  readonly extraRuns: number;
  /** Optional extra type. Omit or null for normal legal deliveries. */
  readonly extraType?: ExtraType | null;
  /** Whether a wicket fell on this delivery. */
  readonly isWicket?: boolean;
  /** Required when isWicket is true. */
  readonly dismissalKind?: DismissalKind | null;
  /** Player dismissed (defaults to striker if omitted on non-run-out). */
  readonly dismissedPlayerId?: string | null;
  /** Next batter entering when a wicket falls (optional when all out). */
  readonly nextBatterId?: string | null;
  /** Next bowler when a new over begins after the current delivery. */
  readonly nextBowlerId?: string | null;
}

export interface BatterStats {
  readonly playerId: string;
  readonly runs: number;
  readonly balls: number;
  readonly fours: number;
  readonly sixes: number;
  readonly isOut: boolean;
  readonly dismissalKind: DismissalKind | null;
}

export interface BowlerStats {
  readonly playerId: string;
  readonly legalBalls: number;
  readonly runsConceded: number;
  readonly wickets: number;
  readonly wides: number;
  readonly noBalls: number;
}

export interface PartnershipStats {
  readonly runs: number;
  readonly balls: number;
  readonly batters: readonly [string, string];
}

export interface InningsState {
  readonly inningsNo: 1 | 2;
  readonly battingTeamId: string;
  readonly bowlingTeamId: string;
  readonly maxOvers: number;
  readonly maxWickets: number;
  /** Present during 2nd innings chase (1st innings total + 1). */
  readonly target: number | null;
  readonly runs: number;
  readonly wickets: number;
  readonly legalBalls: number;
  readonly extrasTotal: number;
  readonly extrasBreakdown: {
    readonly wide: number;
    readonly noBall: number;
    readonly bye: number;
    readonly legBye: number;
  };
  readonly currentOverRuns: number;
  readonly currentOverLegalBalls: number;
  readonly strikerId: string;
  readonly nonStrikerId: string;
  readonly bowlerId: string;
  /** True when the next legal-or-no-ball delivery is a free hit (retained on wide). */
  readonly isFreeHit: boolean;
  readonly status: InningsStatus;
  readonly result: MatchResult | null;
  readonly batters: Readonly<Record<string, BatterStats>>;
  readonly bowlers: Readonly<Record<string, BowlerStats>>;
  readonly currentPartnership: PartnershipStats;
  /** All completed over totals (index 0 = over 1), including extras. */
  readonly completedOvers: readonly number[];
  /** Number of deliveries applied (including extras). */
  readonly deliveryCount: number;
}

export interface AppliedDelivery {
  readonly state: InningsState;
  /** True if this delivery counted toward the 6-ball over limit. */
  readonly isLegal: boolean;
  /** Runs added to the team total on this delivery (batRuns + extraRuns). */
  readonly totalRuns: number;
  /** True if the delivery completed a 6-ball over. */
  readonly overCompleted: boolean;
  /** True if this delivery ended the innings. */
  readonly inningsCompleted: boolean;
  /** True if this delivery was a wicket recorded on the scoreboard. */
  readonly wicketRecorded: boolean;
}

export interface CreateInningsInput {
  readonly inningsNo: 1 | 2;
  readonly battingTeamId: string;
  readonly bowlingTeamId: string;
  readonly maxOvers: number;
  readonly maxWickets?: number;
  readonly target?: number | null;
  readonly strikerId: string;
  readonly nonStrikerId: string;
  readonly bowlerId: string;
}

export interface ScoreRates {
  readonly overs: string;
  readonly currentRunRate: number | null;
  readonly requiredRunRate: number | null;
  readonly runsRequired: number | null;
  readonly ballsRemaining: number;
}
