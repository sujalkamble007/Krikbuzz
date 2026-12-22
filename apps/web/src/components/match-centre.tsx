"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  ChatApiError,
  fetchChatHistory,
  isChatEvent,
  type ChatMessageDto,
} from "../lib/chat-client";
import { fetchCommentary, isCommentaryEvent } from "../lib/commentary-client";
import {
  describeBall,
  fetchMatches,
  formatOverBallLabel,
  groupBallsByOver,
  isBallEventPayload,
  MatchesApiError,
  simulateNextBall,
  type BallEventPayload,
  type MatchSummaryDto,
} from "../lib/matches-client";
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
import { useAuth } from "./auth-provider";
import { BallFeed } from "./ball-feed";
import { ChatPanel } from "./chat-panel";
import { LeaderboardPanel } from "./leaderboard-panel";
import { PredictionsPanel } from "./predictions-panel";
import { ScoreboardHeader } from "./scoreboard-header";

type MatchTabId =
  "live" | "scorecard" | "predictions" | "leaderboard" | "chat" | "ask";

interface TabDefinition {
  id: MatchTabId;
  label: string;
}

const MATCH_TABS: readonly TabDefinition[] = [
  { id: "live", label: "Live Feed" },
  { id: "scorecard", label: "Scorecard" },
  { id: "predictions", label: "Predictions" },
  { id: "leaderboard", label: "Leaderboard" },
  { id: "chat", label: "Chat" },
  { id: "ask", label: "Ask" },
];

type LoadState =
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "error"; message: string }
  | { status: "ready"; match: MatchSummaryDto };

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
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
        <div className="h-4 w-32 rounded bg-slate-800" />
        <div className="mt-4 h-9 w-48 rounded bg-slate-800" />
        <div className="mt-3 h-4 w-64 max-w-full rounded bg-slate-800/80" />
        <div className="mt-5 flex gap-2">
          <div className="h-8 w-8 rounded-full bg-slate-800" />
          <div className="h-8 w-8 rounded-full bg-slate-800" />
          <div className="h-8 w-8 rounded-full bg-slate-800" />
        </div>
      </div>
      <div className="h-11 w-full rounded-xl border border-slate-800 bg-slate-900/70" />
      <div className="space-y-3">
        <div className="h-20 rounded-xl border border-slate-800 bg-slate-900/60" />
        <div className="h-20 rounded-xl border border-slate-800 bg-slate-900/60" />
        <div className="h-20 rounded-xl border border-slate-800 bg-slate-900/60" />
      </div>
    </div>
  );
}

function UpcomingFeatureCard({
  title,
  phase,
  description,
}: {
  title: string;
  phase: string;
  description: string;
}) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="text-base font-semibold text-slate-100">{title}</h2>
        <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-300">
          {phase}
        </span>
      </div>
      <p className="mt-2.5 max-w-prose text-sm leading-relaxed text-slate-300">
        {description}
      </p>
    </section>
  );
}

