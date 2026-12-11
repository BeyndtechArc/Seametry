// The brand kit's one list of files, read by scripts/brand-kit.mjs, which
// draws them at build time, and by the /brand page, which offers them. A
// file the page links is therefore a file the build drew, and a file added
// here appears in both at once. Plain JavaScript so the generator runs under
// node without a TypeScript step.

/** Where the generated files are served, under public/. */
export const kitPath = "/brand";
export const kitArchive = "seametry-brand-kit.zip";

/**
 * One file family: an SVG and a PNG at each size. `ground` is the page tone
 * it is previewed on; `pngSizes` are widths for lockups and wordmarks, and
 * the square edge for icons. Marks are sized by height, since the drawing is
 * a little taller than wide.
 *
 * @typedef {{ id: string; name: string; use: string; ground: "light" | "dark"; pngSizes: number[] }} KitAsset
 */

/** @type {KitAsset[]} */
export const marks = [
  { id: "mark-colour", name: "Colour", use: "The first choice, on any plain ground, light or dark.", ground: "light", pngSizes: [256, 512, 1024, 2048] },
  { id: "mark-two-green", name: "Two greens", use: "The extra colour version: the keys and discs in deep green, the bands in the brand green, the violet left out.", ground: "light", pngSizes: [256, 512, 1024, 2048] },
  { id: "mark-black", name: "Black", use: "One-colour print, engraving, embossing, and grounds the colour mark cannot sit on.", ground: "light", pngSizes: [256, 512, 1024, 2048] },
  { id: "mark-white", name: "White", use: "Reversed out of a dark ground or the dark area of an image.", ground: "dark", pngSizes: [256, 512, 1024, 2048] },
];

/** What Seametry is, set under the name in every lockup, as the site's Brand mark sets it. */
export const descriptor = "Open-AP ETF";

/** @type {KitAsset[]} */
export const lockups = [
  { id: "lockup-black", name: "Black", use: "For light grounds and one-colour print.", ground: "light", pngSizes: [800, 1600, 3200] },
  { id: "lockup-white", name: "White", use: "Reversed out of a dark ground.", ground: "dark", pngSizes: [800, 1600, 3200] },
];

/** @type {KitAsset[]} */
export const stackedLockups = [
  { id: "stacked-black", name: "Stacked, black", use: "The mark over the words, for square and portrait spaces on light grounds.", ground: "light", pngSizes: [600, 1200, 2400] },
  { id: "stacked-white", name: "Stacked, white", use: "The mark over the words, reversed out of a dark ground.", ground: "dark", pngSizes: [600, 1200, 2400] },
];

/** @type {KitAsset[]} */
export const wordmarks = [
  { id: "wordmark-descriptor-black", name: "Wordmark and descriptor, black", use: "The name over Open-AP ETF, where the mark already appears nearby.", ground: "light", pngSizes: [800, 1600, 3200] },
  { id: "wordmark-descriptor-white", name: "Wordmark and descriptor, white", use: "The name over Open-AP ETF, reversed.", ground: "dark", pngSizes: [800, 1600, 3200] },
  { id: "wordmark-black", name: "Wordmark, black", use: "The name alone, for running text, credits and tight spaces.", ground: "light", pngSizes: [800, 1600, 3200] },
  { id: "wordmark-white", name: "Wordmark, white", use: "The name alone, reversed.", ground: "dark", pngSizes: [800, 1600, 3200] },
];

/** @type {KitAsset[]} */
export const icons = [
  { id: "icon-light", name: "Icon on the certificate", use: "Square avatars, app tiles and directory listings on light pages.", ground: "light", pngSizes: [400, 512, 1024] },
  { id: "icon-dark", name: "Icon on the touchstone", use: "Square avatars, app tiles and directory listings on dark pages.", ground: "dark", pngSizes: [400, 512, 1024] },
];

/** @type {KitAsset[]} */
export const banners = [
  { id: "banner-dark", name: "Banner, dark", use: "A demonstration for cover slides, page headers and link previews, 16 by 9.", ground: "dark", pngSizes: [1920, 3840] },
  { id: "banner-measured", name: "Banner, measured", use: "The banner's proportions, for laying out a cover or a flyer of your own.", ground: "light", pngSizes: [2400] },
];

export const allAssets = [...marks, ...lockups, ...stackedLockups, ...wordmarks, ...icons, ...banners];

/** @param {string} id */
export const svgFile = (id) => `seametry-${id}.svg`;
/** @param {string} id @param {number} size */
export const pngFile = (id, size) => `seametry-${id}-${size}.png`;

/**
 * Clear space and minimum sizes, stated once for the page and the archive's
 * note. Clear space is a fraction of the mark's height: a quarter is about
 * one disc of the drawing.
 */
export const spacing = {
  clearSpaceOfMarkHeight: 4,
  markMinimumPx: 32,
  markMinimumMm: 10,
  lockupMinimumPx: 120,
};

/**
 * The colours a partner reproduces the mark with, each named by the token
 * that holds its value (seametry.tokens.json), so neither the page nor the
 * archive writes a colour of its own.
 *
 * @typedef {{ name: string; token: string; job: string }} KitColour
 * @type {KitColour[]}
 */
export const colours = [
  { name: "Mark green", token: "brand.green", job: "The keys and the discs." },
  { name: "Mark violet", token: "brand.violet", job: "The bands, collars and key tips." },
  { name: "Deep green", token: "brand.deepGreen", job: "The keys and discs in the two-green mark, where Mark green takes the bands." },
  { name: "Ink", token: "brand.ink", job: "The drawing's outline, the black mark and the name on light grounds." },
  { name: "The certificate", token: "theme.light.surface.ground", job: "The house's light ground." },
  { name: "The touchstone", token: "theme.dark.surface.ground", job: "The house's dark ground." },
];
