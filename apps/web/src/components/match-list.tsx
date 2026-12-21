"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type MatchSummaryDto,
  fetchMatches,
  formatRunRate,
} from "../lib/matches-client";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; matches: MatchSummaryDto[] };

function MatchCardSkeleton() {
  return (
    <div
      className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 sm:p-5"
      aria-hidden="true"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="h-5 w-28 rounded bg-slate-800" />
        <div className="h-5 w-16 rounded-full bg-slate-800" />
      </div>
      <div className="mt-4 space-y-2.5">
        <div className="h-6 w-48 max-w-full rounded bg-slate-800" />
        <div className="h-8 w-32 rounded bg-slate-800/80" />
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3">
        <div className="h-4 w-24 rounded bg-slate-800/80" />
        <div className="h-4 w-32 rounded bg-slate-800/80" />
      </div>
    </div>
  );
}

export function MatchList() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const abortRef = useRef<AbortController | null>(null);

  const loadMatches = useCallback(async (showLoading: boolean) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    if (showLoading) {
      setState({ status: "loading" });
    }

    try {
      const matches = await fetchMatches(controller.signal);
      if (controller.signal.aborted) return;
      setState({ status: "ready", matches });
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof DOMException && error.name === "AbortError") return;
      const message =
        error instanceof Error
          ? error.message
          : "Unable to load matches right now.";
      setState({ status: "error", message });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    void fetchMatches(controller.signal)
      .then((matches) => {
        if (controller.signal.aborted) return;
        setState({ status: "ready", matches });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        const message =
          error instanceof Error
            ? error.message
            : "Unable to load matches right now.";
        setState({ status: "error", message });
      });
    return () => {
      controller.abort();
    };
  }, []);

  if (state.status === "loading") {
    return (
      <section
        aria-busy="true"
        aria-label="Loading matches"
        className="space-y-4"
      >
        <MatchCardSkeleton />
        <MatchCardSkeleton />
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <section
        role="alert"
        className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-5 text-slate-100"
      >
        <h2 className="text-base font-semibold text-rose-200">
          Could not load matches
        </h2>
        <p className="mt-1 text-sm text-rose-100/90">{state.message}</p>
        <button
          type="button"
          onClick={() => void loadMatches(true)}
          className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-400 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
        >
          Try again
        </button>
      </section>
    );
  }

  if (state.matches.length === 0) {
    return (
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center">
        <p className="text-base font-medium text-slate-200">
          No matches available right now
        </p>
        <p className="mt-1 text-sm text-slate-400">
          Check back soon or retry to refresh the match list.
        </p>
        <button
          type="button"
          onClick={() => void loadMatches(true)}
          className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-700 bg-slate-950 px-4 text-sm font-medium text-slate-100 transition-colors hover:border-slate-500 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
        >
          Retry
        </button>
      </section>
    );
  }

  return (
    <section aria-label="Available matches" className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Matches
        </h2>
        <button
          type="button"
          onClick={() => void loadMatches(true)}
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-3.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
        >
          Refresh
        </button>
      </div>

      <ul className="space-y-3">
        {state.matches.map((match) => {
          const isLive = match.roundStatus === "active";
          const innings = match.innings;

          return (
            <li key={match.id}>
              <Link
                href={`/matches/${encodeURIComponent(match.id)}`}
                className="group block min-h-[44px] rounded-2xl border border-slate-800 bg-slate-900/95 p-4 transition-colors hover:border-emerald-500/50 hover:bg-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    {match.roundNo !== null && (
                      <span className="rounded-md border border-slate-700 bg-slate-950/70 px-2 py-0.5 font-medium text-slate-300 tabular-nums">
                        Round {match.roundNo}
                      </span>
                    )}
                    {innings !== null && (
                      <span className="tabular-nums">
                        Innings {innings.inningsNo}
                      </span>
                    )}
                  </div>

                  {isLive ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-emerald-300">
                      <span
                        className="h-2 w-2 rounded-full bg-emerald-400 motion-safe:animate-pulse"
                        aria-hidden="true"
                      />
                      LIVE
                    </span>
                  ) : (
                    <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs font-medium uppercase tracking-wide text-slate-300">
                      {match.roundStatus ?? "Scheduled"}
                    </span>
                  )}
                </div>

                <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-xs font-bold tracking-wide text-emerald-300">
                        {match.homeTeam.shortName}
                      </span>
                      <span className="truncate text-base font-semibold text-slate-100">
                        {match.homeTeam.name}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-xs font-bold tracking-wide text-sky-300">
                        {match.awayTeam.shortName}
                      </span>
                      <span className="truncate text-base font-semibold text-slate-100">
                        {match.awayTeam.name}
                      </span>
                    </div>
                  </div>

                  <div className="shrink-0 sm:text-right">
                    {innings !== null ? (
                      <>
                        <p className="text-2xl font-bold tracking-tight text-slate-50 tabular-nums sm:text-3xl">
                          {innings.runs}/{innings.wickets}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-400 tabular-nums sm:text-sm">
                          {innings.overs} ov · CRR{" "}
                          {formatRunRate(innings.runRate)}
                        </p>
                        {innings.target !== null && (
                          <p className="mt-1 inline-block rounded border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-200 tabular-nums">
                            Target {innings.target}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-sm font-medium text-slate-400">
                        Waiting for first ball
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-sm">
                  <span className="text-xs text-slate-500 tabular-nums">
                    {match.lastSeq > 0
                      ? `${match.lastSeq} ball${match.lastSeq === 1 ? "" : "s"} recorded`
                      : "No deliveries yet"}
                  </span>
                  <span className="font-semibold text-emerald-300 transition-transform group-hover:translate-x-0.5">
                    Open match centre →
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
