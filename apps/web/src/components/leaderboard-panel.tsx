"use client";

import type { LeaderboardResponseDto } from "../lib/predictions-client";

export interface LeaderboardPanelProps {
  leaderboard: LeaderboardResponseDto | null;
  loading: boolean;
  error: string | null;
  currentUserId: string | null;
  onRetry: () => void;
}

function LeaderboardSkeleton() {
  return (
    <div
      className="mt-4 space-y-2.5"
      aria-busy="true"
      aria-label="Loading leaderboard"
    >
      <div className="h-10 animate-pulse rounded-lg bg-slate-800/70" />
      <div className="h-11 animate-pulse rounded-lg bg-slate-800/50" />
      <div className="h-11 animate-pulse rounded-lg bg-slate-800/50" />
      <div className="h-11 animate-pulse rounded-lg bg-slate-800/50" />
    </div>
  );
}

export function LeaderboardPanel({
  leaderboard,
  loading,
  error,
  currentUserId,
  onRetry,
}: LeaderboardPanelProps) {
  const entries = leaderboard?.entries ?? [];
  const roundNo = leaderboard?.roundNo ?? null;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Live round leaderboard
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Updates live as overs settle
          </p>
        </div>

        <span className="inline-flex items-center rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-300 tabular-nums">
          {roundNo !== null ? `Round ${roundNo}` : "Current round"}
        </span>
      </div>

      {loading && leaderboard === null ? (
        <LeaderboardSkeleton />
      ) : error ? (
        <div
          className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4"
          role="alert"
        >
          <p className="text-sm font-medium text-rose-100">
            Unable to load leaderboard
          </p>
          <p className="mt-1 text-xs text-rose-200/90">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-400 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            Retry
          </button>
        </div>
      ) : entries.length === 0 ? (
        <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center">
          <p className="text-sm font-medium text-slate-200">
            No settled predictions in this round yet
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Rankings appear once the first predicted over is completed.
          </p>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[300px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-semibold uppercase tracking-wide text-slate-400">
                <th scope="col" className="py-2.5 pr-3">
                  Rank
                </th>
                <th scope="col" className="px-3 py-2.5">
                  Fan
                </th>
                <th scope="col" className="px-3 py-2.5 text-right">
                  Points
                </th>
                <th scope="col" className="py-2.5 pl-3 text-right">
                  Exact
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-slate-200">
              {entries.map((entry) => {
                const isCurrentUser =
                  currentUserId !== null && entry.userId === currentUserId;
                return (
                  <tr
                    key={entry.userId}
                    className={
                      isCurrentUser
                        ? "bg-emerald-400/10 text-emerald-50"
                        : "hover:bg-slate-800/40"
                    }
                  >
                    <td className="py-3 pr-3 font-semibold tabular-nums">
                      #{entry.rank}
                    </td>
                    <td className="px-3 py-3 font-medium">
                      <span className="inline-flex items-center gap-2">
                        <span>{entry.name}</span>
                        {isCurrentUser && (
                          <span className="rounded-full border border-emerald-400/40 bg-emerald-400/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                            You
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-emerald-300 tabular-nums">
                      {entry.points}
                    </td>
                    <td className="py-3 pl-3 text-right text-slate-300 tabular-nums">
                      {entry.exactCount}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
