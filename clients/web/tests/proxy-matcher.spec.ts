import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { perRequestPaths } from "../src/lib/content-security-policy";
import { config } from "../src/proxy";

const reachesProxy = (url: string) => unstable_doesMiddlewareMatch({ config, url });

test("API endpoints, static files and built pages never start the proxy", () => {
  for (const url of [
    "/api/auth/get-session", "/api/execution/status", "/api", "/icons/icon-192.png", "/instruments/mint.webp", "/Seametry%20meta%20flyer.png", "/fonts/ui.woff2", "/_next/static/chunks/app.js", "/_next/image?url=x", "/favicon.ico", "/manifest.webmanifest", "/robots.txt",
    "/logo.svg", "/instruments/SPCXxcqXj6e5dJDVNovHN8744zkbhM2bYudU45BimGb.svg",
    "/", "/docs", "/docs/how-it-works", "/brand", "/thesis", "/research/basket-capacity", "/terms", "/privacy-policy",
    "/a-route-that-is-not-registered", "/app/no-such-page", "/admin/no-such-page", "/application", "/sign-in/more",
  ]) {
    expect(reachesProxy(url), url).toBe(false);
  }
});

test("pages with signed-in state, live data or a query are served under the nonce policy", () => {
  for (const url of ["/app", "/app/instruments/mint", "/app/alloys/storm", "/app/baskets/build", "/admin", "/admin/people/one", "/docs/the-key", "/patterns", "/sign-in", "/sign-in?next=%2Fadmin", "/unsubscribe?token=x"]) {
    expect(reachesProxy(url), url).toBe(true);
  }
});

test("the proxy's literal matcher is the list the built pages' header excludes", () => {
  expect(config.matcher.map((entry) => entry.source)).toEqual([`/(${perRequestPaths})`]);
});

// A page in neither half would answer with a policy that refuses its own
// scripts, so every page the build knows is checked, not a list kept here.
test("every page is either built once or behind the proxy, never both and never neither", () => {
  const built = Object.keys(JSON.parse(readFileSync(".next/prerender-manifest.json", "utf8")).routes);
  const pages = Object.entries<string>(JSON.parse(readFileSync(".next/app-path-routes-manifest.json", "utf8")))
    .filter(([file]) => file.endsWith("/page"))
    .map(([, route]) => route);
  expect(pages).toContain("/app/instruments/[mint]");
  for (const route of pages) {
    // The one page whose addresses are listed at build time instead.
    if (route === "/docs/[[...slug]]") continue;
    const url = route.replace(/\[[^\]]+\]/g, "value");
    expect({ route, built: built.includes(route), proxied: reachesProxy(url) }).toEqual({ route, built: !reachesProxy(url), proxied: !built.includes(route) });
  }
  expect(built).toEqual(expect.arrayContaining(["/docs", "/docs/how-it-works"]));
});
