import { expect, test } from "@playwright/test";
import AdmZip from "adm-zip";
import { theme, tokens } from "@seametry/ui/tokens";
import { allAssets, colours, kitArchive, kitPath, marks, pngFile, svgFile } from "../src/lib/brand-kit.mjs";

// The brand kit at /brand (.plan/brand-kit.buildnote.md): reached from the
// footer, and every file it offers is one the build drew, at the size its
// link names. The build draws the files in prebuild, so a generator that
// skips one fails here rather than as a partner's broken download.

/** A PNG's pixel size, from its IHDR chunk. */
function pngSize(bytes: Buffer) {
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

test("the footer of a public page links the brand kit", async ({ page }) => {
  await page.goto("/thesis");
  const link = page.getByRole("contentinfo").getByRole("link", { name: "Brand kit" });
  await expect(link).toHaveAttribute("href", "/brand");
  await link.click();
  await expect(page).toHaveURL(/\/brand$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The Seametry brand kit.");
});

test("the brand kit offers one Key, every asset family, and every file at the size it names", async ({ page, request }) => {
  await page.goto("/brand");
  await expect(page.getByRole("link", { name: "Download the brand kit" })).toHaveAttribute("href", `${kitPath}/${kitArchive}`);
  await expect(page.getByTestId("asset-specimen")).toHaveCount(allAssets.length);

  const offered = await page.locator("a[download]").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  const expected = [`${kitPath}/${kitArchive}`, ...allAssets.flatMap((asset) => [svgFile(asset.id), ...asset.pngSizes.map((size) => pngFile(asset.id, size))].map((name) => `${kitPath}/${name}`))];
  expect(offered.sort()).toEqual(expected.sort());

  for (const asset of allAssets) {
    const svg = await request.get(`${kitPath}/${svgFile(asset.id)}`);
    expect(svg.status(), svgFile(asset.id)).toBe(200);
    expect(svg.headers()["content-type"], svgFile(asset.id)).toContain("image/svg+xml");
    expect(await svg.text(), svgFile(asset.id)).toContain("<title>Seametry</title>");
    for (const size of asset.pngSizes) {
      const name = pngFile(asset.id, size);
      const png = await request.get(`${kitPath}/${name}`);
      expect(png.status(), name).toBe(200);
      expect(png.headers()["content-type"], name).toBe("image/png");
      const drawn = pngSize(await png.body());
      // Marks are sized by height; lockups, wordmarks and icons by width.
      expect(marks.includes(asset) ? drawn.height : drawn.width, name).toBe(size);
    }
  }
});

test("the brand kit archive holds every file and its note", async ({ request }) => {
  const response = await request.get(`${kitPath}/${kitArchive}`);
  expect(response.status()).toBe(200);
  const names = new AdmZip(await response.body()).getEntries().map((entry) => entry.entryName.split("/").at(-1));
  expect(names).toContain("README.txt");
  for (const asset of allAssets) {
    expect(names).toContain(svgFile(asset.id));
    for (const size of asset.pngSizes) expect(names).toContain(pngFile(asset.id, size));
  }
});

test("each colour on the brand kit page reads its value from the tokens", async ({ page }) => {
  await page.goto("/brand");
  const values = await page.locator("ul li dl dd").allTextContents();
  const tree: unknown = { theme, ...tokens };
  const expected = colours.flatMap((colour) => {
    const hex = colour.token.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], tree) as string;
    return [hex.toUpperCase(), [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)).join(" ")];
  });
  expect(values).toEqual(expected);
});
