import Link from "next/link";

export function HomeBanner() {
  return (
    <div className="match-banner">
      <div className="relative mx-auto w-full max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
        <h1 className="display-type text-[clamp(2.5rem,5.6vw,5rem)] leading-[0.96] uppercase">
          You’re in <br className="sm:hidden" />
          the game<span className="text-[#ff4549]">.</span>
        </h1>
        <p className="mt-3 max-w-full text-sm leading-snug text-white/90 sm:max-w-[54%] sm:text-base">
          Follow every ball. Predict the next over.
        </p>
        <Link
          href="/matches/demo"
          className="mt-5 inline-flex min-h-11 items-center gap-3 rounded-lg bg-[#cc202e] px-4 text-sm font-bold text-white hover:bg-[#ab1521]"
        >
          Match centre
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M2 10h15m-6-6 6 6-6 6" />
          </svg>
        </Link>
      </div>
    </div>
  );
}
