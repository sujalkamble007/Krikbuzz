import type { BallEventPayload } from "../matches/matches.types";

/**
 * Union of real-time server-to-client event envelopes.
 * Extensible in Phases 8-10 for `leaderboard`, `chat`, and `commentary`.
 */
export type RealtimeEvent = BallEventPayload;

export type RealtimeClientState = "replaying" | "live";

export interface RealtimeHubStats {
  totalClients: number;
  rooms: Record<string, number>;
}
