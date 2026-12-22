import type { NextConfig } from "next";
import { config as loadEnvConfig } from "dotenv";
import { resolve } from "node:path";

loadEnvConfig({ path: resolve(process.cwd(), "../../.env"), quiet: true });
const backendOrigin = process.env.BACKEND_ORIGIN ?? "http://127.0.0.1:3001";
const backend = new URL(backendOrigin);
if (
  !["http:", "https:"].includes(backend.protocol) ||
  backend.origin !== backendOrigin
) {
  throw new Error("BACKEND_ORIGIN must be an HTTP(S) origin");
}

const config: NextConfig = {
  // Vercel rewrites cannot upgrade native WebSockets, so expose HTTPS backend origin for direct WSS.
  env: {
    NEXT_PUBLIC_WS_ORIGIN:
      process.env.NEXT_PUBLIC_WS_ORIGIN ??
      (backend.protocol === "https:" ? backendOrigin : ""),
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: backendOrigin + "/api/:path*" },
      { source: "/ws", destination: backendOrigin + "/ws" },
    ];
  },
};

export default config;
