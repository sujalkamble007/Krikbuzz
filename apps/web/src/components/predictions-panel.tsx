"use client";

import Link from "next/link";
import { useState } from "react";
import type { BallEventPayload, MatchSummaryDto } from "../lib/matches-client";
import { playCricketSound } from "../lib/cricket-fx";
import { emitCommentaryTagline } from "./commentary-toast";
import {
  PREDICTION_BUCKETS,
  PredictionsApiError,
  submitPrediction,
  type PredictionBucket,
} from "../lib/predictions-client";
import { useAuth } from "./auth-provider";

export interface PredictionsPanelProps {
  matchId: string;
  match: MatchSummaryDto;
  latestBall: BallEventPayload | null;
}

const BUCKET_DESCRIPTIONS: Record<PredictionBucket, string> = {
  "0-5": "Tight over",
  "6-10": "Steady scoring",
  "11+": "Big over",
};

interface TargetOver {
  innings: number;
  over: number;
  roundNo: number | null;
}

function getTargetNextOver(
  match: MatchSummaryDto,
  latestBall: BallEventPayload | null,
): TargetOver {
  if (latestBall) {
    return {
      innings: latestBall.innings,
      over: latestBall.over + 1,
      roundNo: latestBall.roundNo,
    };
  }

  return {
    innings: match.innings?.inningsNo ?? 1,
    over: 1,
    roundNo: match.roundNo,
  };
}

function buildSubmissionKey(matchId: string, target: TargetOver): string {
  return `${matchId}:${target.roundNo ?? 0}:${target.innings}:${target.over}`;
}

