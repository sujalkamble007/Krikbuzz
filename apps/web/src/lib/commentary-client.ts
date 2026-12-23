export interface CommentaryItemDto {
  seq: number;
  ballId: string;
  text: string;
  createdAt: string;
  source?: string;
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
    typeof value.createdAt === "string" &&
    (value.source === undefined || typeof value.source === "string")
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
  since?: number,
): Promise<Record<number, CommentaryItemDto>> {
  const url =
    since !== undefined && Number.isFinite(since) && since >= 0
      ? `/api/matches/${encodeURIComponent(matchId)}/commentary?since=${encodeURIComponent(String(Math.floor(since)))}`
      : `/api/matches/${encodeURIComponent(matchId)}/commentary`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      signal,
    });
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
  const bySeq: Record<number, CommentaryItemDto> = {};
  for (const item of items) {
    bySeq[item.seq] = item;
  }
  return bySeq;
}

export function mergeCommentary(
  previous: Readonly<Record<number, CommentaryItemDto>>,
  incoming: Readonly<Record<number, CommentaryItemDto>>,
): Record<number, CommentaryItemDto> {
  const merged = { ...previous };
  for (const item of Object.values(incoming)) {
    const existing = merged[item.seq];
    if (existing?.source === "ai" && item.source !== "ai") continue;
    if (
      existing &&
      existing.source === item.source &&
      Date.parse(existing.createdAt) > Date.parse(item.createdAt)
    )
      continue;
    merged[item.seq] = item;
  }
  const newest = Object.keys(merged)
    .map(Number)
    .sort((a, b) => b - a);
  for (const seq of newest.slice(240)) delete merged[seq];
  return merged;
}
