"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type MouseEvent } from "react";

const destinations = [
  { label: "Home", icon: "⌂", href: "/", view: null },
  { label: "Live", icon: "◉", href: "/matches/demo", view: "live" },
  { label: "Predict", icon: "◎", href: "/matches/demo?view=predictions", view: "predictions" },
  { label: "Fans", icon: "♧", href: "/matches/demo?view=chat", view: "chat" },
  { label: "Ask", icon: "✧", href: "/matches/demo?view=ask", view: "ask" },
] as const;

export function AppBottomNav() {
  const pathname = usePathname();
  const [view, setView] = useState("live");

  useEffect(() => {
    const sync = () => setView(new URLSearchParams(window.location.search).get("view") ?? "live");
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("twelfthman:match-view", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("twelfthman:match-view", sync);
    };
  }, [pathname]);

  if (pathname === "/login" || pathname === "/signup" || pathname.startsWith("/operator")) return null;

  function activate(event: MouseEvent<HTMLAnchorElement>, nextView: string | null, href: string) {
    if (!nextView || !pathname.startsWith("/matches/")) return;
    const currentMatchId = pathname.split("/")[2];
    if (currentMatchId !== "demo" || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (window.location.pathname + window.location.search === href) return;
    window.history.pushState(null, "", href);
    window.dispatchEvent(new Event("twelfthman:match-view"));
  }

  return (
    <nav className="app-bottom-nav" aria-label="Main navigation">
      {destinations.map(({ label, icon, href, view: nextView }) => {
        const selected = nextView === null ? pathname === "/" : pathname === "/matches/demo" && view === nextView;
        return (
          <Link key={label} href={href} onClick={(event) => activate(event, nextView, href)} aria-current={selected ? "page" : undefined} className="app-bottom-nav__item">
            <span aria-hidden="true" className="app-bottom-nav__icon">{icon}</span>
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
