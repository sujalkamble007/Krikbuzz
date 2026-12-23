"use client";

import Link from "next/link";
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { playCricketSound } from "../lib/cricket-fx";
import { emitCommentaryTagline } from "./commentary-toast";
import {
  type FeedMatchDto,
  type FeedMatchStatus,
  type FeedResponseDto,
  fetchFeedMatches,
  findTeamScore,
  formatFeedOvers,
  formatKickoffLocal,
  orderCountryChips,
} from "../lib/feed-client";
import {
  type MatchSummaryDto,
  fetchMatches,
  formatRunRate,
} from "../lib/matches-client";
import { FormatPill, StatusPill, TeamCrest } from "./match-ui";

type FeaturedLoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; matches: MatchSummaryDto[] };

type FeedLoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: FeedResponseDto };

const PAGE_SIZE = 6;

const FEED_TABS: readonly { id: FeedMatchStatus; label: string }[] = [
  { id: "live", label: "Live" },
  { id: "upcoming", label: "Upcoming" },
  { id: "recent", label: "Recent" },
] as const;

function buildPageNumbers(current: number, total: number): (number | "...")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: (number | "...")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("...");
  for (let p = start; p <= end; p++) {
    pages.push(p);
  }
  if (end < total - 1) pages.push("...");
  pages.push(total);
  return pages;
}

