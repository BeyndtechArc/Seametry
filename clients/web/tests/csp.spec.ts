import { test, expect, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Every route this app serves, in the two halves src/lib/content-security-policy.ts
// draws. Phase 6 adds real pages; each one joins a list here, since a route
// the design skill ships without also joining this test is a route whose CSP
// compliance was assumed, not checked. tests/proxy-matcher.spec.ts fails for
// a page in neither half.
const perRequestRoutes = [
  "/app",
  "/app/allocation",
  "/app/alloys",
  "/app/alloys/storm",
  "/app/alloys/6BD6PprLyhiLeXKTAiLRA2hyMwUqMzpQPzftabQuduQ",
  "/app/baskets",
  "/app/baskets/build",
  "/app/compose",
  "/app/instruments",
  "/app/instruments/XsTockMint111111111111111111111111111111111",
  "/app/positions",
  "/docs/the-key",
  "/patterns",
  "/sign-in",
  "/unsubscribe",
];

const builtRoutes = [
  "/",
  "/brand",
  "/docs",
  "/docs/how-it-works",
  "/docs/papers/the-exit",
  "/feedback",
  "/privacy-policy",
  "/research",
  "/research/basket-capacity",
  "/terms",
  "/thesis",
];

const directives = (policy: string) => Object.fromEntries(policy.split("; ").map((directive) => [directive.split(" ")[0], directive.split(" ").slice(1)]));

/** The hash of each inline script in a page, computed from the page as served. */
function inlineScriptHashes(html: string) {
  const scripts = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(([, script]) => script);
  return [...new Set(scripts.map((script) => `'sha256-${createHash("sha256").update(script).digest("base64")}'`))];
}

function expectSharedHeaders(headers: Record<string, string>) {
  const policy = headers["content-security-policy"] ?? "";
  expect(policy).toContain("default-src 'self'");
  expect(policy).toContain("object-src 'none'");
  expect(policy).toContain("base-uri 'none'");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).not.toContain("'unsafe-inline'");
  expect(policy).not.toContain("'unsafe-eval'");
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["x-content-type-options"]).toBe("nosniff");
}

test("a shared link previews with the meta flyer, served from this app", async ({ page, request }) => {
  await page.goto("/");
  const image = await page.locator('meta[property="og:image"]').getAttribute("content");
  const file = readFileSync(join(__dirname, "..", "public", "Seametry meta flyer.png"));
  const version = createHash("sha256").update(file).digest("hex").slice(0, 12);
  expect(image, "redrawn flyer needs FLYER_VERSION in src/app/layout.tsx set to this hash, or X keeps the old card").toBe(
    `https://www.seametry.xyz/Seametry%20meta%20flyer.png?v=${version}`,
  );
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute("content", image!);
  const flyer = await request.get(new URL(image!).pathname);
  expect(flyer.status()).toBe(200);
  expect(flyer.headers()["content-type"]).toBe("image/png");
});

test("an unknown route returns the house 404 under the application policy", async ({ page }) => {
  const violations: string[] = [];
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    window.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { __cspViolations: string[] }).__cspViolations ??= [];
      (window as unknown as { __cspViolations: string[] }).__cspViolations.push(
        `${event.violatedDirective}: ${event.blockedURI}`,
      );
    });
  });

  const response = await page.goto("/a-route-that-is-not-registered", { waitUntil: "networkidle" });
  const policy = response?.headers()["content-security-policy"] ?? "";
  violations.push(...await page.evaluate(
    () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
  ));

  expect(response?.status()).toBe(404);
  expect(policy).toContain("default-src 'self'");
  expect(directives(policy)["script-src"]).toEqual(["'self'", ...inlineScriptHashes(await response!.text())]);
  expect(violations).toEqual([]);
  expect(pageErrors).toEqual([]);
  await expect(page.getByRole("heading", { level: 1, name: "That route is not in the register." })).toBeVisible();
});

for (const route of perRequestRoutes) {
  test(`${route} sends the required security headers, with a fresh nonce`, async ({ request }) => {
    const first = await request.get(route);
    expectSharedHeaders(first.headers());
    const firstCsp = first.headers()["content-security-policy"];
    const firstNonce = firstCsp.match(/'nonce-([^']+)'/)?.[1];
    expect(firstNonce, "a nonce must be present in script-src").toBeTruthy();
    expect(firstCsp).toContain("'strict-dynamic'");
    expect(first.headers()["cache-control"]).toContain("no-store");

    const second = await request.get(route);
    const secondNonce = (second.headers()["content-security-policy"] ?? "").match(/'nonce-([^']+)'/)?.[1];
    expect(secondNonce, "two requests must not share a nonce").not.toBe(firstNonce);
  });
}