export function PredictionsPanel({
  matchId,
  match,
  latestBall,
}: PredictionsPanelProps) {
  const { user, token, loading: authLoading } = useAuth();
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [submittedByKey, setSubmittedByKey] = useState<
    Record<string, PredictionBucket>
  >({});

  const target = getTargetNextOver(match, latestBall);
  const submissionKey = buildSubmissionKey(matchId, target);
  const submittedBucket = submittedByKey[submissionKey] ?? null;

  const handleSubmit = async () => {
    if (!token || !selectedBucket || submitting || submittedBucket !== null) {
      return;
    }

    playCricketSound("shot");
    emitCommentaryTagline("predict");
    setSubmitting(true);
    setErrorMessage(null);
    setErrorStatus(null);

    try {
      const saved = await submitPrediction(matchId, token, {
        innings: target.innings,
        over: target.over,
        bucket: selectedBucket,
      });
      const savedKey = buildSubmissionKey(matchId, {
        innings: saved.innings,
        over: saved.over,
        roundNo: saved.roundNo,
      });
      setSubmittedByKey((prev) => ({
        ...prev,
        [savedKey]: saved.bucket,
      }));
      setSelectedBucket(null);
    } catch (error: unknown) {
      if (error instanceof PredictionsApiError) {
        setErrorStatus(error.status);
        setErrorMessage(error.message);
      } else {
        setErrorStatus(null);
        setErrorMessage("Unable to submit prediction. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Next-over prediction
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Predict total runs scored in{" "}
            <span className="font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
              Over {target.over}
            </span>{" "}
            of{" "}
            <span className="font-semibold text-[var(--text-primary)] tabular-nums">
              Innings {target.innings}
            </span>
            .
          </p>
        </div>

        <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 tabular-nums dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300">
          Innings {target.innings} · Over {target.over}
        </span>
      </div>

      <p className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]">
        Scoring:{" "}
        <span className="font-semibold text-[var(--text-primary)] tabular-nums">
          10 pts exact · 3 pts adjacent · 0 pts miss
        </span>
        . Locks automatically on the first delivery (including wides and
        no-balls).
      </p>

      {authLoading ? (
        <div
          className="mt-5 h-24 animate-pulse rounded-xl bg-[var(--bg-subtle)]"
          aria-busy="true"
          aria-label="Checking login status"
        />
      ) : !user || !token ? (
        <div className="mt-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
          <p className="text-sm text-[var(--text-secondary)]">
            Sign in as a fan to lock in your prediction for Over{" "}
            <span className="font-medium text-[var(--text-primary)] tabular-nums">
              {target.over}
            </span>{" "}
            and climb the round leaderboard.
          </p>
          <Link
            href="/login"
            className="mt-3 inline-flex min-h-[44px] w-full shrink-0 items-center justify-center rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:bg-emerald-400 dark:text-slate-950 dark:hover:bg-emerald-300 dark:focus-visible:outline-emerald-400 sm:mt-0 sm:w-auto"
          >
            Log in to submit predictions
          </Link>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          {submittedBucket !== null && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-400/40 dark:bg-emerald-400/10 dark:text-emerald-100"
              role="status"
            >
              <span>
                Prediction locked for{" "}
                <span className="font-semibold tabular-nums">
                  Innings {target.innings}, Over {target.over}
                </span>
                .
              </span>
              <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-300 tabular-nums dark:bg-emerald-400/20 dark:text-emerald-200 dark:ring-emerald-400/50">
                Submitted: {submittedBucket} runs
              </span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className={
                errorStatus === 409
                  ? "rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-400/40 dark:bg-amber-500/10 dark:text-amber-100"
                  : "rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-100"
              }
            >
              <p className="font-medium">
                {errorStatus === 409
                  ? "Prediction unavailable"
                  : "Submission failed"}
              </p>
              <p className="mt-0.5 text-xs opacity-90">{errorMessage}</p>
            </div>
          )}

          <div
            className="grid grid-cols-3 gap-2.5 sm:gap-3"
            role="group"
            aria-label={`Run bucket options for Over ${target.over}`}
          >
            {PREDICTION_BUCKETS.map((bucket) => {
              const isSelected = selectedBucket === bucket;
              const isSubmittedChoice = submittedBucket === bucket;
              const disabled = submitting || submittedBucket !== null;

              return (
                <button
                  key={bucket}
                  type="button"
                  aria-pressed={isSelected || isSubmittedChoice}
                  disabled={disabled}
                  onClick={() => {
                    setSelectedBucket(bucket);
                    setErrorMessage(null);
                    setErrorStatus(null);
                  }}
                  className={
                    isSubmittedChoice
                      ? "flex min-h-[56px] flex-col items-center justify-center rounded-xl border border-emerald-500 bg-emerald-50 px-3 py-2.5 text-center text-emerald-900 transition-colors disabled:cursor-default dark:border-emerald-400 dark:bg-emerald-400/20 dark:text-emerald-100"
                      : isSelected
                        ? "flex min-h-[56px] flex-col items-center justify-center rounded-xl border border-emerald-600 bg-emerald-50 px-3 py-2.5 text-center text-emerald-800 ring-1 ring-emerald-500/50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-emerald-400 dark:bg-emerald-400/15 dark:text-emerald-200 dark:ring-emerald-400/50 dark:focus-visible:outline-emerald-400"
                        : "flex min-h-[56px] flex-col items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2.5 text-center text-[var(--text-primary)] transition-colors hover:border-emerald-400 hover:bg-emerald-50/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:hover:border-slate-500 dark:hover:bg-slate-800 dark:focus-visible:outline-emerald-400"
                  }
                >
                  <span className="text-base font-bold tabular-nums">
                    {bucket}
                  </span>
                  <span className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {BUCKET_DESCRIPTIONS[bucket]}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={
              submitting || selectedBucket === null || submittedBucket !== null
            }
            onClick={() => {
              void handleSubmit();
            }}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 dark:bg-emerald-400 dark:text-slate-950 dark:hover:bg-emerald-300 dark:focus-visible:outline-emerald-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-400 sm:w-auto"
          >
            {submitting
              ? "Submitting…"
              : submittedBucket !== null
                ? "Prediction submitted"
                : selectedBucket
                  ? `Submit ${selectedBucket} runs for Over ${target.over}`
                  : "Select a run bucket"}
          </button>
        </div>
      )}
    </section>
  );
}
