import { HomeBanner } from "../components/home-banner";
import { MatchList } from "../components/match-list";

export default function Home() {
  return (
    <main id="main-content">
      <HomeBanner />
      <div className="mx-auto w-full max-w-6xl px-3 pt-4 pb-10 sm:px-4 sm:pt-6 sm:pb-12">
        <MatchList />
      </div>
    </main>
  );
}
