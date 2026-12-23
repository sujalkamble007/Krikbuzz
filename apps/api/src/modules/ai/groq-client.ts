import { z } from "zod";

export const GROQ_CHAT_COMPLETIONS_URL =
  "https://api.groq.com/openai/v1/chat/completions";
export const DEFAULT_GROQ_TIMEOUT_MS = 4000;

export class GroqRateLimitError extends Error {
  readonly retryAt: number;
  readonly retryAfterSeconds: number;

  constructor(label: string, retryAt: number) {
    super(`${label} HTTP 429`);
    this.name = "GroqRateLimitError";
    this.retryAt = retryAt;
    this.retryAfterSeconds = Math.max(
      1,
      Math.ceil((retryAt - Date.now()) / 1000),
    );
  }
}

const FAILOVER_HTTP_STATUSES = new Set([401, 403, 429]);
const DEFAULT_KEY_COOLDOWN_MS = 30_000;
const MAX_KEY_COOLDOWN_MS = 10 * 60_000;
// Optional proactive pacing for free-tier keys. Production can set this to
// 20_000 (3 requests/minute per key/model); tests and paid environments may
// leave it unset to preserve normal throughput.
const DEFAULT_KEY_MIN_INTERVAL_MS = 0;

// Round-robin rotation spreads free-tier RPM evenly across all configured keys.
let roundRobinCursor = 0;
const keyCooldownUntilMs = new Map<string, number>();
const keyNextAllowedAtMs = new Map<string, number>();
const keyRateLimitCount = new Map<string, number>();

export function resetGroqKeyStateForTests(): void {
  roundRobinCursor = 0;
  keyCooldownUntilMs.clear();
  keyNextAllowedAtMs.clear();
  keyRateLimitCount.clear();
}

function getKeyMinIntervalMs(): number {
  const configured = Number(process.env.GROQ_MIN_INTERVAL_MS);
  return Number.isFinite(configured) && configured >= 0
    ? configured
    : DEFAULT_KEY_MIN_INTERVAL_MS;
}

function cooldownKey(model: string, apiKey: string): string {
  return `${model}:${apiKey}`;
}

function getOrderedActiveKeys(
  keys: readonly string[],
  model: string,
  now: number,
): string[] {
  const start = roundRobinCursor % keys.length;
  roundRobinCursor = (roundRobinCursor + 1) % keys.length;
  const rotated: string[] = [];
  for (let offset = 0; offset < keys.length; offset += 1) {
    const key = keys[(start + offset) % keys.length];
    if (key !== undefined) rotated.push(key);
  }
  return rotated.filter(
    (key) =>
      (keyCooldownUntilMs.get(cooldownKey(model, key)) ?? 0) <= now &&
      (keyNextAllowedAtMs.get(cooldownKey(model, key)) ?? 0) <= now,
  );
}

function getEarliestRetryAt(
  keys: readonly string[],
  model: string,
  now: number,
): number {
  return Math.min(
    ...keys.map((key) =>
      Math.max(
        keyCooldownUntilMs.get(cooldownKey(model, key)) ?? 0,
        keyNextAllowedAtMs.get(cooldownKey(model, key)) ?? 0,
      ),
    ),
    now + DEFAULT_KEY_COOLDOWN_MS,
  );
}

function parseRetryAfterMs(header: string | null): number {
  if (!header) return DEFAULT_KEY_COOLDOWN_MS;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(Math.ceil(seconds * 1000), 120_000);
  }
  return DEFAULT_KEY_COOLDOWN_MS;
}

function nextRateLimitCooldownMs(
  key: string,
  retryAfterHeader: string | null,
): number {
  const failures = (keyRateLimitCount.get(key) ?? 0) + 1;
  keyRateLimitCount.set(key, failures);
  const exponential = Math.min(
    DEFAULT_KEY_COOLDOWN_MS * 2 ** (failures - 1),
    MAX_KEY_COOLDOWN_MS,
  );
  // A provider supplied Retry-After is authoritative when it is longer than
  // our local backoff. This prevents a hot loop when the free-tier window is
  // longer than the default cooldown.
  return Math.max(exponential, parseRetryAfterMs(retryAfterHeader));
}

const groqResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().min(1),
        }),
      }),
    )
    .min(1),
});

export interface GroqChatMessage {
  readonly role: "system" | "user" | "assistant";
  readonly content: string;
}

