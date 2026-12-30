import { createHash } from "node:crypto";

// Two policies share every directive but the ones that admit script and
// style. A page rendered per request carries a nonce (src/proxy.ts). A page
// built once cannot, because a nonce every visitor receives is not a nonce,
// so its header names the SHA-256 of each inline script the build wrote into
// it (next.config.ts, scripts/build.mjs).

/**
 * The paths rendered per request, as the body of one path pattern: signed-in
 * state, live data or a query decides what they show. src/proxy.ts must
 * repeat it as a literal, since Next reads a matcher without running the
 * file, and tests/proxy-matcher.spec.ts holds the two together. Every page
 * outside it is built once, so an address under /app or /admin that names no
 * page is answered by the built 404 rather than by a render.
 */
export const perRequestPaths =
  "app(?:/(?:allocation|compose|positions|(?:alloys|baskets|instruments)(?:/[^/]+)?))?|admin(?:/(?:activity|funnel|opt-ins|sources|system|wallets|people(?:/[^/]+)?))?|docs/the-key|patterns|sign-in|unsubscribe";

export function scriptHash(script: string) {
  return `'sha256-${createHash("sha256").update(script).digest("base64")}'`;
}

function policy(scriptSrc: string, styleSrc: string) {
  return [
    `default-src 'self'`,
    `script-src ${scriptSrc}`,
    `style-src ${styleSrc}`,
    `font-src 'self'`,
    `img-src 'self' data:`,
    // One named devnet RPC origin, for the Alloy pages' and Compose's direct
    // @solana/web3.js Connection calls. Not a wallet-adapter requirement: a Wallet Standard
    // extension talks to the page through an injected object, which CSP
    // never restricts. Devnet only, matching "never imply mainnet";
    // widening this to any Solana cluster, let alone any origin, would be
    // the loosening the task's own instructions say to stop and ask about.
    // The built pages carry it too: a link from one into /app changes the
    // page without a new document, so the first document's policy still holds.
    `connect-src 'self' https://api.devnet.solana.com`,
    `object-src 'none'`,
    `base-uri 'none'`,
    `frame-ancestors 'none'`,
  ].join("; ");
}

/** `inlineScripts` are the hashes of inline scripts that carry no nonce of their own. */
export function noncePolicy(nonce: string, inlineScripts: string[], isDev: boolean) {
  return policy(
    [`'self'`, `'nonce-${nonce}'`, ...inlineScripts, `'strict-dynamic'`, ...(isDev ? [`'unsafe-eval'`] : [])].join(" "),
    `'self' 'nonce-${nonce}'`,
  );
}

// No 'strict-dynamic' here: it makes a browser ignore 'self', and the built
// page's own <script src> tags have no nonce to be admitted by instead.
export function builtPagePolicy(inlineScripts: string[]) {
  return policy([`'self'`, ...inlineScripts].join(" "), `'self'`);
}

// A mirrored logo is an SVG document served from this origin. This is the
// second guard for anyone who opens one directly rather than through an img
// (server/cmd/capture/logos.go is the first).
export const svgPolicy = "default-src 'none'; base-uri 'none'; frame-ancestors 'none'";
