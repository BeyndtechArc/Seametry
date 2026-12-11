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
import { allAssets, banners, colours, descriptor, icons, kitArchive, lockups, marks, pngFile, spacing, stackedLockups, svgFile, wordmarks } from "../src/lib/brand-kit.mjs";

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

/**
 * The mark in two greens with its outlines, as Storm coloured it on 11
 * December 2026 for the banner: the keys and discs in brand.deepGreen, the
 * bands, collars and tips that are violet in colour in brand.green, and the
 * violet left out. The drawing is otherwise untouched.
 */
const twoGreenMark = colourMark
  .replace(new RegExp(`fill="${colourToken("brand.green")}"`, "gi"), `fill="${colourToken("brand.deepGreen")}"`)
  .replace(new RegExp(`fill="${colourToken("brand.violet")}"`, "gi"), `fill="${colourToken("brand.green")}"`);

/** The mark's ink, measured by the renderer, outlines included. */
const markInk = (() => {
  const box = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${logoWidth} ${logoHeight}">${colourMark}</svg>`).getBBox();
  if (!box) throw new Error("public/logo.svg drew nothing the renderer could measure.");
  return { x: box.x, y: box.y, width: box.width, height: box.height };
})();

// The words -----------------------------------------------------------------

/**
 * The house lockup is the Brand mark in the site's rails
 * (src/app/brand-mark.tsx and its stylesheet): the name over its descriptor,
 * set low beside the mark. The kit draws that same arrangement larger, from
 * the same token values, so a partner's file and the nav cannot disagree.
 * The multipliers are the stylesheet's own: the mark is 1.5 of space 8, the
 * descriptor 0.8 of the micro size with half the serial tracking, and the
 * words sit space 2 plus space 1 above the mark's foot.
 */
const px = (path) => parseFloat(token(path));
const nav = {
  nameSize: px("font.size.lead"),
  nameTracking: parseFloat(token("font.tracking.title")),
  descriptorSize: px("font.size.micro") * 0.8,
  descriptorTracking: parseFloat(token("font.tracking.serial")) / 2,
  lineGap: px("space.2"),
  markBox: px("space.8") * 1.5,
  markToWords: px("space.3"),
  footLift: px("space.2") + px("space.1"),
};

/**
 * One line of outlined type, in font units with its pen starting at x 0, its
 * baseline at y 0 and y running down, as SVG draws. The vertical metrics are
 * the ones a browser lays the line out with (the typo metrics when the font
 * asks for them), so a line placed by its box lands where the nav puts it.
 */
function setLine({ file, weight, text, tracking }) {
  const font = fontkit.openSync(join(web, "fonts", file)).getVariation({ wght: weight });
  const os2 = font["OS/2"];
  const typo = Boolean(os2?.fsSelection?.useTypoMetrics);
  const run = font.layout(text);
  let pen = 0;
  let d = "";
  const ink = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  run.glyphs.forEach((glyph, index) => {
    const position = run.positions[index];
    const placed = glyph.path.scale(1, -1).translate(pen + position.xOffset, -position.yOffset);
    d += placed.toSVG();
    if (placed.commands.length > 0) {
      ink.left = Math.min(ink.left, placed.bbox.minX);
      ink.right = Math.max(ink.right, placed.bbox.maxX);
      ink.top = Math.min(ink.top, placed.bbox.minY);
      ink.bottom = Math.max(ink.bottom, placed.bbox.maxY);
    }
    pen += position.xAdvance + tracking * font.unitsPerEm;
  });
  return {
    d,
    ink,
    unitsPerEm: font.unitsPerEm,
    ascent: typo ? os2.typoAscender : font.hhea.ascent,
    descent: -(typo ? os2.typoDescender : font.hhea.descent),
  };
}

const nameLine = setLine({ file: "Sentient-Variable.ttf", weight: 400, text: "Seametry", tracking: nav.nameTracking });
const descriptorLine = setLine({ file: "Switzer-Variable.ttf", weight: 500, text: descriptor, tracking: nav.descriptorTracking });

/**
 * A line set at `size` in a line box as tall as the size (line-height 1,
 * as the Brand mark sets it), its pen at x and its box's top at top. The
 * baseline sits where a browser puts it: half the leading, which is negative
 * here, then the ascent.
 */
