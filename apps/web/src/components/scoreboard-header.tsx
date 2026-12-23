"use client";

import {
  type BallEventPayload,
  type MatchSummaryDto,
  describeBall,
  formatBallBadge,
  formatRunRate,
} from "../lib/matches-client";
import { playCricketSound } from "../lib/cricket-fx";
import { emitCommentaryTagline } from "./commentary-toast";
import {
  BallCircle,
  type BallCircleVariant,
  FormatPill,
  StatusPill,
  TeamCrest,
} from "./match-ui";

export interface ScoreboardHeaderProps {
  firstInnings: BallEventPayload["score"] | undefined;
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

const CONNECTION_LABEL = {
  connected: "Live",
  connecting: "Connecting…",
  reconnecting: "Reconnecting…",
  closed: "Offline",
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
  firstInnings,
  latestBall,
  recentBalls,
  socketState,
  isAdmin,
  simulating,
  simulateError,
  onSimulate,
  onReconnect,
}: ScoreboardHeaderProps) {
  const score = latestBall?.score ?? match?.innings ?? null;
  const roundNo = latestBall?.roundNo ?? match?.roundNo ?? null;
  const inningsNo = latestBall?.innings ?? match?.innings?.inningsNo ?? null;
  // The simulator opens each round with the home side. The initial REST
  // snapshot can be several innings behind the live delivery stream.
  const snapshotMatches =
    match?.roundNo === roundNo && match?.innings?.inningsNo === inningsNo;
  const target =
    inningsNo === 2
      ? ((snapshotMatches ? match?.innings?.target : null) ??
        (firstInnings ? firstInnings.runs + 1 : null))
      : null;
  const battingTeamId = snapshotMatches
    ? match?.innings?.battingTeamId
    : inningsNo === 2
      ? match?.awayTeam.id
      : match?.homeTeam.id;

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
    inningsNo === 1 &&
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
      className="relative rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      {flashClass && (
        <span
          key={latestBall?.seq}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 rounded-xl ${flashClass}`}
        />
      )}
      <h1 className="sr-only">
        {match
          ? `${match.homeTeam.name} vs ${match.awayTeam.name}`
          : "Match centre"}
      </h1>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2.5 text-xs font-medium text-[var(--text-secondary)] sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <FormatPill format={`T${DEFAULT_INNINGS_OVERS}`} />
          {roundNo !== null && <span>Round {roundNo}</span>}
          {inningsNo !== null && <span>· Innings {inningsNo}</span>}
        </div>
        {socketState === "connected" ? (
          <StatusPill state="LIVE" label="Live" />
        ) : (
          <div className="flex items-center gap-3">
            <span role="status">{CONNECTION_LABEL[socketState]}</span>
            <button
              type="button"
              className="min-h-11 font-semibold underline"
              onClick={onReconnect}
            >
              Reconnect
            </button>
          </div>
        )}
      </div>
      <div className="grid items-center gap-3 p-3 sm:p-5 md:grid-cols-[3fr_2fr] md:gap-8">
        <div className="space-y-3">
          {match &&
            [match.homeTeam, match.awayTeam].map((team) => {
              const batting = battingTeamId === team.id;
              const total = batting
                ? score
                : inningsNo === 2
                  ? firstInnings
                  : null;
              return (
                <div
                  key={team.id}
                  className="flex items-center justify-between gap-2"
                >
                  <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                    <TeamCrest
                      shortName={team.shortName}
                      size="md"
                      className="shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="break-words font-bold tracking-tight sm:text-xl">
                        {team.name}
                      </p>
                      {batting && (
                        <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                          Batting
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums sm:flex sm:items-baseline sm:gap-2">
                    {total ? (
                      <>
                        <p className="text-2xl font-bold tracking-tight sm:text-3xl">
                          {total.runs}/{total.wickets}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)] sm:text-sm">
                          {total.overs} ov
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-[var(--text-secondary)]">
                        {inningsNo === 1 ? "Yet to bat" : "—"}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
        <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3 text-sm tabular-nums md:border-t-0 md:border-l md:pt-0 md:pl-8">
          {chaseSummary && (
            <p className="font-semibold text-teal-700 sm:text-lg dark:text-teal-300">
              {chaseSummary.primary}
            </p>
          )}
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <span>
              CRR <strong>{formatRunRate(currentRunRate)}</strong>
            </span>
            {target !== null && (
              <span>
                Target <strong>{target}</strong>
              </span>
            )}
            {chaseSummary?.rrr && (
              <span>
                RRR <strong>{chaseSummary.rrr}</strong>
              </span>
            )}
            {projectedScore !== null && (
              <span>
                Projected <strong>{projectedScore}</strong> (
                {DEFAULT_INNINGS_OVERS} ov)
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] px-3 py-3 sm:px-5">
        <span className="mr-2 text-xs font-semibold text-[var(--text-secondary)]">
          Recent balls <span className="font-normal">· newest first</span>
        </span>
        {stripBalls.length === 0 ? (
          <p className="text-sm">Waiting for first ball…</p>
        ) : (
          <ol
            aria-label="Recent deliveries"
            className="flex flex-wrap items-center gap-1.5"
          >
            {stripBalls.map((ball) => (
              <li key={ball.seq} title={describeBall(ball)}>
                <span className="sr-only">{describeBall(ball)}</span>
                <BallCircle
                  label={formatBallBadge(ball)}
                  variant={getBallCircleVariant(ball)}
                  className="h-7 min-w-7 w-auto px-1"
                />
              </li>
            ))}
          </ol>
        )}
      </div>
      {isAdmin && (
        <button
          type="button"
          disabled={simulating}
          onClick={() => {
            playCricketSound("shot");
            emitCommentaryTagline("simulate");
            onSimulate();
          }}
          className="mx-3 mb-3 min-h-11 rounded-lg bg-teal-800 px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          {simulating ? "Simulating…" : "Simulate ball"}
        </button>
      )}
      {simulateError && (
        <p role="alert" className="p-3 text-rose-700 dark:text-rose-300">
          {simulateError}
        </p>
      )}
    </section>
  );
}
