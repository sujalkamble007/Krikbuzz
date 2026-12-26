"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import {
  ChatApiError,
  fetchChatHistory,
  isChatEvent,
  type ChatMessageDto,
} from "../lib/chat-client";
import {
  fetchCommentary,
  isCommentaryEvent,
  mergeCommentary,
  type CommentaryItemDto,
} from "../lib/commentary-client";
import { playCricketSound } from "../lib/cricket-fx";
import { getDisplayBall } from "../lib/match-display";
import {
  describeBall,
  fetchMatches,
  fetchBallsSince,
  formatOverBallLabel,
  groupBallsByOver,
  isBallEventPayload,
  MatchesApiError,
  requestTimeoutSignal,
  restartDemoMatch,
  simulateNextBall,
  type BallEventPayload,
  type MatchSummaryDto,
} from "../lib/matches-client";
import { saveScorecardSnapshot } from "../lib/offline-scorecard";
import { fetchScorecard, type MatchScorecard } from "../lib/scorecard-client";
import { notifyForegroundWicket } from "../lib/push-client";
import {
  fetchLeaderboard,
  isLeaderboardEvent,
  PredictionsApiError,
  type LeaderboardResponseDto,
} from "../lib/predictions-client";
import {
  createMatchSocketClient,
  type MatchSocketClient,
  type MatchSocketState,
} from "../lib/ws-client";
import { AskPanel } from "./ask-panel";
import { useAuth } from "./auth-provider";
import { BallFeed } from "./ball-feed";
import { ChatPanel } from "./chat-panel";
import { emitCommentaryTagline } from "./commentary-toast";
import { LeaderboardPanel } from "./leaderboard-panel";
import { PredictionsPanel } from "./predictions-panel";
import { ScoreboardHeader } from "./scoreboard-header";
import { PlayerAvatar, TeamsPanel } from "./teams-panel";
import { WicketAlerts } from "./wicket-alerts";

type MatchTabId =
  | "live"
  | "scorecard"
  | "teams"
  | "predictions"
  | "leaderboard"
  | "chat"
  | "ask";

interface TabDefinition {
  id: MatchTabId;
  label: string;
}

const MATCH_TABS: readonly TabDefinition[] = [
  { id: "live", label: "Live Feed" },
  { id: "scorecard", label: "Scorecard" },
  { id: "teams", label: "Teams" },
  { id: "predictions", label: "Predictions" },
  { id: "leaderboard", label: "Leaderboard" },
  { id: "chat", label: "Chat" },
  { id: "ask", label: "Ask" },
];

type LoadState =
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "error"; message: string }
  | { status: "ready"; match: MatchSummaryDto; fromCache?: boolean };

interface ScorecardCacheSnapshot {
  match: MatchSummaryDto;
  balls: BallEventPayload[];
}

interface InningsSummaryDto {
  id: string;
  roundNo: number | null;
  innings: number | null;
  highlights: string[];
  summaryText: string | null;
  source?: string;
}

const MAX_CACHED_BALLS = 60;
const REPLAY_WINDOW_BALLS = 60;
const MAX_RENDERED_BALLS = 120;
const MAX_MAP_BALLS = 120;
const SCORECARD_CACHE_THROTTLE_MS = 2000;

function getScorecardCacheKey(matchId: string): string {
  return `krikbuzz:scorecard:${matchId}`;
}

