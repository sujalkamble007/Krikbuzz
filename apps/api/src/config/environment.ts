import { z } from "zod";
import { createECDH, timingSafeEqual } from "node:crypto";

const origin = z
  .string()
  .url()
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && url.origin === value;
  }, "Expected an HTTP(S) origin with no path");

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  TRUST_LOOPBACK_PROXY: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  DATABASE_URL: z
    .string()
    .url()
    .refine((value) => /^postgres(ql)?:\/\//.test(value)),
  REDIS_URL: z
    .string()
    .url()
    .refine((value) => /^rediss?:\/\//.test(value)),
  REDIS_FALLBACK_URL: z
    .string()
    .url()
    .refine((value) => /^rediss?:\/\//.test(value))
    .optional(),
  REDIS_DAILY_COMMAND_LIMIT: z.coerce
    .number()
    .int()
    .min(100)
    .max(10_000_000)
    .default(15_000),
  CORS_ORIGINS: z
    .string()
    .transform((value) => value.split(",").map((item) => item.trim()))
    .pipe(z.array(origin).min(1)),
  LOG_LEVEL: z
    .enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"])
    .default("info"),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z
    .string()
    .regex(/^\d+(ms|s|m|h|d)?$/)
    .default("1h"),
  ADMIN_PROVISION_SECRET: z.string().min(24).optional(),
  ADMIN_SIMULATION_MATCH_IDS: z
    .string()
    .default("demo")
    .transform((value) => value.split(",").map((id) => id.trim()))
    .pipe(z.array(z.string().min(1)).min(1)),
  SIMULATOR_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  SIMULATOR_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(250)
    .max(3000)
    .default(2000),
  MATCH_MAX_OVERS: z.coerce.number().int().min(1).max(50).default(20),
  COMMENTARY_WORKER_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  COMMENTARY_QUEUE_MODE: z.enum(["bullmq", "direct"]).default("bullmq"),
  // Fraction of deliveries eligible for provider-generated wording. The
  // deterministic commentary path remains available for every delivery.
  COMMENTARY_AI_RATIO: z.coerce.number().min(0).max(1).default(0.25),
  GROQ_API_KEY: z.string().min(1).optional(),
  GROQ_API_KEY1: z.string().min(1).optional(),
  GROQ_API_KEY2: z.string().min(1).optional(),
  GROQ_MODEL: z.string().min(1).default("qwen/qwen3.8-27b"),
  GROQ_MODERATION_MODEL: z
    .string()
    .min(1)
    .default("openai/gpt-oss-safeguard-20b"),
  GROQ_COMMENTARY_MODEL: z.string().min(1).default("openai/gpt-oss-20b"),
  GROQ_ASK_MODEL: z.string().min(1).default("qwen/qwen3.8-27b"),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().min(1).default("gemini-3.1-flash-lite"),
  GEMINI_DAILY_LIMIT: z.coerce.number().int().min(1).max(100_000).default(10),
  OPENROUTER_API_KEY: z.string().min(1).optional(),
  OPENROUTER_COMMENTARY_MODELS: z
    .string()
    .min(1)
    .default("google/gemma-4-26b-a4b-it:free,google/gemma-4-31b-it:free"),
  CRICAPI_KEY: z.string().min(1).optional(),
  SPORTMONKS_API_TOKEN: z.string().min(1).optional(),
  VAPID_PUBLIC_KEY: z.string().min(1).optional(),
  VAPID_PRIVATE_KEY: z.string().min(1).optional(),
  VAPID_SUBJECT: z.string().url().optional(),
  REDIS_PUBSUB_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
});

export function parseEnvironment(input: Record<string, string | undefined>) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fields = [
      ...new Set(parsed.error.issues.map((issue) => issue.path.join("."))),
    ];
    throw new Error("Invalid environment: " + fields.join(", "));
  }
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = parsed.data;
  if (VAPID_PUBLIC_KEY || VAPID_PRIVATE_KEY || VAPID_SUBJECT) {
    try {
      if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT)
        throw new Error();
      const publicKey = Buffer.from(VAPID_PUBLIC_KEY, "base64url");
      const privateKey = Buffer.from(VAPID_PRIVATE_KEY, "base64url");
      const ecdh = createECDH("prime256v1");
      ecdh.setPrivateKey(privateKey);
      if (
        publicKey.length !== 65 ||
        privateKey.length !== 32 ||
        publicKey.toString("base64url") !== VAPID_PUBLIC_KEY ||
        privateKey.toString("base64url") !== VAPID_PRIVATE_KEY ||
        !timingSafeEqual(publicKey, ecdh.getPublicKey()) ||
        !["https:", "mailto:"].includes(new URL(VAPID_SUBJECT).protocol)
      )
        throw new Error();
    } catch {
      throw new Error("Invalid environment: VAPID configuration");
    }
  }
  const groqApiKeys = [
    ...new Set(
      [
        parsed.data.GROQ_API_KEY,
        parsed.data.GROQ_API_KEY1,
        parsed.data.GROQ_API_KEY2,
      ].filter((key): key is string => Boolean(key)),
    ),
  ];
  const redisUrls = [
    ...new Set(
      [parsed.data.REDIS_URL, parsed.data.REDIS_FALLBACK_URL].filter(
        (url): url is string => Boolean(url),
      ),
    ),
  ];
  return {
    port: parsed.data.PORT,
    trustLoopbackProxy: parsed.data.TRUST_LOOPBACK_PROXY,
    databaseUrl: parsed.data.DATABASE_URL,
    redisUrl: parsed.data.REDIS_URL,
    redisFallbackUrl: parsed.data.REDIS_FALLBACK_URL,
    redisUrls,
    redisDailyCommandLimit: parsed.data.REDIS_DAILY_COMMAND_LIMIT,
    origins: parsed.data.CORS_ORIGINS,
    logLevel: parsed.data.LOG_LEVEL,
    jwtSecret: parsed.data.JWT_SECRET,
    jwtExpiresIn: parsed.data.JWT_EXPIRES_IN,
    adminProvisionSecret: parsed.data.ADMIN_PROVISION_SECRET,
    adminSimulationMatchIds: parsed.data.ADMIN_SIMULATION_MATCH_IDS,
    simulatorEnabled: parsed.data.SIMULATOR_ENABLED,
    simulatorIntervalMs: parsed.data.SIMULATOR_INTERVAL_MS,
    matchMaxOvers: parsed.data.MATCH_MAX_OVERS,
    commentaryWorkerEnabled: parsed.data.COMMENTARY_WORKER_ENABLED,
    commentaryQueueMode: parsed.data.COMMENTARY_QUEUE_MODE,
    commentaryAiRatio: parsed.data.COMMENTARY_AI_RATIO,
    groqApiKey: groqApiKeys[0],
    groqApiKeys,
    groqModel: parsed.data.GROQ_MODEL,
    groqModerationModel: parsed.data.GROQ_MODERATION_MODEL,
    groqCommentaryModel: parsed.data.GROQ_COMMENTARY_MODEL,
    groqAskModel: parsed.data.GROQ_ASK_MODEL,
    geminiApiKey: parsed.data.GEMINI_API_KEY,
    geminiModel: parsed.data.GEMINI_MODEL,
    geminiDailyLimit: parsed.data.GEMINI_DAILY_LIMIT,
    openRouterApiKey: parsed.data.OPENROUTER_API_KEY,
    openRouterCommentaryModels: parsed.data.OPENROUTER_COMMENTARY_MODELS.split(
      ",",
    )
      .map((model) => model.trim())
      .filter((model) => model.length > 0),
    cricApiKey: parsed.data.CRICAPI_KEY,
    sportmonksApiToken: parsed.data.SPORTMONKS_API_TOKEN,
    vapidPublicKey: parsed.data.VAPID_PUBLIC_KEY,
    vapidPrivateKey: parsed.data.VAPID_PRIVATE_KEY,
    vapidSubject: parsed.data.VAPID_SUBJECT,
    redisPubSubEnabled: parsed.data.REDIS_PUBSUB_ENABLED,
  };
}
export type AppEnvironment = ReturnType<typeof parseEnvironment>;
export const APP_ENV = Symbol("APP_ENV");