export interface GroqCallOptions {
  readonly apiKeys: readonly string[];
  readonly model: string;
  readonly messages: readonly GroqChatMessage[];
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly reasoningEffort?: "low" | "medium" | "high";
  readonly responseFormat?: { readonly type: "json_object" };
  readonly timeoutMs?: number;
  readonly fetchFn?: typeof fetch;
  readonly url?: string;
  readonly extraHeaders?: Readonly<Record<string, string>>;
  readonly providerLabel?: string;
}

export function normalizeGroqApiKeys(
  apiKeyOrKeys: string | readonly string[],
): string[] {
  const list = Array.isArray(apiKeyOrKeys) ? apiKeyOrKeys : [apiKeyOrKeys];
  return [
    ...new Set(list.map((key) => key.trim()).filter((key) => key.length > 0)),
  ];
}

export async function callGroqWithFailover(
  options: GroqCallOptions,
): Promise<string> {
  const keys = normalizeGroqApiKeys(options.apiKeys);
  const label = options.providerLabel ?? "Groq";
  if (keys.length === 0) {
    throw new Error(`No ${label} API keys configured`);
  }

  const orderedKeys = getOrderedActiveKeys(keys, options.model, Date.now());
  if (orderedKeys.length === 0) {
    throw new GroqRateLimitError(
      label,
      getEarliestRetryAt(keys, options.model, Date.now()),
    );
  }

  const fetchImpl = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_GROQ_TIMEOUT_MS;
  const deadlineMs = Date.now() + timeoutMs;
  const payload: Record<string, unknown> = {
    model: options.model,
    temperature: options.temperature ?? 0,
    messages: options.messages,
  };
  if (options.maxTokens !== undefined) {
    payload.max_tokens = options.maxTokens;
  }
  if (options.responseFormat !== undefined) {
    payload.response_format = options.responseFormat;
  }
  if (options.reasoningEffort !== undefined) {
    payload.reasoning_effort = options.reasoningEffort;
  }
  const body = JSON.stringify(payload);

  let lastError: Error = new Error(`${label} request failed`);
  let rateLimitRetryAt = 0;

  for (let index = 0; index < orderedKeys.length; index += 1) {
    const apiKey = orderedKeys[index];
    if (apiKey === undefined) continue;
    const hasNextKey = index < orderedKeys.length - 1;
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 0) throw new Error(`${label} request timed out`);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remainingMs);
    const pacingKey = cooldownKey(options.model, apiKey);
    const minIntervalMs = getKeyMinIntervalMs();
    if (minIntervalMs > 0) {
      keyNextAllowedAtMs.set(pacingKey, Date.now() + minIntervalMs);
    }

    try {
      const response = await fetchImpl(
        options.url ?? GROQ_CHAT_COMPLETIONS_URL,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
            ...(options.extraHeaders ?? {}),
          },
          body,
          signal: controller.signal,
        },
      );

      if (!response.ok) {
        if (response.status === 429 && apiKey !== undefined) {
          const stateKey = cooldownKey(options.model, apiKey);
          const cooldownMs = nextRateLimitCooldownMs(
            stateKey,
            response.headers.get("retry-after"),
          );
          keyCooldownUntilMs.set(stateKey, Date.now() + cooldownMs);
          rateLimitRetryAt = Math.max(
            rateLimitRetryAt,
            Date.now() + cooldownMs,
          );
        }
        lastError = new Error(`${label} HTTP ${response.status}`);
        if (FAILOVER_HTTP_STATUSES.has(response.status) && hasNextKey) {
          continue;
        }
        if (response.status === 429) break;
        throw lastError;
      }

      const rawBody: unknown = await response.json();
      const parsedBody = groqResponseSchema.safeParse(rawBody);
      if (!parsedBody.success) {
        throw new Error(`Invalid ${label} response envelope`);
      }

      const firstChoice = parsedBody.data.choices[0];
      if (!firstChoice) {
        throw new Error(`Empty ${label} choices array`);
      }

      keyRateLimitCount.delete(pacingKey);
      keyCooldownUntilMs.delete(pacingKey);

      return firstChoice.message.content;
    } finally {
      clearTimeout(timer);
    }
  }

  if (rateLimitRetryAt > 0 && lastError.message.endsWith("HTTP 429")) {
    throw new GroqRateLimitError(label, rateLimitRetryAt);
  }
  throw lastError;
}
