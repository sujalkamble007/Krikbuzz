import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

export const submitPredictionSchema = z
  .object({
    innings: z.number().int().min(1).max(2),
    over: z.number().int().min(1),
    roundNo: z.number().int().positive().optional(),
    bucket: z.enum(["0-5", "6-10", "11+"]),
  })
  .strict();

export type SubmitPredictionInput = z.infer<typeof submitPredictionSchema>;

const POSITIVE_INT_PATTERN = /^[1-9]\d*$/;

export function parseRoundNoQuery(raw?: unknown): number | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== "string") {
    throw new BadRequestException("Invalid roundNo query parameter");
  }
  const trimmed = raw.trim();
  if (!POSITIVE_INT_PATTERN.test(trimmed)) {
    throw new BadRequestException("Invalid roundNo query parameter");
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed)) {
    throw new BadRequestException("Invalid roundNo query parameter");
  }
  return parsed;
}
