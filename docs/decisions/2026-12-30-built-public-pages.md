# Public pages are built once, under hashes instead of a nonce

**Decision record. Historical, append only, not a living document.**
Recorded 30 December 2026.

The living authorities are `clients/web/README.md` for how the policy is set,
and `../prd/DOCS.md` for the docs pages.

---

## Context

`2026-09-27-explorer-stays-separate.md` D3 gave `clients/web` one
Content-Security-Policy with a nonce per request, on the reasoning that the
app "was never a candidate for static generation". That held for the
Terminal. It did not hold for the reading pages: the landing, the docs, the
brand kit, the thesis, the research pages, the terms and the 404 show every
visitor the same thing, and each visit, each crawler and each probe for an
address that does not exist still ran the proxy and a full render. Storm asked
on 30 December 2026 for that compute on Vercel to come down, with nothing
changed for a signed-in user.

## Decisions

**D1. A page is rendered per request only if signed-in state, live data or a
query decides what it shows.** Those are `/app` and `/admin`, `/sign-in` and
`/unsubscribe` (each reads its query), `/docs/the-key` (it reads the Hall's
authority from devnet as it is opened, and says so) and `/patterns` (an
internal register that states ages). They keep the nonce policy unchanged.
Every other page is built once and never starts the proxy. This reverses D3 of
the earlier record for those pages only.

**D2. A built page's policy names the SHA-256 of each inline script in it.**
A nonce cannot serve here: every visitor would receive the same one. Neither
policy admits `'unsafe-inline'`. The built pages' policy leaves out
`'strict-dynamic'`, because that makes a browser ignore `'self'` and the
page's own script files carry no nonce; it admits script files from this
origin instead.

**D3. The app is built twice.** Next reads its headers before it renders a
page, and writes the page's React payload into inline scripts, so one build
cannot know its own hashes. `clients/web/scripts/build.mjs` builds, hashes,
builds again with the hashes, then hashes the second build's pages and fails
if any differs. A failed build leaves the previous deployment serving.

Vercel builds through an adapter that moves the built pages before
`next build` returns, so the first preview of this change failed: the script
found no pages where a local build leaves them. `scripts/host-adapter.mjs`
wraps whatever adapter the host names and hashes each page as Next hands it
over, which is Next's documented interface rather than a host's directory
layout. Checked by running Vercel's own builder with its adapter on, then
comparing every header rule in its output with the page it applies to.

**D4. An address under `/app` or `/admin` that names no page gets the built
404.** The proxy lists the pages that exist rather than two prefixes, so a
probe costs no render. A test walks every page the build knows and fails for
one that is neither built nor listed.

**D5. An SVG opened directly is served `default-src 'none'`.** The proxy used
to cover `.svg` so that a mirrored logo was served under the script policy.
The new header is stricter, and a static header costs no compute.

## Considered and not taken

- **`'unsafe-inline'` on public pages**, which Next's guide offers for static
  pages. It gives up the protection the policy exists for.
- **Editing the build output after one build**, to write hashes into Next's
  manifest or a `<meta>` policy into the HTML. A `<meta>` policy cannot carry
  `frame-ancestors`, and the host may have read the manifest already.
- **Hashes sent by the proxy.** The proxy would then run on every public
  visit, which is the cost being removed.
- **A second root layout for the public pages.** Moving between two root
  layouts loads a new document, which would change how links behave today.
  One root layout that reads no request serves both.

## What this costs

The build does its work twice. A built page cannot read a clock, a random
value or a live source while it renders, nor use `revalidate`: its script
would no longer match its header, and the build refuses it. The landing's
incident age is therefore counted in the reader's browser, with the date in
the HTML until it is.
