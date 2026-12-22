import { z } from "zod";

export const GROQ_CHAT_COMPLETIONS_URL =
  "https://api.groq.com/openai/v1/chat/completions";
export const DEFAULT_GROQ_TIMEOUT_MS = 4000;

const FAILOVER_HTTP_STATUSES = new Set([401, 403, 429]);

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
  readonly responseFormat?: { readonly type: "json_object" };
  readonly timeoutMs?: number;
  readonly fetchFn?: typeof fetch;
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
  if (keys.length === 0) {
    throw new Error("No Groq API keys configured");
  }

  const fetchImpl = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_GROQ_TIMEOUT_MS;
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
  const body = JSON.stringify(payload);

  let lastError: Error = new Error("Groq request failed");

  for (let index = 0; index < keys.length; index += 1) {
    const apiKey = keys[index];
    const hasNextKey = index < keys.length - 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(GROQ_CHAT_COMPLETIONS_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body,
        signal: controller.signal,
      });

      if (!response.ok) {
        lastError = new Error(`Groq HTTP ${response.status}`);
        if (FAILOVER_HTTP_STATUSES.has(response.status) && hasNextKey) {
          continue;
        }
        throw lastError;
      }

      const rawBody: unknown = await response.json();
      const parsedBody = groqResponseSchema.safeParse(rawBody);
      if (!parsedBody.success) {
        throw new Error("Invalid Groq response envelope");
      }

      const firstChoice = parsedBody.data.choices[0];
      if (!firstChoice) {
        throw new Error("Empty Groq choices array");
      }

      return firstChoice.message.content;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}
