import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { type PrismaClient } from "@krikbuzz/database";
import { PRISMA_CLIENT } from "../auth";
import { RealtimeHubService } from "../realtime";
import { validateCommentaryLine } from "./commentary.generator";
import {
  COMMENTARY_GENERATOR,
  type CommentaryBallInput,
  type CommentaryEventPayload,
  type CommentaryGenerator,
  type CommentaryItemDto,
  type CommentaryResponseDto,
} from "./commentary.types";

const MAX_PROVENANCE_ENTRIES = 500;

type CommentaryProvenance = {
  source: "ai" | "fallback" | "legacy";
  status: "generated" | "fallback" | "legacy";
};

function isPrismaUniqueError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

@Injectable()
export class CommentaryService {
  private readonly provenanceByBallId = new Map<
    string,
    { source: "ai" | "fallback"; status: "generated" | "fallback" }
  >();

  constructor(
    @Inject(PRISMA_CLIENT) private readonly prisma: PrismaClient,
    @Inject(COMMENTARY_GENERATOR)
    private readonly generator: CommentaryGenerator,
    private readonly realtimeHub: RealtimeHubService,
  ) {}

  private recordProvenance(ballId: string, source: "ai" | "fallback"): void {
    if (this.provenanceByBallId.has(ballId)) {
      this.provenanceByBallId.delete(ballId);
    } else if (this.provenanceByBallId.size >= MAX_PROVENANCE_ENTRIES) {
      const oldestKey = this.provenanceByBallId.keys().next().value;
      if (oldestKey !== undefined) {
        this.provenanceByBallId.delete(oldestKey);
      }
    }
    this.provenanceByBallId.set(ballId, {
      source,
      status: source === "ai" ? "generated" : "fallback",
    });
  }

  private getProvenance(ballId: string): CommentaryProvenance {
    return (
      this.provenanceByBallId.get(ballId) ?? {
        source: "legacy",
        status: "legacy",
      }
    );
  }

  async processBallCommentary(
    input: CommentaryBallInput,
  ): Promise<CommentaryItemDto | null> {
    const ball = await this.prisma.ball.findUnique({
      where: {
        matchId_seq: {
          matchId: input.matchId,
          seq: BigInt(input.seq),
        },
      },
      select: { id: true, seq: true },
    });

    if (!ball) {
      return null;
    }

    const existing = await this.prisma.commentary.findUnique({
      where: { ballId: ball.id },
      select: { ballId: true, text: true, createdAt: true },
    });
    if (existing) {
      return {
        seq: Number(ball.seq),
        ballId: existing.ballId,
        text: existing.text,
        ...this.getProvenance(existing.ballId),
        createdAt: existing.createdAt.toISOString(),
      };
    }

    const generated = await this.generator.generate(input);
    const validatedText = validateCommentaryLine(generated.text);

    let saved: { ballId: string; text: string; createdAt: Date };
    try {
      saved = await this.prisma.commentary.create({
        data: {
          ballId: ball.id,
          text: validatedText,
        },
        select: { ballId: true, text: true, createdAt: true },
      });
    } catch (error) {
      if (isPrismaUniqueError(error)) {
        const duplicate = await this.prisma.commentary.findUnique({
          where: { ballId: ball.id },
          select: { ballId: true, text: true, createdAt: true },
        });
        if (duplicate) {
          return {
            seq: Number(ball.seq),
            ballId: duplicate.ballId,
            text: duplicate.text,
            ...this.getProvenance(duplicate.ballId),
            createdAt: duplicate.createdAt.toISOString(),
          };
        }
      }
      throw error;
    }

    this.recordProvenance(saved.ballId, generated.source);

    const event: CommentaryEventPayload = {
      type: "commentary",
      matchId: input.matchId,
      seq: Number(ball.seq),
      ballId: saved.ballId,
      text: saved.text,
      source: generated.source,
      createdAt: saved.createdAt.toISOString(),
    };
    this.realtimeHub.broadcastEvent(input.matchId, { ...event });

    return {
      seq: event.seq,
      ballId: event.ballId,
      text: event.text,
      ...this.getProvenance(event.ballId),
      createdAt: event.createdAt,
    };
  }

  async getCommentaryForMatch(
    matchId: string,
    since?: number,
  ): Promise<CommentaryResponseDto> {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      throw new NotFoundException("Match not found");
    }

    const useCursor = since !== undefined && since > 0;
    const rows = useCursor
      ? await this.prisma.commentary.findMany({
          where: {
            ball: { matchId, seq: { gt: BigInt(since) } },
          },
          include: {
            ball: { select: { seq: true } },
          },
          orderBy: {
            ball: { seq: "asc" },
          },
          take: 200,
        })
      : (
          await this.prisma.commentary.findMany({
            where: {
              ball: { matchId },
            },
            include: {
              ball: { select: { seq: true } },
            },
            orderBy: {
              ball: { seq: "desc" },
            },
            take: 120,
          })
        ).reverse();

    return {
      matchId,
      items: rows.map((row) => ({
        seq: Number(row.ball.seq),
        ballId: row.ballId,
        text: row.text,
        ...this.getProvenance(row.ballId),
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }
}
