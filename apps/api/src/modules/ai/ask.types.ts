export const ASK_INTENTS = [
  "TOP_SCORER",
  "BEST_BOWLER",
  "CURRENT_SCORE",
  "RUN_RATE",
  "REQUIRED_RATE",
  "LAST_OVER",
  "LAST_WICKET",
  "TOTAL_SIXES",
  "TOTAL_FOURS",
  "PARTNERSHIP",
  "TARGET",
  "MATCH_RESULT",
  "MATCH_TEAMS",
] as const;

export type AllowedAskIntent = (typeof ASK_INTENTS)[number];
export type AskIntent = AllowedAskIntent | "UNSUPPORTED";

export interface AskResponseDto {
  readonly answer: string;
  readonly fallback?: boolean;
  readonly quotaRetryAt?: string;
}

export const ASK_REFUSAL_MESSAGE =
  "I can only answer questions supported by the recorded match data (teams, score, run rate, required rate, top scorer, best bowler, last over, last wicket, boundaries, partnership, target, or match result).";

export interface IntentClassifier {
  classify(question: string): Promise<AskIntent>;
}

export const INTENT_CLASSIFIER = Symbol("INTENT_CLASSIFIER");
