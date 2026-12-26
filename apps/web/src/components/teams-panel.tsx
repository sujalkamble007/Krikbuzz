"use client";

import { useState } from "react";
import type { MatchSummaryDto } from "../lib/matches-client";
import type { ScorecardSquad } from "../lib/scorecard-client";

interface TeamsPanelProps {
  match: MatchSummaryDto;
  squads: { home: ScorecardSquad; away: ScorecardSquad } | null;
  loading: boolean;
}

const PLAYER_AVATAR_URLS: Readonly<Record<string, string>> = {
  // England XI (fourth Test) — bundled locally from Wikimedia Commons (CC)
  "zak crawley": "/players/zak-crawley.jpg",
  "ben duckett": "/players/ben-duckett.jpg",
  "jacob bethell": "/players/jacob-bethell.png",
  "joe root": "/players/joe-root.jpg",
  "harry brook": "/players/harry-brook.jpg",
  "ben stokes": "/players/ben-stokes.jpg",
  "jamie smith": "/players/jamie-smith.jpg",
  "will jacks": "/players/will-jacks.jpg",
  "gus atkinson": "/players/gus-atkinson.png",
  "brydon carse": "/players/brydon-carse.jpg",
  "josh tongue": "/players/josh-tongue.png",
  // Australia XI (fourth Test) — bundled locally from Wikimedia Commons (CC)
  "travis head": "/players/travis-head.jpg",
  "jake weatherald": "/players/jake-weatherald.jpg",
  "jack clayton": "/players/jack-clayton.jpg",
  "steve smith": "/players/steve-smith.jpg",
  "cameron green": "/players/cameron-green.jpg",
  "josh inglis": "/players/josh-inglis.jpg",
  "alex carey": "/players/alex-carey.jpg",
  "pat cummins": "/players/pat-cummins.jpg",
  "todd murphy": "/players/todd-murphy.jpg",
  "scott boland": "/players/scott-boland.jpg",
  "josh hazlewood": "/players/josh-hazlewood.jpg",
};

export function PlayerAvatar({
  name,
  avatarClassName = "bg-slate-700 text-slate-100 ring-white/20",
  sizeClassName = "h-16 w-16 text-lg",
}: {
  name: string;
  avatarClassName?: string;
  sizeClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = PLAYER_AVATAR_URLS[name.trim().toLowerCase()];

  if (src && !failed) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={src}
        alt={name}
        width={64}
        height={64}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`shrink-0 rounded-full bg-white/95 object-cover object-top ring-2 ${sizeClassName} ${avatarClassName}`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full font-extrabold tracking-wide ring-2 ${sizeClassName} ${avatarClassName}`}
    >
      {getInitials(name)}
    </div>
  );
}

function getTeamFlag(teamId: string): string {
  switch (teamId.toLowerCase()) {
    case "eng":
      return "🏴󠁧󠁢󠁥󠁮󠁧󠁿";
    case "aus":
      return "🇦🇺";
    case "ind":
      return "🇮🇳";
    case "pak":
      return "🇵🇰";
    case "nz":
      return "🇳🇿";
    case "sa":
      return "🇿🇦";
    case "sl":
      return "🇱🇰";
    case "wi":
      return "🏏";
    case "ban":
      return "🇧🇩";
    case "afg":
      return "🇦🇫";
    default:
      return "🏏";
  }
}

function getTeamTheme(teamId: string): { card: string; avatar: string } {
  switch (teamId.toLowerCase()) {
    case "eng":
    case "ind":
      return {
        card: "bg-[#0c1d4a] border-[#1c3370] text-white",
        avatar: "bg-[#19306e] text-sky-100 ring-[#3858a8]",
      };
    case "aus":
      return {
        card: "bg-[#4a3d17] border-[#6b5923] text-white",
        avatar: "bg-[#61501d] text-amber-100 ring-[#998033]",
      };
    default:
      return {
        card: "bg-slate-800 border-slate-700 text-white",
        avatar: "bg-slate-700 text-slate-100 ring-slate-500",
      };
  }
}

function formatShortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length < 2) return fullName;
  const first = parts[0] ?? "";
  const rest = parts.slice(1).join(" ");
  return `${first.charAt(0).toUpperCase()} ${rest}`;
}

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0] ?? "?").slice(0, 2).toUpperCase();
  const first = parts[0]?.charAt(0) ?? "";
  const last = parts[parts.length - 1]?.charAt(0) ?? "";
  return `${first}${last}`.toUpperCase();
}

function formatRole(role: string): string {
  return role
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export function TeamsPanel({ match, squads, loading }: TeamsPanelProps) {
  const [selectedSide, setSelectedSide] = useState<"home" | "away">("home");

  const homeTeam = squads?.home.team ?? match.homeTeam;
  const awayTeam = squads?.away.team ?? match.awayTeam;
  const activeSquad =
    selectedSide === "home" ? (squads?.home ?? null) : (squads?.away ?? null);
  const activeTeam = selectedSide === "home" ? homeTeam : awayTeam;
  const theme = getTeamTheme(activeTeam.id);

  return (
    <section
      aria-label="Playing squads"
      className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5"
    >
      <div
        role="group"
        aria-label="Select team squad"
        className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1"
      >
        {(["home", "away"] as const).map((side) => {
          const team = side === "home" ? homeTeam : awayTeam;
          const active = selectedSide === side;
          return (
            <button
              key={side}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedSide(side)}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] ${
                active
                  ? "bg-[var(--brand)] text-white shadow-sm dark:text-slate-950"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span aria-hidden="true" className="text-base leading-none">
                {getTeamFlag(team.id)}
              </span>
              <span className="truncate">{team.name}</span>
            </button>
          );
        })}
      </div>

      {loading && !activeSquad ? (
        <div
          role="status"
          aria-live="polite"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
        >
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-32 animate-pulse rounded-2xl bg-[var(--bg-subtle)]"
            />
          ))}
        </div>
      ) : !activeSquad || activeSquad.players.length === 0 ? (
        <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-8 text-center text-sm text-[var(--text-secondary)]">
          Squad information for {activeTeam.name} is unavailable right now.
        </p>
      ) : (
        <ul
          aria-label={`${activeTeam.name} squad`}
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
        >
          {activeSquad.players.map((player) => (
            <li
              key={player.id}
              className={`flex flex-col items-center rounded-2xl border px-3 py-4 text-center transition-transform ${theme.card}`}
            >
              <PlayerAvatar name={player.name} avatarClassName={theme.avatar} />
              <p className="mt-3 text-sm font-bold leading-tight text-white">
                {formatShortName(player.name)}
              </p>
              <p className="mt-0.5 text-xs text-white/75">
                {formatRole(player.role)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