function ScorecardTable({
  overGroups,
}: {
  overGroups: ReturnType<typeof groupBallsByOver>;
}) {
  if (overGroups.length === 0) {
    return (
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center">
        <h2 className="text-base font-semibold text-slate-100">
          Over-by-over summary
        </h2>
        <p className="mt-2 text-sm text-slate-300">
          Scorecard populates after the first delivery is recorded.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-100">
          Over-by-over summary
        </h2>
        <p className="text-xs text-slate-400">
          Derived strictly from recorded deliveries
        </p>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[320px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-xs font-semibold uppercase tracking-wide text-slate-400">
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
          <tbody className="divide-y divide-slate-800/80 tabular-nums text-slate-200">
            {overGroups.map((group) => (
              <tr
                key={`${group.roundNo}:${group.innings}:${group.over}`}
                className="hover:bg-slate-800/40"
              >
                <td className="py-2.5 pr-3 font-medium text-slate-100">
                  {group.roundNo}
                </td>
                <td className="px-3 py-2.5">{group.innings}</td>
                <td className="px-3 py-2.5">{group.over}</td>
                <td className="px-3 py-2.5 text-right font-semibold text-emerald-300">
                  {group.totalRuns}
                </td>
                <td className="px-3 py-2.5 text-right text-rose-300">
                  {group.wickets}
                </td>
                <td className="py-2.5 pl-3 text-right text-slate-300">
                  {group.balls.length}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function MatchCentre({ matchId }: { matchId: string }) {
  const { user, token } = useAuth();
  const isAdmin = user?.role === "admin";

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
    entries: Record<number, string>;
  }>({ matchId, entries: {} });
  const [activeTab, setActiveTab] = useState<MatchTabId>("live");
  const [simulating, setSimulating] = useState(false);
  const [simulateError, setSimulateError] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const ballsMapRef = useRef<Map<number, BallEventPayload>>(new Map());
  const chatMapRef = useRef<Map<string, ChatMessageDto>>(new Map());
  const highestSeqRef = useRef(0);
  const wsClientRef = useRef<MatchSocketClient | null>(null);
  const tabRefs = useRef<Partial<Record<MatchTabId, HTMLButtonElement | null>>>(
    {},
  );

  const ingestBall = useCallback((ball: BallEventPayload) => {
    const map = ballsMapRef.current;
    if (map.has(ball.seq)) {
      return;
    }

    const previousHighestBall =
      highestSeqRef.current > 0
        ? (map.get(highestSeqRef.current) ?? null)
        : null;

    map.set(ball.seq, ball);

    if (ball.seq > highestSeqRef.current) {
      highestSeqRef.current = ball.seq;
      const announcement = buildAriaAnnouncement(ball, previousHighestBall);
      if (announcement) {
        setLiveAnnouncement(announcement);
      }
    }

    const sorted = [...map.values()].sort((a, b) => a.seq - b.seq);
    setBalls(sorted);
  }, []);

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
      setChatMessages(sorted);
    },
    [matchId],
  );

  // Fetch match metadata via REST to verify the match exists and load header info.
  useEffect(() => {
    const controller = new AbortController();
    ballsMapRef.current = new Map();
    chatMapRef.current = new Map();
    highestSeqRef.current = 0;

    void fetchMatches(controller.signal)
      .then((matches) => {
        if (controller.signal.aborted) return;
        const found = matches.find((item) => item.id === matchId);
        if (!found) {
          setLoadState({ status: "not_found" });
          return;
        }
        setLoadState({ status: "ready", match: found });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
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
  const matchReady = loadState.status === "ready";
  useEffect(() => {
    if (!matchReady) {
      return;
    }

    const controller = new AbortController();

    void fetchLeaderboard(matchId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setLeaderboard(data);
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
  }, [matchId, matchReady, leaderboardAttempt]);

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

  // Hydrate persisted AI commentary map once match metadata is ready.
  useEffect(() => {
    if (!matchReady) {
      return;
    }

    const controller = new AbortController();

    void fetchCommentary(matchId, controller.signal).then((entries) => {
      if (controller.signal.aborted) return;
      setCommentaryState((prev) => {
        const base = prev.matchId === matchId ? prev.entries : {};
        return { matchId, entries: { ...entries, ...base } };
      });
    });

    return () => {
      controller.abort();
    };
  }, [matchId, matchReady]);

  useEffect(() => {
    if (!matchReady) {
      return;
    }

    const client = createMatchSocketClient({
      matchId,
      initialSeq: 0,
      onBall: (message) => {
        if (!isBallEventPayload(message)) {
          return;
        }
        ingestBall(message);
      },
      onMessage: (message) => {
        if (isCommentaryEvent(message) && message.matchId === matchId) {
          setCommentaryState((prev) => {
            const base = prev.matchId === matchId ? prev.entries : {};
            if (base[message.seq] === message.text) {
              return prev;
            }
            return {
              matchId,
              entries: {
                ...base,
                [message.seq]: message.text,
              },
            };
          });
          return;
        }
        if (isChatEvent(message) && message.matchId === matchId) {
          ingestChatMessage(message.message);
          return;
        }
        if (!isLeaderboardEvent(message) || message.matchId !== matchId) {
          return;
        }
        setLeaderboard({
          matchId: message.matchId,
          roundNo: message.roundNo,
          entries: message.entries,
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
  }, [matchId, matchReady, ingestBall, ingestChatMessage]);

  const latestBall =
    balls.length > 0 ? (balls[balls.length - 1] ?? null) : null;

  const recentBalls = useMemo(() => {
    if (balls.length <= 12) return [...balls].reverse();
    return balls.slice(-12).reverse();
  }, [balls]);

  const overGroups = useMemo(() => groupBallsByOver(balls), [balls]);

  const commentaryBySeq = useMemo(
    () => (commentaryState.matchId === matchId ? commentaryState.entries : {}),
    [commentaryState, matchId],
  );

  const handleReconnect = useCallback(() => {
    wsClientRef.current?.reconnect();
  }, []);

  const handleSimulate = useCallback(async () => {
    if (!isAdmin || !token || simulating) {
      return;
    }

    setSimulating(true);
    setSimulateError(null);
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
      setSimulating(false);
    }
  }, [isAdmin, token, simulating, matchId, ingestBall]);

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
    setActiveTab(nextTab.id);
    tabRefs.current[nextTab.id]?.focus();
  };

  if (loadState.status === "loading") {
    return <MatchCentreSkeleton />;
  }

  if (loadState.status === "not_found") {
    return (
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-400">
          404 · Not found
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-100">
          Match not found
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-300">
          We couldn&apos;t find a match with ID{" "}
          <span className="font-mono text-slate-100">{matchId}</span>.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-400 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
        >
          Back to matches
        </Link>
      </section>
    );
  }

  if (loadState.status === "error") {
    return (
      <section
        className="rounded-2xl border border-rose-500/40 bg-slate-900/90 p-6 sm:p-8"
        role="alert"
      >
        <h1 className="text-xl font-semibold text-slate-100">
          Unable to load match
        </h1>
        <p className="mt-2 text-sm text-rose-200">{loadState.message}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setLoadAttempt((value) => value + 1)}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-400 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            Retry
          </button>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-700 bg-slate-950 px-4 text-sm font-medium text-slate-100 transition-colors hover:border-slate-500 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            Back to matches
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      <ScoreboardHeader
        match={loadState.match}
        latestBall={latestBall}
        recentBalls={recentBalls}
        socketState={socketState}
        isAdmin={isAdmin}
        simulating={simulating}
        simulateError={simulateError}
        onSimulate={() => {
          void handleSimulate();
        }}
        onReconnect={handleReconnect}
      />

      <div
        className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/80 p-1"
        role="tablist"
        aria-label="Match centre sections"
      >
        <div className="flex min-w-max gap-1">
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
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={
                  selected
                    ? "inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-lg bg-emerald-400/15 px-3.5 text-sm font-semibold text-emerald-300 ring-1 ring-emerald-400/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
                    : "inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-lg px-3.5 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
                }
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div
        id={`panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`tab-${activeTab}`}
        tabIndex={0}
        className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400"
      >
        {activeTab === "live" && (
          <BallFeed groups={overGroups} commentaryBySeq={commentaryBySeq} />
        )}
        {activeTab === "scorecard" && (
          <ScorecardTable overGroups={overGroups} />
        )}
        {activeTab === "predictions" && (
          <PredictionsPanel
            matchId={matchId}
            match={loadState.match}
            latestBall={latestBall}
          />
        )}
        {activeTab === "leaderboard" && (
          <LeaderboardPanel
            leaderboard={leaderboard}
            loading={leaderboardLoading}
            error={leaderboardError}
            currentUserId={user?.id ?? null}
            onRetry={() => {
              setLeaderboardLoading(true);
              setLeaderboardError(null);
              setLeaderboardAttempt((value) => value + 1);
            }}
          />
        )}
        {activeTab === "chat" && (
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
        )}
        {activeTab === "ask" && (
          <UpcomingFeatureCard
            title="Ask the Match"
            phase="Phase 11"
            description="Grounded Ask the Match Q&A backed by verified match records arrives in Phase 11."
          />
        )}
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
