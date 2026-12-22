export interface CommentaryItemDto {
  seq: number;
  ballId: string;
  text: string;
  createdAt: string;
}

export interface CommentaryEventPayload {
  type: "commentary";
  matchId: string;
  seq: number;
  ballId: string;
  text: string;
  source: string;
  createdAt: string;
}

export interface CommentaryHistoryResponseDto {
  matchId: string;
  commentary: CommentaryItemDto[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPositiveSafeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

export function isCommentaryItemDto(
  value: unknown,
): value is CommentaryItemDto {
  if (!isRecord(value)) return false;
  return (
    isPositiveSafeInt(value.seq) &&
    typeof value.ballId === "string" &&
    value.ballId.length > 0 &&
    typeof value.text === "string" &&
    value.text.trim().length > 0 &&
    typeof value.createdAt === "string"
  );
}

export function isCommentaryEvent(
  value: unknown,
): value is CommentaryEventPayload {
  if (!isRecord(value)) return false;
  return (
    value.type === "commentary" &&
    typeof value.matchId === "string" &&
    value.matchId.length > 0 &&
    isPositiveSafeInt(value.seq) &&
    typeof value.ballId === "string" &&
    value.ballId.length > 0 &&
    typeof value.text === "string" &&
    value.text.trim().length > 0 &&
    typeof value.source === "string" &&
    value.source.length > 0 &&
    typeof value.createdAt === "string"
  );
}

function extractCommentaryItems(data: unknown): CommentaryItemDto[] {
  if (!isRecord(data)) return [];
  const candidate = Array.isArray(data.commentary)
    ? data.commentary
    : Array.isArray(data.items)
      ? data.items
      : null;
  if (!candidate) return [];
  return candidate.filter(isCommentaryItemDto);
}

/**
 * Fetch persisted commentary keyed by delivery sequence.
 * Fails gracefully returning an empty map so the live ball feed never breaks.
 */
export async function fetchCommentary(
  matchId: string,
  signal?: AbortSignal,
): Promise<Record<number, string>> {
  let response: Response;
  try {
    response = await fetch(
      `/api/matches/${encodeURIComponent(matchId)}/commentary`,
      {
        method: "GET",
        cache: "no-store",
        signal,
      },
    );
  } catch {
    return {};
  }

  if (!response.ok) {
    return {};
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return {};
  }

  const items = extractCommentaryItems(data);
  const bySeq: Record<number, string> = {};
  for (const item of items) {
    bySeq[item.seq] = item.text;
  }
  return bySeq;
}