function FeedPaginationBar({
  currentPage,
  totalPages,
  startIdx,
  endIdx,
  totalMatches,
  onPageChange,
}: {
  currentPage: number;
  totalPages: number;
  startIdx: number;
  endIdx: number;
  totalMatches: number;
  onPageChange: (page: number) => void;
}) {
  const pages = buildPageNumbers(currentPage, totalPages);

  return (
    <nav
      aria-label="Fixtures pagination"
      className="mt-5 flex flex-col items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 sm:flex-row"
    >
      <p className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
        Showing{" "}
        <span className="font-semibold text-[var(--text-primary)]">
          {startIdx + 1}–{endIdx}
        </span>{" "}
        of{" "}
        <span className="font-semibold text-[var(--text-primary)]">
          {totalMatches}
        </span>{" "}
        matches
      </p>

      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          aria-label="Previous page"
          className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-emerald-400 hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-[var(--border-subtle)] disabled:hover:bg-[var(--bg-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
        >
          <span aria-hidden="true">‹</span>
          <span>Prev</span>
        </button>

        {pages.map((entry, idx) =>
          entry === "..." ? (
            <span
              key={`ellipsis-${idx}`}
              aria-hidden="true"
              className="inline-flex min-h-[44px] min-w-[28px] items-center justify-center text-xs font-semibold text-[var(--text-muted)]"
            >
              …
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              onClick={() => onPageChange(entry)}
              aria-label={`Page ${entry}`}
              aria-current={entry === currentPage ? "page" : undefined}
              className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border px-3 text-xs font-bold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ${
                entry === currentPage
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-xs dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-emerald-400 hover:text-[var(--text-primary)]"
              }`}
            >
              {entry}
            </button>
          ),
        )}

        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          aria-label="Next page"
          className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-emerald-400 hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:border-[var(--border-subtle)] disabled:hover:bg-[var(--bg-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
        >
          <span>Next</span>
          <span aria-hidden="true">›</span>
        </button>
      </div>
    </nav>
  );
}

function FeaturedHeroSkeleton() {
  return (
    <div
      className="animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs sm:p-6"
      aria-hidden="true"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="h-5 w-28 rounded-full bg-[var(--bg-subtle)]" />
        <div className="h-5 w-16 rounded-full bg-[var(--bg-subtle)]" />
      </div>
      <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-3">
          <div className="h-8 w-44 rounded bg-[var(--bg-subtle)]" />
          <div className="h-8 w-40 rounded bg-[var(--bg-subtle)]" />
        </div>
        <div className="space-y-2 sm:text-right">
          <div className="h-10 w-32 rounded bg-[var(--bg-subtle)] sm:ml-auto" />
          <div className="h-4 w-28 rounded bg-[var(--bg-subtle)] sm:ml-auto" />
        </div>
      </div>
      <div className="mt-5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3.5">
        <div className="h-4 w-24 rounded bg-[var(--bg-subtle)]" />
        <div className="h-4 w-36 rounded bg-[var(--bg-subtle)]" />
      </div>
    </div>
  );
}

function FeedCardSkeleton() {
  return (
    <div
      className="animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs"
      aria-hidden="true"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="h-5 w-14 rounded-md bg-[var(--bg-subtle)]" />
        <div className="h-5 w-16 rounded-full bg-[var(--bg-subtle)]" />
      </div>
      <div className="mt-3 h-4 w-3/4 rounded bg-[var(--bg-subtle)]" />
      <div className="mt-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="h-7 w-32 rounded-full bg-[var(--bg-subtle)]" />
          <div className="h-5 w-16 rounded bg-[var(--bg-subtle)]" />
        </div>
        <div className="flex items-center justify-between">
          <div className="h-7 w-36 rounded-full bg-[var(--bg-subtle)]" />
          <div className="h-5 w-16 rounded bg-[var(--bg-subtle)]" />
        </div>
      </div>
      <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
        <div className="h-4 w-44 rounded bg-[var(--bg-subtle)]" />
      </div>
    </div>
  );
}

function FeaturedDemoHero({ match }: { match: MatchSummaryDto }) {
  const innings = match.innings;
  const isLive = match.roundStatus === "active";

  return (
    <Link
      href={`/matches/${encodeURIComponent(match.id)}`}
      onClick={() => {
        playCricketSound("shot");
        emitCommentaryTagline("enter");
      }}
      className="stadium-hero btn-cricket group relative block min-h-[44px] overflow-hidden rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-emerald-950 via-slate-950 to-slate-900 p-5 text-white shadow-xl transition-all hover:border-emerald-300/60 hover:shadow-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 sm:p-7"
    >
      {/* Subtle decorative floodlight & cricket pitch/seam arcs */}
      <svg
        aria-hidden="true"
        viewBox="0 0 800 320"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
      >
        <ellipse
          cx="400"
          cy="160"
          rx="360"
          ry="135"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="6 6"
          className="text-emerald-300"
        />
        <ellipse
          cx="400"
          cy="160"
          rx="200"
          ry="82"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          className="text-emerald-200"
        />
        <rect
          x="332"
          y="142"
          width="136"
          height="36"
          rx="3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          className="text-emerald-100"
        />
        <line
          x1="346"
          y1="142"
          x2="346"
          y2="178"
          stroke="currentColor"
          strokeWidth="1.2"
          className="text-emerald-100"
        />
        <line
          x1="454"
          y1="142"
          x2="454"
          y2="178"
          stroke="currentColor"
          strokeWidth="1.2"
          className="text-emerald-100"
        />
        <circle
          cx="730"
          cy="45"
          r="140"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          className="text-teal-300"
        />
      </svg>

      {/* Top accent broadcast strip */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-400 via-teal-300 to-sky-400"
        aria-hidden="true"
      />

      {/* Top row: metadata + LIVE NOW pill */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-md bg-white/12 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-200 ring-1 ring-white/20 backdrop-blur-xs">
            Featured Match
          </span>
          {match.roundNo !== null && (
            <span className="text-xs font-medium text-emerald-100/80 tabular-nums">
              Round {match.roundNo}
              {innings !== null ? ` · Inn ${innings.inningsNo}` : ""}
            </span>
          )}
        </div>

        {isLive ? (
          <span className="live-ring inline-flex shrink-0 items-center gap-1.5 rounded-full bg-red-600/95 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-sm ring-1 ring-red-400/60">
            <span
              className="h-1.5 w-1.5 rounded-full bg-white animate-pulse motion-reduce:animate-none"
              aria-hidden="true"
            />
            LIVE NOW
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center rounded-full bg-white/12 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/90 ring-1 ring-white/20">
            {match.roundStatus ?? "Scheduled"}
          </span>
        )}
      </div>

      {/* Main scoreboard row: Team crests flanking bold tabular score */}
      <div className="relative z-10 mt-6 grid grid-cols-1 items-center gap-5 sm:grid-cols-[1fr_auto_1fr]">
        <div className="flex items-center gap-3.5 sm:justify-start">
          <TeamCrest
            shortName={match.homeTeam.shortName}
            size="lg"
            className="ring-2 ring-white/25 shadow-md"
          />
          <div className="min-w-0">
            <p className="truncate text-lg font-bold leading-tight text-white sm:text-xl">
              {match.homeTeam.name}
            </p>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-200/80">
              {match.homeTeam.shortName}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-start rounded-2xl border border-white/15 bg-black/30 px-5 py-3 text-left backdrop-blur-xs sm:items-center sm:text-center">
          {innings !== null ? (
            <>
              <p className="text-4xl font-extrabold leading-none tracking-tight text-white tabular-nums sm:text-5xl">
                {innings.runs}/{innings.wickets}
              </p>
              <p className="mt-1.5 text-xs font-semibold tracking-wide text-emerald-200 tabular-nums sm:text-sm">
                {innings.overs} ov · CRR {formatRunRate(innings.runRate)}
              </p>
              {innings.target !== null && (
                <p className="mt-1.5 inline-flex items-center rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200 ring-1 ring-amber-300/40 tabular-nums">
                  Target {innings.target}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm font-semibold text-emerald-100">
              Waiting for first ball
            </p>
          )}
        </div>

        <div className="flex items-center gap-3.5 sm:flex-row-reverse sm:justify-start sm:text-right">
          <TeamCrest
            shortName={match.awayTeam.shortName}
            size="lg"
            className="ring-2 ring-white/25 shadow-md"
          />
          <div className="min-w-0">
            <p className="truncate text-lg font-bold leading-tight text-white sm:text-xl">
              {match.awayTeam.name}
            </p>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-200/80">
              {match.awayTeam.shortName}
            </p>
          </div>
        </div>
      </div>

      {/* Bottom CTA row */}
      <div className="relative z-10 mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4">
        <span className="text-xs font-medium text-emerald-100/80 tabular-nums">
          {match.lastSeq > 0
            ? `${match.lastSeq} ball${match.lastSeq === 1 ? "" : "s"} recorded`
            : "No deliveries yet"}
        </span>

        <span className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-400 px-5 text-sm font-bold text-slate-950 shadow-md transition-all group-hover:bg-emerald-300 group-hover:shadow-lg">
          <span>Enter Match Centre</span>
          <span
            aria-hidden="true"
            className="transition-transform group-hover:translate-x-0.5"
          >
            →
          </span>
        </span>
      </div>
    </Link>
  );
}

function VenuePinIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
    >
      <path
        d="M8 14.5s4.75-4.12 4.75-7.75a4.75 4.75 0 1 0-9.5 0C3.25 10.38 8 14.5 8 14.5Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle
        cx="8"
        cy="6.75"
        r="1.5"
        stroke="currentColor"
        strokeWidth="1.4"
      />
    </svg>
  );
}

function FeedFixtureCard({ match }: { match: FeedMatchDto }) {
  const statusState =
    match.state === "live"
      ? "LIVE"
      : match.state === "upcoming"
        ? "UPCOMING"
        : "RECENT";

  const localKickoff =
    match.state === "upcoming" ? formatKickoffLocal(match.dateTimeGmt) : null;

  const bottomText =
    match.state === "upcoming"
      ? (localKickoff ?? (match.status || "Start time TBA"))
      : match.status ||
        (match.state === "live" ? "Match in progress" : "Completed");

  const teamsToShow = match.teams.slice(0, 2);

  const ribbonColor =
    match.state === "live"
      ? "from-red-500/85 via-emerald-500/75 to-teal-400/70"
      : match.state === "upcoming"
        ? "from-sky-500/80 to-indigo-400/70"
        : "from-slate-300 to-slate-200 dark:from-slate-700 dark:to-slate-600";

  const bottomPillClass =
    match.state === "live"
      ? "bg-red-50 text-red-700 ring-red-200/80 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/25"
      : match.state === "upcoming"
        ? "bg-sky-50 text-sky-700 ring-sky-200/80 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-500/25"
        : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] ring-[var(--border-subtle)]";

  return (
    <article className="card-hover relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs transition-all hover:border-[var(--border-strong)] hover:shadow-md">
      {/* Subtle top format ribbon */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${ribbonColor}`}
        aria-hidden="true"
      />

      <div>
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <FormatPill format={match.matchType} />
          <StatusPill state={statusState} />
        </div>

        <h3 className="mt-2.5 line-clamp-1 text-sm font-bold text-[var(--text-primary)]">
          {match.name}
        </h3>
        {match.venue && (
          <p className="mt-1 flex items-center gap-1 text-xs text-[var(--text-muted)]">
            <VenuePinIcon />
            <span className="line-clamp-1">{match.venue}</span>
          </p>
        )}

        <div className="mt-4 space-y-2.5">
          {teamsToShow.length > 0 ? (
            teamsToShow.map((team, idx) => {
              const score =
                findTeamScore(team, match.scores) ??
                (match.scores.length === 1 && idx === 0
                  ? match.scores[0]
                  : null);
              return (
                <div
                  key={`${match.id}-${team.name}-${idx}`}
                  className="flex items-center justify-between gap-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <TeamCrest
                      shortName={team.shortName}
                      img={team.img}
                      size="sm"
                    />
                    <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {team.name}
                    </span>
                  </div>

                  {score ? (
                    <span className="shrink-0 text-sm font-extrabold text-[var(--text-primary)] tabular-nums">
                      {score.runs}/{score.wickets}
                      <span className="ml-1 text-xs font-medium text-[var(--text-muted)]">
                        ({formatFeedOvers(score.overs)})
                      </span>
                    </span>
                  ) : (
                    <span className="shrink-0 text-xs font-medium text-[var(--text-muted)]">
                      —
                    </span>
                  )}
                </div>
              );
            })
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              Teams to be announced
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
        <span
          className={`inline-flex max-w-full items-center rounded-lg px-2.5 py-1 text-[11px] font-semibold leading-snug ring-1 ${bottomPillClass}`}
        >
          <span className="line-clamp-1">{bottomText}</span>
        </span>
      </div>
    </article>
  );
}

export function MatchList() {
  const [featuredState, setFeaturedState] = useState<FeaturedLoadState>({
    status: "loading",
  });
  const [activeTab, setActiveTab] = useState<FeedMatchStatus>("live");
  const [selectedCountry, setSelectedCountry] = useState<string>("All");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [feedState, setFeedState] = useState<FeedLoadState>({
    status: "loading",
  });
  const [knownCountries, setKnownCountries] = useState<string[]>([]);

  const featuredAbortRef = useRef<AbortController | null>(null);
  const feedAbortRef = useRef<AbortController | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const loadFeatured = useCallback(async (showLoading: boolean) => {
    featuredAbortRef.current?.abort();
    const controller = new AbortController();
    featuredAbortRef.current = controller;
    if (showLoading) {
      setFeaturedState({ status: "loading" });
    }
    try {
      const matches = await fetchMatches(controller.signal);
      if (controller.signal.aborted) return;
      setFeaturedState({ status: "ready", matches });
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof DOMException && error.name === "AbortError") return;
      const message =
        error instanceof Error
          ? error.message
          : "Unable to load matches right now.";
      setFeaturedState({ status: "error", message });
    }
  }, []);

  const loadFeed = useCallback(
    async (status: FeedMatchStatus, country: string, showLoading: boolean) => {
      feedAbortRef.current?.abort();
      const controller = new AbortController();
      feedAbortRef.current = controller;
      if (showLoading) {
        setFeedState({ status: "loading" });
      }
      try {
        const data = await fetchFeedMatches(
          status,
          country === "All" ? undefined : country,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setFeedState({ status: "ready", data });
        if (data.countries.length > 0) {
          setKnownCountries((prev) =>
            orderCountryChips([...prev, ...data.countries]),
          );
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        const message =
          error instanceof Error
            ? error.message
            : "Unable to load fixtures right now.";
        setFeedState({ status: "error", message });
      }
    },
    [],
  );

  // Initial load for always-live demo match (no sync setState in effect)
  useEffect(() => {
    const controller = new AbortController();
    featuredAbortRef.current = controller;
    void fetchMatches(controller.signal)
      .then((matches) => {
        if (controller.signal.aborted) return;
        setFeaturedState({ status: "ready", matches });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        const message =
          error instanceof Error
            ? error.message
            : "Unable to load matches right now.";
        setFeaturedState({ status: "error", message });
      });
    return () => {
      controller.abort();
    };
  }, []);

  // Load feed when tab/country mounts (event handlers handle updates with loading state)
  useEffect(() => {
    const controller = new AbortController();
    feedAbortRef.current = controller;
    void fetchFeedMatches("live", undefined, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setFeedState({ status: "ready", data });
        if (data.countries.length > 0) {
          setKnownCountries(orderCountryChips(data.countries));
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        const message =
          error instanceof Error
            ? error.message
            : "Unable to load fixtures right now.";
        setFeedState({ status: "error", message });
      });
    return () => {
      controller.abort();
    };
  }, []);

  const handleSelectTab = (tab: FeedMatchStatus) => {
    if (tab === activeTab) return;
    playCricketSound("click");
    setActiveTab(tab);
    setCurrentPage(1);
    void loadFeed(tab, selectedCountry, true);
  };

  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const nextIndex = (index + delta + FEED_TABS.length) % FEED_TABS.length;
    const nextTab = FEED_TABS[nextIndex];
    if (!nextTab) return;
    tabRefs.current[nextIndex]?.focus();
    handleSelectTab(nextTab.id);
  };

  const handleSelectCountry = (country: string) => {
    if (country === selectedCountry) return;
    setSelectedCountry(country);
    setCurrentPage(1);
    void loadFeed(activeTab, country, true);
  };

  const handleRefresh = () => {
    playCricketSound("click");
    setCurrentPage(1);
    void loadFeatured(false);
    void loadFeed(activeTab, selectedCountry, true);
  };

  const totalMatches =
    feedState.status === "ready" ? feedState.data.matches.length : 0;
  const totalPages = Math.max(1, Math.ceil(totalMatches / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const endIdx = Math.min(startIdx + PAGE_SIZE, totalMatches);
  const paginatedMatches =
    feedState.status === "ready"
      ? feedState.data.matches.slice(startIdx, endIdx)
      : [];

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    if (clamped === safePage) return;
    setCurrentPage(clamped);
    const section = document.getElementById("around-the-world");
    if (section) {
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      section.scrollIntoView({
        behavior: prefersReducedMotion ? "auto" : "smooth",
        block: "start",
      });
    }
  };

  const countryChips = useMemo(() => {
    const base = orderCountryChips(knownCountries);
    return ["All", ...base];
  }, [knownCountries]);

  const featuredDemoMatch = useMemo(() => {
    if (featuredState.status === "ready") {
      const demo = featuredState.matches.find((m) => m.id === "demo");
      if (demo) return demo;
      if (featuredState.matches.length > 0) return featuredState.matches[0];
    }
    if (feedState.status === "ready" && feedState.data.featured) {
      return feedState.data.featured;
    }
    return null;
  }, [featuredState, feedState]);

  const secondaryMatches = useMemo(() => {
    if (featuredState.status !== "ready" || !featuredDemoMatch) return [];
    return featuredState.matches.filter((m) => m.id !== featuredDemoMatch.id);
  }, [featuredState, featuredDemoMatch]);

  const emptyMessage =
    activeTab === "live"
      ? selectedCountry === "All"
        ? "No live international fixtures right now — your live demo match is running above."
        : `No live fixtures for ${selectedCountry} right now — your live demo match is running above.`
      : activeTab === "upcoming"
        ? selectedCountry === "All"
          ? "No upcoming fixtures scheduled right now."
          : `No upcoming fixtures for ${selectedCountry} right now.`
        : selectedCountry === "All"
          ? "No recent match results available right now."
          : `No recent results for ${selectedCountry} right now.`;

  return (
    <div className="space-y-7">
      {/* Pinned Always-Live Demo Hero */}
      <section aria-label="Featured live match">
        {featuredState.status === "loading" && !featuredDemoMatch ? (
          <FeaturedHeroSkeleton />
        ) : featuredState.status === "error" && !featuredDemoMatch ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-500/40 dark:bg-rose-950/30"
          >
            <h2 className="text-base font-semibold text-rose-800 dark:text-rose-200">
              Could not load live match
            </h2>
            <p className="mt-1 text-sm text-rose-700 dark:text-rose-100/90">
              {featuredState.message}
            </p>
            <button
              type="button"
              onClick={() => void loadFeatured(true)}
              className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              Try again
            </button>
          </div>
        ) : featuredDemoMatch ? (
          <FeaturedDemoHero match={featuredDemoMatch} />
        ) : (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
            <p className="text-base font-medium text-[var(--text-primary)]">
              No featured match available right now
            </p>
            <button
              type="button"
              onClick={() => void loadFeatured(true)}
              className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
            >
              Retry
            </button>
          </div>
        )}

        {secondaryMatches.length > 0 && (
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {secondaryMatches.map((match) => (
              <Link
                key={match.id}
                href={`/matches/${encodeURIComponent(match.id)}`}
                className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 transition-colors hover:border-emerald-400"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {match.homeTeam.shortName} vs {match.awayTeam.shortName}
                  </p>
                  <p className="text-xs text-[var(--text-muted)] tabular-nums">
                    {match.innings
                      ? `${match.innings.runs}/${match.innings.wickets} (${match.innings.overs} ov)`
                      : "Waiting for first ball"}
                  </p>
                </div>
                <StatusPill
                  state={match.roundStatus === "active" ? "LIVE" : "RECENT"}
                />
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* International & Global Cricket Feed */}
      <section
        id="around-the-world"
        aria-label="Cricket fixtures feed"
        className="scroll-mt-4 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
              Around the World
            </h2>
            {feedState.status === "ready" &&
              (feedState.data.cached || feedState.data.stale) && (
                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300">
                  {feedState.data.stale ? "Stale feed" : "Cached feed"}
                </span>
              )}
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            className="btn-cricket inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
          >
            Refresh
          </button>
        </div>

        {/* Segmented Control: Live | Upcoming | Recent */}
        <div
          role="tablist"
          aria-label="Fixture status"
          className="grid grid-cols-3 rounded-xl bg-[var(--bg-subtle)] p-1"
        >
          {FEED_TABS.map((tab, index) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                role="tab"
                type="button"
                id={`feed-tab-${tab.id}`}
                aria-selected={isSelected}
                aria-controls="feed-tabpanel"
                tabIndex={isSelected ? 0 : -1}
                onClick={() => handleSelectTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                className={`btn-cricket min-h-[44px] rounded-lg px-3 text-sm font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ${
                  isSelected
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Country Filter Chips */}
        {countryChips.length > 1 && (
          <div
            role="group"
            aria-label="Filter by country"
            className="scrollbar-hide -mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
          >
            {countryChips.map((country) => {
              const isActive = selectedCountry === country;
              return (
                <button
                  key={country}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => handleSelectCountry(country)}
                  className={`inline-flex min-h-[36px] shrink-0 items-center rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ${
                    isActive
                      ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {country}
                </button>
              );
            })}
          </div>
        )}

        {/* Tab Panel Content */}
        <div
          id="feed-tabpanel"
          role="tabpanel"
          aria-labelledby={`feed-tab-${activeTab}`}
        >
          {feedState.status === "loading" ? (
            <div
              aria-busy="true"
              aria-label="Loading fixtures"
              className="grid grid-cols-1 gap-3.5 md:grid-cols-2"
            >
              <FeedCardSkeleton />
              <FeedCardSkeleton />
            </div>
          ) : feedState.status === "error" ? (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-500/35 dark:bg-rose-950/25"
            >
              <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                Could not load global fixtures
              </p>
              <p className="mt-1 text-xs text-rose-700 dark:text-rose-100/85">
                {feedState.message}
              </p>
              <button
                type="button"
                onClick={() => void loadFeed(activeTab, selectedCountry, true)}
                className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
              >
                Retry
              </button>
            </div>
          ) : !feedState.data.configured &&
            feedState.data.matches.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Global fixtures feed is not connected
              </p>
              <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                Connect CricAPI / Sportmonks keys to show global fixtures.
              </p>
            </div>
          ) : feedState.data.matches.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {emptyMessage}
              </p>
              {selectedCountry !== "All" && (
                <button
                  type="button"
                  onClick={() => handleSelectCountry("All")}
                  className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                >
                  Show all countries
                </button>
              )}
            </div>
          ) : (
            <>
              <div
                key={`${activeTab}-${selectedCountry}-${safePage}`}
                className="panel-enter grid grid-cols-1 gap-3.5 md:grid-cols-2"
              >
                {paginatedMatches.map((match) => (
                  <FeedFixtureCard key={match.id} match={match} />
                ))}
              </div>
              {totalMatches > PAGE_SIZE && (
                <FeedPaginationBar
                  currentPage={safePage}
                  totalPages={totalPages}
                  startIdx={startIdx}
                  endIdx={endIdx}
                  totalMatches={totalMatches}
                  onPageChange={handlePageChange}
                />
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
