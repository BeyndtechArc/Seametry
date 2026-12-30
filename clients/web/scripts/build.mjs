#!/usr/bin/env node
// Builds the app twice, so that each built page can be served under a
// Content-Security-Policy naming the hashes of its own inline scripts.
//
// Next writes a page's React payload into inline scripts, and reads
// next.config.ts's headers before it renders any page, so one build cannot
// know the hashes its headers need. The first build renders the pages, this
// script hashes what it wrote, and the second build is given the hashes. The
// second build's pages are then hashed again: if one differs, the build fails
// here, because a deployment whose pages do not match their headers would
// load with every script refused.
//
// Usage: node scripts/build.mjs (from clients/web, through npm run build)

import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inlineScriptHashes } from "./host-adapter.mjs";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
// Next writes its build id into every page, and draws a random one per build
// unless it is given one, so both builds are given the same.
const buildId = randomUUID();

const hostAdapter = process.env.NEXT_ADAPTER_PATH;
const scratch = await mkdtemp(join(tmpdir(), "seametry-build-"));
const hashesFile = join(scratch, "script-hashes.json");
const pagesFile = join(scratch, "pages.json");

function build(extra) {
  const env = { ...process.env, SEAMETRY_BUILD_ID: buildId, ...extra };
  if (hostAdapter) {
    Object.assign(env, { NEXT_ADAPTER_PATH: join(web, "scripts", "host-adapter.mjs"), SEAMETRY_HOST_ADAPTER: hostAdapter, SEAMETRY_PAGES_FILE: pagesFile });
  }
  const { status, error } = spawnSync(process.execPath, [next, "build"], { cwd: web, env, stdio: "inherit" });
  if (error) throw error;
  if (status !== 0) throw new Error(`next build exited with ${status}; its own output above says why.`);
}

/** Every built page's route, with its revalidate period and script hashes. */
async function readBuiltPages() {
  if (hostAdapter) return JSON.parse(await readFile(pagesFile, "utf8"));
  const { routes } = JSON.parse(await readFile(join(web, ".next", "prerender-manifest.json"), "utf8"));
  const pages = {};
  for (const [route, { initialRevalidateSeconds }] of Object.entries(routes)) {
    try {
      const html = await readFile(join(web, ".next", "server", "app", `${route === "/" ? "index" : route}.html`), "utf8");
      pages[route] = { revalidate: initialRevalidateSeconds, hashes: inlineScriptHashes(html) };
    } catch (error) {
      // The manifest also lists built files such as robots.txt, which have no page.
      if (error.code !== "ENOENT") throw error;
    }
  }
  return pages;
}

async function builtPageHashes() {
  const pages = await readBuiltPages();
  for (const [route, { revalidate }] of Object.entries(pages)) {
    if (revalidate !== false) {
      throw new Error(`${route} is rebuilt every ${revalidate} seconds while the app runs, and its header would keep the hashes of the first build. Render it per request (perRequestPaths in src/lib/content-security-policy.ts) or drop its revalidate.`);
    }
  }
  if (!pages["/"] || !pages["/_not-found"]) {
    throw new Error(`The landing and the 404 must be built pages; the build wrote ${Object.keys(pages).join(", ") || "none"}. Either something in them, or in src/app/layout.tsx, now needs a request, or this build puts its pages where scripts/build.mjs does not look.`);
  }
  return Object.fromEntries(Object.keys(pages).sort().map((route) => [route, pages[route].hashes]));
}

try {
  build({ SEAMETRY_SCRIPT_HASHES: "" });
  const first = await builtPageHashes();
  await writeFile(hashesFile, JSON.stringify(first));
  build({ SEAMETRY_SCRIPT_HASHES: hashesFile });
  const second = await builtPageHashes();
  const changed = [...new Set([...Object.keys(first), ...Object.keys(second)])].filter((route) => JSON.stringify(first[route]) !== JSON.stringify(second[route]));
  if (changed.length) {
    throw new Error(`These pages came out differently in two builds of the same source: ${changed.join(", ")}. A built page must not read a clock, a random value or a live source while it renders.`);
  }
  console.log(`${Object.keys(second).length} built pages, each served under the hashes of its own inline scripts.`);
} finally {
  await rm(scratch, { recursive: true, force: true });
}
