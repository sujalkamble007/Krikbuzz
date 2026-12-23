"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  playCricketSound,
  toggleSoundEnabled,
  useSoundEnabled,
} from "../lib/cricket-fx";
import { useAuth } from "./auth-provider";
import { useTheme } from "./theme-provider";

function SunIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

function VolumeOnIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  );
}

function VolumeOffIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <line x1="22" y1="9" x2="16" y2="15" />
      <line x1="16" y1="9" x2="22" y2="15" />
    </svg>
  );
}

export function AuthNav() {
  const path = usePathname();
  const { user, loading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const soundEnabled = useSoundEnabled();

  function handleToggleSound() {
    const willEnable = !soundEnabled;
    toggleSoundEnabled();
    if (willEnable) {
      playCricketSound("click");
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
      <nav
        aria-label="Primary"
        className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-2 py-2 sm:px-4"
      >
        <Link
          href="/"
          aria-label="Twelfthman home"
          className="inline-flex min-h-[44px] min-w-0 shrink-0 items-center gap-1.5 rounded-lg transition-colors hover:text-emerald-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:hover:text-emerald-300 dark:focus-visible:outline-emerald-400"
        >
          <span
            aria-hidden="true"
            className="display-type grid h-10 w-9 place-items-center bg-[#ce1b2c] pb-1 text-2xl text-white [clip-path:polygon(50%_0,100%_12%,95%_72%,50%_100%,5%_72%,0_12%)]"
          >
            12
          </span>
          <span
            className={`display-type hidden text-xl uppercase sm:text-3xl ${user ? "min-[420px]:block" : "min-[360px]:block"}`}
          >
            Twelfthman
          </span>
        </Link>
        <div className="ml-6 mr-auto hidden items-center gap-7 text-sm font-semibold md:flex">
          {(
            [
              ["/", "Home"],
              ["/#fixtures", "Matches"],
              ["/matches/demo", "Match centre"],
            ] as const
          ).map(([href, label]) => (
            <Link
              key={href}
              href={href}
              aria-current={path === href ? "page" : undefined}
              className="flex min-h-11 items-center border-b-2 border-transparent hover:text-[var(--brand)] aria-[current=page]:border-[var(--brand)] aria-[current=page]:text-[var(--brand)]"
            >
              {label}
            </Link>
          ))}
        </div>

        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={handleToggleSound}
            aria-label={
              soundEnabled ? "Mute sound effects" : "Unmute sound effects"
            }
            aria-pressed={soundEnabled}
            title={
              soundEnabled
                ? "Sound on (click to mute)"
                : "Sound muted (click to unmute)"
            }
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:focus-visible:outline-emerald-400"
          >
            {soundEnabled ? <VolumeOnIcon /> : <VolumeOffIcon />}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            title={isDark ? "Switch to light mode" : "Switch to dark mode"}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:focus-visible:outline-emerald-400"
          >
            {isDark ? <SunIcon /> : <MoonIcon />}
          </button>

          {loading ? (
            <div
              className="h-9 w-14 rounded-lg bg-[var(--bg-subtle)] sm:w-24"
              aria-hidden="true"
            />
          ) : user ? (
            <>
              <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                <span className="hidden max-w-[120px] truncate text-sm font-medium text-[var(--text-primary)] sm:block md:max-w-[180px]">
                  {user.name}
                </span>
                {user.role === "admin" ? (
                  <Link
                    href="/matches/demo"
                    aria-label="Admin — open match controls"
                    title="Open admin match controls"
                    className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
                  >
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700 underline-offset-2 hover:underline dark:border-emerald-400/50 dark:bg-emerald-500/15 dark:text-emerald-300">
                      Admin
                    </span>
                  </Link>
                ) : (
                  <span className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                    Fan
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={logout}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:focus-visible:outline-emerald-400 sm:px-3 sm:text-sm"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 dark:focus-visible:outline-emerald-400 sm:px-3 sm:text-sm"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="hidden sm:inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-[var(--action)] px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#a41522] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500  dark:focus-visible:outline-emerald-400 sm:px-3 sm:text-sm"
              >
                Sign up
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
