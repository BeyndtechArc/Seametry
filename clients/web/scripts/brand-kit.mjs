#!/usr/bin/env node
// Draws the brand kit offered at /brand into public/brand: every mark,
// lockup, wordmark and icon as SVG and PNG, and one zip holding them all.
// The files are not committed. The build draws them, as it fetches the
// fonts, so they cannot drift from their sources:
//
//   public/logo.svg            the house mark, as Storm drew it
//   fonts/Sentient-Variable    the name, outlined at weight 400 (run fonts.mjs first)
//   fonts/Switzer-Variable     the descriptor, outlined at weight 500
//   seametry.tokens.json       every colour, and the two trackings
//
// The outlined words are a wordmark made with the fonts, which the ITF Free
// Font License section 01 permits as a vector file; no font is copied into
// the kit.
//
// Every proportion is measured rather than guessed. The mark is measured by
// the renderer from its ink, not from its viewBox, which carries uneven
// margins; the descriptor is sized to span the name's width exactly; and the
// name and descriptor are centred as one block on the mark's ink.
//
// Usage: node clients/web/scripts/brand-kit.mjs

import AdmZip from "adm-zip";
import * as fontkit from "fontkit";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { createRequire } from "node:module";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { allAssets, colours, descriptor, icons, kitArchive, lockups, marks, pngFile, spacing, stackedLockups, svgFile, wordmarks } from "../src/lib/brand-kit.mjs";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(web, "public", "brand");
const tokensPath = join(web, "..", "..", ".claude", "skills", "seametry-design", "assets", "tokens", "seametry.tokens.json");

const tokens = JSON.parse(await readFile(tokensPath, "utf8"));

/** @param {string} path a dotted token path such as brand.green */
function token(path) {
  const value = path.split(".").reduce((node, key) => node?.[key], tokens)?.$value;
  if (typeof value !== "string") throw new Error(`Token ${path} has no value in ${tokensPath}.`);
  return value;
}
const colourToken = (path) => token(path).toUpperCase();

const ink = colourToken("brand.ink");
const white = colourToken("brand.white");
const brandColours = new Set([colourToken("brand.green"), colourToken("brand.violet"), ink]);

const require = createRequire(import.meta.url);
await initWasm(await readFile(require.resolve("@resvg/resvg-wasm/index_bg.wasm")));

const round = (value) => Math.round(value * 100) / 100;
const fine = (value) => Math.round(value * 10000) / 10000;

// The drawing ---------------------------------------------------------------

const logo = await readFile(join(web, "public", "logo.svg"), "utf8");
const logoBox = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(logo);
if (!logoBox) throw new Error("public/logo.svg has no viewBox starting at 0 0; the kit measures the mark inside it.");
const [logoWidth, logoHeight] = [Number(logoBox[1]), Number(logoBox[2])];

const named = { black: "#000000", white: "#FFFFFF" };
const colourOf = (value) => (value === undefined || value === "none" ? undefined : (named[value] ?? value).toUpperCase());

const paths = [...logo.matchAll(/<path\b([^>]*?)\/>/g)].map(([, attributes]) => {
  const attribute = Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]));
  return { d: attribute.d, fill: colourOf(attribute.fill), stroke: colourOf(attribute.stroke), strokeWidth: attribute["stroke-width"], fillRule: attribute["fill-rule"] };
});
for (const path of paths) {
  for (const colour of [path.fill, path.stroke]) {
    if (colour && !brandColours.has(colour)) {
      throw new Error(`public/logo.svg uses ${colour}, which is not brand.green, brand.violet or brand.ink in ${tokensPath}. Add the colour to the brand group, or redraw the mark in the brand's colours.`);
    }
  }
}

/** The mark as drawn, in logo.svg's own coordinates. */
const colourMark = `<g fill="none">${logo.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").trim()}</g>`;

/**
 * The mark in one ink. Its coloured parts are filled with the ink and its
 * outlines are cut out of them, so the keys, bands and discs stay separate
 * on any ground rather than merging into one silhouette. The mask repeats
 * the drawing in its own paint order, a coloured part in white and an
 * outline in black, so a part drawn later covers the outlines beneath it as
 * it does in colour; cutting every outline at once scored lines across the
 * crossed keys. Each document holds one mark, so one mask id serves.
 */
