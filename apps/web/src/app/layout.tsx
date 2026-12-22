import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AuthNav } from "../components/auth-nav";
import { AuthProvider } from "../components/auth-provider";
import { PwaRegister } from "../components/pwa-register";
import "./globals.css";

export const metadata: Metadata = {
  title: "Krikbuzz Live",
  description: "Follow the match, ball by ball.",
  manifest: "/manifest.webmanifest",
  icons: [{ url: "/icon.svg", type: "image/svg+xml" }],
};

export const viewport: Viewport = {
  themeColor: "#10b981",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#080f1c] text-slate-100 antialiased">
        <PwaRegister />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-emerald-400 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-slate-950 focus:outline-2 focus:outline-offset-2 focus:outline-emerald-200"
        >
          Skip to main content
        </a>
        <AuthProvider>
          <AuthNav />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
