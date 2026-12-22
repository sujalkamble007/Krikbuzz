"use client";

import { useState } from "react";

const CREST_PALETTES = [
  "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30",
  "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/30",
  "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30",
  "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/30",
  "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30",
  "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-700/40 dark:text-slate-200 dark:ring-slate-600/50",
] as const;

function hashShortName(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

const CREST_SIZE_CLASSES = {
  sm: "h-7 w-7 text-[10px]",
  md: "h-9 w-9 text-xs",
  lg: "h-12 w-12 text-sm",
} as const;

export interface TeamCrestProps {
  shortName: string;
  img?: string | null;
  size?: keyof typeof CREST_SIZE_CLASSES;
  className?: string;
}

export function TeamCrest({
  shortName,
  img,
  size = "md",
  className = "",
}: TeamCrestProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const label = shortName.trim().slice(0, 3).toUpperCase() || "TM";
  const palette = CREST_PALETTES[hashShortName(label) % CREST_PALETTES.length];
  const sizeClass = CREST_SIZE_CLASSES[size];
  const showImage = Boolean(img && img !== failedSrc);

  if (showImage && img) {
    return (
      <span
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700 ${sizeClass} ${className}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={img}
          alt={shortName}
          loading="lazy"
          onError={() => setFailedSrc(img)}
          className="h-full w-full object-contain p-0.5"
        />
      </span>
    );
  }

  return (
    <span
      aria-label={shortName}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-bold tracking-tight ring-1 ${palette} ${sizeClass} ${className}`}
    >
      {label}
    </span>
  );
}

export interface FormatPillProps {
  format: string;
  className?: string;
}

export function FormatPill({ format, className = "" }: FormatPillProps) {
  const normalized = format.trim().toUpperCase() || "MATCH";
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] ${className}`}
    >
      {normalized}
    </span>
  );
}

export type MatchStatusState = "LIVE" | "UPCOMING" | "RECENT";

export interface StatusPillProps {
  state: MatchStatusState | string;
  label?: string;
  className?: string;
}

export function StatusPill({ state, label, className = "" }: StatusPillProps) {
  const normalized = state.trim().toUpperCase();
  const displayLabel = label ?? (normalized || "STATUS");

  if (normalized === "LIVE") {
    return (
      <span
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-red-700 dark:border-red-500/35 dark:bg-red-500/15 dark:text-red-300 ${className}`}
      >
        <span
          className="h-1.5 w-1.5 rounded-full bg-red-600 animate-pulse motion-reduce:animate-none dark:bg-red-400"
          aria-hidden="true"
        />
        {displayLabel}
      </span>
    );
  }

  if (normalized === "UPCOMING") {
    return (
      <span
        className={`inline-flex shrink-0 items-center rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-sky-700 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-300 ${className}`}
      >
        {displayLabel}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)] ${className}`}
    >
      {displayLabel}
    </span>
  );
}

export type BallCircleVariant =
  "dot" | "run" | "four" | "six" | "wicket" | "extra";

const BALL_VARIANT_CLASSES: Record<BallCircleVariant, string> = {
  dot: "border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-400",
  run: "border-slate-300 bg-white text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100",
  four: "border-sky-600 bg-sky-600 text-white dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950",
  six: "border-violet-600 bg-violet-600 text-white dark:border-violet-500 dark:bg-violet-500 dark:text-white",
  wicket:
    "border-red-600 bg-red-600 text-white dark:border-red-500 dark:bg-red-500 dark:text-white",
  extra:
    "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300",
};

export interface BallCircleProps {
  label: string;
  variant: BallCircleVariant;
  className?: string;
}

export function BallCircle({
  label,
  variant,
  className = "",
}: BallCircleProps) {
  return (
    <span
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums leading-none ${BALL_VARIANT_CLASSES[variant]} ${className}`}
    >
      {label}
    </span>
  );
}