function oneInkMark(colour, id) {
  const cuts = paths
    .flatMap((path) => [
      path.fill && path.fill !== ink ? `<path d="${path.d}" fill="#fff"${path.fillRule ? ` fill-rule="${path.fillRule}"` : ""}/>` : "",
      path.fill === ink ? `<path d="${path.d}" fill="#000"/>` : "",
      path.stroke ? `<path d="${path.d}" fill="none" stroke="#000" stroke-width="${path.strokeWidth ?? 1}" stroke-linecap="round" stroke-linejoin="round"/>` : "",
    ])
    .join("");
  const parts = paths
    .filter((path) => path.fill && path.fill !== ink)
    .map((path) => `<path d="${path.d}"${path.fillRule ? ` fill-rule="${path.fillRule}"` : ""}/>`)
    .join("");
  return `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${logoWidth}" height="${logoHeight}"><rect width="${logoWidth}" height="${logoHeight}" fill="#fff"/>${cuts}</mask></defs><g mask="url(#${id})" fill="${colour}">${parts}</g>`;
}

/** The mark's ink, measured by the renderer, outlines included. */
const markInk = (() => {
  const box = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${logoWidth} ${logoHeight}">${colourMark}</svg>`).getBBox();
  if (!box) throw new Error("public/logo.svg drew nothing the renderer could measure.");
  return { x: box.x, y: box.y, width: box.width, height: box.height };
})();

// The words -----------------------------------------------------------------

/**
 * One line of outlined type, in font units with its baseline at y 0 and y
 * running down, as SVG draws. Tracking is added between letters only, so the
 * line's ink ends at its last letter.
 */
function setLine({ file, weight, text, tracking }) {
  const font = fontkit.openSync(join(web, "fonts", file)).getVariation({ wght: weight });
  const run = font.layout(text);
  let pen = 0;
  let d = "";
  let left = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  run.glyphs.forEach((glyph, index) => {
    const position = run.positions[index];
    const placed = glyph.path.scale(1, -1).translate(pen + position.xOffset, -position.yOffset);
    d += placed.toSVG();
    if (placed.commands.length > 0) {
      left = Math.min(left, placed.bbox.minX);
      right = Math.max(right, placed.bbox.maxX);
      bottom = Math.max(bottom, placed.bbox.maxY);
    }
    pen += position.xAdvance + (index < run.glyphs.length - 1 ? parseFloat(tracking) * font.unitsPerEm : 0);
  });
  return { d, left, width: right - left, capHeight: font.capHeight, depth: bottom, unitsPerEm: font.unitsPerEm };
}

const nameLine = setLine({ file: "Sentient-Variable.ttf", weight: 400, text: "Seametry", tracking: token("font.tracking.title") });
/**
 * The descriptor's capitals stand at this share of the name's. Spanning the
 * name at the serial tracking alone set it larger, loud enough to compete
 * with the name; 0.4 needed 0.6em of tracking and read as loose letters.
 */
const descriptorCapShare = 0.5;

/**
 * The descriptor, tracked so its ink spans the name's ink exactly at
 * descriptorCapShare. Tracking is linear in the gaps between letters, so it
 * is solved from one untracked setting rather than searched for.
 */
const descriptorLine = (() => {
  const plain = setLine({ file: "Switzer-Variable.ttf", weight: 500, text: descriptor, tracking: "0em" });
  const scale = (descriptorCapShare * nameLine.capHeight) / plain.capHeight;
  const gaps = [...descriptor].length - 1;
  const tracking = (nameLine.width / scale - plain.width) / gaps / plain.unitsPerEm;
  if (tracking < 0 || tracking > 0.5) {
    throw new Error(`"${descriptor}" would need ${tracking.toFixed(3)}em tracking to span the name at ${descriptorCapShare} of its capital height; choose a share that keeps it between 0 and 0.5em.`);
  }
  return { ...setLine({ file: "Switzer-Variable.ttf", weight: 500, text: descriptor, tracking: `${tracking}em` }), scale };
})();

/**
 * The name over the descriptor, for a name whose capitals stand `capHeight`
 * tall, with the descriptor below the name's descender and its own capital
 * height to spare. Returns the block's paths with its ink's left edge at x 0
 * and the name's capital line at y 0. `height` runs to the last baseline,
 * which is what the block is centred by; `depth` is the ink below it, which
 * a cropped file must still include.
 */
