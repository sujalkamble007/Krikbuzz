import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Prisma, type PrismaClient, matchRepository } from "@krikbuzz/database";
import { PRISMA_CLIENT } from "../auth";
import { RealtimeHubService } from "../realtime";
import { parseChatLimitQuery, sendChatSchema } from "./chat.schemas";
import {
  CHAT_RATE_LIMITER,
  type ChatEventPayload,
  type ChatHistoryResponseDto,
  type ChatMessageDto,
  type ChatRateLimiter,
  MODERATION_PROVIDER,
  type ModerationProvider,
} from "./chat.types";

const CHAT_MESSAGE_SELECT = {
  id: true,
  matchId: true,
  userId: true,
  text: true,
  createdAt: true,
  user: {
    select: {
      name: true,
    },
  },
} as const;

type ChatMessageRecord = {
  id: string;
  matchId: string;
  userId: string;
  text: string;
  createdAt: Date;
  user: {
    name: string;
  };
};

function toChatMessageDto(record: ChatMessageRecord): ChatMessageDto {
  return {
    id: record.id,
    matchId: record.matchId,
    userId: record.userId,
    userName: record.user.name,
    text: record.text,
    createdAt: record.createdAt.toISOString(),
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2002";
  }
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

@Injectable()
export class ChatService {
  constructor(
    @Inject(PRISMA_CLIENT) private readonly prisma: PrismaClient,
    @Inject(CHAT_RATE_LIMITER) private readonly rateLimiter: ChatRateLimiter,
    @Inject(MODERATION_PROVIDER)
    private readonly moderationProvider: ModerationProvider,
    private readonly realtimeHub: RealtimeHubService,
  ) {}

  async sendMessage(
    matchId: string,
    userId: string,
    rawInput: unknown,
  ): Promise<ChatMessageDto> {
    const parsed = sendChatSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException("Invalid chat message payload");
    }
    const input = parsed.data;

    const match = await matchRepository.findById(this.prisma, matchId);
    if (!match) {
      throw new NotFoundException("Match not found");
    }

    // Check idempotency before consuming rate-limit quota or calling moderation.
    if (input.idempotencyKey) {
      const existing = await this.prisma.chatMessage.findUnique({
        where: {
          matchId_userId_idempotencyKey: {
            matchId,
            userId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        select: CHAT_MESSAGE_SELECT,
      });
      if (existing) {
        return toChatMessageDto(existing);
      }
    }

    const rateLimit = await this.rateLimiter.consume(userId);
    if (!rateLimit.allowed) {
      throw new HttpException(
        "Too many messages. Please wait a few seconds.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    let moderation;
    try {
      moderation = await this.moderationProvider.moderate(input.text);
    } catch {
      throw new ServiceUnavailableException("Moderation service unavailable.");
    }
    if (moderation.abusive) {
      throw new UnprocessableEntityException("Message blocked by moderation.");
    }

    let created: ChatMessageRecord;
    try {
      created = await this.prisma.chatMessage.create({
        data: {
          matchId,
          userId,
          text: input.text,
          moderatedAt: new Date(),
          idempotencyKey: input.idempotencyKey ?? null,
        },
        select: CHAT_MESSAGE_SELECT,
      });
    } catch (error) {
      if (input.idempotencyKey && isUniqueConstraintError(error)) {
        const existing = await this.prisma.chatMessage.findUnique({
          where: {
            matchId_userId_idempotencyKey: {
              matchId,
              userId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          select: CHAT_MESSAGE_SELECT,
        });
        if (existing) {
          return toChatMessageDto(existing);
        }
      }
      throw error;
    }

    const dto = toChatMessageDto(created);
    const event: ChatEventPayload = {
      type: "chat",
      matchId,
      message: dto,
    };
    this.realtimeHub.broadcastEvent(matchId, { ...event });

    return dto;
  }

  async getHistory(
    matchId: string,
    limitRaw?: string,
  ): Promise<ChatHistoryResponseDto> {
    const limit = parseChatLimitQuery(limitRaw);

    const match = await matchRepository.findById(this.prisma, matchId);
    if (!match) {
      throw new NotFoundException("Match not found");
    }

    const rows = await this.prisma.chatMessage.findMany({
      where: { matchId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: CHAT_MESSAGE_SELECT,
    });

    rows.reverse();

    return {
      matchId,
      messages: rows.map(toChatMessageDto),
    };
  }
}