function placeLine(line, size, x, top, colour) {
  const scale = size / line.unitsPerEm;
  const baseline = top + (size - (line.ascent + line.descent) * scale) / 2 + line.ascent * scale;
  return {
    body: `<path fill="${colour}" transform="translate(${round(x)} ${round(baseline)}) scale(${fine(scale)})" d="${line.d}"/>`,
    ink: { x0: x + line.ink.left * scale, x1: x + line.ink.right * scale, y0: baseline + line.ink.top * scale, y1: baseline + line.ink.bottom * scale },
  };
}

/**
 * The name's box, and the descriptor's below it after the gap, both pens at
 * x. Without a descriptor colour the name is set alone.
 */
function placeWords(x, top, { name, descriptor }) {
  const nameLinePlaced = placeLine(nameLine, nav.nameSize, x, top, name);
  if (!descriptor) return [nameLinePlaced];
  return [nameLinePlaced, placeLine(descriptorLine, nav.descriptorSize, x, top + nav.nameSize + nav.lineGap, descriptor)];
}

// Compositions --------------------------------------------------------------

const union = (boxes) => ({
  x0: Math.min(...boxes.map((box) => box.x0)),
  y0: Math.min(...boxes.map((box) => box.y0)),
  x1: Math.max(...boxes.map((box) => box.x1)),
  y1: Math.max(...boxes.map((box) => box.y1)),
});

/**
 * One file, cropped to its ink and scaled so its height is 1000 units, so a
 * partner opening any SVG meets it at a workable size.
 */
function frame(parts) {
  const box = union(parts.map((part) => part.ink));
  const scale = 1000 / (box.y1 - box.y0);
  const width = (box.x1 - box.x0) * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${round(width)} 1000" width="${round(width)}" height="1000"><title>Seametry</title><g transform="scale(${fine(scale)}) translate(${round(-box.x0 * 1000) / 1000} ${round(-box.y0 * 1000) / 1000})">${parts.map((part) => part.body).join("")}</g></svg>\n`;
}

/** The mark drawn `height` tall from logo.svg's own box at (x, y), with its ink's box. */
function placeMark(markBody, x, y, height) {
  const scale = height / logoHeight;
  return {
    body: `<g transform="translate(${round(x)} ${round(y)}) scale(${fine(scale)})">${markBody}</g>`,
    ink: { x0: x + markInk.x * scale, y0: y + markInk.y * scale, x1: x + (markInk.x + markInk.width) * scale, y1: y + (markInk.y + markInk.height) * scale },
  };
}

/** The mark alone, cropped to its ink, so the clear space rule measures from what is seen. */
const markSvg = (markBody) => frame([placeMark(markBody, 0, 0, logoHeight)]);

/**
 * The horizontal lockup, as the Brand mark draws it: the mark in its box,
 * the words space 3 to its right, their two line boxes ending space 2 plus
 * space 1 above the box's foot.
 */
function lockupParts(markBody, wordColours) {
  const wordsTop = nav.markBox - nav.footLift - (nav.nameSize + nav.lineGap + nav.descriptorSize);
  return [placeMark(markBody, 0, 0, nav.markBox), ...placeWords(nav.markBox + nav.markToWords, wordsTop, wordColours)];
}
const lockupSvg = (markBody, colour) => frame(lockupParts(markBody, { name: colour, descriptor: colour }));

/**
 * The stacked lockup: the same mark and words at the same sizes, the mark
 * over the words, each line centred on the mark's ink, and space 3 between
 * the mark's ink and the name's.
 */
function stackedSvg(markBody, colour) {
  const mark = placeMark(markBody, 0, 0, nav.markBox);
  const centre = (mark.ink.x0 + mark.ink.x1) / 2;
  const centred = (line, size, top) => {
    const probe = placeLine(line, size, 0, top, colour);
    return placeLine(line, size, centre - (probe.ink.x0 + probe.ink.x1) / 2, top, colour);
  };
  const nameTop = mark.ink.y1 + nav.markToWords - placeLine(nameLine, nav.nameSize, 0, 0, colour).ink.y0;
  return frame([mark, centred(nameLine, nav.nameSize, nameTop), centred(descriptorLine, nav.descriptorSize, nameTop + nav.nameSize + nav.lineGap)]);
}

/** The name alone, or over its descriptor as the Brand mark sets them, cropped to the ink. */
const wordmarkSvg = (colour, withDescriptor) => frame(placeWords(0, 0, { name: colour, descriptor: withDescriptor ? colour : undefined }));

