import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

const emailSchema = z
  .string()
  .trim()
  .min(1)
  .max(254)
  .email()
  .transform((value) => value.toLowerCase());

const nameSchema = z.string().trim().min(1).max(80);
const passwordSchema = z.string().min(8).max(128);
const loginPasswordSchema = z.string().min(1).max(128);

// Strip unknown fields (including any client-supplied role) so signup always assigns "fan".
export const signupSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    name: nameSchema,
  })
  .strip();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: loginPasswordSchema,
  })
  .strip();

export const provisionAdminSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    name: nameSchema,
  })
  .strip();

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ProvisionAdminInput = z.infer<typeof provisionAdminSchema>;

export function parseOrBadRequest<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new BadRequestException("Invalid request body");
  }
  return parsed.data;
}