function readScorecardCache(matchId: string): ScorecardCacheSnapshot | null {
  try {
    const raw = window.localStorage.getItem(getScorecardCacheKey(matchId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.match !== "object" || record.match === null) return null;
    const match = record.match as MatchSummaryDto;
    if (typeof match.id !== "string" || match.id !== matchId) return null;
    const cachedBalls = Array.isArray(record.balls)
      ? record.balls.filter(isBallEventPayload)
      : [];
    return { match, balls: cachedBalls };
  } catch {
    return null;
  }
}

function writeScorecardCache(
  matchId: string,
  match: MatchSummaryDto,
  balls: BallEventPayload[],
): void {
  try {
    const snapshot: ScorecardCacheSnapshot = {
      match,
      balls: balls.slice(-MAX_CACHED_BALLS),
    };
    window.localStorage.setItem(
      getScorecardCacheKey(matchId),
      JSON.stringify(snapshot),
    );
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function subscribeOnlineStatus(onStoreChange: () => void): () => void {
  window.addEventListener("online", onStoreChange);
  window.addEventListener("offline", onStoreChange);
  return () => {
    window.removeEventListener("online", onStoreChange);
    window.removeEventListener("offline", onStoreChange);
  };
}

function getIsOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function parseSummaryItem(
  value: unknown,
  index: number,
): InningsSummaryDto | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const roundNo =
    typeof record.roundNo === "number" && Number.isFinite(record.roundNo)
      ? record.roundNo
      : typeof record.round_no === "number" && Number.isFinite(record.round_no)
        ? record.round_no
        : null;
  const innings =
    typeof record.inningsNo === "number" && Number.isFinite(record.inningsNo)
      ? record.inningsNo
      : typeof record.innings === "number" && Number.isFinite(record.innings)
        ? record.innings
        : null;

  const rawHighlights = Array.isArray(record.highlights)
    ? record.highlights
    : Array.isArray(record.bullets)
      ? record.bullets
      : [];
  const highlights = rawHighlights
    .filter(
      (item): item is string =>
        typeof item === "string" && item.trim().length > 0,
    )
    .map((item) => item.trim());

  const summaryText =
    typeof record.summary === "string" && record.summary.trim().length > 0
      ? record.summary.trim()
      : typeof record.text === "string" && record.text.trim().length > 0
        ? record.text.trim()
        : null;

  if (highlights.length === 0 && !summaryText) {
    return null;
  }

  const id =
    typeof record.inningsId === "string" && record.inningsId.length > 0
      ? record.inningsId
      : typeof record.id === "string" && record.id.length > 0
        ? record.id
        : `${roundNo ?? "x"}-${innings ?? "x"}-${index}`;

  return {
    id,
    roundNo,
    innings,
    highlights,
    summaryText,
    source: typeof record.source === "string" ? record.source : undefined,
  };
}

function mergeSummaries(
  previous: InningsSummaryDto[],
  incoming: InningsSummaryDto[],
): InningsSummaryDto[] {
  const byId = new Map(previous.map((summary) => [summary.id, summary]));
  for (const summary of incoming) {
    if (byId.get(summary.id)?.source === "ai" && summary.source !== "ai")
      continue;
    byId.set(summary.id, summary);
  }
  return [...byId.values()]
    .sort(
      (a, b) =>
        (b.roundNo ?? 0) - (a.roundNo ?? 0) ||
        (b.innings ?? 0) - (a.innings ?? 0),
    )
    .slice(0, 12);
}

async function fetchInningsSummaries(
  matchId: string,
  signal?: AbortSignal,
): Promise<InningsSummaryDto[]> {
  let response: Response;
  try {
    response = await fetch(
      `/api/matches/${encodeURIComponent(matchId)}/summaries`,
      {
        method: "GET",
        cache: "no-store",
        signal,
      },
    );
  } catch {
    return [];
  }

  if (!response.ok) {
    return [];
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return [];
  }

  const rawList = Array.isArray(data)
    ? data
    : typeof data === "object" && data !== null
      ? Array.isArray((data as Record<string, unknown>).summaries)
        ? ((data as Record<string, unknown>).summaries as unknown[])
        : Array.isArray((data as Record<string, unknown>).items)
          ? ((data as Record<string, unknown>).items as unknown[])
          : []
      : [];

  return rawList
    .map((item, index) => parseSummaryItem(item, index))
    .filter((item): item is InningsSummaryDto => item !== null);
}

function buildAriaAnnouncement(
  ball: BallEventPayload,
  previousBall: BallEventPayload | null,
): string | null {
  const overLabel = formatOverBallLabel(ball);

  if (ball.isWicket) {
    return `${describeBall(ball)} at ${overLabel}. Score ${ball.score.runs} for ${ball.score.wickets}.`;
  }

  if (ball.batRuns === 6 || ball.batRuns === 4) {
    return `${describeBall(ball)} at ${overLabel}. Score ${ball.score.runs} for ${ball.score.wickets}.`;
  }

  if (previousBall) {
    if (ball.roundNo !== previousBall.roundNo) {
      return `Round ${ball.roundNo} started. Innings ${ball.innings}, over ${ball.over}.`;
    }
    if (ball.innings !== previousBall.innings) {
      return `Innings ${ball.innings} started. Score ${ball.score.runs} for ${ball.score.wickets}.`;
    }
    if (ball.over !== previousBall.over) {
      return `Over ${previousBall.over} complete. Now over ${ball.over}. Score ${ball.score.runs} for ${ball.score.wickets}.`;
    }
  }

  return null;
}

function MatchCentreSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading match">
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="mt-4 h-9 w-48 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="mt-3 h-4 w-64 max-w-full rounded bg-slate-200/80 dark:bg-slate-800/80" />
        <div className="mt-5 flex gap-2">
          <div className="h-8 w-8 rounded-full bg-slate-200 dark:bg-slate-800" />
          <div className="h-8 w-8 rounded-full bg-slate-200 dark:bg-slate-800" />
          <div className="h-8 w-8 rounded-full bg-slate-200 dark:bg-slate-800" />
        </div>
      </div>
      <div className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
      <div className="space-y-3">
        <div className="h-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
        <div className="h-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
        <div className="h-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]" />
      </div>
    </div>
  );
}

