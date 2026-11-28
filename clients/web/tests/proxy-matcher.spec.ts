import { expect, test } from "@playwright/test";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config } from "../src/proxy";

test("API endpoints and static assets bypass nonce generation", () => {
  for (const url of ["/api/auth/get-session", "/api/execution/status", "/api", "/icons/icon-192.png", "/instruments/mint.webp", "/Seametry%20meta%20flyer.png", "/fonts/ui.woff2", "/_next/static/chunks/app.js", "/_next/image?url=x", "/favicon.ico", "/manifest.webmanifest"]) {
    expect(unstable_doesMiddlewareMatch({ config, url }), url).toBe(false);
  }
});

test("documents, including a mirrored SVG, are served under the nonce policy", () => {
  for (const url of ["/", "/docs", "/docs/how-it-works", "/app", "/app/instruments/mint", "/admin", "/sign-in", "/a-route-that-is-not-registered", "/logo.svg", "/instruments/SPCXxcqXj6e5dJDVNovHN8744zkbhM2bYudU45BimGb.svg"]) {
    expect(unstable_doesMiddlewareMatch({ config, url }), url).toBe(true);
  }
});
