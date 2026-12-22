"use client";

import {
  type OverGroup,
  describeBall,
  formatBallBadge,
  formatOverBallLabel,
  getBallBadgeTone,
} from "../lib/matches-client";

export interface BallFeedProps {
  groups: readonly OverGroup[];
  commentaryBySeq?: Readonly<Record<number, string>>;
  emptyMessage?: string;
}

export function BallFeed({
  groups,
  commentaryBySeq,
  emptyMessage = "No deliveries recorded yet.",
}: BallFeedProps) {
  if (groups.length === 0) {
    return (
      <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center">
        <p className="text-sm font-medium text-slate-300">{emptyMessage}</p>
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
            className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/90"
          >
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/70 px-4 py-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-200 tabular-nums">
                Round {group.roundNo} · Innings {group.innings} · Over{" "}
                {group.over}
              </h3>
              <p className="text-xs font-medium text-slate-400 tabular-nums">
                <span className="text-slate-100">{group.totalRuns}</span> run
                {group.totalRuns === 1 ? "" : "s"}
                {group.wickets > 0 && (
                  <>
                    {" "}
                    ·{" "}
                    <span className="text-rose-300">
                      {group.wickets} wkt{group.wickets === 1 ? "" : "s"}
                    </span>
                  </>
                )}
              </p>
            </header>

            <ul className="divide-y divide-slate-800/80">
              {group.balls.map((ball) => {
                const description = describeBall(ball);
                const commentary = commentaryBySeq?.[ball.seq];
                return (
                  <li
                    key={ball.seq}
                    className="flex items-start gap-3 px-4 py-3"
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 inline-flex h-8 min-w-[2.25rem] shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums ${getBallBadgeTone(ball)}`}
                    >
                      {formatBallBadge(ball)}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                        <span className="text-sm font-semibold text-slate-100">
                          {description}
                        </span>
                        <span className="text-xs font-semibold text-slate-300 tabular-nums">
                          {ball.score.runs}/{ball.score.wickets}
                        </span>
                      </div>

                      {commentary && (
                        <p className="mt-1 flex flex-wrap items-baseline gap-1.5 text-xs leading-relaxed text-slate-200">
                          <span className="inline-flex shrink-0 items-center rounded border border-emerald-400/30 bg-emerald-400/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                            Commentary
                          </span>
                          <span className="min-w-0 break-words">
                            {commentary}
                          </span>
                        </p>
                      )}

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-400 tabular-nums">
                        <span>{formatOverBallLabel(ball)}</span>
                        <span className="text-slate-500">seq #{ball.seq}</span>
                      </div>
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
