"use client";

import { useEffect, useRef, useState } from "react";
import {
  type BallEventPayload,
  type MatchSummaryDto,
  describeBall,
  formatBallBadge,
  formatRunRate,
} from "../lib/matches-client";
import { getDisplayBall } from "../lib/match-display";
import type { MatchSocketState } from "../lib/ws-client";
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
  socketState: MatchSocketState;
  isAdmin: boolean;
  adminControlsDisabled: boolean;
  simulating: boolean;
  simulateError: string | null;
  restarting: boolean;
  restartError: string | null;
  restartSuccess: string | null;
  onSimulate: () => void;
  onRestart: () => void;
  onReconnect: () => void;
}

const DEFAULT_INNINGS_OVERS = 20;

const CONNECTION_META: Record<
  ScoreboardHeaderProps["socketState"],
  { label: string; dotClass: string; pillClass: string }
> = {
  connected: {
    label: "Live",
    dotClass: "bg-emerald-300 motion-safe:animate-pulse",
    pillClass: "border-emerald-300/45 bg-emerald-400/20 text-emerald-50",
  },
  reconnecting: {
    label: "Reconnecting…",
    dotClass: "bg-amber-300 motion-safe:animate-pulse",
    pillClass: "border-amber-300/45 bg-amber-400/20 text-amber-50",
  },
  connecting: {
    label: "Connecting…",
    dotClass: "bg-sky-300 motion-safe:animate-pulse",
    pillClass: "border-sky-300/45 bg-sky-400/20 text-sky-50",
  },
  catching_up: {
    label: "Catching up…",
    dotClass: "bg-sky-300 motion-safe:animate-pulse",
    pillClass: "border-sky-300/45 bg-sky-400/20 text-sky-50",
  },
  closed: {
    label: "Offline",
    dotClass: "bg-rose-300",
    pillClass: "border-rose-300/45 bg-rose-500/25 text-rose-50",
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
  firstInnings,
  latestBall,
  recentBalls,
  socketState,
  isAdmin,
  adminControlsDisabled,
  simulating,
  simulateError,
  restarting,
  restartError,
  restartSuccess,
  onSimulate,
  onRestart,
  onReconnect,
}: ScoreboardHeaderProps) {
  const displayBall = getDisplayBall(match, latestBall);
  const score = displayBall?.score ?? match?.innings ?? null;
  const roundNo = displayBall?.roundNo ?? match?.roundNo ?? null;
  const inningsNo = displayBall?.innings ?? match?.innings?.inningsNo ?? null;
  const maxOvers = match?.maxOvers ?? DEFAULT_INNINGS_OVERS;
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

  const isSpecialBall =
    socketState === "connected" &&
    displayBall !== null &&
    (displayBall.isWicket ||
      displayBall.batRuns === 4 ||
      displayBall.batRuns === 6);
  const specialBallSeq = isSpecialBall ? displayBall.seq : null;
  const initialSeqRef = useRef<number | null>(null);
  const [activeFlashSeq, setActiveFlashSeq] = useState<number | null>(null);

  useEffect(() => {
    const incomingSeq = latestBall?.seq ?? null;
    if (incomingSeq === null) {
      return;
    }
    if (initialSeqRef.current === null) {
      // Seed baseline with the first observed delivery so initial REST/WS replay
      // never triggers a celebratory flash or badge for a historical ball.
      initialSeqRef.current = incomingSeq;
      return;
    }
    if (incomingSeq <= initialSeqRef.current) {
      return;
    }
    initialSeqRef.current = incomingSeq;
    if (specialBallSeq === null || specialBallSeq !== incomingSeq) {
      return;
    }
    const showTimer = window.setTimeout(
      () => setActiveFlashSeq(specialBallSeq),
      0,
    );
    const clearTimer = window.setTimeout(() => {
      setActiveFlashSeq((curr) => (curr === specialBallSeq ? null : curr));
    }, 1800);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(clearTimer);
    };
  }, [latestBall?.seq, specialBallSeq]);

  const showSpecialFlash =
    specialBallSeq !== null && activeFlashSeq === specialBallSeq;
  const isBoundaryFlash =
    showSpecialFlash &&
    displayBall !== null &&
    !displayBall.isWicket &&
    (displayBall.batRuns === 4 || displayBall.batRuns === 6);
  const isWicketFlash =
    showSpecialFlash && displayBall !== null && displayBall.isWicket;
  const flashClass = isWicketFlash
    ? "event-flash-wicket"
    : isBoundaryFlash
      ? "event-flash"
      : "";

  const stripBalls = recentBalls.slice(-12);

  // Derived purely from actual match state (no invented player stats).
  const ballsBowled = parseOversToBalls(score?.overs);
  const maxBalls = maxOvers * 6;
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
      ? Math.round(currentRunRate * maxOvers)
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

  const connection = CONNECTION_META[socketState];
  const battingTeam =
    match &&
    [match.homeTeam, match.awayTeam].find((team) => team.id === battingTeamId);

  return (
    <section
      aria-label="Live scoreboard"
      className="dark stadium-hero relative min-w-0 overflow-hidden rounded-2xl border border-emerald-700/40 p-3 text-white shadow-lg dark:border-emerald-400/25 dark:shadow-2xl sm:p-5"
    >
      <span
        aria-hidden="true"
        className="pitch-stripe-subtle pointer-events-none absolute inset-0 opacity-30"
      />

      {flashClass && (
        <span
          key={latestBall ? `flash-${latestBall.seq}` : "idle"}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 z-0 rounded-2xl border-2 ${
            isWicketFlash
              ? "border-rose-400/80 shadow-[inset_0_0_24px_rgba(244,63,94,0.35)]"
              : "border-emerald-300/80 shadow-[inset_0_0_24px_rgba(16,185,129,0.32)]"
          } ${flashClass}`}
        />
      )}

      <div className="relative z-10">
        {/* Top metadata + connection status */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <FormatPill
              format={`T${maxOvers}`}
              className="!border-white/20 !bg-white/12 !text-white backdrop-blur-sm"
            />
            {roundNo !== null && (
              <span className="rounded-md border border-white/15 bg-white/10 px-2 py-0.5 font-semibold text-white/95 tabular-nums backdrop-blur-sm">
                Round {roundNo}
              </span>
            )}
            {inningsNo !== null && (
              <span className="rounded-md border border-white/15 bg-white/10 px-2 py-0.5 font-semibold text-white/95 tabular-nums backdrop-blur-sm">
                Innings {inningsNo}
              </span>
            )}
            {target !== null && (
              <span className="rounded-md border border-amber-300/45 bg-amber-400/20 px-2 py-0.5 font-bold text-amber-100 tabular-nums backdrop-blur-sm">
                Target {target}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {socketState === "connected" ? (
              <StatusPill state="LIVE" label={connection.label} />
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold backdrop-blur-sm ${connection.pillClass}`}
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
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-white/25 bg-white/12 px-3 text-xs font-semibold text-white backdrop-blur-sm transition-colors hover:border-white/40 hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
              >
                Reconnect
              </button>
            )}
          </div>
        </div>

        {/* Keep the match identity and score together at every viewport width. */}
        <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:gap-5">
          <div className="min-w-0">
            {match ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                    <TeamCrest
                      shortName={match.homeTeam.shortName}
                      size="md"
                      className="ring-2 ring-white/30 shadow-sm"
                    />
                    <span className="max-w-[22vw] truncate text-xs font-bold tracking-wider text-white sm:max-w-none">
                      {match.homeTeam.shortName}
                    </span>
                  </div>
                  <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-white/75">
                    vs
                  </span>
                  <div className="flex items-center gap-2">
                    <TeamCrest
                      shortName={match.awayTeam.shortName}
                      size="md"
                      className="ring-2 ring-white/30 shadow-sm"
                    />
                    <span className="max-w-[22vw] truncate text-xs font-bold tracking-wider text-white sm:max-w-none">
                      {match.awayTeam.shortName}
                    </span>
                  </div>
                </div>
                <h1 className="mt-2 break-words text-lg font-extrabold tracking-tight text-white sm:text-2xl">
                  {match.homeTeam.name}{" "}
                  <span className="font-normal text-white/60">vs</span>{" "}
                  {match.awayTeam.name}
                </h1>
                {battingTeam && (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-emerald-300/30 bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-100">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-emerald-300"
                    />
                    Batting: {battingTeam.name} ({battingTeam.shortName})
                  </p>
                )}
              </>
            ) : (
              <h1 className="break-words text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Match centre
              </h1>
            )}
          </div>

          <div className="flex min-w-0 items-end justify-between gap-3 border-t border-white/15 pt-3 sm:flex-col sm:items-end sm:gap-1 sm:border-0 sm:pt-0">
            <div className="flex min-w-0 items-baseline gap-2.5">
              {(isWicketFlash || isBoundaryFlash) && (
                <span
                  aria-live="polite"
                  className={`shrink-0 self-center rounded-md px-2 py-0.5 text-xs font-black uppercase tracking-wider shadow-sm ${
                    isWicketFlash
                      ? "bg-rose-500 text-white"
                      : displayBall?.batRuns === 6
                        ? "bg-amber-300 text-slate-950"
                        : "bg-[var(--brand)] text-slate-950"
                  }`}
                >
                  {isWicketFlash
                    ? "WICKET!"
                    : displayBall?.batRuns === 6
                      ? "SIX!"
                      : "FOUR!"}
                </span>
              )}
              <span className="text-[clamp(2.5rem,10vw,4.5rem)] font-black leading-none tracking-tight text-white tabular-nums drop-shadow-sm">
                {score ? `${score.runs}/${score.wickets}` : "0/0"}
              </span>
              <span className="shrink-0 rounded-md border border-white/15 bg-black/20 px-2 py-0.5 text-xs font-bold text-emerald-100 tabular-nums backdrop-blur-sm sm:text-sm">
                {score ? score.overs : "0.0"} ov
              </span>
            </div>
            <p className="shrink-0 text-xs font-semibold uppercase tracking-wider text-emerald-100/80 tabular-nums sm:text-sm">
              CRR{" "}
              <span className="font-extrabold text-white">
                {formatRunRate(currentRunRate)}
              </span>
            </p>
          </div>
        </div>

        {/* Projected Score / Chase Target & RRR Ticker Strip */}
        {(chaseSummary !== null || projectedScore !== null) && (
          <div className="mt-4 flex flex-wrap items-start justify-between gap-2 rounded-xl border border-white/15 bg-black/25 px-3 py-2 text-xs font-semibold text-white backdrop-blur-sm sm:items-center sm:px-3.5 sm:text-sm">
            {chaseSummary !== null ? (
              <>
                <span className="min-w-0 break-words tabular-nums text-white/95">
                  {firstInnings && match && (
                    <span className="mr-3 text-emerald-100">
                      {match.homeTeam.shortName} {firstInnings.runs}/
                      {firstInnings.wickets}
                    </span>
                  )}
                  {chaseSummary.primary}
                </span>
                {chaseSummary.rrr !== null && (
                  <span className="rounded-md border border-amber-300/40 bg-amber-400/20 px-2 py-0.5 text-xs font-extrabold text-amber-100 tabular-nums">
                    RRR {chaseSummary.rrr}
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="text-emerald-100/85">
                  Projected score ({maxOvers} ov at current rate)
                </span>
                <span className="rounded-md border border-emerald-300/40 bg-emerald-400/20 px-2 py-0.5 text-xs font-extrabold text-emerald-50 tabular-nums">
                  {projectedScore}
                </span>
              </>
            )}
          </div>
        )}

        {isAdmin && match?.id === "demo" && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-100/80">
              Admin match controls
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  emitCommentaryTagline("simulate");
                  onSimulate();
                }}
                disabled={adminControlsDisabled || simulating || restarting}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-white px-4 text-sm font-bold text-emerald-950 shadow-sm transition-colors hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {simulating ? "Simulating…" : "Simulate ball"}
              </button>
              <button
                type="button"
                onClick={onRestart}
                disabled={adminControlsDisabled || simulating || restarting}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-rose-300/60 bg-rose-950/60 px-4 text-sm font-bold text-rose-100 transition-colors hover:bg-rose-900/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {restarting ? "Restarting…" : "Restart match"}
              </button>
            </div>
          </div>
        )}

        {isAdmin && (simulateError || restartError) && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-rose-300/50 bg-rose-950/60 px-3.5 py-2.5 text-sm font-medium text-rose-100 backdrop-blur-sm"
          >
            {restartError ?? simulateError}
          </div>
        )}
        {isAdmin && restartSuccess && (
          <p
            role="status"
            className="mt-3 text-sm font-medium text-emerald-100"
          >
            {restartSuccess}
          </p>
        )}

        {/* Recent 12 balls tactile ribbon */}
        <div className="mt-4 border-t border-white/15 pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-100/85">
              Recent balls <span className="sr-only">newest first</span>
            </span>
            {stripBalls.length > 0 && (
              <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white/90 tabular-nums">
                Last {stripBalls.length}
              </span>
            )}
          </div>

          {stripBalls.length === 0 ? (
            <p className="mt-2 text-xs font-medium text-emerald-100/75">
              Waiting for first ball of the match…
            </p>
          ) : (
            <ol
              aria-label="Recent deliveries, newest first"
              className="scrollbar-hide mt-2.5 flex items-center gap-2 overflow-x-auto pb-1"
            >
              {stripBalls.map((ball) => {
                const label = describeBall(ball);
                return (
                  <li key={ball.seq} className="shrink-0" title={label}>
                    <span className="sr-only">{label}</span>
                    <span aria-hidden="true">
                      <BallCircle
                        label={formatBallBadge(ball)}
                        variant={getBallCircleVariant(ball)}
                        className="h-9! min-w-9 w-auto! px-2 shadow-md"
                      />
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}
