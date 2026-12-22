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

const FEED_TABS: readonly { id: FeedMatchStatus; label: string }[] = [
  { id: "live", label: "Live" },
  { id: "upcoming", label: "Upcoming" },
  { id: "recent", label: "Recent" },
] as const;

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
      className="group relative block min-h-[44px] overflow-hidden rounded-2xl border border-emerald-200/80 bg-[var(--bg-surface)] p-5 shadow-sm transition-all hover:border-emerald-400 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:border-emerald-500/30 dark:bg-gradient-to-br dark:from-slate-900 dark:to-emerald-950/25 sm:p-6"
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 via-teal-400 to-sky-500"
        aria-hidden="true"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30">
            Featured Match
          </span>
          {match.roundNo !== null && (
            <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
              Round {match.roundNo}
              {innings !== null ? ` · Inn ${innings.inningsNo}` : ""}
            </span>
          )}
        </div>

        <StatusPill
          state={isLive ? "LIVE" : "RECENT"}
          label={isLive ? "LIVE" : (match.roundStatus ?? "Scheduled")}
        />
      </div>

      <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-2.5">
          <div className="flex items-center gap-3">
            <TeamCrest shortName={match.homeTeam.shortName} size="md" />
            <div className="min-w-0">
              <p className="truncate text-base font-semibold text-[var(--text-primary)] sm:text-lg">
                {match.homeTeam.name}
              </p>
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
                {match.homeTeam.shortName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <TeamCrest shortName={match.awayTeam.shortName} size="md" />
            <div className="min-w-0">
              <p className="truncate text-base font-semibold text-[var(--text-primary)] sm:text-lg">
                {match.awayTeam.name}
              </p>
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
                {match.awayTeam.shortName}
              </p>
            </div>
          </div>
        </div>

        <div className="shrink-0 sm:text-right">
          {innings !== null ? (
            <>
              <p className="text-4xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums sm:text-5xl">
                {innings.runs}/{innings.wickets}
              </p>
              <p className="mt-1 text-sm font-medium text-[var(--text-secondary)] tabular-nums">
                {innings.overs} ov · CRR {formatRunRate(innings.runRate)}
              </p>
              {innings.target !== null && (
                <p className="mt-1.5 inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200 tabular-nums dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30">
                  Target {innings.target}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              Waiting for first ball
            </p>
          )}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3.5 text-sm">
        <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
          {match.lastSeq > 0
            ? `${match.lastSeq} ball${match.lastSeq === 1 ? "" : "s"} recorded`
            : "No deliveries yet"}
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 transition-transform group-hover:translate-x-0.5 dark:text-emerald-300">
          Open match centre <span aria-hidden="true">→</span>
        </span>
      </div>
    </Link>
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
    <article className="flex h-full flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs transition-colors hover:border-[var(--border-strong)]">
      <div>
        <div className="flex items-center justify-between gap-2">
          <FormatPill format={match.matchType} />
          <StatusPill state={statusState} />
        </div>

        <h3 className="mt-2.5 line-clamp-1 text-sm font-semibold text-[var(--text-primary)]">
          {match.name}
        </h3>
        {match.venue && (
          <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-muted)]">
            {match.venue}
          </p>
        )}

        <div className="mt-3.5 space-y-2.5">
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
                    <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {team.name}
                    </span>
                  </div>

                  {score ? (
                    <span className="shrink-0 text-sm font-bold text-[var(--text-primary)] tabular-nums">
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

      <p className="mt-3.5 border-t border-[var(--border-subtle)] pt-2.5 text-xs font-medium text-[var(--text-secondary)]">
        {bottomText}
      </p>
    </article>
  );
}

export function MatchList() {
  const [featuredState, setFeaturedState] = useState<FeaturedLoadState>({
    status: "loading",
  });
  const [activeTab, setActiveTab] = useState<FeedMatchStatus>("live");
  const [selectedCountry, setSelectedCountry] = useState<string>("All");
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
    setActiveTab(tab);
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
    void loadFeed(activeTab, country, true);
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
      <section aria-label="Cricket fixtures feed" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              Around the World
            </h2>
            {feedState.status === "ready" &&
              (feedState.data.cached || feedState.data.stale) && (
                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300">
                  Cached feed
                </span>
              )}
          </div>

          <button
            type="button"
            onClick={() => {
              void loadFeatured(false);
              void loadFeed(activeTab, selectedCountry, true);
            }}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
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
                className={`min-h-[44px] rounded-lg px-3 text-sm font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ${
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
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {feedState.data.matches.map((match) => (
                <FeedFixtureCard key={match.id} match={match} />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