/** The colour mark centred on a square of one of the house grounds, its ink six tenths of the square. */
function iconSvg(ground) {
  const edge = 1024;
  const height = (0.6 * edge * logoHeight) / markInk.height;
  const probe = placeMark(colourMark, 0, 0, height);
  const mark = placeMark(colourMark, (edge - (probe.ink.x1 - probe.ink.x0)) / 2 - probe.ink.x0, (edge - (probe.ink.y1 - probe.ink.y0)) / 2 - probe.ink.y0, height);
  return frame([{ body: `<rect width="${edge}" height="${edge}" fill="${ground}"/>`, ink: { x0: 0, y0: 0, x1: edge, y1: edge } }, mark]);
}

/**
 * A seeded generator, so every build draws the same banner and a partner's
 * file does not change under them between deploys. Mulberry32.
 */
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Diamonds on a square pitch, one path for the lot. Blocks of three by three
 * are cut out at random, at `openness(row)` for the block starting on that
 * row, so the field breaks up into rectangular gaps where it is asked to.
 */
function diamondField({ x0, y0, columns, rows, pitch, radius, openness, random }) {
  const cut = new Set();
  for (let row = 0; row < rows; row += 3) {
    for (let column = 0; column < columns; column += 3) {
      if (random() < openness(row)) cut.add(`${row / 3}:${column / 3}`);
    }
  }
  let d = "";
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (cut.has(`${Math.floor(row / 3)}:${Math.floor(column / 3)}`)) continue;
      const x = x0 + column * pitch;
      const y = y0 + row * pitch;
      d += `M${x} ${y - radius}l${radius} ${radius}l${-radius} ${radius}l${-radius} ${-radius}z`;
    }
  }
  return d;
}

/**
 * The banner, after Storm's sketch and reviews of 11 December 2026, offered
 * as a demonstration of the identity in use rather than a fixed asset: the
 * house lockup in the two-green mark, its name in the primary text tone and
 * its descriptor in the tertiary, as the dark header sets them, on the dark
 * raised surface, since the touchstone itself read too dark behind the deep
 * green; a field of brand-green diamonds across the lower part that breaks up
 * as it rises; and a short strip of the same diamonds along the top edge at
 * the right. 1920 by 1080, the 16 by 9 of a cover slide and a video frame.
 * Every proportion is a share of the frame, so the measured drawing below
 * states the same numbers the banner is drawn from.
 */
const banner = {
  width: 1920,
  height: 1080,
  lockupInkShare: 0.4,
  lockupCentreShare: 0.36,
  fieldShare: 0.37,
  stripFromShare: 0.65,
  stripShare: 0.17,
  pitch: 24,
  radius: 4,
};

function bannerLayout() {
  const { width, height, pitch, radius } = banner;
  const parts = lockupParts(twoGreenMark, { name: colourToken("theme.dark.text.primary"), descriptor: colourToken("theme.dark.text.tertiary") });
  const box = union(parts.map((part) => part.ink));
  const scale = (banner.lockupInkShare * height) / (box.y1 - box.y0);
  const x = width / 2 - ((box.x0 + box.x1) / 2) * scale;
  const y = banner.lockupCentreShare * height - ((box.y0 + box.y1) / 2) * scale;
  const random = seeded(20261211);
  const fieldRows = Math.floor((banner.fieldShare * height) / pitch);
  const fieldTop = height - fieldRows * pitch;
  const field = diamondField({
    x0: pitch / 2, y0: fieldTop + pitch / 2, columns: width / pitch, rows: fieldRows, pitch, radius, random,
    openness: (row) => 0.6 * Math.max(0, 1 - row / (fieldRows - 3)),
  });
  const stripColumns = Math.round((banner.stripShare * width) / pitch);
  const stripLeft = Math.round((banner.stripFromShare * width) / pitch) * pitch;
  const strip = diamondField({ x0: stripLeft + pitch / 2, y0: pitch / 2, columns: stripColumns, rows: 2, pitch, radius, random, openness: () => 0 });
  const body = `<rect width="${width}" height="${height}" fill="${colourToken("theme.dark.surface.raised")}"/><path fill="${colourToken("brand.green")}" d="${field}${strip}"/><g transform="translate(${round(x)} ${round(y)}) scale(${fine(scale)})">${parts.map((part) => part.body).join("")}</g>`;
  return {
    body,
    lockup: { x0: x + box.x0 * scale, x1: x + box.x1 * scale, y0: y + box.y0 * scale, y1: y + box.y1 * scale },
    fieldTop,
    strip: { x0: stripLeft, x1: stripLeft + stripColumns * pitch, y1: 2 * pitch },
  };
}

const bannerSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${banner.width} ${banner.height}" width="${banner.width}" height="${banner.height}"><title>Seametry</title>${bannerLayout().body}</svg>\n`;

const labelCache = new Map();
/** A label outlined in Switzer 500, centred on (cx, cy), turned to read upwards when `upright` is false. */
function label(text, cx, cy, upright = true) {
  const size = 26;
  if (!labelCache.has(text)) labelCache.set(text, setLine({ file: "Switzer-Variable.ttf", weight: 500, text, tracking: 0 }));
  const probe = placeLine(labelCache.get(text), size, 0, 0, ink);
  const placed = placeLine(labelCache.get(text), size, cx - (probe.ink.x0 + probe.ink.x1) / 2, cy - (probe.ink.y0 + probe.ink.y1) / 2, ink);
  return upright ? placed.body : `<g transform="rotate(-90 ${round(cx)} ${round(cy)})">${placed.body}</g>`;
}

/** A drawn length as a whole percentage of the frame's side, read from the geometry rather than the intended share, which the pitch rounds. */
const percentOf = (length, side) => `${Math.round((100 * length) / side)}%`;
const pixels = (value) => `${Math.round(value)}`;

/**
 * The banner with its measurements, for a partner laying out a cover or a
 * flyer of their own: the frame, the lockup's height and where its centre
 * sits, the depth of the diamond field, the strip along the top, and the
 * diamonds' size and pitch. Guides cross the banner as dashed lines; the
 * dimensions sit outside it, so the banner itself stays readable.
 */
function bannerMeasuredSvg() {
  const { width, height, pitch, radius } = banner;
  const layout = bannerLayout();
  const margin = { left: 150, top: 150, right: 330, bottom: 250 };
  const [canvasWidth, canvasHeight] = [margin.left + width + margin.right, margin.top + height + margin.bottom];
  const at = (x, y) => [margin.left + x, margin.top + y];
  const tick = 14;
  const line = (x0, y0, x1, y1) => `M${round(x0)} ${round(y0)}L${round(x1)} ${round(y1)}`;
  let dimensions = "";
  let labels = "";
  const across = (x0, x1, y, text, below) => {
    const [left, row] = at(x0, y);
    const [right] = at(x1, y);
    dimensions += line(left, row, right, row) + line(left, row - tick, left, row + tick) + line(right, row - tick, right, row + tick);
    labels += label(text, (left + right) / 2, row + (below ? 36 : -36));
  };
  const down = (x, y0, y1, text, leftSide) => {
    const [column, top] = at(x, y0);
    const [, bottom] = at(x, y1);
    dimensions += line(column, top, column, bottom) + line(column - tick, top, column + tick, top) + line(column - tick, bottom, column + tick, bottom);
    labels += label(text, column + (leftSide ? -36 : 36), (top + bottom) / 2, false);
  };
  across(0, width, height + 70, `${width} wide`, true);
  across(layout.strip.x0, layout.strip.x1, -60, `Strip from ${percentOf(layout.strip.x0, width)} of the width, ${percentOf(layout.strip.x1 - layout.strip.x0, width)} long, on the top edge`, false);
  down(-70, 0, height, `${height} high`, true);
  down(width + 60, layout.lockup.y0, layout.lockup.y1, `Lockup ${pixels(layout.lockup.y1 - layout.lockup.y0)}, ${percentOf(layout.lockup.y1 - layout.lockup.y0, height)} of the height`, false);
  down(width + 150, 0, (layout.lockup.y0 + layout.lockup.y1) / 2, `Centre at ${percentOf((layout.lockup.y0 + layout.lockup.y1) / 2, height)}`, false);
  down(width + 240, layout.fieldTop, height, `Field ${pixels(height - layout.fieldTop)}, ${percentOf(height - layout.fieldTop, height)}`, false);
  const [noteX, noteY] = at(width / 2, height + 180);
  labels += label(`Diamonds ${2 * radius} across on a ${pitch} pitch, cut away in blocks of 3 by 3. The lockup is centred across the width.`, noteX, noteY);
  const guide = (x0, y0, x1, y1) => {
    const [a, b] = at(x0, y0);
    const [c, d] = at(x1, y1);
    return line(a, b, c, d);
  };
  const guides = [
    guide(0, layout.lockup.y0, width, layout.lockup.y0),
    guide(0, layout.lockup.y1, width, layout.lockup.y1),
    guide(0, (layout.lockup.y0 + layout.lockup.y1) / 2, width, (layout.lockup.y0 + layout.lockup.y1) / 2),
    guide(width / 2, 0, width / 2, height),
    guide(0, layout.fieldTop, width, layout.fieldTop),
    guide(layout.strip.x0, 0, layout.strip.x0, layout.strip.y1 + pitch),
    guide(layout.strip.x1, 0, layout.strip.x1, layout.strip.y1 + pitch),
  ].join("");
  const [bannerX, bannerY] = at(0, 0);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${canvasWidth} ${canvasHeight}" width="${canvasWidth}" height="${canvasHeight}"><title>Seametry banner, measured</title><rect width="${canvasWidth}" height="${canvasHeight}" fill="${colourToken("theme.light.surface.ground")}"/><g transform="translate(${bannerX} ${bannerY})">${layout.body}</g><path d="${guides}" fill="none" stroke="${colourToken("theme.dark.text.secondary")}" stroke-width="2" stroke-dasharray="10 8"/><path d="${dimensions}" fill="none" stroke="${ink}" stroke-width="2"/>${labels}</svg>\n`;
}

