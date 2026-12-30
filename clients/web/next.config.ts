import type { NextConfig } from "next";
import { createMDX } from "fumadocs-mdx/next";
import { readFileSync } from "node:fs";
import { builtPagePolicy, perRequestPaths, svgPolicy } from "./src/lib/content-security-policy";

const contentSecurityPolicy = (value: string) => [{ key: "Content-Security-Policy", value }];

/**
 * The policy of every page built once. scripts/build.mjs builds twice and
 * names the file of script hashes for the second; a lone `next build` has
 * none, and its built pages refuse their own inline scripts, so a deployment
 * must not come from one.
 */
function builtPageHeaders() {
  // next dev renders every page per request with scripts no build has hashed.
  if (process.env.NODE_ENV === "development") return [];
  if (process.env.VERCEL && !process.env.SEAMETRY_BUILD_ID) {
    throw new Error("Deploy with `npm run build`, not `next build`: the built pages' Content-Security-Policy needs the script hashes scripts/build.mjs collects.");
  }
  const file = process.env.SEAMETRY_SCRIPT_HASHES;
  const { "/_not-found": notFound = [], ...pages }: Record<string, string[]> = file ? JSON.parse(readFileSync(file, "utf8")) : {};
  return [
    // Any address no page answers gets the built 404, so its policy is the
    // default. A later rule for the same header replaces an earlier one.
    { source: `/((?!(?:${perRequestPaths})/?$|api(?:/|$)|_next/).*)`, headers: contentSecurityPolicy(builtPagePolicy(notFound)) },
    ...Object.entries(pages).map(([source, hashes]) => ({ source, headers: contentSecurityPolicy(builtPagePolicy(hashes)) })),
  ];
}

// A page rendered per request gets its policy in src/proxy.ts, because its
// nonce belongs to one request. Everything else is set here, so built pages,
// assets and API responses can bypass the proxy.
const nextConfig: NextConfig = {
  devIndicators: false,
  // Next's own random id when nothing is set (scripts/build.mjs sets it).
  generateBuildId: () => process.env.SEAMETRY_BUILD_ID || null,
  async headers() {
    return [
      { source: "/(.*)", headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ] },
      ...builtPageHeaders(),
      { source: "/(.*).svg", headers: contentSecurityPolicy(svgPolicy) },
    ];
  },
  // The product moved into the App shell at /app on 30 September 2026. Links
  // already shared keep working. Temporary (307), not permanent: a 308 is
  // cached by browsers for good, and this layout is days old.
  redirects() {
    return [
      { source: "/allocation", destination: "/app/allocation", permanent: false },
      // The clickable Hall demo was retired on 8 October 2026; links to it
      // land on the live register, where Strike and Melt run on real Alloys.
      { source: "/hall-demo", destination: "/app/alloys", permanent: false },
      { source: "/app/hall", destination: "/app/alloys", permanent: false },
      { source: "/terminal", destination: "/app/instruments", permanent: false },
      { source: "/terminal/instruments/:mint", destination: "/app/instruments/:mint", permanent: false },
      { source: "/terminal/alloys", destination: "/app/alloys", permanent: false },
      { source: "/terminal/alloys/:address", destination: "/app/alloys/:address", permanent: false },
      // The explanation pages moved into the docs on 12 October 2026
      // (.plan/docs-site.plan.md). Temporary until Storm's read-through, for
      // the same reason as above.
      { source: "/how-it-works", destination: "/docs/how-it-works", permanent: false },
      { source: "/the-key", destination: "/docs/the-key", permanent: false },
      { source: "/papers/the-exit", destination: "/docs/papers/the-exit", permanent: false },
    ];
  },
  experimental: {
    sri: {
      algorithm: "sha256",
    },
  },
};

// Compiles the MDX under content/docs at build time (.plan/docs-site.plan.md).
// Only the content pipeline comes from Fumadocs; every element on a docs page
// is drawn by @seametry/ui, because a packaged docs theme writes inline style
// attributes the policies in src/lib/content-security-policy.ts refuse.
export default createMDX()(nextConfig);
