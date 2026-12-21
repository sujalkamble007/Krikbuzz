"use client";

import Link from "next/link";
import { useAuth } from "./auth-provider";

export function AuthNav() {
  const { user, loading, logout } = useAuth();

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#080f1c]/95 backdrop-blur">
      <nav
        aria-label="Primary"
        className="mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-3 py-2 sm:px-6"
      >
        <Link
          href="/"
          className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-2 text-sm font-semibold tracking-wide text-slate-100 transition-colors hover:text-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 sm:text-base"
        >
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400"
            aria-hidden="true"
          />
          <span>Krikbuzz Live</span>
        </Link>

        <div className="flex min-w-0 items-center gap-2">
          {loading ? (
            <div
              className="h-9 w-24 rounded-lg bg-slate-800/80"
              aria-hidden="true"
            />
          ) : user ? (
            <>
              <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                <span className="max-w-[96px] truncate text-sm font-medium text-slate-200 sm:max-w-[180px]">
                  {user.name}
                </span>
                <span
                  className={
                    user.role === "admin"
                      ? "shrink-0 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-300"
                      : "shrink-0 rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-300"
                  }
                >
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={logout}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm font-medium text-slate-100 transition-colors hover:border-slate-600 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-700 px-3 text-sm font-medium text-slate-100 transition-colors hover:border-slate-500 hover:bg-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-emerald-400 px-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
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
