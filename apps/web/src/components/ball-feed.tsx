"use client";

import {
  type BallEventPayload,
  type OverGroup,
  describeBall,
  formatBallBadge,
  formatOverBallLabel,
} from "../lib/matches-client";
import { BallCircle, type BallCircleVariant } from "./match-ui";

export interface BallFeedProps {
  groups: readonly OverGroup[];
  commentaryBySeq?: Readonly<Record<number, string>>;
  emptyMessage?: string;
}

function getBallCircleVariant(ball: BallEventPayload): BallCircleVariant {
  if (ball.isWicket) return "wicket";
  if (ball.batRuns === 6) return "six";
  if (ball.batRuns === 4) return "four";
  if (ball.extraType !== null) return "extra";
  if (ball.batRuns === 0) return "dot";
  return "run";
}

export function BallFeed({
  groups,
  commentaryBySeq,
  emptyMessage = "No deliveries recorded yet.",
}: BallFeedProps) {
  if (groups.length === 0) {
    return (
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center shadow-sm">
        <p className="text-sm font-medium text-[var(--text-secondary)]">
          {emptyMessage}
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Ball-by-ball feed" className="space-y-4">
      {groups.map((group) => {
        const groupKey = `${group.roundNo}:${group.innings}:${group.over}`;
        return (
          <div
            key={groupKey}
            className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm"
          >
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-slate-50 px-4 py-2.5 dark:bg-slate-950/70">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--text-primary)] tabular-nums">
                  Over {group.over} · {group.totalRuns} run
                  {group.totalRuns === 1 ? "" : "s"}
                  {group.wickets > 0 && (
                    <>
                      {" "}
                      ·{" "}
                      <span className="text-rose-600 dark:text-rose-300">
                        {group.wickets} wicket{group.wickets === 1 ? "" : "s"}
                      </span>
                    </>
                  )}
                </h3>
                <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)] tabular-nums dark:bg-slate-800">
                  R{group.roundNo} · Inn {group.innings}
                </span>
              </div>
              <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                {group.balls.length} ball{group.balls.length === 1 ? "" : "s"}
              </span>
            </header>

            <ul className="divide-y divide-[var(--border-subtle)]">
              {group.balls.map((ball) => {
                const description = describeBall(ball);
                const commentary = commentaryBySeq?.[ball.seq];
                return (
                  <li
                    key={ball.seq}
                    className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/30"
                  >
                    <BallCircle
                      label={formatBallBadge(ball)}
                      variant={getBallCircleVariant(ball)}
                      className="mt-0.5 h-8 min-w-[2.25rem] w-auto px-1.5"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-xs font-bold text-[var(--text-secondary)] tabular-nums">
                            {formatOverBallLabel(ball)}
                          </span>
                          <span className="text-sm font-semibold text-[var(--text-primary)]">
                            {description}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-[var(--text-primary)] tabular-nums">
                          {ball.score.runs}/{ball.score.wickets}
                        </span>
                      </div>

                      {commentary && (
                        <p className="mt-1.5 flex flex-wrap items-baseline gap-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                          <span className="inline-flex shrink-0 items-center rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300">
                            Verified
                          </span>
                          <span className="min-w-0 break-words text-[var(--text-primary)]">
                            {commentary}
                          </span>
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
