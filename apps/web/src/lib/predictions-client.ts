export type PredictionBucket = "0-5" | "6-10" | "11+";

export const PREDICTION_BUCKETS: readonly PredictionBucket[] = [
  "0-5",
  "6-10",
  "11+",
];

export interface SubmitPredictionInput {
  roundNo?: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
}

export interface PredictionDto {
  id: string;
  matchId: string;
  roundNo: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  createdAt: string;
}

export interface LeaderboardEntryDto {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactCount: number;
}

export interface LeaderboardResponseDto {
  matchId: string;
  roundNo: number | null;
  entries: LeaderboardEntryDto[];
}

export interface LeaderboardEventPayload {
  type: "leaderboard";
  matchId: string;
  roundNo: number;
  entries: LeaderboardEntryDto[];
}

export class PredictionsApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "PredictionsApiError";
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isPredictionBucket(value: unknown): value is PredictionBucket {
  return value === "0-5" || value === "6-10" || value === "11+";
}

function isSafePositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

function isSafeNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isPredictionDto(value: unknown): value is PredictionDto {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.matchId === "string" &&
    typeof value.roundNo === "number" &&
    Number.isSafeInteger(value.roundNo) &&
    value.roundNo >= 1 &&
    isSafePositiveInt(value.innings) &&
    isSafePositiveInt(value.over) &&
    isPredictionBucket(value.bucket) &&
    typeof value.createdAt === "string"
  );
}

export function isLeaderboardEntry(
  value: unknown,
): value is LeaderboardEntryDto {
  if (!isRecord(value)) return false;
  return (
    isSafePositiveInt(value.rank) &&
    typeof value.userId === "string" &&
    value.userId.length > 0 &&
    typeof value.name === "string" &&
    typeof value.points === "number" &&
    Number.isFinite(value.points) &&
    isSafeNonNegativeInt(value.exactCount)
  );
}

export function isLeaderboardResponse(
  value: unknown,
): value is LeaderboardResponseDto {
  if (!isRecord(value)) return false;
  return (
    typeof value.matchId === "string" &&
    (value.roundNo === null || isSafePositiveInt(value.roundNo)) &&
    Array.isArray(value.entries) &&
    value.entries.every(isLeaderboardEntry)
  );
}

export function isLeaderboardEvent(
  value: unknown,
): value is LeaderboardEventPayload {
  if (!isRecord(value)) return false;
  return (
    value.type === "leaderboard" &&
    typeof value.matchId === "string" &&
    isSafePositiveInt(value.roundNo) &&
    Array.isArray(value.entries) &&
    value.entries.every(isLeaderboardEntry)
  );
}

function extractServerMessage(body: unknown): string | null {
  if (!isRecord(body)) return null;
  if (typeof body.message === "string" && body.message.trim().length > 0) {
    return body.message.trim();
  }
  return null;
}

function defaultSubmitErrorMessage(status: number): string {
  if (status === 400) {
    return "Invalid prediction. Check the target over and selected run bucket.";
  }
  if (status === 401) {
    return "Please log in to submit a prediction.";
  }
  if (status === 403) {
    return "Your account is not permitted to submit predictions.";
  }
  if (status === 404) {
    return "Match not found.";
  }
  if (status === 409) {
    return "Predictions for this over are locked or you have already submitted one.";
  }
  if (status >= 500) {
    return "Predictions are temporarily unavailable. Please try again shortly.";
  }
  return `Unable to submit prediction (HTTP ${status}).`;
}

async function parseSubmitError(
  response: Response,
): Promise<PredictionsApiError> {
  let serverMessage: string | null = null;
  try {
    const body: unknown = await response.json();
    serverMessage = extractServerMessage(body);
  } catch {
    serverMessage = null;
  }

  const message =
    response.status >= 500
      ? defaultSubmitErrorMessage(response.status)
      : (serverMessage ?? defaultSubmitErrorMessage(response.status));

  return new PredictionsApiError(response.status, message);
}

export async function submitPrediction(
  matchId: string,
  token: string,
  input: SubmitPredictionInput,
): Promise<PredictionDto> {
  let response: Response;
  try {
    response = await fetch(
      `/api/matches/${encodeURIComponent(matchId)}/predictions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(input),
        cache: "no-store",
      },
    );
  } catch {
    throw new PredictionsApiError(
      0,
      "Network error. Check your connection and try again.",
    );
  }

  if (!response.ok) {
    throw await parseSubmitError(response);
  }

  const data: unknown = await response.json();
  if (isPredictionDto(data)) {
    return data;
  }
  if (isRecord(data) && isPredictionDto(data.prediction)) {
    return data.prediction;
  }

  throw new PredictionsApiError(
    500,
    "Received an unexpected prediction response from the server.",
  );
}

export async function fetchLeaderboard(
  matchId: string,
  signal?: AbortSignal,
): Promise<LeaderboardResponseDto> {
  let response: Response;
  try {
    response = await fetch(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard`,
      {
        method: "GET",
        cache: "no-store",
        signal,
      },
    );
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new PredictionsApiError(
      0,
      "Network error while loading the leaderboard. Please try again.",
    );
  }

  if (!response.ok) {
    const message =
      response.status === 404
        ? "Match not found."
        : response.status >= 500
          ? "Leaderboard is temporarily unavailable. Please try again shortly."
          : `Unable to load leaderboard (HTTP ${response.status}).`;
    throw new PredictionsApiError(response.status, message);
  }

  const data: unknown = await response.json();
  if (!isLeaderboardResponse(data)) {
    throw new PredictionsApiError(
      500,
      "Received an unexpected leaderboard response from the server.",
    );
  }

  return data;
}
