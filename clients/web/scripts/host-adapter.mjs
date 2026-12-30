// Wraps the build adapter a host names in NEXT_ADAPTER_PATH, as Vercel's
// builder does. That adapter moves the built pages out of the directories
// `next start` reads, so scripts/build.mjs cannot find them afterwards. This
// one hashes each page as Next hands it over, then hands everything on
// unchanged. scripts/build.mjs puts it in place, and only for such a build.

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

/** The Content-Security-Policy source for each inline script in a page. */
export function inlineScriptHashes(html) {
  const scripts = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(([, script]) => script);
  return [...new Set(scripts.map((script) => `'sha256-${createHash("sha256").update(script).digest("base64")}'`))];
}

const { SEAMETRY_HOST_ADAPTER: hostPath, SEAMETRY_PAGES_FILE: pagesFile } = process.env;
let host;
if (hostPath) {
  host = await import(pathToFileURL(hostPath));
  // A CommonJS module's default export arrives one or two levels down.
  while (host.default) host = host.default;
}

const adapter = {
  ...host,
  name: host?.name ?? "seametry-build",
  async onBuildComplete(context) {
    const pages = {};
    for (const { pathname, fallback } of context.outputs.prerenders) {
      if (!fallback?.filePath?.endsWith(".html")) continue;
      pages[pathname] = { revalidate: fallback.initialRevalidate, hashes: inlineScriptHashes(await readFile(fallback.filePath, "utf8")) };
    }
    // Next hands the built 404 over as a static file, never as a prerender.
    const notFound = context.outputs.staticFiles.find(({ pathname, filePath }) => pathname === "/404" && filePath.endsWith(".html"));
    if (notFound) pages["/_not-found"] = { revalidate: false, hashes: inlineScriptHashes(await readFile(notFound.filePath, "utf8")) };
    await writeFile(pagesFile, JSON.stringify(pages));
    await host?.onBuildComplete?.(context);
  },
};

export default adapter;
