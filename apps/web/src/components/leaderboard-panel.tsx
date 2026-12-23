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
      <div className="h-10 animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
      <div className="h-11 animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
      <div className="h-11 animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
      <div className="h-11 animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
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
    <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
            Leaderboard
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Rankings update after each over.
          </p>
        </div>

        <span className="inline-flex items-center rounded-full border border-teal-400/30 bg-teal-400/10 px-3 py-1 text-xs font-semibold text-teal-800 dark:text-teal-300 tabular-nums">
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
          <p className="text-sm font-medium text-rose-900 dark:text-rose-100">
            Unable to load leaderboard
          </p>
          <p className="mt-1 text-xs text-rose-800 dark:text-rose-200">
            {error}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--action)] px-4 text-sm font-semibold text-white transition hover:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:focus-visible:outline-teal-400"
          >
            Retry
          </button>
        </div>
      ) : entries.length === 0 ? (
        <div className="mt-4 border-t border-[var(--border-subtle)] py-8 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No settled predictions in this round yet
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Rankings appear once the first predicted over is completed.
          </p>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
                <th scope="col" className="py-2.5 pr-1 sm:pr-3">
                  Rank
                </th>
                <th scope="col" className="px-1 sm:px-3 py-2.5">
                  Fan
                </th>
                <th scope="col" className="px-1 sm:px-3 py-2.5 text-right">
                  Points
                </th>
                <th scope="col" className="py-2.5 pl-1 sm:pl-3 text-right">
                  Exact
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-primary)]">
              {entries.map((entry) => {
                const isCurrentUser =
                  currentUserId !== null && entry.userId === currentUserId;
                return (
                  <tr
                    key={entry.userId}
                    className={
                      isCurrentUser
                        ? "bg-teal-400/10 text-teal-950 dark:text-teal-50"
                        : "hover:bg-[var(--bg-subtle)]"
                    }
                  >
                    <td className="py-3 pr-1 sm:pr-3 font-semibold tabular-nums">
                      #{entry.rank}
                    </td>
                    <td className="px-1 sm:px-3 py-3 font-medium">
                      <span className="inline-flex flex-wrap items-center gap-1 [overflow-wrap:anywhere]">
                        <span>{entry.name}</span>
                        {isCurrentUser && (
                          <span className="rounded-full border border-teal-400/40 bg-teal-400/20 px-2 py-0.5 text-[11px] font-semibold text-teal-900 dark:text-teal-200">
                            You
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-1 sm:px-3 py-3 text-right font-bold text-teal-800 dark:text-teal-300 tabular-nums">
                      {entry.points}
                    </td>
                    <td className="py-3 pl-1 sm:pl-3 text-right text-[var(--text-secondary)] tabular-nums">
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
