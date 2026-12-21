export interface ChatMessageDto {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface ChatHistoryResponseDto {
  matchId: string;
  messages: ChatMessageDto[];
}

export interface ChatEventPayload {
  type: "chat";
  matchId: string;
  message: ChatMessageDto;
}

export interface ModerationResult {
  abusive: boolean;
  reason: string;
}

export interface ModerationProvider {
  moderate(text: string): Promise<ModerationResult>;
}

export const MODERATION_PROVIDER = Symbol("MODERATION_PROVIDER");

export interface ChatRateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
}

export interface ChatRateLimiter {
  consume(userId: string): Promise<ChatRateLimitResult>;
}

export const CHAT_RATE_LIMITER = Symbol("CHAT_RATE_LIMITER");
