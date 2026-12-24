import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next 16.4+ writes an "upgrade reminders" block into AGENTS.md on `next dev` and stops
  // agent-run dev/build commands to suggest upgrades. Upgrades are planned by hand here.
  experimental: { agentUpgrade: false },
  // pdf-parse (pdfjs-dist) resolves its worker file at runtime — bundling breaks it;
  // @napi-rs/canvas is its native DOMMatrix polyfill (see src/lib/pdf/extract.ts)
  serverExternalPackages: ["pdf-parse", "@napi-rs/canvas"],
  // …and file tracing can't see that runtime path, so ship the package's dist as-is.
  // Only the quiz pages load it (PDF import in src/lib/actions/quiz.ts); keys match
  // as substrings, so "/quiz" covers /quiz and /quiz/[setId].
  outputFileTracingIncludes: { "/quiz": ["./node_modules/pdf-parse/dist/**"] },
  // Phone access over the LAN (`npm run dev:lan`). Next blocks dev-only assets
  // and endpoints requested from an origin other than the one the server was
  // started with, so the Mac's LAN address has to be listed here or /_next and
  // HMR fail while the page itself loads. DHCP may hand out a different address
  // — update this when it does. Dev-only: `next build` ignores it.
  allowedDevOrigins: ["192.168.2.66"],
  // The public demo became the landing page at / (2026-10).
  async redirects() {
    return [
      { source: "/demo", destination: "/", permanent: true },
      // Top-navigation IA: the Training and TCF hubs were replaced by skill pages.
      // The `has` rule must come first; query strings pass through.
      { source: "/training", destination: "/today", permanent: true },
      { source: "/tcf", has: [{ type: "query", key: "skill", value: "reading" }], destination: "/reading", permanent: true },
      { source: "/tcf", destination: "/listening", permanent: true },
    ];
  },
  // Baseline hardening. No full CSP: only frame-ancestors, which blocks framing
  // (clickjacking) without touching Next's inline scripts. Speaking needs the mic.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), geolocation=(), payment=(), microphone=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
