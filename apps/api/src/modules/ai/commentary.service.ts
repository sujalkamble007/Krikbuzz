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

type CommentaryProvenance = {
  source: "ai" | "fallback" | "legacy";
  status: "generated" | "fallback" | "legacy";
};

function toProvenance(row: {
  source?: string | null;
  status?: string | null;
}): CommentaryProvenance {
  return {
    source:
      row.source === "ai" || row.source === "fallback" ? row.source : "legacy",
    status:
      row.status === "generated" || row.status === "fallback"
        ? row.status
        : "legacy",
  };
}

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
  constructor(
    @Inject(PRISMA_CLIENT) private readonly prisma: PrismaClient,
    @Inject(COMMENTARY_GENERATOR)
    private readonly generator: CommentaryGenerator,
    private readonly realtimeHub: RealtimeHubService,
  ) {}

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
      select: {
        ballId: true,
        text: true,
        source: true,
        status: true,
        createdAt: true,
      },
    });
    if (existing) {
      return {
        seq: Number(ball.seq),
        ballId: existing.ballId,
        text: existing.text,
        ...toProvenance(existing),
        createdAt: existing.createdAt.toISOString(),
      };
    }

    const generated = await this.generator.generate(input);
    const validatedText = validateCommentaryLine(generated.text);

    let saved: {
      ballId: string;
      text: string;
      source: string;
      status: string;
      createdAt: Date;
    };
    try {
      saved = await this.prisma.commentary.create({
        data: {
          ballId: ball.id,
          text: validatedText,
          source: generated.source,
          status: generated.source === "ai" ? "generated" : "fallback",
        },
        select: {
          ballId: true,
          text: true,
          source: true,
          status: true,
          createdAt: true,
        },
      });
    } catch (error) {
      if (isPrismaUniqueError(error)) {
        const duplicate = await this.prisma.commentary.findUnique({
          where: { ballId: ball.id },
          select: {
            ballId: true,
            text: true,
            source: true,
            status: true,
            createdAt: true,
          },
        });
        if (duplicate) {
          return {
            seq: Number(ball.seq),
            ballId: duplicate.ballId,
            text: duplicate.text,
            ...toProvenance(duplicate),
            createdAt: duplicate.createdAt.toISOString(),
          };
        }
      }
      throw error;
    }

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
      ...toProvenance(saved),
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
        ...toProvenance(row),
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }
}
