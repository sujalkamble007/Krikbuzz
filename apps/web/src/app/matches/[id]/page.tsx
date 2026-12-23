import { MatchCentre } from "../../../components/match-centre";

interface MatchPageProps {
  params: Promise<{ id: string }>;
}

export default async function MatchPage({ params }: MatchPageProps) {
  const { id } = await params;

  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 pb-8">
      <MatchCentre key={id} matchId={id} />
    </main>
  );
}
