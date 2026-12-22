"use client";

import {
  type BallEventPayload,
  type MatchSummaryDto,
  describeBall,
  formatBallBadge,
  formatRunRate,
} from "../lib/matches-client";
import {
  BallCircle,
  type BallCircleVariant,
  FormatPill,
  StatusPill,
  TeamCrest,
} from "./match-ui";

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

const DEFAULT_INNINGS_OVERS = 5;

const CONNECTION_META: Record<
  ScoreboardHeaderProps["socketState"],
  { label: string; dotClass: string; pillClass: string }
> = {
  connected: {
    label: "Live",
    dotClass: "bg-emerald-500 dark:bg-emerald-400 motion-safe:animate-pulse",
    pillClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/50 dark:bg-emerald-500/15 dark:text-emerald-200",
  },
  reconnecting: {
    label: "Reconnecting…",
    dotClass: "bg-amber-500 dark:bg-amber-400 motion-safe:animate-pulse",
    pillClass:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/50 dark:bg-amber-500/15 dark:text-amber-200",
  },
  connecting: {
    label: "Connecting…",
    dotClass: "bg-sky-500 dark:bg-sky-400 motion-safe:animate-pulse",
    pillClass:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-400/50 dark:bg-sky-500/15 dark:text-sky-200",
  },
  closed: {
    label: "Offline",
    dotClass: "bg-rose-500 dark:bg-rose-400",
    pillClass:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/50 dark:bg-rose-500/15 dark:text-rose-200",
  },
};

function getBallCircleVariant(ball: BallEventPayload): BallCircleVariant {
  if (ball.isWicket) return "wicket";
  if (ball.batRuns === 6) return "six";
  if (ball.batRuns === 4) return "four";
  if (ball.extraType !== null) return "extra";
  if (ball.batRuns === 0) return "dot";
  return "run";
}

