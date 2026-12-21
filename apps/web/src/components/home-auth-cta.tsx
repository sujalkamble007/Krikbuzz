"use client";

import Link from "next/link";
import { useAuth } from "./auth-provider";

export function HomeAuthCta() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/90 p-4 sm:p-5">
        <div className="h-5 w-40 rounded bg-slate-800/80" aria-hidden="true" />
      </section>
    );
  }

  if (user) {
    return (
      <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/90 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-300">Signed in as</p>
            <p className="mt-0.5 truncate text-base font-semibold text-slate-100">
              {user.name}
            </p>
          </div>
          <span
            className={
              user.role === "admin"
                ? "shrink-0 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-300"
                : "shrink-0 rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-slate-300"
            }
          >
            {user.role}
          </span>
        </div>
      </section>
    );
  }

  return (
    <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/90 p-4 sm:p-5">
      <p className="text-sm text-slate-300">
        Sign in to make next-over predictions and join live fan chat when match
        features go live.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link
          href="/login"
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-700 bg-slate-950 px-4 text-sm font-medium text-slate-100 transition-colors hover:border-slate-500 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
        >
          Log in
        </Link>
        <Link
          href="/signup"
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-400 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
        >
          Create account
        </Link>
      </div>
    </section>
  );
}
