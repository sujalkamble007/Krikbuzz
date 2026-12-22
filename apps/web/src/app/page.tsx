import { HomeAuthCta } from "../components/home-auth-cta";
import { MatchList } from "../components/match-list";
import { ConnectionStatus } from "./connection-status";

export default function Home() {
  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8"
    >
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          Match Centre
        </h1>
      </header>

      <MatchList />

      <div className="mt-7">
        <HomeAuthCta />
      </div>

      <ConnectionStatus />
    </main>
  );
}
