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

function getDeliveryRowClasses(ball: BallEventPayload): string {
  if (ball.isWicket) {
    return "boundary-bar-wicket bg-rose-50/75 hover:bg-rose-50 dark:bg-rose-500/10 dark:hover:bg-rose-500/15";
  }
  if (ball.batRuns === 6) {
    return "boundary-bar-six bg-violet-50/75 hover:bg-violet-50 dark:bg-violet-500/10 dark:hover:bg-violet-500/15";
  }
  if (ball.batRuns === 4) {
    return "boundary-bar-four bg-sky-50/75 hover:bg-sky-50 dark:bg-sky-500/10 dark:hover:bg-sky-500/15";
  }
  return "hover:bg-slate-50/80 dark:hover:bg-slate-800/35";
}

function CommentaryMicIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
    >
      <rect
        x="5.5"
        y="1.75"
        width="5"
        height="7.5"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M3.25 7.75a4.75 4.75 0 0 0 9.5 0M8 12.5v2M5.75 14.5h4.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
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

  let newestSeq = -1;
  for (const group of groups) {
    for (const ball of group.balls) {
      if (ball.seq > newestSeq) newestSeq = ball.seq;
    }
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
            {/* Broadcast Over Summary Ribbon */}
            <header className="pitch-stripe-subtle flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-slate-50/95 px-4 py-2.5 dark:bg-slate-950/80">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] tabular-nums">
                  <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-extrabold text-white dark:bg-emerald-500 dark:text-slate-950">
                    Over {group.over}
                  </span>
                  <span className="text-[var(--text-primary)]">
                    {group.totalRuns} run{group.totalRuns === 1 ? "" : "s"}
                  </span>
                </h3>
                {group.wickets > 0 && (
                  <span className="rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-rose-700 tabular-nums dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200">
                    {group.wickets} wkt{group.wickets === 1 ? "" : "s"}
                  </span>
                )}
                <span className="rounded-md border border-[var(--border-subtle)] bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)] tabular-nums dark:bg-slate-900/90">
                  R{group.roundNo} · Inn {group.innings}
                </span>
              </div>
              <span className="text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
                {group.balls.length} ball{group.balls.length === 1 ? "" : "s"}
              </span>
            </header>

            <ul className="divide-y divide-[var(--border-subtle)]">
              {group.balls.map((ball) => {
                const description = describeBall(ball);
                const aiCommentary = commentaryBySeq?.[ball.seq];
                const groundedFallback = `${description} — score ${ball.score.runs}/${ball.score.wickets} (${ball.score.overs} ov).`;
                const rowClasses = getDeliveryRowClasses(ball);
                const isNewest = ball.seq === newestSeq;
                return (
                  <li
                    key={ball.seq}
                    className={`flex items-start gap-3 px-4 py-3 transition-[background-color,border-color,box-shadow] duration-300 ease-out ${rowClasses} ${isNewest ? "ball-enter ball-row-enter" : ""}`}
                  >
                    <BallCircle
                      label={formatBallBadge(ball)}
                      variant={getBallCircleVariant(ball)}
                      className="mt-0.5 h-8 min-w-[2.25rem] w-auto px-1.5 shadow-xs transition-transform duration-200"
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

                      {aiCommentary ? (
                        <div className="mt-2 flex items-start gap-2 rounded-lg border border-slate-200/90 bg-slate-50/95 px-2.5 py-2 text-xs leading-relaxed text-slate-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:border-slate-700/70 dark:bg-slate-800/60 dark:text-slate-100 dark:shadow-none">
                          <CommentaryMicIcon />
                          <p className="min-w-0 flex-1 break-words">
                            <span className="mr-1.5 inline-flex shrink-0 items-center rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 align-baseline dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-300">
                              Verified
                            </span>
                            <span className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100">
                              {aiCommentary}
                            </span>
                          </p>
                        </div>
                      ) : (
                        <div className="mt-2 flex items-start gap-2 rounded-lg border border-dashed border-slate-200/80 bg-slate-50/50 px-2.5 py-1.5 text-xs leading-relaxed text-[var(--text-secondary)] dark:border-slate-700/50 dark:bg-slate-800/30">
                          <CommentaryMicIcon />
                          <p className="min-w-0 flex-1 break-words">
                            <span className="mr-1.5 inline-flex shrink-0 items-center rounded border border-slate-200 bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)] align-baseline dark:border-slate-600/60 dark:bg-slate-900/60">
                              Live log
                            </span>
                            <span className="text-[12px] font-normal text-[var(--text-secondary)]">
                              {groundedFallback}
                            </span>
                          </p>
                        </div>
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
