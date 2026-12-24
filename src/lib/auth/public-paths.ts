// /assets holds brand images only. public/media (private exam audio) stays behind the gate.
// /api/cron is guarded by CRON_SECRET in the route itself.
// /api/mcp is called by Claude's servers, which have no session; the route checks its own key.
const PUBLIC_PREFIXES = ["/api/auth", "/api/cron", "/api/mcp", "/assets", "/login"];
// Exact matches only: as a prefix, "/" would open every path.
// /opengraph-image is the generated share image; link-preview crawlers have no session.
// /manifest.webmanifest: browsers fetch it without cookies, even for signed-in users.
const PUBLIC_PAGES = ["/", "/opengraph-image", "/manifest.webmanifest"];

export function isPublicPath(pathname: string): boolean {
  return (
    PUBLIC_PAGES.includes(pathname) ||
    PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  );
}
