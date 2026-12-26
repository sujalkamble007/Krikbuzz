import Link from "next/link";

export function HomeBanner() {
  return (
    <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
      <div className="mx-auto w-full max-w-6xl px-3 py-6 sm:px-5 sm:py-9">
        <div className="reference-card relative overflow-hidden px-4 py-6 sm:px-7 sm:py-8">
          <div className="pointer-events-none absolute -right-20 -top-28 h-64 w-64 rounded-full bg-[var(--brand)]/10 blur-3xl" />
          <p className="relative text-xs font-bold uppercase tracking-[0.2em] text-[var(--brand)]">
            Krikbuzz <span className="text-[var(--text-secondary)]">Live</span>
          </p>
          <div className="relative mt-3 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <h1 className="max-w-xl text-[clamp(2rem,5vw,4rem)] font-bold leading-[0.98] tracking-[-0.05em]">
                Every ball. <span className="text-[var(--brand)]">Every moment.</span>
              </h1>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                Follow the live score, predict the next over and stay close to the fan conversation.
              </p>
            </div>
            <Link
              href="/matches/demo"
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-3 rounded-full bg-[var(--brand)] px-5 text-sm font-bold text-slate-950 transition-transform hover:scale-[1.02]"
            >
              Open live match
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M2 10h15m-6-6 6 6-6 6" />
              </svg>
            </Link>
          </div>
          <div className="reference-scroll-strip relative mt-6 border-t border-[var(--border-subtle)] pt-4" aria-label="Quick access">
            <Link href="/matches/demo" className="reference-chip">Live match</Link>
            <Link href="/matches/demo?view=predictions" className="reference-chip">Prediction arena</Link>
            <Link href="/matches/demo?view=chat" className="reference-chip">Fan zone</Link>
            <Link href="/matches/demo?view=ask" className="reference-chip">Ask the match</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