const drawings = {
  "mark-colour": () => markSvg(colourMark),
  "mark-two-green": () => markSvg(twoGreenMark),
  "mark-black": () => markSvg(oneInkMark(ink, "cut")),
  "mark-white": () => markSvg(oneInkMark(white, "cut")),
  "lockup-black": () => lockupSvg(oneInkMark(ink, "cut"), ink),
  "lockup-white": () => lockupSvg(oneInkMark(white, "cut"), white),
  "stacked-black": () => stackedSvg(oneInkMark(ink, "cut"), ink),
  "stacked-white": () => stackedSvg(oneInkMark(white, "cut"), white),
  "wordmark-black": () => wordmarkSvg(ink, false),
  "wordmark-white": () => wordmarkSvg(white, false),
  "wordmark-descriptor-black": () => wordmarkSvg(ink, true),
  "wordmark-descriptor-white": () => wordmarkSvg(white, true),
  "icon-light": () => iconSvg(colourToken("theme.light.surface.ground")),
  "icon-dark": () => iconSvg(colourToken("theme.dark.surface.ground")),
  "banner-dark": () => bannerSvg(),
  "banner-measured": () => bannerMeasuredSvg(),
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
  ["banner", banners],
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
  "  mark      the house mark alone: colour, two greens, black, white",
  "  lockup    the mark beside the name and its descriptor, black and white",
  "  stacked   the mark over the name and its descriptor, black and white",
  "  wordmark  the name alone, and the name over its descriptor, black and white",
  "  icon      the colour mark on a square ground, for avatars and app tiles",
  "  banner    a demonstration: the lockup over a field of diamonds, 16 by 9, and its measurements",
  "",
  "Every file is an SVG, and a PNG with a transparent ground at the sizes in its name.",
  "Mark PNG sizes are heights, every other PNG size is a width. Icons and the banner are opaque.",
  "",
  "Colour",
  ...colours.map((colour) => `  ${colour.name.padEnd(16)} ${colourToken(colour.token)}  ${colour.job}`),
  "",
  "Space and size",
  `  Keep clear space of 1/${spacing.clearSpaceOfMarkHeight} of the mark's height on every side.`,
  `  The mark is never smaller than ${spacing.markMinimumPx}px tall on screen or ${spacing.markMinimumMm}mm in print.`,
  `  The lockup is never narrower than ${spacing.lockupMinimumPx}px.`,
  "",
  "Using the mark does not by itself say Seametry endorses, sponsors or partners with anyone.",
  "",
].join("\n");
zip.addFile("seametry-brand-kit/README.txt", Buffer.from(note));
await writeFile(join(out, kitArchive), zip.toBuffer());

console.log(`Brand kit: ${written} files and ${kitArchive} written to ${out}. Mark ink measured at ${round(markInk.width)} by ${round(markInk.height)} inside logo.svg's ${logoWidth} by ${logoHeight}.`);
