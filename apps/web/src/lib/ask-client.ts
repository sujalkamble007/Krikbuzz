export const MAX_ASK_QUESTION_LENGTH = 300;

export interface AskResponseDto {
  answer: string;
}

export class AskApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AskApiError";
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isAskResponseDto(value: unknown): value is AskResponseDto {
  if (!isRecord(value)) return false;
  return typeof value.answer === "string";
}

function extractServerMessage(body: unknown): string | null {
  if (!isRecord(body)) return null;
  if (typeof body.message === "string" && body.message.trim().length > 0) {
    return body.message.trim();
  }
  return null;
}

function defaultAskErrorMessage(status: number): string {
  if (status === 400) {
    return `Invalid question. Please enter 1 to ${MAX_ASK_QUESTION_LENGTH} characters.`;
  }
  if (status === 401) {
    return "Please sign in to ask questions about this match.";
  }
  if (status === 403) {
    return "You are not permitted to ask questions for this match.";
  }
  if (status === 404) {
    return "Match not found.";
  }
  if (status === 429) {
    return "Too many questions right now. Please wait a moment and try again.";
  }
  if (status === 503) {
    return "Ask the Match is temporarily unavailable. Please try again shortly.";
  }
  if (status >= 500) {
    return "Unable to answer your question right now. Please try again shortly.";
  }
  return `Unable to process your question (HTTP ${status}).`;
}

async function parseAskError(response: Response): Promise<AskApiError> {
  let serverMessage: string | null = null;
  try {
    const body: unknown = await response.json();
    serverMessage = extractServerMessage(body);
  } catch {
    serverMessage = null;
  }

  const preserveServerMessage =
    response.status < 500 || response.status === 503;

  const message = preserveServerMessage
    ? (serverMessage ?? defaultAskErrorMessage(response.status))
    : defaultAskErrorMessage(response.status);

  return new AskApiError(response.status, message);
}

export async function askMatch(
  matchId: string,
  question: string,
  signal?: AbortSignal,
): Promise<AskResponseDto> {
  let response: Response;
  try {
    response = await fetch(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ question }),
      cache: "no-store",
      signal,
    });
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new AskApiError(
      0,
      "Network error. Check your connection and try again.",
    );
  }

  if (!response.ok) {
    throw await parseAskError(response);
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new AskApiError(
      500,
      "Received an unexpected answer format from the server.",
    );
  }

  if (!isAskResponseDto(data)) {
    throw new AskApiError(
      500,
      "Received an unexpected answer format from the server.",
    );
  }

  return { answer: data.answer };
}
