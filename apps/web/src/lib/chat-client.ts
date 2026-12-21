export const MAX_CHAT_MESSAGE_LENGTH = 300;

export interface ChatMessageDto {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface ChatEventPayload {
  type: "chat";
  matchId: string;
  message: ChatMessageDto;
}

export interface ChatHistoryResponseDto {
  matchId: string;
  messages: ChatMessageDto[];
}

export class ChatApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ChatApiError";
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isChatMessageDto(value: unknown): value is ChatMessageDto {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.matchId === "string" &&
    value.matchId.length > 0 &&
    typeof value.userId === "string" &&
    value.userId.length > 0 &&
    typeof value.userName === "string" &&
    typeof value.text === "string" &&
    typeof value.createdAt === "string"
  );
}

export function isChatEvent(value: unknown): value is ChatEventPayload {
  if (!isRecord(value)) return false;
  return (
    value.type === "chat" &&
    typeof value.matchId === "string" &&
    value.matchId.length > 0 &&
    isChatMessageDto(value.message) &&
    value.message.matchId === value.matchId
  );
}

function isChatHistoryResponse(
  value: unknown,
): value is ChatHistoryResponseDto {
  if (!isRecord(value)) return false;
  return (
    typeof value.matchId === "string" &&
    value.matchId.length > 0 &&
    Array.isArray(value.messages) &&
    value.messages.every(isChatMessageDto)
  );
}

function extractServerMessage(body: unknown): string | null {
  if (!isRecord(body)) return null;
  if (typeof body.message === "string" && body.message.trim().length > 0) {
    return body.message.trim();
  }
  return null;
}

function defaultChatSendErrorMessage(status: number): string {
  if (status === 400) {
    return `Invalid message. Please enter 1 to ${MAX_CHAT_MESSAGE_LENGTH} characters.`;
  }
  if (status === 401) {
    return "Please log in to send chat messages.";
  }
  if (status === 403) {
    return "Your account is not permitted to post in fan chat.";
  }
  if (status === 404) {
    return "Match not found.";
  }
  if (status === 409) {
    return "Duplicate message submission. Please try again.";
  }
  if (status === 422) {
    return "Message blocked by moderation.";
  }
  if (status === 429) {
    return "Rate limit exceeded — 5 messages per 10 seconds.";
  }
  if (status === 503) {
    return "Moderation service unavailable.";
  }
  if (status >= 500) {
    return "Chat is temporarily unavailable. Please try again shortly.";
  }
  return `Unable to send message (HTTP ${status}).`;
}

async function parseSendError(response: Response): Promise<ChatApiError> {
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
    ? (serverMessage ?? defaultChatSendErrorMessage(response.status))
    : defaultChatSendErrorMessage(response.status);

  return new ChatApiError(response.status, message);
}

export async function fetchChatHistory(
  matchId: string,
  signal?: AbortSignal,
): Promise<ChatHistoryResponseDto> {
  let response: Response;
  try {
    response = await fetch(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
      method: "GET",
      cache: "no-store",
      signal,
    });
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ChatApiError(
      0,
      "Network error while loading chat messages. Please try again.",
    );
  }

  if (!response.ok) {
    const message =
      response.status === 404
        ? "Match not found."
        : response.status >= 500
          ? "Chat is temporarily unavailable. Please try again shortly."
          : `Unable to load chat messages (HTTP ${response.status}).`;
    throw new ChatApiError(response.status, message);
  }

  const data: unknown = await response.json();
  if (!isChatHistoryResponse(data)) {
    throw new ChatApiError(
      500,
      "Received an unexpected chat history response from the server.",
    );
  }

  return data;
}

export async function sendChatMessage(
  matchId: string,
  token: string,
  text: string,
  idempotencyKey?: string,
): Promise<ChatMessageDto> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
  const payload: { text: string; idempotencyKey?: string } = { text };
  if (idempotencyKey && idempotencyKey.trim().length > 0) {
    payload.idempotencyKey = idempotencyKey.trim();
  }

  let response: Response;
  try {
    response = await fetch(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      cache: "no-store",
    });
  } catch {
    throw new ChatApiError(
      0,
      "Network error. Check your connection and try again.",
    );
  }

  if (!response.ok) {
    throw await parseSendError(response);
  }

  const data: unknown = await response.json();
  if (isChatMessageDto(data)) {
    return data;
  }
  if (isRecord(data) && isChatMessageDto(data.message)) {
    return data.message;
  }

  throw new ChatApiError(
    500,
    "Received an unexpected chat response from the server.",
  );
}
