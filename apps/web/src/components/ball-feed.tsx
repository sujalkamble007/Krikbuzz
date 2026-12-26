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
  emptyMessage = "Abhi tak koi delivery record nahi hui.",
}: BallFeedProps) {
  if (groups.length === 0) {
    return (
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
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
            className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          >
            <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-3 text-sm tabular-nums">
              <h3 className="font-semibold">
                Over {group.over}{" "}
                <span className="ml-2 text-xs font-normal text-[var(--text-secondary)]">
                  Round {group.roundNo} · Innings {group.innings}
                </span>
              </h3>
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                {group.balls.length} ball{group.balls.length === 1 ? "" : "s"} ·{" "}
                <strong className="text-teal-700 dark:text-teal-300">
                  {group.totalRuns} run{group.totalRuns === 1 ? "" : "s"}
                </strong>
                {group.wickets > 0 && (
                  <span className="font-semibold text-rose-700 dark:text-rose-300">
                    {" "}
                    · {group.wickets} wkt{group.wickets === 1 ? "" : "s"}
                  </span>
                )}
              </p>
            </header>
            <ul className="divide-y divide-[var(--border-subtle)]">
              {group.balls.map((ball) => {
                const description = describeBall(ball);
                const aiCommentary = commentaryBySeq?.[ball.seq];
                const isNewest = ball.seq === newestSeq;
                const milestoneLabel = ball.isWicket
                  ? "Wicket"
                  : ball.batRuns === 6
                    ? "Six"
                    : ball.batRuns === 4
                      ? "Four"
                      : null;
                return (
                  <li
                    key={ball.seq}
                    aria-label={
                      milestoneLabel
                        ? `${milestoneLabel} at ${formatOverBallLabel(ball)}`
                        : undefined
                    }
                    className={`flex items-start gap-3 px-4 py-3 sm:px-5 ${isNewest ? "ball-row-enter" : ""} ${milestoneLabel === "Wicket" ? "bg-rose-500/[0.06]" : milestoneLabel === "Six" ? "bg-amber-500/[0.06]" : milestoneLabel === "Four" ? "bg-sky-500/[0.05]" : ""}`}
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

                      <p className="mt-1 break-words text-sm leading-relaxed text-[var(--text-secondary)]">
                        {aiCommentary ??
                          `After ${ball.score.overs} overs · ${ball.score.runs} runs for ${ball.score.wickets}`}
                      </p>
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