function parseOversToBalls(overs: string | undefined): number | null {
  if (!overs) return null;
  const parts = overs.split(".");
  const whole = Number.parseInt(parts[0] ?? "", 10);
  const partial = parts.length > 1 ? Number.parseInt(parts[1] ?? "0", 10) : 0;
  if (
    !Number.isFinite(whole) ||
    !Number.isFinite(partial) ||
    whole < 0 ||
    partial < 0 ||
    partial > 5
  ) {
    return null;
  }
  return whole * 6 + partial;
}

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

  // Derived purely from actual match state (no invented player stats).
  const ballsBowled = parseOversToBalls(score?.overs);
  const maxBalls = DEFAULT_INNINGS_OVERS * 6;
  const ballsRemaining =
    ballsBowled !== null ? Math.max(0, maxBalls - ballsBowled) : null;
  const currentRunRate = score?.runRate ?? null;

  const projectedScore =
    target === null &&
    currentRunRate !== null &&
    ballsBowled !== null &&
    ballsBowled > 0 &&
    ballsBowled <= maxBalls
      ? Math.round(currentRunRate * DEFAULT_INNINGS_OVERS)
      : null;

  const chaseSummary =
    target !== null && score !== null
      ? (() => {
          const runsNeeded = target - score.runs;
          if (runsNeeded <= 0) {
            return { primary: "Target reached", rrr: null as string | null };
          }
          if (ballsRemaining !== null && ballsRemaining > 0) {
            const rrr = (runsNeeded * 6) / ballsRemaining;
            return {
              primary: `Need ${runsNeeded} run${runsNeeded === 1 ? "" : "s"} off ${ballsRemaining} ball${ballsRemaining === 1 ? "" : "s"}`,
              rrr: rrr.toFixed(2),
            };
          }
          return {
            primary: `Target ${target} · ${runsNeeded} short`,
            rrr: null as string | null,
          };
        })()
      : null;

  return (
    <section
      aria-label="Live scoreboard"
      className="relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-[var(--text-primary)] shadow-sm dark:shadow-lg sm:p-5"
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
          <FormatPill format={`T${DEFAULT_INNINGS_OVERS}`} />
          {roundNo !== null && (
            <span className="rounded-md border border-[var(--border-subtle)] bg-slate-50 px-2 py-0.5 font-medium text-[var(--text-secondary)] tabular-nums dark:bg-slate-950/80">
              Round {roundNo}
            </span>
          )}
          {inningsNo !== null && (
            <span className="rounded-md border border-[var(--border-subtle)] bg-slate-50 px-2 py-0.5 font-medium text-[var(--text-secondary)] tabular-nums dark:bg-slate-950/80">
              Innings {inningsNo}
            </span>
          )}
          {target !== null && (
            <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 tabular-nums dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200">
              Target {target}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {socketState === "connected" ? (
            <StatusPill state="LIVE" label={connection.label} />
          ) : (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${connection.pillClass}`}
            >
              <span
                className={`h-2 w-2 rounded-full ${connection.dotClass}`}
                aria-hidden="true"
              />
              {connection.label}
            </span>
          )}

          {socketState !== "connected" && (
            <button
              type="button"
              onClick={onReconnect}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-slate-50 px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-emerald-500 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:bg-slate-950 dark:hover:border-emerald-400/60 dark:hover:bg-slate-800"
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
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-2">
                  <TeamCrest shortName={match.homeTeam.shortName} size="md" />
                  <span className="text-xs font-bold tracking-wide text-[var(--text-primary)]">
                    {match.homeTeam.shortName}
                  </span>
                </div>
                <span className="text-xs font-semibold uppercase text-[var(--text-secondary)]">
                  vs
                </span>
                <div className="flex items-center gap-2">
                  <TeamCrest shortName={match.awayTeam.shortName} size="md" />
                  <span className="text-xs font-bold tracking-wide text-[var(--text-primary)]">
                    {match.awayTeam.shortName}
                  </span>
                </div>
              </div>
              <h1 className="mt-2 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
                {match.homeTeam.name}{" "}
                <span className="font-normal text-[var(--text-secondary)]">
                  vs
                </span>{" "}
                {match.awayTeam.name}
              </h1>
              {battingTeam && (
                <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300/90">
                  Batting: {battingTeam.name} ({battingTeam.shortName})
                </p>
              )}
            </>
          ) : (
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              Match centre
            </h1>
          )}
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4 sm:flex-col sm:items-end sm:gap-1">
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-extrabold leading-none tracking-tight text-[var(--text-primary)] tabular-nums sm:text-5xl">
              {score ? `${score.runs}/${score.wickets}` : "0/0"}
            </span>
            <span className="text-sm font-medium text-[var(--text-secondary)] tabular-nums sm:text-base">
              ({score ? score.overs : "0.0"} ov)
            </span>
          </div>
          <p className="text-xs font-medium text-[var(--text-secondary)] tabular-nums sm:text-sm">
            CRR{" "}
            <span className="font-semibold text-[var(--text-primary)]">
              {formatRunRate(currentRunRate)}
            </span>
          </p>
        </div>
      </div>

      {/* Projected score / Required rate callout strip */}
      {(chaseSummary !== null || projectedScore !== null) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] dark:border-slate-800 dark:bg-slate-950/70 sm:text-sm">
          {chaseSummary !== null ? (
            <>
              <span className="tabular-nums">{chaseSummary.primary}</span>
              {chaseSummary.rrr !== null && (
                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900 tabular-nums dark:bg-amber-500/20 dark:text-amber-200">
                  RRR {chaseSummary.rrr}
                </span>
              )}
            </>
          ) : (
            <>
              <span className="text-[var(--text-secondary)]">
                Projected score ({DEFAULT_INNINGS_OVERS} ov at current rate)
              </span>
              <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800 tabular-nums dark:bg-emerald-500/20 dark:text-emerald-200">
                {projectedScore}
              </span>
            </>
          )}
        </div>
      )}

      {/* Admin Simulate Control */}
      {isAdmin && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            Admin match controls
          </span>
          <button
            type="button"
            onClick={onSimulate}
            disabled={simulating}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-emerald-400 dark:text-slate-950 dark:hover:bg-emerald-300"
          >
            {simulating ? "Simulating…" : "Simulate ball"}
          </button>
        </div>
      )}

      {/* Inline simulate error */}
      {simulateError && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-100"
        >
          {simulateError}
        </div>
      )}

      {/* Recent 12 balls strip */}
      <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Recent balls
          </span>
          {stripBalls.length > 0 && (
            <span className="text-xs text-[var(--text-secondary)] tabular-nums">
              Last {stripBalls.length}
            </span>
          )}
        </div>

        {stripBalls.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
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
                <li key={ball.seq} className="shrink-0" title={label}>
                  <span className="sr-only">{label}</span>
                  <BallCircle
                    label={formatBallBadge(ball)}
                    variant={getBallCircleVariant(ball)}
                    className="h-9 min-w-[2.25rem] w-auto px-2"
                  />
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