function ScorecardTable({
  overGroups,
  summaries,
  scorecard,
  scorecardLoading,
}: {
  overGroups: ReturnType<typeof groupBallsByOver>;
  summaries: InningsSummaryDto[];
  scorecard: MatchScorecard | null;
  scorecardLoading: boolean;
}) {
  const latestRoundNos = summaries
    .map((summary) => summary.roundNo)
    .filter((roundNo): roundNo is number => roundNo !== null)
    .filter((roundNo, index, values) => values.indexOf(roundNo) === index)
    .slice(0, 3);
  const roundSummaries = summaries
    .filter(
      (summary) =>
        summary.roundNo !== null && latestRoundNos.includes(summary.roundNo),
    )
    .slice(0, 6);
  const summariesSection =
    roundSummaries.length > 0 ? (
      <section className="rounded-xl border border-emerald-200 bg-[var(--bg-surface)] p-4 dark:border-emerald-400/25 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Latest 3 Match Summaries (3 Highlights Each)
          </h2>
          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
            Grounded recap
          </span>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {roundSummaries.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-slate-50 p-3.5 dark:bg-slate-950/60"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                {[
                  item.roundNo !== null ? `Round ${item.roundNo}` : null,
                  item.innings !== null ? `Innings ${item.innings}` : null,
                ]
                  .filter((part): part is string => part !== null)
                  .join(" · ") || "Innings recap"}
              </p>
              {item.highlights.length > 0 ? (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-[var(--text-primary)]">
                  {item.highlights.slice(0, 3).map((highlight, idx) => (
                    <li key={`${item.id}-${idx}`}>{highlight}</li>
                  ))}
                </ul>
              ) : (
                item.summaryText && (
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-primary)]">
                    {item.summaryText}
                  </p>
                )
              )}
            </article>
          ))}
        </div>
      </section>
    ) : null;

  if (overGroups.length === 0) {
    return (
      <div className="space-y-4">
        {summariesSection}
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Over-by-over summary
          </h2>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Scorecard populates after the first delivery is recorded.
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {summariesSection}
      {scorecardLoading && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-sm text-[var(--text-secondary)]">
          Refreshing player scorecard…
        </section>
      )}
      {scorecard?.innings.map((innings) => (
        <section
          key={`${scorecard.matchId}:${scorecard.roundNo}:${innings.inningsNo}`}
          className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        >
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-4 sm:px-5">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/15 text-sm font-black text-emerald-500">
                {innings.team.shortName}
              </span>
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  {innings.team.name} — Innings {innings.inningsNo}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {innings.status === "completed"
                    ? "Completed"
                    : "Live scorecard"}
                </p>
              </div>
            </div>
            <p className="text-2xl font-black tabular-nums text-[var(--text-primary)]">
              {innings.runs}/{innings.wickets}{" "}
              <span className="text-sm font-semibold text-[var(--text-secondary)]">
                ({innings.overs} ov)
              </span>
            </p>
          </header>
          <div className="overflow-x-auto px-4 py-4 sm:px-5">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] text-[11px] font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2 pr-3">Batter</th>
                  <th className="px-2 py-2 text-right">R</th>
                  <th className="px-2 py-2 text-right">B</th>
                  <th className="px-2 py-2 text-right">4s</th>
                  <th className="px-2 py-2 text-right">6s</th>
                  <th className="py-2 pl-2 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {innings.batters.map((batter) => (
                  <tr key={batter.playerId}>
                    <td className="py-3 pr-3 font-semibold text-[var(--text-primary)]">
                      <div className="flex items-center gap-2.5">
                        <PlayerAvatar
                          name={batter.name}
                          sizeClassName="h-8 w-8 text-[11px]"
                        />
                        <div className="min-w-0">
                          <span className="text-[var(--text-primary)]">
                            {batter.name}
                            {!batter.isOut && (
                              <span className="ml-1 text-emerald-700 dark:text-[var(--brand)]">
                                *
                              </span>
                            )}
                          </span>
                          <span
                            className={`ml-2 text-xs font-normal ${batter.isOut ? "text-[var(--text-secondary)]" : "text-emerald-500"}`}
                          >
                            {batter.isOut ? batter.dismissal : "not out"}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-3 text-right font-bold tabular-nums">
                      {batter.runs}
                    </td>
                    <td className="px-2 py-3 text-right tabular-nums text-[var(--text-secondary)]">
                      {batter.balls}
                    </td>
                    <td className="px-2 py-3 text-right tabular-nums text-[var(--text-secondary)]">
                      {batter.fours}
                    </td>
                    <td className="px-2 py-3 text-right tabular-nums text-[var(--text-secondary)]">
                      {batter.sixes}
                    </td>
                    <td className="py-3 pl-2 text-right tabular-nums text-[var(--text-secondary)]">
                      {batter.strikeRate.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-4 border-t border-[var(--border-subtle)] p-4 sm:grid-cols-2 sm:p-5">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--text-secondary)]">
                Fall of wickets
              </h3>
              {innings.fallOfWickets.length > 0 ? (
                <ul className="mt-2 space-y-1 text-sm text-[var(--text-primary)]">
                  {innings.fallOfWickets.map((wicket) => (
                    <li
                      key={`${wicket.wicket}:${wicket.over}`}
                      className="tabular-nums"
                    >
                      <strong>
                        {wicket.wicket}-{wicket.score}
                      </strong>{" "}
                      {wicket.player} ({wicket.over} ov)
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  No wickets yet.
                </p>
              )}
            </div>
            <div>
              <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--text-secondary)]">
                Current partnership
              </h3>
              {innings.partnership ? (
                <p className="mt-2 text-sm text-[var(--text-primary)]">
                  {innings.partnership.batters.join(" & ")} ·{" "}
                  <strong>{innings.partnership.runs}</strong> runs (
                  {innings.partnership.balls} balls)
                </p>
              ) : (
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  Partnership data will appear after the first delivery.
                </p>
              )}
            </div>
          </div>
          <div className="border-t border-[var(--border-subtle)] px-4 py-4 sm:px-5">
            <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--text-secondary)]">
              Bowling
            </h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[430px] text-sm">
                <thead className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2 text-left">Bowler</th>
                    <th className="py-2 text-right">O</th>
                    <th className="py-2 text-right">R</th>
                    <th className="py-2 text-right">W</th>
                    <th className="py-2 text-right">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {innings.bowlers.map((bowler) => (
                    <tr key={bowler.playerId}>
                      <td className="py-2 font-semibold">{bowler.name}</td>
                      <td className="py-2 text-right tabular-nums">
                        {bowler.overs}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {bowler.runs}
                      </td>
                      <td className="py-2 text-right font-bold tabular-nums text-rose-500">
                        {bowler.wickets}
                      </td>
                      <td className="py-2 text-right tabular-nums text-[var(--text-secondary)]">
                        {bowler.economy.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ))}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Over-by-over summary
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Derived strictly from recorded deliveries
          </p>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[320px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                <th scope="col" className="py-2.5 pr-3">
                  Round
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Innings
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Over
                </th>
                <th scope="col" className="px-3 py-2.5 text-right">
                  Runs
                </th>
                <th scope="col" className="px-3 py-2.5 text-right">
                  Wickets
                </th>
                <th scope="col" className="py-2.5 pl-3 text-right">
                  Deliveries
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums text-[var(--text-primary)]">
              {overGroups.map((group) => (
                <tr
                  key={`${group.roundNo}:${group.innings}:${group.over}`}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">
                    {group.roundNo}
                  </td>
                  <td className="px-3 py-2.5">{group.innings}</td>
                  <td className="px-3 py-2.5">{group.over}</td>
                  <td className="px-3 py-2.5 text-right font-semibold text-emerald-700 dark:text-emerald-300">
                    {group.totalRuns}
                  </td>
                  <td className="px-3 py-2.5 text-right font-medium text-rose-600 dark:text-rose-300">
                    {group.wickets}
                  </td>
                  <td className="py-2.5 pl-3 text-right text-[var(--text-secondary)]">
                    {group.balls.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export function MatchCentre({ matchId }: { matchId: string }) {
  const { user, token } = useAuth();
  const isDemoAdmin = user?.role === "admin" && matchId === "demo";

  const [loadState, setLoadState] = useState<LoadState>({ status: "loading" });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [socketState, setSocketState] =
    useState<MatchSocketState>("connecting");
  const [balls, setBalls] = useState<BallEventPayload[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponseDto | null>(
    null,
  );
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [leaderboardAttempt, setLeaderboardAttempt] = useState(0);
  const [chatMessages, setChatMessages] = useState<ChatMessageDto[]>([]);
  const [chatLoading, setChatLoading] = useState(true);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatAttempt, setChatAttempt] = useState(0);
  const [commentaryState, setCommentaryState] = useState<{
    matchId: string;
    entries: Record<number, CommentaryItemDto>;
  }>({ matchId, entries: {} });
  const [activeTab, setActiveTab] = useState<MatchTabId>("live");
  const selectTab = (tab: MatchTabId) => {
    const href =
      tab === "live"
        ? window.location.pathname
        : `${window.location.pathname}?view=${tab}`;
    if (window.location.pathname + window.location.search === href) return;
    window.history.pushState(null, "", href);
    window.dispatchEvent(new Event("twelfthman:match-view"));
  };
  useEffect(() => {
    const syncView = () => {
      const requested = new URLSearchParams(window.location.search).get("view");
      const tab = MATCH_TABS.find(({ id }) => id === requested);
      setActiveTab(tab?.id ?? "live");
    };
    syncView();
    window.addEventListener("popstate", syncView);
    window.addEventListener("twelfthman:match-view", syncView);
    return () => {
      window.removeEventListener("popstate", syncView);
      window.removeEventListener("twelfthman:match-view", syncView);
    };
  }, []);
  const [simulating, setSimulating] = useState(false);
  const [simulateError, setSimulateError] = useState<string | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [restartError, setRestartError] = useState<string | null>(null);
  const [restartSuccess, setRestartSuccess] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [prevMatchId, setPrevMatchId] = useState(matchId);
  const [summariesState, setSummariesState] = useState<{
    matchId: string;
    items: InningsSummaryDto[];
  }>({ matchId, items: [] });
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(null);
  const [scorecardLoading, setScorecardLoading] = useState(false);

  const isOffline = useSyncExternalStore(
    subscribeOnlineStatus,
    getIsOffline,
    () => false,
  );

  if (prevMatchId !== matchId) {
    setPrevMatchId(matchId);
    setBalls([]);
    setChatMessages([]);
    setLeaderboard(null);
    setLiveAnnouncement("");
    setSimulateError(null);
    setRestartError(null);
    setRestartSuccess(null);
    setScorecard(null);
  }

  const ballsMapRef = useRef<Map<number, BallEventPayload>>(new Map());
  const cacheTimerRef = useRef<number | null>(null);
  const lastCacheWriteAtRef = useRef(0);
  const chatMapRef = useRef<Map<string, ChatMessageDto>>(new Map());
  const highestSeqRef = useRef(0);
  const initialSnapshotSeqRef = useRef(0);
  const initialSocketSeqRef = useRef(0);
  const lastFetchedSummaryKeyRef = useRef<string | null>(null);
  const wsClientRef = useRef<MatchSocketClient | null>(null);
  const adminActionRef = useRef(false);
  const tabRefs = useRef<Partial<Record<MatchTabId, HTMLButtonElement | null>>>(
    {},
  );

  const applyBallBatch = useCallback(
    (batch: BallEventPayload[], isReplay = false) => {
      if (batch.length === 0) return;

      const map = ballsMapRef.current;
      let changed = false;
      let nextAnnouncement: string | null = null;
      let latestLiveMilestone: BallEventPayload | null = null;

      for (const ball of batch) {
        if (map.has(ball.seq)) {
          continue;
        }

        const previousHighestBall =
          highestSeqRef.current > 0
            ? (map.get(highestSeqRef.current) ?? null)
            : null;

        map.set(ball.seq, ball);
        changed = true;

        if (ball.seq > highestSeqRef.current) {
          highestSeqRef.current = ball.seq;
          // Initial history is useful for the scorecard, but it should not announce
          // or notify historical deliveries as if they had just happened.
          if (!isReplay && ball.seq > initialSnapshotSeqRef.current) {
            const announcement = buildAriaAnnouncement(
              ball,
              previousHighestBall,
            );
            if (announcement) {
              nextAnnouncement = announcement;
            }

            if (ball.isWicket || ball.batRuns === 6 || ball.batRuns === 4) {
              latestLiveMilestone = ball;
            }
          }
        }
      }

      if (!changed) {
        return;
      }

      if (latestLiveMilestone !== null) {
        if (latestLiveMilestone.isWicket) {
          playCricketSound("wicket");
          emitCommentaryTagline("wicket");
          void notifyForegroundWicket(
            latestLiveMilestone.seq,
            latestLiveMilestone.score.runs,
            latestLiveMilestone.score.wickets,
            latestLiveMilestone.score.overs,
          );
        } else if (latestLiveMilestone.batRuns === 6) {
          playCricketSound("six");
          emitCommentaryTagline("six");
        } else if (latestLiveMilestone.batRuns === 4) {
          playCricketSound("boundary");
          emitCommentaryTagline("four");
        }
      }

      const sorted = [...map.values()].sort((a, b) => a.seq - b.seq);
      if (map.size > MAX_MAP_BALLS) {
        const overflow = sorted.length - MAX_MAP_BALLS;
        for (let i = 0; i < overflow; i += 1) {
          const oldest = sorted[i];
          if (oldest) {
            map.delete(oldest.seq);
          }
        }
      }

      const trimmed =
        sorted.length > MAX_RENDERED_BALLS
          ? sorted.slice(-MAX_RENDERED_BALLS)
          : sorted;
      setBalls(trimmed);

      if (nextAnnouncement) {
        setLiveAnnouncement(nextAnnouncement);
      }
    },
    [],
  );

  const ingestBall = useCallback(
    (ball: BallEventPayload) => applyBallBatch([ball]),
    [applyBallBatch],
  );

  const ingestChatMessage = useCallback(
    (message: ChatMessageDto) => {
      if (message.matchId !== matchId) {
        return;
      }
      const map = chatMapRef.current;
      if (map.has(message.id)) {
        return;
      }
      map.set(message.id, message);
      const sorted = [...map.values()].sort((a, b) => {
        const timeA = Date.parse(a.createdAt);
        const timeB = Date.parse(b.createdAt);
        if (
          Number.isFinite(timeA) &&
          Number.isFinite(timeB) &&
          timeA !== timeB
        ) {
          return timeA - timeB;
        }
        return (
          a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
        );
      });
      const MAX_CHAT_MESSAGES = 200;
      const capped =
        sorted.length > MAX_CHAT_MESSAGES
          ? sorted.slice(sorted.length - MAX_CHAT_MESSAGES)
          : sorted;
      if (capped.length !== sorted.length) {
        map.clear();
        for (const item of capped) {
          map.set(item.id, item);
        }
      }
      setChatMessages(capped);
    },
    [matchId],
  );

  // Fetch match metadata via REST to verify the match exists and load header info.
  useEffect(() => {
    const controller = new AbortController();
    ballsMapRef.current.clear();
    chatMapRef.current.clear();
    highestSeqRef.current = 0;
    initialSnapshotSeqRef.current = 0;
    initialSocketSeqRef.current = 0;

    void fetchMatches(controller.signal)
      .then((matches) => {
        if (controller.signal.aborted) return;
        const found = matches.find((item) => item.id === matchId);
        if (!found) {
          setLoadState({ status: "not_found" });
          return;
        }
        initialSnapshotSeqRef.current = found.lastSeq;
        initialSocketSeqRef.current = Math.max(
          0,
          found.lastSeq - REPLAY_WINDOW_BALLS,
        );
        setLoadState({ status: "ready", match: found, fromCache: false });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const cached = readScorecardCache(matchId);
        if (cached) {
          for (const cachedBall of cached.balls) {
            ballsMapRef.current.set(cachedBall.seq, cachedBall);
            if (cachedBall.seq > highestSeqRef.current) {
              highestSeqRef.current = cachedBall.seq;
            }
          }
          const nextSnapshotSeq = Math.max(
            cached.match.lastSeq,
            highestSeqRef.current,
          );
          initialSnapshotSeqRef.current = nextSnapshotSeq;
          initialSocketSeqRef.current = Math.max(
            0,
            nextSnapshotSeq - REPLAY_WINDOW_BALLS,
          );
          const sortedCached = [...ballsMapRef.current.values()].sort(
            (a, b) => a.seq - b.seq,
          );
          setBalls(
            sortedCached.length > MAX_RENDERED_BALLS
              ? sortedCached.slice(-MAX_RENDERED_BALLS)
              : sortedCached,
          );
          setLoadState({
            status: "ready",
            match: cached.match,
            fromCache: true,
          });
          return;
        }
        const message =
          error instanceof MatchesApiError
            ? error.message
            : "Unable to load match details. Please try again.";
        setLoadState({ status: "error", message });
      });

    return () => {
      controller.abort();
    };
  }, [matchId, loadAttempt]);

  // Fetch initial leaderboard once match metadata is ready.
  const matchReady =
    loadState.status === "ready" && loadState.match.id === matchId;
  const currentRoundNo =
    loadState.status === "ready" ? loadState.match.roundNo : null;
  useEffect(() => {
    if (!matchReady) {
      return;
    }

    const controller = new AbortController();

    void fetchLeaderboard(matchId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setLeaderboard((prev) =>
          prev && (prev.roundNo ?? 0) > (data.roundNo ?? 0) ? prev : data,
        );
        setLeaderboardLoading(false);
        setLeaderboardError(null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof PredictionsApiError
            ? error.message
            : "Unable to load leaderboard. Please try again.";
        setLeaderboardError(message);
        setLeaderboardLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [matchId, matchReady, currentRoundNo, leaderboardAttempt]);

  // Fetch initial approved fan chat history once match metadata is ready.
  useEffect(() => {
    if (!matchReady) {
      return;
    }

    const controller = new AbortController();

    void fetchChatHistory(matchId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        for (const msg of data.messages) {
          ingestChatMessage(msg);
        }
        setChatLoading(false);
        setChatError(null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof ChatApiError
            ? error.message
            : "Unable to load chat messages. Please try again.";
        setChatError(message);
        setChatLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [matchId, matchReady, chatAttempt, ingestChatMessage]);

  const scorecardRefreshSeq = balls[balls.length - 1]?.seq ?? 0;
  useEffect(() => {
    if (
      !matchReady ||
      (activeTab !== "scorecard" && activeTab !== "teams") ||
      isOffline
    ) {
      return;
    }
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) return null;
        setScorecardLoading(true);
        return fetchScorecard(matchId, controller.signal);
      })
      .then((data) => {
        if (!controller.signal.aborted && data) setScorecard(data);
      })
      .catch(() => {
        // The over-by-over scorecard remains available if the detailed endpoint is unavailable.
      })
      .finally(() => {
        if (!controller.signal.aborted) setScorecardLoading(false);
      });
    return () => controller.abort();
  }, [activeTab, scorecardRefreshSeq, isOffline, matchId, matchReady]);

  // Hydrate persisted AI commentary map once match metadata is ready.
  useEffect(() => {
    if (!matchReady || socketState !== "connected" || isOffline) {
      return;
    }

    const controller = new AbortController();

    // Refresh the bounded recent history without a ball cursor. Commentary can
    // be upgraded by the worker after its original ball has been acknowledged.
    void fetchCommentary(matchId, controller.signal).then((entries) => {
      if (controller.signal.aborted) return;
      setCommentaryState((prev) => {
        const base = prev.matchId === matchId ? prev.entries : {};
        return { matchId, entries: mergeCommentary(base, entries) };
      });
    });

    return () => {
      controller.abort();
    };
  }, [matchId, matchReady, socketState, isOffline]);

  useEffect(() => {
    if (!matchReady) {
      return;
    }

    const client = createMatchSocketClient({
      matchId,
      initialSeq: initialSocketSeqRef.current,
      stallMs: 12000,
      ballStallMs: matchId === "demo" ? 6000 : undefined,
      fetchHistory: async (since) =>
        (await fetchBallsSince(matchId, since, requestTimeoutSignal(8000))).map(
          (ball) => ({ ...ball }),
        ),
      applyBalls: (batch, isReplay) => {
        const accepted: BallEventPayload[] = [];
        for (const message of batch) {
          if (!isBallEventPayload(message) || message.matchId !== matchId) {
            return false;
          }
          accepted.push(message);
        }
        applyBallBatch(accepted, isReplay);
        return true;
      },
      onMessage: (message) => {
        if (isCommentaryEvent(message) && message.matchId === matchId) {
          setCommentaryState((prev) => {
            const base = prev.matchId === matchId ? prev.entries : {};
            return {
              matchId,
              entries: mergeCommentary(base, { [message.seq]: message }),
            };
          });
          return;
        }
        if (message.type === "summary" && message.matchId === matchId) {
          const summary = parseSummaryItem(message.summary, 0);
          if (summary)
            setSummariesState((prev) => ({
              matchId,
              items: mergeSummaries(
                prev.matchId === matchId ? prev.items : [],
                [summary],
              ),
            }));
          return;
        }
        if (isChatEvent(message) && message.matchId === matchId) {
          ingestChatMessage(message.message);
          return;
        }
        if (!isLeaderboardEvent(message) || message.matchId !== matchId) {
          return;
        }
        setLeaderboard((prev) => {
          if (
            prev !== null &&
            prev.roundNo !== null &&
            message.roundNo < prev.roundNo
          ) {
            return prev;
          }
          return {
            matchId: message.matchId,
            roundNo: message.roundNo,
            entries: message.entries,
          };
        });
        setLeaderboardLoading(false);
        setLeaderboardError(null);
      },
      onStateChange: (nextState) => {
        setSocketState(nextState);
      },
    });

    wsClientRef.current = client;

    return () => {
      client.close();
      if (wsClientRef.current === client) {
        wsClientRef.current = null;
      }
    };
  }, [matchId, matchReady, applyBallBatch, ingestChatMessage]);

  // Refresh metadata at innings/over boundaries and after a reconnect so prediction
  // windows and chase targets follow persisted state even while the page is open.
  const latestBall =
    balls.length > 0 ? (balls[balls.length - 1] ?? null) : null;
  const currentTarget =
    loadState.status === "ready" &&
    latestBall &&
    loadState.match.roundNo === latestBall.roundNo &&
    loadState.match.innings?.inningsNo === latestBall.innings
      ? loadState.match.innings.target
      : null;
  const chaseCompleted =
    latestBall !== null &&
    currentTarget !== null &&
    latestBall.score.runs >= currentTarget;
  const metadataRefreshKey = latestBall
    ? `${latestBall.roundNo}:${latestBall.innings}:${latestBall.over}:${latestBall.score.overs.endsWith(".0") || latestBall.isWicket}:${chaseCompleted}`
    : "none";

  const applyMatchMetadata = useCallback((found: MatchSummaryDto) => {
    setLoadState((prev) => {
      if (prev.status !== "ready" || prev.match.id !== found.id) {
        return prev;
      }
      // A restart can change the round without advancing the match cursor.
      // Reject older snapshots even when their last sequence matches.
      if (
        found.lastSeq < prev.match.lastSeq ||
        (found.roundNo ?? 0) < (prev.match.roundNo ?? 0)
      ) {
        return prev;
      }
      const prevElig = prev.match.predictionEligibility;
      const nextElig = found.predictionEligibility;
      const sameEligibility =
        prevElig?.roundNo === nextElig?.roundNo &&
        prevElig?.innings === nextElig?.innings &&
        prevElig?.over === nextElig?.over &&
        prevElig?.open === nextElig?.open;
      if (
        !prev.fromCache &&
        prev.match.roundNo === found.roundNo &&
        sameEligibility &&
        prev.match.lastSeq === found.lastSeq &&
        prev.match.roundStatus === found.roundStatus &&
        prev.match.innings?.inningsNo === found.innings?.inningsNo &&
        prev.match.innings?.runs === found.innings?.runs &&
        prev.match.innings?.wickets === found.innings?.wickets &&
        prev.match.innings?.overs === found.innings?.overs &&
        prev.match.innings?.status === found.innings?.status
      ) {
        return prev;
      }
      return { status: "ready", match: found, fromCache: false };
    });
  }, []);

  useEffect(() => {
    if (!matchReady || isOffline) {
      return;
    }

    let activeController: AbortController | null = null;

    const refreshMetadata = (reconnectIfBehind: boolean) => {
      if (document.visibilityState !== "visible") {
        return;
      }

      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      void fetchMatches(controller.signal)
        .then((matches) => {
          if (controller.signal.aborted) return;
          const found = matches.find((item) => item.id === matchId);
          if (!found) return;
          applyMatchMetadata(found);
          const wsClient = wsClientRef.current;
          if (
            reconnectIfBehind &&
            wsClient &&
            (found.lastSeq > highestSeqRef.current ||
              wsClient.getState() !== "connected")
          ) {
            wsClient.reconnect();
          }
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          const wsClient = wsClientRef.current;
          if (
            reconnectIfBehind &&
            wsClient &&
            wsClient.getState() !== "connected"
          ) {
            wsClient.reconnect();
          }
        });
    };

    const handleVisibilityChange = () => refreshMetadata(true);
    if (socketState === "connected") refreshMetadata(false);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleVisibilityChange);
      activeController?.abort();
    };
  }, [
    matchId,
    matchReady,
    metadataRefreshKey,
    socketState,
    isOffline,
    applyMatchMetadata,
  ]);
  const inningsKey = latestBall
    ? `${latestBall.roundNo}:${latestBall.innings}`
    : "none";
  const summaryRefreshKey =
    loadState.status === "ready" &&
    loadState.match.id === matchId &&
    (latestBall?.seq ?? 0) >= loadState.match.lastSeq
      ? inningsKey
      : null;

  // Persist lightweight scorecard snapshot for offline viewing (throttled to 2s).
  useEffect(() => {
    if (loadState.status !== "ready" || loadState.fromCache) {
      return;
    }
    const matchSnapshot = loadState.match;
    const ballsSnapshot = balls;

    const writeNow = () => {
      lastCacheWriteAtRef.current = Date.now();
      writeScorecardCache(matchId, matchSnapshot, ballsSnapshot);
      const newestBall = getDisplayBall(
        matchSnapshot,
        ballsSnapshot.length > 0
          ? (ballsSnapshot[ballsSnapshot.length - 1] ?? null)
          : null,
      );
      const innings = matchSnapshot.innings;
      const battingTeamId =
        newestBall &&
        (newestBall.roundNo !== matchSnapshot.roundNo ||
          newestBall.innings !== innings?.inningsNo)
          ? newestBall.innings === 2
            ? matchSnapshot.awayTeam.id
            : matchSnapshot.homeTeam.id
          : innings?.battingTeamId;
      void saveScorecardSnapshot({
        matchId,
        roundNo: newestBall?.roundNo ?? matchSnapshot.roundNo,
        inningsNo: newestBall?.innings ?? innings?.inningsNo ?? null,
        battingTeamShortName:
          battingTeamId === matchSnapshot.awayTeam.id
            ? matchSnapshot.awayTeam.shortName
            : matchSnapshot.homeTeam.shortName,
        runs: newestBall?.score.runs ?? innings?.runs ?? 0,
        wickets: newestBall?.score.wickets ?? innings?.wickets ?? 0,
        overs: newestBall?.score.overs ?? innings?.overs ?? "0.0",
        runRate: newestBall?.score.runRate ?? innings?.runRate ?? null,
        lastSeq: newestBall?.seq ?? matchSnapshot.lastSeq,
        syncedAt: new Date().toISOString(),
      });
    };

    const elapsed = Date.now() - lastCacheWriteAtRef.current;
    if (elapsed >= SCORECARD_CACHE_THROTTLE_MS) {
      if (cacheTimerRef.current !== null) {
        window.clearTimeout(cacheTimerRef.current);
        cacheTimerRef.current = null;
      }
      writeNow();
      return;
    }

    if (cacheTimerRef.current !== null) {
      window.clearTimeout(cacheTimerRef.current);
    }
    cacheTimerRef.current = window.setTimeout(() => {
      cacheTimerRef.current = null;
      writeNow();
    }, SCORECARD_CACHE_THROTTLE_MS - elapsed);

    return () => {
      if (cacheTimerRef.current !== null) {
        window.clearTimeout(cacheTimerRef.current);
        cacheTimerRef.current = null;
      }
    };
  }, [matchId, loadState, balls]);

  // Phase 15 replay burst fix: only fetch innings summaries once the socket is
  // connected, history has caught up to the REST snapshot high-water mark, and
  // no new roundNo:innings change has arrived for 1.5s.
  useEffect(() => {
    if (
      summaryRefreshKey === null ||
      socketState !== "connected" ||
      isOffline
    ) {
      return;
    }
    const fetchKey = `${matchId}:${summaryRefreshKey}`;
    if (lastFetchedSummaryKeyRef.current === fetchKey) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchInningsSummaries(matchId, controller.signal).then((items) => {
        if (controller.signal.aborted) return;
        lastFetchedSummaryKeyRef.current = fetchKey;
        setSummariesState((prev) => ({
          matchId,
          items: mergeSummaries(
            prev.matchId === matchId ? prev.items : [],
            items,
          ),
        }));
      });
    }, 1500);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [matchId, summaryRefreshKey, socketState, isOffline]);

  const recentBalls = useMemo(() => {
    const visibleBall = getDisplayBall(
      loadState.status === "ready" ? loadState.match : null,
      latestBall,
    );
    const roundNo = visibleBall?.roundNo ?? currentRoundNo;
    return balls
      .filter((ball) => ball.roundNo === roundNo)
      .slice(-12)
      .reverse();
  }, [balls, loadState, latestBall, currentRoundNo]);

  const overGroups = useMemo(() => groupBallsByOver(balls), [balls]);

  const inningsSummaries = useMemo(
    () => (summariesState.matchId === matchId ? summariesState.items : []),
    [summariesState, matchId],
  );

  const commentaryBySeq = useMemo(
    () =>
      commentaryState.matchId === matchId
        ? Object.fromEntries(
            Object.values(commentaryState.entries).map((entry) => [
              entry.seq,
              entry.text,
            ]),
          )
        : {},
    [commentaryState, matchId],
  );

  const handleReconnect = useCallback(() => {
    wsClientRef.current?.reconnect();
  }, []);

  const handleSimulate = useCallback(async () => {
    if (!isDemoAdmin || !token || isOffline || adminActionRef.current) {
      return;
    }

    adminActionRef.current = true;
    playCricketSound("shot");
    setSimulating(true);
    setSimulateError(null);
    setRestartError(null);
    setRestartSuccess(null);
    try {
      const simulatedBall = await simulateNextBall(matchId, token);
      ingestBall(simulatedBall);
    } catch (error: unknown) {
      setSimulateError(
        error instanceof MatchesApiError
          ? error.message
          : "Unable to simulate delivery. Please try again.",
      );
    } finally {
      adminActionRef.current = false;
      setSimulating(false);
    }
  }, [isDemoAdmin, token, isOffline, matchId, ingestBall]);

  const handleRestart = useCallback(async () => {
    if (
      !isDemoAdmin ||
      !token ||
      isOffline ||
      adminActionRef.current ||
      loadState.status !== "ready" ||
      loadState.fromCache ||
      loadState.match.roundStatus !== "active" ||
      loadState.match.roundNo === null ||
      (latestBall?.roundNo ?? 0) > loadState.match.roundNo
    ) {
      return;
    }

    const roundNo = loadState.match.roundNo;
    if (
      !window.confirm(
        `Restart round ${roundNo}? A fresh match will begin at 0/0. Existing match history and results will be preserved. Unfinished-over predictions will not be scored.`,
      )
    ) {
      return;
    }

    adminActionRef.current = true;
    setRestarting(true);
    setRestartError(null);
    setRestartSuccess(null);
    setSimulateError(null);

    try {
      const result = await restartDemoMatch(roundNo, token);
      setRestartSuccess(
        `Round ${result.roundNo} created. The match will resume automatically.`,
      );
    } catch (error: unknown) {
      setRestartError(
        error instanceof MatchesApiError
          ? error.message
          : "Unable to confirm the restart. Check the current round before retrying.",
      );
    } finally {
      // Read the authoritative active round after success, conflict, or an
      // uncertain network failure; the next live delivery uses the same cursor.
      try {
        const matches = await fetchMatches(requestTimeoutSignal(8000));
        const found = matches.find((item) => item.id === matchId);
        if (found) applyMatchMetadata(found);
        if (found && found.lastSeq > highestSeqRef.current) {
          wsClientRef.current?.reconnect();
        }
      } catch {
        // The normal socket/REST recovery path will reconcile on the next ball.
      } finally {
        adminActionRef.current = false;
        setRestarting(false);
      }
    }
  }, [
    isDemoAdmin,
    token,
    isOffline,
    loadState,
    latestBall,
    matchId,
    applyMatchMetadata,
  ]);

  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % MATCH_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + MATCH_TABS.length) % MATCH_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = MATCH_TABS.length - 1;
    }

    if (nextIndex === null) return;
    const nextTab = MATCH_TABS[nextIndex];
    if (!nextTab) return;

    event.preventDefault();
    playCricketSound("click");
    selectTab(nextTab.id);
    tabRefs.current[nextTab.id]?.focus();
  };

  if (loadState.status === "loading") {
    return <MatchCentreSkeleton />;
  }

  if (loadState.status === "not_found") {
    return (
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
          404 · Not found
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">
          Match not found
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-secondary)]">
          We couldn&apos;t find a match with ID{" "}
          <span className="font-mono text-[var(--text-primary)]">
            {matchId}
          </span>
          .
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:bg-emerald-400 dark:text-slate-950 dark:hover:bg-emerald-300"
        >
          Back to matches
        </Link>
      </section>
    );
  }

  if (loadState.status === "error") {
    return (
      <section
        className="rounded-xl border border-rose-200 bg-[var(--bg-surface)] p-6 dark:border-rose-500/40 sm:p-8"
        role="alert"
      >
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">
          Unable to load match
        </h1>
        <p className="mt-2 text-sm text-rose-700 dark:text-rose-200">
          {loadState.message}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setLoadAttempt((value) => value + 1)}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:bg-emerald-400 dark:text-slate-950 dark:hover:bg-emerald-300"
          >
            Retry
          </button>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-slate-50 px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-slate-400 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:bg-slate-950 dark:hover:border-slate-500 dark:hover:bg-slate-800"
          >
            Back to matches
          </Link>
        </div>
      </section>
    );
  }

  const leaderboardStale =
    leaderboard !== null &&
    (leaderboard.roundNo ?? 0) < (loadState.match.roundNo ?? 0);

  return (
    <div className="min-w-0 space-y-3">
      {(isOffline || loadState.fromCache) && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-900 dark:border-amber-400/40 dark:bg-amber-500/10 dark:text-amber-200"
        >
          Offline mode — showing cached scorecard.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[var(--text-secondary)] hover:underline"
        >
          <span aria-hidden="true">←</span>All matches
        </Link>
        {matchId === "demo" && <WicketAlerts />}
      </div>
      <ScoreboardHeader
        firstInnings={
          balls
            .slice()
            .reverse()
            .find(
              (ball) =>
                ball.roundNo ===
                  (latestBall?.roundNo ?? loadState.match.roundNo) &&
                ball.innings === 1,
            )?.score
        }
        match={loadState.match}
        latestBall={latestBall}
        recentBalls={recentBalls}
        socketState={
          isOffline
            ? "closed"
            : loadState.fromCache
              ? "reconnecting"
              : socketState === "connected" &&
                  (latestBall?.seq ?? 0) < loadState.match.lastSeq
                ? "catching_up"
                : socketState
        }
        isAdmin={isDemoAdmin}
        adminControlsDisabled={
          !token ||
          isOffline ||
          Boolean(loadState.fromCache) ||
          loadState.match.roundStatus !== "active" ||
          loadState.match.roundNo === null ||
          (latestBall?.roundNo ?? 0) > loadState.match.roundNo
        }
        simulating={simulating}
        simulateError={simulateError}
        restarting={restarting}
        restartError={restartError}
        restartSuccess={restartSuccess}
        onSimulate={() => {
          void handleSimulate();
        }}
        onRestart={() => {
          void handleRestart();
        }}
        onReconnect={handleReconnect}
      />

      <div className="scrollbar-hide overflow-x-auto border-b border-[var(--border-strong)]">
        <div
          role="tablist"
          aria-label="Match centre sections"
          className="flex min-w-max gap-2 px-1 sm:gap-7 sm:px-0"
        >
          {MATCH_TABS.map((tab, index) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => {
                  if (tab.id !== activeTab) {
                    playCricketSound("click");
                  }
                  selectTab(tab.id);
                }}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className="min-h-12 min-w-[4.5rem] whitespace-nowrap border-b-[3px] border-transparent px-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:-outline-offset-2 aria-selected:border-[var(--brand)] aria-selected:text-[var(--brand)] sm:min-w-11 sm:px-1 sm:text-sm"
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div
        id="panel-live"
        role="tabpanel"
        aria-labelledby="tab-live"
        hidden={activeTab !== "live"}
        tabIndex={activeTab === "live" ? 0 : undefined}
        className="panel-enter focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400"
      >
        <BallFeed groups={overGroups} commentaryBySeq={commentaryBySeq} />
      </div>
      <div
        id="panel-scorecard"
        role="tabpanel"
        aria-labelledby="tab-scorecard"
        hidden={activeTab !== "scorecard"}
        tabIndex={activeTab === "scorecard" ? 0 : undefined}
        className="panel-enter focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400"
      >
        <ScorecardTable
          overGroups={overGroups}
          summaries={inningsSummaries}
          scorecard={scorecard}
          scorecardLoading={scorecardLoading}
        />
      </div>
      <div
        id="panel-teams"
        role="tabpanel"
        aria-labelledby="tab-teams"
        hidden={activeTab !== "teams"}
        tabIndex={activeTab === "teams" ? 0 : undefined}
        className="panel-enter focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400"
      >
        <TeamsPanel
          match={loadState.match}
          squads={scorecard?.squads ?? null}
          loading={scorecardLoading}
        />
      </div>
      <div
        id="panel-predictions"
        role="tabpanel"
        aria-labelledby="tab-predictions"
        hidden={activeTab !== "predictions"}
        tabIndex={activeTab === "predictions" ? 0 : undefined}
        className="panel-enter focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400"
      >
        <PredictionsPanel
          matchId={matchId}
          match={loadState.match}
          latestBall={latestBall}
          available={
            !isOffline &&
            !loadState.fromCache &&
            socketState === "connected" &&
            (latestBall?.seq ?? 0) >= loadState.match.lastSeq
          }
        />
      </div>
      <div
        id="panel-leaderboard"
        role="tabpanel"
        aria-labelledby="tab-leaderboard"
        hidden={activeTab !== "leaderboard"}
        tabIndex={activeTab === "leaderboard" ? 0 : undefined}
        className="panel-enter focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400"
      >
        <LeaderboardPanel
          leaderboard={leaderboardStale ? null : leaderboard}
          loading={
            leaderboardLoading || (leaderboardStale && !leaderboardError)
          }
          error={leaderboardError}
          currentUserId={user?.id ?? null}
          onRetry={() => {
            setLeaderboardLoading(true);
            setLeaderboardError(null);
            setLeaderboardAttempt((value) => value + 1);
          }}
        />
      </div>
      <div
        id="panel-chat"
        role="tabpanel"
        aria-labelledby="tab-chat"
        hidden={activeTab !== "chat"}
        tabIndex={activeTab === "chat" ? 0 : undefined}
        className="panel-enter focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400"
      >
        <ChatPanel
          matchId={matchId}
          messages={chatMessages}
          loading={chatLoading}
          error={chatError}
          currentUserId={user?.id ?? null}
          onRetry={() => {
            setChatLoading(true);
            setChatError(null);
            setChatAttempt((value) => value + 1);
          }}
          onMessageSent={ingestChatMessage}
        />
      </div>
      <div
        id="panel-ask"
        role="tabpanel"
        aria-labelledby="tab-ask"
        hidden={activeTab !== "ask"}
        tabIndex={activeTab === "ask" ? 0 : undefined}
        className="panel-enter focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400"
      >
        <AskPanel matchId={matchId} active={activeTab === "ask"} />
      </div>

      <p
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {liveAnnouncement}
      </p>
    </div>
  );
}
