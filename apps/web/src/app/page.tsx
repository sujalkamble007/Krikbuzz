import { HomeAuthCta } from "../components/home-auth-cta";
import { ConnectionStatus } from "./connection-status";

export default function Home() {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-[calc(100vh-61px)] w-full max-w-xl flex-col justify-center px-4 py-10 sm:px-6 sm:py-12"
    >
      <p className="text-sm font-semibold tracking-wide text-emerald-400">
        Krikbuzz Live
      </p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-100 sm:text-4xl">
        Match centre
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
        The live match feed is being prepared.
      </p>
      <HomeAuthCta />
      <ConnectionStatus />
    </main>
  );
}
