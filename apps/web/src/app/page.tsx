import { HomeBanner } from "../components/home-banner";
import { MatchList } from "../components/match-list";

export default function Home() {
  return (
    <main id="main-content">
      <HomeBanner />
      <div className="mx-auto max-w-6xl px-4 pt-5 pb-12 sm:pt-6">
        <MatchList />
      </div>
    </main>
  );
}
