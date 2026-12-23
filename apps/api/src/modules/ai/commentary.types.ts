import type { ExtraType } from "@krikbuzz/cricket-engine";
import type { BallEventPayload } from "../matches/matches.types";

export interface CommentaryBallInput {
  matchId: string;
  seq: number;
  roundNo: number;
  innings: number;
  over: number;
  ball: number;
  batRuns: number;
  extraRuns: number;
  extraType: ExtraType | null;
  isLegal: boolean;
  isWicket: boolean;
  dismissalKind: string | null;
  scoreRuns: number;
  scoreWickets: number;
  scoreOvers: string;
}

export interface CommentaryItemDto {
  seq: number;
  ballId: string;
  text: string;
  source?: "ai" | "fallback" | "legacy";
  status?: "generated" | "fallback" | "legacy";
  createdAt: string;
}

export interface CommentaryResponseDto {
  matchId: string;
  items: CommentaryItemDto[];
}

export interface CommentaryEventPayload {
  type: "commentary";
  matchId: string;
  seq: number;
  ballId: string;
  text: string;
  source: "ai" | "fallback";
  createdAt: string;
}

export interface GeneratedCommentary {
  text: string;
  source: "ai" | "fallback";
}

export interface CommentaryGenerator {
  generate(ball: CommentaryBallInput): Promise<GeneratedCommentary>;
}

export const COMMENTARY_GENERATOR = Symbol("COMMENTARY_GENERATOR");

export function toCommentaryInput(ball: BallEventPayload): CommentaryBallInput {
  return {
    matchId: ball.matchId,
    seq: ball.seq,
    roundNo: ball.roundNo,
    innings: ball.innings,
    over: ball.over,
    ball: ball.ball,
    batRuns: ball.batRuns,
    extraRuns: ball.extraRuns,
    extraType: ball.extraType,
    isLegal: ball.isLegal,
    isWicket: ball.isWicket,
    dismissalKind: ball.dismissalKind,
    scoreRuns: ball.score.runs,
    scoreWickets: ball.score.wickets,
    scoreOvers: ball.score.overs,
  };
}
