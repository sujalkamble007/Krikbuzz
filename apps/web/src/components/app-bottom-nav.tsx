"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type MouseEvent } from "react";

const destinations = [
  { label: "Home", view: null },
  { label: "Live", view: "live" },
  { label: "Predict", view: "predictions" },
  { label: "Fans", view: "chat" },
  { label: "Ask AI", view: "ask" },
] as const;

function NavIcon({ label }: { label: (typeof destinations)[number]["label"] }) {
  const paths = {
    Home: (
      <>
        <path d="m3 10 9-7 9 7" />
        <path d="M5 9v11h14V9" />
        <path d="M9 20v-6h6v6" />
      </>
    ),
    Live: (
      <>
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="2" />
        <path d="M12 2v2M12 20v2M2 12h2M20 12h2" />
      </>
    ),
    Predict: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M8 12h8M12 8v8" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    Fans: (
      <>
        <path d="M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1" />
        <circle cx="9" cy="7" r="3" />
        <path d="M22 20v-1a4 4 0 0 0-3-3.87M16 4.13a3 3 0 0 1 0 5.74" />
      </>
    ),
    "Ask AI": (
      <>
        <path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z" />
        <path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z" />
      </>
    ),
  } as const;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[label]}
    </svg>
  );
}

export function AppBottomNav() {
  const pathname = usePathname();
  const [view, setView] = useState("live");

  useEffect(() => {
    const sync = () =>
      setView(
        new URLSearchParams(window.location.search).get("view") ?? "live",
      );
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("twelfthman:match-view", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("twelfthman:match-view", sync);
    };
  }, [pathname]);

  if (
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname.startsWith("/operator")
  )
    return null;

  function activate(
    event: MouseEvent<HTMLAnchorElement>,
    nextView: string | null,
    href: string,
  ) {
    if (!nextView || !pathname.startsWith("/matches/")) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    if (window.location.pathname + window.location.search === href) return;
    window.history.pushState(null, "", href);
    window.dispatchEvent(new Event("twelfthman:match-view"));
  }

  const currentMatchId = pathname.startsWith("/matches/")
    ? pathname.split("/")[2] || "demo"
    : "demo";

  return (
    <nav className="app-bottom-nav" aria-label="Main navigation">
      {destinations.map(({ label, view: nextView }) => {
        const href =
          nextView === null
            ? "/"
            : nextView === "live"
              ? `/matches/${currentMatchId}`
              : `/matches/${currentMatchId}?view=${nextView}`;
        const selected =
          nextView === null
            ? pathname === "/"
            : pathname.startsWith("/matches/") &&
              (view === nextView ||
                (nextView === "live" &&
                  (view === "scorecard" ||
                    view === "teams" ||
                    view === "leaderboard")));
        return (
          <Link
            key={label}
            href={href}
            onClick={(event) => activate(event, nextView, href)}
            aria-current={selected ? "page" : undefined}
            className="app-bottom-nav__item"
          >
            <span aria-hidden="true" className="app-bottom-nav__icon">
              <NavIcon label={label} />
            </span>
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
