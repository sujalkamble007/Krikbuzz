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

const commentarySelect = {
  ballId: true,
  text: true,
  source: true,
  status: true,
  createdAt: true,
} as const;

type StoredCommentary = {
  ballId: string;
  text: string;
  source: string;
  status: string;
  createdAt: Date;
};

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

    const findExisting = () =>
      this.prisma.commentary.findUnique({
        where: { ballId: ball.id },
        select: commentarySelect,
      });
    const toItem = (row: StoredCommentary): CommentaryItemDto => ({
      seq: Number(ball.seq),
      ballId: row.ballId,
      text: row.text,
      ...toProvenance(row),
      createdAt: row.createdAt.toISOString(),
    });
    const existing = await findExisting();
    if (existing && existing.source !== "fallback") {
      return toItem(existing);
    }

    const generated = await this.generator.generate(input);
    const validatedText = validateCommentaryLine(generated.text);
    const data = {
      text: validatedText,
      source: generated.source,
      status: generated.source === "ai" ? "generated" : "fallback",
    };
    let saved: StoredCommentary | null = null;
    let changed = false;
    if (!existing) {
      try {
        saved = await this.prisma.commentary.create({
          data: { ballId: ball.id, ...data },
          select: commentarySelect,
        });
        changed = true;
      } catch (error) {
        if (!isPrismaUniqueError(error)) throw error;
      }
    }

    if (!saved) {
      // Only the first successful AI retry may replace a fallback. Concurrent
      // retries and historical rows must never overwrite generated commentary.
      if (generated.source === "ai") {
        const update = await this.prisma.commentary.updateMany({
          where: { ballId: ball.id, source: "fallback" },
          data,
        });
        changed = update.count === 1;
      }
      saved = await findExisting();
      if (!saved) throw new Error("Commentary row missing after write");
    }

    if (changed) {
      const event: CommentaryEventPayload = {
        type: "commentary",
        matchId: input.matchId,
        seq: Number(ball.seq),
        ballId: saved.ballId,
        text: saved.text,
        source: saved.source === "ai" ? "ai" : "fallback",
        createdAt: saved.createdAt.toISOString(),
      };
      this.realtimeHub.broadcastEvent(input.matchId, { ...event });
    }
    return toItem(saved);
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