for (const route of builtRoutes) {
  test(`${route} is built once, under a policy naming exactly its own inline scripts`, async ({ request }) => {
    const response = await request.get(route);
    expect(response.status()).toBe(200);
    expectSharedHeaders(response.headers());
    const policy = response.headers()["content-security-policy"];
    const html = await response.text();
    const hashes = inlineScriptHashes(html);
    expect(hashes.length).toBeGreaterThan(0);
    // An age written into a built page stands still until the next deployment.
    expect(html.match(/\b\d+[smhd] (?:ago|old)\b/g), "ages are counted in the browser (src/app/components/record-age.tsx)").toBeNull();
    expect(directives(policy)["script-src"].sort()).toEqual(["'self'", ...hashes].sort());
    expect(directives(policy)["style-src"]).toEqual(["'self'"]);
    // Every visitor gets the same header, so a nonce here would admit anything.
    expect(policy).not.toContain("'nonce-");
    expect(response.headers()["cache-control"]).toContain("s-maxage=");
  });
}

for (const address of ["/no-such-page", "/docs/no-such-page", "/app/no-such-page", "/admin/no-such-page"]) {
  test(`${address} is answered by the built 404, under that page's own hashes`, async ({ request }) => {
    const response = await request.get(address);
    expect(response.status()).toBe(404);
    expectSharedHeaders(response.headers());
    expect(directives(response.headers()["content-security-policy"])["script-src"].sort()).toEqual(["'self'", ...inlineScriptHashes(await response.text())].sort());
  });
}

test("robots.txt lets crawlers read the site and keeps them off the API and the pages rendered per request", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(200);
  const rules = (await response.text()).trim().split("\n");
  expect(rules).toEqual([
    "User-Agent: *",
    "Allow: /",
    "Disallow: /api/",
    "Disallow: /sign-in",
    "Disallow: /app",
    "Disallow: /admin",
    "Disallow: /unsubscribe",
  ]);
});

// A link can move between the two halves without a new document, so the page
// opened first supplies the policy for every page read after it.
async function watched(page: Page) {
  const errors: string[] = [];
  const documents: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => { if (request.isNavigationRequest()) documents.push(new URL(request.url()).pathname); });
  await page.addInitScript(() => localStorage.setItem("seametry-theme-v1", "dark"));
  const reads = async (path: string, heading: string) => {
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await page.evaluate(() => [...document.fonts].some((font) => font.status === "loaded"))).toBe(true);
    expect(errors, `console and page errors by ${path}`).toEqual([]);
  };
  return { documents, reads };
}

test("a visit opened in the app reads the built pages and returns, with nothing refused", async ({ page }) => {
  const { documents, reads } = await watched(page);
  await page.goto("/app/positions", { waitUntil: "networkidle" });
  await page.getByRole("navigation", { name: "Reading" }).getByRole("link", { name: "How it works" }).click();
  await reads("/docs/how-it-works", "How it works");
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Home" }).click();
  await reads("/", "Open AP ETFs");
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/app\/positions$/);
  await expect(page.getByRole("navigation", { name: "Product", exact: true })).toBeVisible();
  expect(documents, "every step stayed in the first document").toEqual(["/app/positions"]);
  await page.getByRole("navigation", { name: "Reading" }).getByRole("link", { name: "How it works" }).click();
  await reads("/docs/how-it-works", "How it works");
});

test("a visit opened on a built page reads a per-request page, then opens the app, with nothing refused", async ({ page }) => {
  const { documents, reads } = await watched(page);
  await page.goto("/docs/how-it-works", { waitUntil: "networkidle" });
  await page.getByRole("navigation", { name: "Docs" }).getByRole("link", { name: "The Key" }).click();
  await reads("/docs/the-key", "The Key");
  expect(documents).toEqual(["/docs/how-it-works"]);
  await page.getByRole("banner").getByRole("link", { name: "Open app" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("banner").locator("summary", { hasText: "Sign in" })).toBeVisible();
  await page.getByRole("navigation", { name: "Reading" }).getByRole("link", { name: "How it works" }).click();
  await reads("/docs/how-it-works", "How it works");
});

for (const route of [...perRequestRoutes, ...builtRoutes]) {
  test(`${route} loads with no CSP violation and no console error`, async ({ page }) => {
    const violations: string[] = [];
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    // A CSP violation fires this DOM event in every browser that enforces
    // the policy; catching it directly, rather than only scraping the console
    // message, is what makes this assertion independent of Chromium's exact
    // wording for the message.
    await page.addInitScript(() => {
      window.addEventListener("securitypolicyviolation", (e) => {
        (window as unknown as { __cspViolations: string[] }).__cspViolations ??= [];
        (window as unknown as { __cspViolations: string[] }).__cspViolations.push(
          `${e.violatedDirective}: ${e.blockedURI}`,
        );
      });
    });

    await page.goto(route, { waitUntil: "networkidle" });

    const reported = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
    );
    violations.push(...reported);

    expect(violations, "CSP violations reported by the browser itself").toEqual([]);
    expect(consoleErrors, "console.error calls, which a CSP violation also logs").toEqual([]);
    expect(pageErrors, "uncaught page errors, which a blocked hydration script produces").toEqual([]);
  });
}
