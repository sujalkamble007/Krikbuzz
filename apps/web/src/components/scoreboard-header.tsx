"use client";

import {
  type BallEventPayload,
  type MatchSummaryDto,
  describeBall,
  formatBallBadge,
  formatRunRate,
  getBallBadgeTone,
} from "../lib/matches-client";

export interface ScoreboardHeaderProps {
  match: MatchSummaryDto | null;
  latestBall: BallEventPayload | null;
  recentBalls: readonly BallEventPayload[];
  socketState: "connecting" | "connected" | "reconnecting" | "closed";
  isAdmin: boolean;
  simulating: boolean;
  simulateError: string | null;
  onSimulate: () => void;
  onReconnect: () => void;
}

const CONNECTION_META: Record<
  ScoreboardHeaderProps["socketState"],
  { label: string; dotClass: string; pillClass: string }
> = {
  connected: {
    label: "Live",
    dotClass: "bg-emerald-400 motion-safe:animate-pulse",
    pillClass: "border-emerald-400/50 bg-emerald-500/15 text-emerald-200",
  },
  reconnecting: {
    label: "Reconnecting…",
    dotClass: "bg-amber-400 motion-safe:animate-pulse",
    pillClass: "border-amber-400/50 bg-amber-500/15 text-amber-200",
  },
  connecting: {
    label: "Connecting…",
    dotClass: "bg-sky-400 motion-safe:animate-pulse",
    pillClass: "border-sky-400/50 bg-sky-500/15 text-sky-200",
  },
  closed: {
    label: "Offline",
    dotClass: "bg-rose-400",
    pillClass: "border-rose-400/50 bg-rose-500/15 text-rose-200",
  },
};

export function ScoreboardHeader({
  match,
  latestBall,
  recentBalls,
  socketState,
  isAdmin,
  simulating,
  simulateError,
  onSimulate,
  onReconnect,
}: ScoreboardHeaderProps) {
  const connection = CONNECTION_META[socketState];
  const score = latestBall?.score ?? match?.innings ?? null;
  const roundNo = latestBall?.roundNo ?? match?.roundNo ?? null;
  const inningsNo = latestBall?.innings ?? match?.innings?.inningsNo ?? null;
  const target = match?.innings?.target ?? null;

  const battingTeam =
    match && match.innings
      ? match.innings.battingTeamId === match.homeTeam.id
        ? match.homeTeam
        : match.awayTeam
      : null;

  const isBoundaryFlash =
    latestBall !== null &&
    !latestBall.isWicket &&
    (latestBall.batRuns === 4 || latestBall.batRuns === 6);
  const isWicketFlash = latestBall !== null && latestBall.isWicket;
  const flashClass = isWicketFlash
    ? "event-flash-wicket"
    : isBoundaryFlash
      ? "event-flash"
      : "";

  const stripBalls = recentBalls.slice(-12);

  return (
    <section
      aria-label="Live scoreboard"
      className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-lg sm:p-5"
    >
      {flashClass && (
        <span
          key={latestBall ? `flash-${latestBall.seq}` : "idle"}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 rounded-2xl ${flashClass}`}
        />
      )}

      {/* Top metadata + connection status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {roundNo !== null && (
            <span className="rounded-md border border-slate-700 bg-slate-950/80 px-2 py-0.5 font-medium text-slate-300 tabular-nums">
              Round {roundNo}
            </span>
          )}
          {inningsNo !== null && (
            <span className="rounded-md border border-slate-700 bg-slate-950/80 px-2 py-0.5 font-medium text-slate-300 tabular-nums">
              Innings {inningsNo}
            </span>
          )}
          {target !== null && (
            <span className="rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-200 tabular-nums">
              Target {target}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${connection.pillClass}`}
          >
            <span
              className={`h-2 w-2 rounded-full ${connection.dotClass}`}
              aria-hidden="true"
            />
            {connection.label}
          </span>

          {socketState !== "connected" && (
            <button
              type="button"
              onClick={onReconnect}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-semibold text-slate-100 transition-colors hover:border-emerald-400/60 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            >
              Reconnect
            </button>
          )}
        </div>
      </div>

      {/* Matchup + Scoreline */}
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {match ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-xs font-bold tracking-wide text-emerald-300">
                  {match.homeTeam.shortName}
                </span>
                <span className="text-sm font-medium text-slate-400">vs</span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-xs font-bold tracking-wide text-sky-300">
                  {match.awayTeam.shortName}
                </span>
              </div>
              <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-50 sm:text-2xl">
                {match.homeTeam.name}{" "}
                <span className="font-normal text-slate-400">vs</span>{" "}
                {match.awayTeam.name}
              </h1>
              {battingTeam && (
                <p className="mt-1 text-xs font-medium uppercase tracking-wide text-emerald-300/90">
                  Batting: {battingTeam.name} ({battingTeam.shortName})
                </p>
              )}
            </>
          ) : (
            <h1 className="text-xl font-bold tracking-tight text-slate-50 sm:text-2xl">
              Match centre
            </h1>
          )}
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4 sm:flex-col sm:items-end sm:gap-1">
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-extrabold leading-none tracking-tight text-white tabular-nums sm:text-5xl">
              {score ? `${score.runs}/${score.wickets}` : "0/0"}
            </span>
            <span className="text-sm font-medium text-slate-300 tabular-nums sm:text-base">
              ({score ? score.overs : "0.0"} ov)
            </span>
          </div>
          <p className="text-xs font-medium text-slate-400 tabular-nums sm:text-sm">
            CRR{" "}
            <span className="text-slate-200">
              {formatRunRate(score?.runRate ?? null)}
            </span>
          </p>
        </div>
      </div>

      {/* Admin Simulate Control */}
      {isAdmin && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
          <span className="text-xs font-medium text-slate-400">
            Admin match controls
          </span>
          <button
            type="button"
            onClick={onSimulate}
            disabled={simulating}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-400 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {simulating ? "Simulating…" : "Simulate ball"}
          </button>
        </div>
      )}

      {/* Inline simulate error */}
      {simulateError && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-sm text-rose-100"
        >
          {simulateError}
        </div>
      )}

      {/* Recent 12 balls strip */}
      <div className="mt-4 border-t border-slate-800/80 pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Recent balls
          </span>
          {stripBalls.length > 0 && (
            <span className="text-xs text-slate-500 tabular-nums">
              Last {stripBalls.length}
            </span>
          )}
        </div>

        {stripBalls.length === 0 ? (
          <p className="mt-2 text-xs text-slate-400">
            Waiting for first ball of the match…
          </p>
        ) : (
          <ol
            aria-label="Recent deliveries"
            className="mt-2.5 flex items-center gap-2 overflow-x-auto pb-1"
          >
            {stripBalls.map((ball) => {
              const label = describeBall(ball);
              return (
                <li key={ball.seq} className="shrink-0">
                  <span
                    aria-label={label}
                    title={label}
                    className={`inline-flex h-9 min-w-[2.25rem] items-center justify-center rounded-full px-2 text-xs font-bold tabular-nums ${getBallBadgeTone(ball)}`}
                  >
                    {formatBallBadge(ball)}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
