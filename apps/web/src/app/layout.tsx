import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AuthNav } from "../components/auth-nav";
import { AppBottomNav } from "../components/app-bottom-nav";
import { AuthProvider } from "../components/auth-provider";
import { CommentaryToast } from "../components/commentary-toast";
import { PwaRegister } from "../components/pwa-register";
import { ThemeProvider } from "../components/theme-provider";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.twelfthman.tech"),
  title: "Twelfthman — You're in the game.",
  description:
    "You're in the game. Live ball-by-ball cricket match centre with AI.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "Twelfthman — You're in the game.",
    description:
      "You're in the game. Live ball-by-ball cricket match centre with AI.",
    url: "/",
    siteName: "Twelfthman",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Twelfthman — You're in the game.",
    description:
      "You're in the game. Live ball-by-ball cricket match centre with AI.",
  },
  manifest: "/manifest.webmanifest",
  icons: [{ url: "/icon.svg", type: "image/svg+xml" }],
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#080f1c" },
  ],
};

// Synchronously apply stored theme before hydration to avoid flash of wrong theme.
const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("krikbuzz:theme");if(t==="light"){document.documentElement.classList.remove("dark");}else{document.documentElement.classList.add("dark");}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] antialiased">
        <PwaRegister />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-emerald-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:outline-2 focus:outline-offset-2 focus:outline-emerald-400 dark:focus:bg-emerald-400 dark:focus:text-slate-950"
        >
          Skip to main content
        </a>
        <ThemeProvider>
          <AuthProvider>
            <AuthNav />
            <div className="app-screen">{children}</div>
            <AppBottomNav />
          </AuthProvider>
          <CommentaryToast />
        </ThemeProvider>
      </body>
    </html>
  );
}
