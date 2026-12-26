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
import { PaginationControls, StatusPill, TeamCrest } from "./match-ui";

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

function FeaturedHeroSkeleton() {
  return (
    <div
      role="status"
      className="flex min-h-48 animate-pulse items-center justify-around gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:min-h-32"
    >
      <span className="sr-only">Loading featured match</span>
      <div className="size-12 rounded-full bg-[var(--bg-subtle)]" />
      <div className="h-10 w-24 rounded bg-[var(--bg-subtle)]" />
      <div className="size-12 rounded-full bg-[var(--bg-subtle)]" />
    </div>
  );
}

function FeedCardSkeleton() {
  return (
    <div
      className="animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs"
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
      className="reference-card group block px-4 py-4 transition-colors hover:border-[var(--brand)] sm:px-6"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-[var(--text-secondary)]">
        {isLive ? (
          <StatusPill state="LIVE" />
        ) : (
          <span>{match.roundStatus ?? "Scheduled"}</span>
        )}
        <h2 className="text-sm font-bold text-[var(--text-primary)]">
          {match.series ??
            (match.id === "demo" ? "Twelfthman Live" : "Featured match")}
        </h2>
        {match.roundNo !== null && <span>Round {match.roundNo}</span>}
        {innings && <span>Innings {innings.inningsNo}</span>}
      </div>
      <div className="mt-4 grid items-center gap-x-4 gap-y-4 md:grid-cols-[1fr_auto] lg:gap-x-10">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-5">
          {[match.homeTeam, match.awayTeam].map((team, index) => (
            <div
              key={team.id}
              className={`row-start-1 flex min-w-0 flex-col items-center gap-2 text-center sm:gap-3 ${index === 0 ? "col-start-1 sm:flex-row sm:text-left" : "col-start-3 sm:flex-row-reverse sm:text-right"}`}
            >
              <TeamCrest shortName={team.shortName} size="lg" />
              <div className="min-w-0 max-w-full">
                <span className="hidden text-lg leading-tight font-bold text-pretty sm:block">
                  {team.name}
                </span>
                <span
                  className="block truncate text-sm font-bold sm:hidden"
                  aria-label={team.name}
                >
                  {team.shortName}
                </span>
                {innings && (
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {innings.battingTeamId === team.id ? "Batting" : "Bowling"}
                  </span>
                )}
              </div>
            </div>
          ))}
          <div className="col-start-2 row-start-1 text-center tabular-nums">
            {innings ? (
              <>
                <p className="text-3xl font-extrabold tracking-tight sm:text-4xl">
                  {innings.runs}/{innings.wickets}
                </p>
                <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
                  {innings.overs} ov{" "}
                  <span className="block sm:inline">
                    CRR {formatRunRate(innings.runRate)}
                  </span>
                </p>
                {innings.target !== null && (
                  <p className="mt-1 text-xs font-semibold">
                    Target {innings.target}
                  </p>
                )}
              </>
            ) : (
              <span className="text-sm font-medium">Yet to bat</span>
            )}
          </div>
        </div>
        <span className="inline-flex min-h-11 items-center justify-center gap-3 rounded-lg bg-[var(--action)] px-5 text-sm font-bold text-white group-hover:brightness-90">
          View match
          <svg
            aria-hidden="true"
            width="17"
            height="17"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 10h14m-6-6 6 6-6 6" />
          </svg>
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

  return (
    <article className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="truncate text-sm font-bold" title={match.name}>
            {match.name}
          </h3>
          <StatusPill state={statusState} />
        </div>
        <div className="mt-1 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <span className="shrink-0 uppercase">{match.matchType}</span>
          {match.venue && (
            <p className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
              <VenuePinIcon />
              <span className="line-clamp-1">{match.venue}</span>
            </p>
          )}
        </div>
        <div className="mt-4 space-y-2.5">
          {teamsToShow.length > 0 ? (
            teamsToShow.map((team, idx) => {
              const score = findTeamScore(team, match.scores);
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
        <p className="text-sm font-medium text-[var(--text-secondary)]">
          {bottomText}
        </p>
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
    const section = document.getElementById("fixtures");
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
    {
      live: "Abhi koi live match",
      upcoming: "Abhi koi upcoming match",
      recent: "Abhi koi recent result",
    }[activeTab] +
    (selectedCountry === "All"
      ? " nahi hai."
      : ` ${selectedCountry} ke liye nahi hai.`);

  return (
    <div className="space-y-7">
      {/* Pinned Always-Live Demo Hero */}
      <section
        id="featured"
        className="scroll-mt-28 min-[700px]:scroll-mt-36"
        aria-label="Featured live match"
      >
        {featuredState.status === "loading" && !featuredDemoMatch ? (
          <FeaturedHeroSkeleton />
        ) : featuredState.status === "error" && !featuredDemoMatch ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-500/40 dark:bg-rose-950/30"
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
              className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--action)] px-4 text-sm font-semibold text-white transition-colors hover:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
            >
              Try again
            </button>
          </div>
        ) : featuredDemoMatch ? (
          <FeaturedDemoHero match={featuredDemoMatch} />
        ) : (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
            <p className="text-base font-medium text-[var(--text-primary)]">
              Abhi koi featured match available nahi hai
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
                className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 transition-colors hover:border-[var(--brand)]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {match.series ? `${match.series} · ` : ""}
                    {match.homeTeam.shortName} vs {match.awayTeam.shortName}
                  </p>
                  <p className="text-xs text-[var(--text-muted)] tabular-nums">
                    {match.innings
                      ? `${match.innings.runs}/${match.innings.wickets} (${match.innings.overs} ov)`
                      : "Waiting for first ball"}
                  </p>
                </div>
                <StatusPill
                  state={match.roundStatus === "active" ? "LIVE" : "UPCOMING"}
                />
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* International & Global Cricket Feed */}
      <section
        id="fixtures"
        aria-label="Cricket fixtures feed"
        className="scroll-mt-28 space-y-4 min-[700px]:scroll-mt-36"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold tracking-tight">Matches</h2>
          <div className="flex min-w-0 items-center gap-2">
            {countryChips.length > 1 && (
              <select
                aria-label="Filter by country"
                value={selectedCountry}
                onChange={(event) => handleSelectCountry(event.target.value)}
                className="min-h-11 max-w-36 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-sm font-medium sm:max-w-56"
              >
                {countryChips.map((country) => (
                  <option key={country} value={country}>
                    {country === "All" ? "All countries" : country}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              aria-label="Refresh matches"
              title="Refresh matches"
              onClick={handleRefresh}
              className="grid size-11 place-items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
            >
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 4v6h-6M3 20v-6h6M20.7 10a9 9 0 0 0-16.9-2M3.3 14a9 9 0 0 0 16.9 2" />
              </svg>
            </button>
          </div>
        </div>
        {/* Segmented Control: Live | Upcoming | Recent */}
        <div
          role="tablist"
          aria-label="Fixture status"
          className="grid grid-cols-3 border-b border-[var(--border-strong)] sm:flex sm:gap-8"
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
                className={`-mb-px min-h-11 border-b-[3px] px-1 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] ${
                  isSelected
                    ? "border-[var(--brand)] text-[var(--text-primary)]"
                    : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {feedState.status === "ready" &&
          (feedState.data.cached || feedState.data.stale) && (
            <p className="text-xs text-[var(--text-secondary)]">
              {feedState.data.stale
                ? "Updates delayed. Showing the last available scores."
                : "Showing saved fixtures."}
            </p>
          )}

        {/* Tab Panel Content */}
        <div
          id="feed-tabpanel"
          role="tabpanel"
          tabIndex={0}
          aria-labelledby={`feed-tab-${activeTab}`}
        >
          {feedState.status === "loading" ? (
            <div
              aria-busy="true"
              aria-label="Loading fixtures"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
            >
              <FeedCardSkeleton />
              <FeedCardSkeleton />
              <FeedCardSkeleton />
            </div>
          ) : feedState.status === "error" ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-500/35 dark:bg-rose-950/25"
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
                className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--action)] px-4 text-sm font-semibold text-white transition-colors hover:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
              >
                Retry
              </button>
            </div>
          ) : !feedState.data.configured &&
            feedState.data.matches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Fixtures are unavailable
              </p>
              <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                Please check again later.
              </p>
            </div>
          ) : feedState.data.matches.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-8 text-center">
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
                className="panel-enter grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                {paginatedMatches.map((match) => (
                  <FeedFixtureCard key={match.id} match={match} />
                ))}
              </div>
              {totalMatches > PAGE_SIZE && (
                <PaginationControls
                  currentPage={safePage}
                  totalPages={totalPages}
                  className="mt-5"
                  pageSize={PAGE_SIZE}
                  totalItems={totalMatches}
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