function wordBlock(capHeight, colour, { withDescriptor = true } = {}) {
  const nameScale = capHeight / nameLine.capHeight;
  const descriptorScale = descriptorLine.scale * nameScale;
  const descriptorCap = descriptorLine.capHeight * descriptorScale;
  const nameBaseline = capHeight;
  const descriptorBaseline = nameBaseline + nameLine.depth * nameScale + descriptorCap + descriptorCap;
  const name = `<path fill="${colour}" transform="translate(${round(-nameLine.left * nameScale)} ${round(nameBaseline)}) scale(${fine(nameScale)})" d="${nameLine.d}"/>`;
  const words = `<path fill="${colour}" transform="translate(${round(-descriptorLine.left * descriptorScale)} ${round(descriptorBaseline)}) scale(${fine(descriptorScale)})" d="${descriptorLine.d}"/>`;
  const width = nameLine.width * nameScale;
  return withDescriptor
    ? { body: name + words, width, height: descriptorBaseline, depth: descriptorLine.depth * descriptorScale }
    : { body: name, width, height: nameBaseline, depth: nameLine.depth * nameScale };
}

// Compositions --------------------------------------------------------------

const svg = (width, height, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${round(width)} ${round(height)}" width="${round(width)}" height="${round(height)}"><title>Seametry</title>${body}</svg>\n`;

/** The mark placed with its ink's top left at (x, y) and its ink `height` tall. */
function placeMark(markBody, x, y, height) {
  const scale = height / markInk.height;
  return `<g transform="translate(${round(x - markInk.x * scale)} ${round(y - markInk.y * scale)}) scale(${fine(scale)})">${markBody}</g>`;
}

/** The mark alone, cropped to its ink, so the clear space rule measures from what is seen. */
function markSvg(markBody) {
  return svg(markInk.width, markInk.height, placeMark(markBody, 0, 0, markInk.height));
}

/**
 * The horizontal lockup. The mark is 1000 units tall. The name's capitals
 * are 26 percent of it, the block of name and descriptor is centred on the
 * mark's ink, and the space between them is the name's capital height,
 * measured from the mark's rightmost ink.
 */
function lockupSvg(markBody, wordColour) {
  const markHeight = 1000;
  const markWidth = markInk.width * (markHeight / markInk.height);
  const block = wordBlock(0.26 * markHeight, wordColour);
  const gap = 0.26 * markHeight;
  const blockTop = (markHeight - block.height) / 2;
  return svg(markWidth + gap + block.width, Math.max(markHeight, blockTop + block.height + block.depth), placeMark(markBody, 0, 0, markHeight) + `<g transform="translate(${round(markWidth + gap)} ${round(blockTop)})">${block.body}</g>`);
}

/**
 * The stacked lockup: the mark centred over the words. The name spans the
 * mark's ink width, and the space between the mark and the name's capitals
 * is a sixth of the mark's height.
 */
function stackedSvg(markBody, wordColour) {
  const markHeight = 1000;
  const markWidth = markInk.width * (markHeight / markInk.height);
  const capHeight = (markWidth * nameLine.capHeight) / nameLine.width;
  const block = wordBlock(capHeight, wordColour);
  const gap = markHeight / 6;
  const width = Math.max(markWidth, block.width);
  return svg(
    width,
    markHeight + gap + block.height + block.depth,
    placeMark(markBody, (width - markWidth) / 2, 0, markHeight) + `<g transform="translate(${round((width - block.width) / 2)} ${round(markHeight + gap)})">${block.body}</g>`,
  );
}

/** The name alone, or over its descriptor, cropped to the ink. */
function wordmarkSvg(colour, withDescriptor) {
  const block = wordBlock(1000, colour, { withDescriptor });
  return svg(block.width, block.height + block.depth, block.body);
}

/** The colour mark centred on a square of one of the house grounds, its ink six tenths of the square. */
function iconSvg(ground) {
  const edge = 1024;
  const height = 0.6 * edge;
  const width = markInk.width * (height / markInk.height);
  return svg(edge, edge, `<rect width="${edge}" height="${edge}" fill="${ground}"/>` + placeMark(colourMark, (edge - width) / 2, (edge - height) / 2, height));
}

const drawings = {
  "mark-colour": () => markSvg(colourMark),
  "mark-black": () => markSvg(oneInkMark(ink, "cut")),
  "mark-white": () => markSvg(oneInkMark(white, "cut")),
  "lockup-colour": () => lockupSvg(colourMark, ink),
  "lockup-colour-reversed": () => lockupSvg(colourMark, white),
  "lockup-black": () => lockupSvg(oneInkMark(ink, "cut"), ink),
  "lockup-white": () => lockupSvg(oneInkMark(white, "cut"), white),
  "stacked-colour": () => stackedSvg(colourMark, ink),
  "stacked-colour-reversed": () => stackedSvg(colourMark, white),
  "stacked-black": () => stackedSvg(oneInkMark(ink, "cut"), ink),
  "stacked-white": () => stackedSvg(oneInkMark(white, "cut"), white),
  "wordmark-black": () => wordmarkSvg(ink, false),
  "wordmark-white": () => wordmarkSvg(white, false),
  "wordmark-descriptor-black": () => wordmarkSvg(ink, true),
  "wordmark-descriptor-white": () => wordmarkSvg(white, true),
  "icon-light": () => iconSvg(colourToken("theme.light.surface.ground")),
  "icon-dark": () => iconSvg(colourToken("theme.dark.surface.ground")),
};

for (const asset of allAssets) {
  if (!drawings[asset.id]) throw new Error(`src/lib/brand-kit.mjs lists ${asset.id}, which scripts/brand-kit.mjs has no drawing for.`);
}

// Output --------------------------------------------------------------------

const groups = [
  ["mark", marks],
  ["lockup", lockups],
  ["stacked", stackedLockups],
  ["wordmark", wordmarks],
  ["icon", icons],
];
const folderOf = (asset) => groups.find(([, list]) => list.includes(asset))[0];
/** Marks are sized by height, everything else by width. */
const fitOf = (asset, size) => (marks.includes(asset) ? { mode: "height", value: size } : { mode: "width", value: size });

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const zip = new AdmZip();
let written = 0;
for (const asset of allAssets) {
  const drawn = drawings[asset.id]();
  const folder = `seametry-brand-kit/${folderOf(asset)}/`;
  await writeFile(join(out, svgFile(asset.id)), drawn);
  zip.addFile(folder + svgFile(asset.id), Buffer.from(drawn));
  written += 1;
  for (const size of asset.pngSizes) {
    const png = new Resvg(drawn, { fitTo: fitOf(asset, size) }).render().asPng();
    await writeFile(join(out, pngFile(asset.id, size)), png);
    zip.addFile(folder + pngFile(asset.id, size), Buffer.from(png));
    written += 1;
  }
}

const note = [
  "Seametry brand kit",
  "",
  "Full guidance, and the latest files: https://www.seametry.xyz/brand",
  "",
  "Folders",
  "  mark      the house mark alone: colour, black, white",
  "  lockup    the mark beside the name and its descriptor",
  "  stacked   the mark over the name and its descriptor",
  "  wordmark  the name alone, and the name over its descriptor",
  "  icon      the colour mark on a square ground, for avatars and app tiles",
  "",
  "Every file is an SVG, and a PNG with a transparent ground at the sizes in its name.",
  "Mark PNG sizes are heights, every other PNG size is a width. Icons are opaque squares.",
  "",
  "Colour",
  ...colours.map((colour) => `  ${colour.name.padEnd(16)} ${colourToken(colour.token)}  ${colour.job}`),
  "",
  "Space and size",
  `  Keep clear space of 1/${spacing.clearSpaceOfMarkHeight} of the mark's height on every side.`,
  `  The mark is never smaller than ${spacing.markMinimumPx}px tall on screen or ${spacing.markMinimumMm}mm in print.`,
  `  The lockup is never narrower than ${spacing.lockupMinimumPx}px.`,
  "",
  "Do not stretch, rotate, recolour, outline or add effects to the mark, or rebuild the lockup.",
  "Using the mark does not by itself say Seametry endorses, sponsors or partners with anyone.",
  "",
].join("\n");
zip.addFile("seametry-brand-kit/README.txt", Buffer.from(note));
await writeFile(join(out, kitArchive), zip.toBuffer());

console.log(`Brand kit: ${written} files and ${kitArchive} written to ${out}. Mark ink measured at ${round(markInk.width)} by ${round(markInk.height)} inside logo.svg's ${logoWidth} by ${logoHeight}.`);
