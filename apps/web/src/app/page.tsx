import { HomeAuthCta } from "../components/home-auth-cta";
import { MatchList } from "../components/match-list";
import { ConnectionStatus } from "./connection-status";

export default function Home() {
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6 sm:py-6"
    >
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            Live Match Centre
          </h1>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
            <span
              className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse motion-reduce:animate-none"
              aria-hidden="true"
            />
            On Air
          </span>
        </div>
        <p className="hidden text-xs font-medium text-[var(--text-muted)] sm:block">
          Ball-by-ball scores &amp; global fixtures
        </p>
      </header>

      <MatchList />

      <div className="mt-7">
        <HomeAuthCta />
      </div>

      <ConnectionStatus />
    </main>
  );
}
