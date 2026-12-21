import { HomeAuthCta } from "../components/home-auth-cta";
import { MatchList } from "../components/match-list";
import { ConnectionStatus } from "./connection-status";

export default function Home() {
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-10"
    >
      <header className="mb-6">
        <p className="text-sm font-semibold tracking-wide text-emerald-400">
          Krikbuzz Live
        </p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-slate-100 sm:text-4xl">
          Live matches
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-300 sm:text-base">
          Follow ball-by-ball updates in real time without refreshing.
        </p>
      </header>

      <MatchList />

      <div className="mt-6">
        <HomeAuthCta />
      </div>

      <ConnectionStatus />
    </main>
  );
}
