import { NextRequest, NextResponse } from "next/server";
import { themeBootScript } from "@seametry/ui/theme-boot";
import { noncePolicy, scriptHash } from "./lib/content-security-policy";

// The head script is one constant string on every page, so it is admitted by
// its hash. Reading a nonce for it in the root layout would make every page
// under that layout render per request, the built ones included.
const themeBootHash = scriptHash(themeBootScript);

// Only the pages rendered per request come through here
// (docs/decisions/2026-12-30-built-public-pages.md). Each gets a fresh nonce,
// with no 'unsafe-inline', as Next's own CSP guide recommends for them.
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = noncePolicy(nonce, [themeBootHash], process.env.NODE_ENV === "development");

  const requestHeaders = new Headers(request.headers);
  // Next takes the nonce for its own scripts from this request header.
  requestHeaders.set("Content-Security-Policy", csp);
  // A layout is not given its URL, and the Admin's sends a signed-out
  // visitor to sign in and back to the exact page and query they asked for.
  requestHeaders.set("x-request-path", `${request.nextUrl.pathname}${request.nextUrl.search}`);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
}

export const config = {
  matcher: [
    {
      // perRequestPaths in src/lib/content-security-policy.ts, repeated
      // because Next reads this object without running the file. Built pages,
      // static files (SVG included) and JSON endpoints never start the proxy.
      source: "/(app(?:/(?:allocation|compose|positions|(?:alloys|baskets|instruments)(?:/[^/]+)?))?|admin(?:/(?:activity|funnel|opt-ins|sources|system|wallets|people(?:/[^/]+)?))?|docs/the-key|patterns|sign-in|unsubscribe)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
