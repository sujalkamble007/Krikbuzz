import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

export const DEFAULT_CHAT_HISTORY_LIMIT = 50;
export const MAX_CHAT_HISTORY_LIMIT = 100;

export const sendChatSchema = z
  .object({
    text: z.string().trim().min(1).max(300),
    idempotencyKey: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export type SendChatInput = z.infer<typeof sendChatSchema>;

export function parseChatLimitQuery(raw?: string): number {
  if (raw === undefined || raw === "") {
    return DEFAULT_CHAT_HISTORY_LIMIT;
  }
  if (!/^\d+$/.test(raw)) {
    throw new BadRequestException("Invalid limit query parameter");
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new BadRequestException("Invalid limit query parameter");
  }
  return Math.min(value, MAX_CHAT_HISTORY_LIMIT);
}
