"use client";

import { useState } from "react";

const CREST_PALETTES = [
  "bg-gradient-to-br from-emerald-500 to-emerald-700 text-white ring-emerald-300/70 dark:from-emerald-500/90 dark:to-emerald-800 dark:text-emerald-50 dark:ring-emerald-300/40",
  "bg-gradient-to-br from-sky-500 to-blue-700 text-white ring-sky-300/70 dark:from-sky-500/90 dark:to-blue-800 dark:text-sky-50 dark:ring-sky-300/40",
  "bg-gradient-to-br from-amber-400 to-orange-600 text-white ring-amber-300/70 dark:from-amber-500/90 dark:to-orange-700 dark:text-amber-50 dark:ring-amber-300/40",
  "bg-gradient-to-br from-violet-500 to-indigo-700 text-white ring-violet-300/70 dark:from-violet-500/90 dark:to-indigo-800 dark:text-violet-50 dark:ring-violet-300/40",
  "bg-gradient-to-br from-rose-500 to-red-700 text-white ring-rose-300/70 dark:from-rose-500/90 dark:to-red-800 dark:text-rose-50 dark:ring-rose-300/40",
  "bg-gradient-to-br from-teal-500 to-slate-700 text-white ring-teal-300/70 dark:from-teal-500/90 dark:to-slate-800 dark:text-teal-50 dark:ring-teal-300/40",
] as const;

function hashShortName(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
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
  const safeImg = img && isSafeHttpUrl(img) ? img : null;
  const showImage = Boolean(safeImg && safeImg !== failedSrc);

  if (showImage && safeImg) {
    return (
      <span
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white shadow-xs ring-1 ring-slate-200/90 dark:bg-slate-900 dark:ring-slate-600/80 ${sizeClass} ${className}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={safeImg}
          alt={shortName}
          loading="lazy"
          onError={() => setFailedSrc(safeImg)}
          className="h-full w-full object-contain p-0.5"
        />
      </span>
    );
  }

  return (
    <span
      aria-label={shortName}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-extrabold tracking-tight shadow-xs ring-1 ${palette} ${sizeClass} ${className}`}
    >
      {label}
    </span>
  );
}

const FORMAT_PILL_CLASSES: Record<string, string> = {
  T20: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300",
  T20I: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300",
  ODI: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-300",
  TEST: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300",
  T5: "border-purple-200 bg-purple-50 text-purple-800 dark:border-purple-500/35 dark:bg-purple-500/15 dark:text-purple-300",
};

export interface FormatPillProps {
  format: string;
  className?: string;
}

export function FormatPill({ format, className = "" }: FormatPillProps) {
  const normalized = format.trim().toUpperCase() || "MATCH";
  const toneClass =
    FORMAT_PILL_CLASSES[normalized] ??
    "border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]";
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider leading-none ${toneClass} ${className}`}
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
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-red-200/90 bg-red-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-700 shadow-xs dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-300 ${className}`}
      >
        <span
          className="live-ring h-2 w-2 rounded-full bg-red-600 dark:bg-red-400"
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
  dot: "border-slate-200/90 bg-slate-100 text-slate-500 shadow-inner dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-400",
  run: "border-emerald-200/90 bg-gradient-to-b from-white to-slate-100 text-slate-900 shadow-xs dark:border-emerald-500/30 dark:from-slate-700 dark:to-slate-800 dark:text-slate-100",
  four: "border-sky-500 bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow-xs ring-1 ring-inset ring-white/25 dark:border-sky-400 dark:from-sky-400 dark:to-blue-600",
  six: "border-amber-300/80 bg-gradient-to-b from-purple-500 to-violet-700 text-white shadow-xs ring-2 ring-amber-300/70 dark:border-amber-300/80 dark:from-purple-500 dark:to-violet-700 dark:ring-amber-300/65",
  wicket:
    "border-red-500 bg-gradient-to-b from-red-500 to-rose-700 text-white shadow-xs ring-1 ring-inset ring-white/25 dark:border-red-400 dark:from-red-500 dark:to-rose-700",
  extra:
    "border-amber-300 bg-gradient-to-b from-amber-50 to-amber-100 text-amber-900 shadow-xs dark:border-amber-500/45 dark:from-amber-500/20 dark:to-amber-600/20 dark:text-amber-200",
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
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-extrabold tabular-nums leading-none ${BALL_VARIANT_CLASSES[variant]} ${className}`}
    >
      {label}
    </span>
  );
}

export interface PaginationControlsProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  className?: string;
}

function buildPageItems(
  currentPage: number,
  totalPages: number,
): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const pages: Array<number | "ellipsis"> = [1];
  const windowStart = Math.max(2, currentPage - 1);
  const windowEnd = Math.min(totalPages - 1, currentPage + 1);

  if (windowStart > 2) {
    pages.push("ellipsis");
  }

  for (let page = windowStart; page <= windowEnd; page++) {
    pages.push(page);
  }

  if (windowEnd < totalPages - 1) {
    pages.push("ellipsis");
  }

  pages.push(totalPages);
  return pages;
}

export function PaginationControls({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  className = "",
}: PaginationControlsProps) {
  if (totalItems <= 0) {
    return null;
  }

  const safeTotalPages = Math.max(1, totalPages);
  const safeCurrentPage = Math.min(Math.max(1, currentPage), safeTotalPages);
  const startItem = (safeCurrentPage - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, safeCurrentPage * pageSize);
  const items = buildPageItems(safeCurrentPage, safeTotalPages);

  return (
    <nav
      aria-label="Pagination"
      className={`flex flex-col items-center justify-between gap-3 sm:flex-row ${className}`}
    >
      <p className="text-sm text-[var(--text-secondary)] tabular-nums">
        Showing{" "}
        <span className="font-semibold text-[var(--text-primary)]">
          {startItem}–{endItem}
        </span>{" "}
        of{" "}
        <span className="font-semibold text-[var(--text-primary)]">
          {totalItems}
        </span>{" "}
        {totalItems === 1 ? "match" : "matches"}
      </p>

      {safeTotalPages > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            disabled={safeCurrentPage <= 1}
            onClick={() => onPageChange(safeCurrentPage - 1)}
            aria-label="Previous page"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--text-primary)] transition hover:border-emerald-500/50 hover:bg-[var(--bg-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Prev
          </button>

          {items.map((item, idx) =>
            item === "ellipsis" ? (
              <span
                key={`ellipsis-${idx}`}
                aria-hidden="true"
                className="inline-flex min-h-[44px] min-w-[32px] select-none items-center justify-center text-sm font-semibold text-[var(--text-muted)]"
              >
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                aria-current={item === safeCurrentPage ? "page" : undefined}
                aria-label={`Page ${item}`}
                onClick={() => onPageChange(item)}
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border px-3 text-sm font-semibold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  item === safeCurrentPage
                    ? "border-emerald-600 bg-emerald-600 text-white shadow-xs dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-emerald-500/50 hover:bg-[var(--bg-subtle)]"
                }`}
              >
                {item}
              </button>
            ),
          )}

          <button
            type="button"
            disabled={safeCurrentPage >= safeTotalPages}
            onClick={() => onPageChange(safeCurrentPage + 1)}
            aria-label="Next page"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--text-primary)] transition hover:border-emerald-500/50 hover:bg-[var(--bg-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Next
          </button>
        </div>
      )}
    </nav>
  );
}
