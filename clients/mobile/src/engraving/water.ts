// The river the shader draws, worked out again here so the labels can sit on it.
// Every figure in this file is an illustration's scale. None of them reaches an
// order: those use the exact integer amounts in @shared/amount.
const bell = (v: number) => Math.exp(-(v * v));
const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Where the channel runs at a given height. */
export const course = (y: number) => 0.34 * Math.sin(1.55 * y + 0.5) + 0.13 * Math.sin(3.7 * y + 2.1);

/** log10 of the dollars one order can move at a point, before the tide. Mirrors `depth` in shader.ts term for term. */
export function depth(px: number, y: number) {
  const centre = course(y);
  const pinch = bell((y - 0.18) / 0.36);
  const swell = 0.35 * Math.sin(2.9 * y);
  const width = (0.4 + 0.13 * Math.sin(2.2 * y + 1.2)) * (1 - 0.34 * pinch);
  const x = Math.abs((px - centre) / width);
  return (
    6.15 + swell - pinch * (1.85 + swell) - 1.55 * x ** 1.55 +
    0.2 * Math.sin(5.1 * px + 2.3 * y + 1) * Math.sin(4.3 * y - 1.7 * px) * ease(0.35, 1.2, x) +
    0.1 * Math.sin(11 * px - 6 * y) * Math.sin(9 * y + 3) * ease(0.6, 1.4, x) +
    0.9 * bell(Math.hypot(px - centre - 0.95, (y + 1.15) * 1.2) / 0.33) -
    1.6 * bell(Math.hypot((px - centre + 0.12) * 1.5, y - 1.35) / 0.2)
  );
}

function shallowest() {
  let least = Infinity;
  for (let y = -0.6; y < 0.9; y += 0.01) {
    let deepest = -Infinity;
    for (let off = -0.3; off < 0.3; off += 0.01) deepest = Math.max(deepest, depth(course(y) + off, y));
    least = Math.min(least, deepest);
  }
  return least;
}

/** What the narrowest point holds at low water, in dollars. A sample, chosen to read as a single overnight order. */
export const SAMPLE_CAPACITY = 20_000;
/** The order both drawn screens speak about. A sample, sized to take several orders overnight and one in market hours. */
export const SAMPLE_ORDER = 60_000;
/** Lifts the drawn depths so the narrowest point holds exactly SAMPLE_CAPACITY. */
export const datum = Math.log10(SAMPLE_CAPACITY) - shallowest();
export const NARROWS = 0.18;

export const capacityAt = (tide: number) => SAMPLE_CAPACITY * 10 ** tide;

/** Two figures at most, the way a chart prints a sounding. */
export function rounded(n: number) {
  const power = 10 ** Math.floor(Math.log10(n));
  const k = n / power;
  const step = k < 2 ? 10 : k < 5 ? 4 : 2;
  return Math.round((Math.round(k * step) / step) * power);
}

export const sounding = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}m` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.round(n / 10) * 10);

export const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export const ordersFor = (order: number, tide: number) => Math.ceil(order / rounded(capacityAt(tide)) - 1e-6);

/** Where a sounding may be printed, in the drawing's own units. */
export const soundings = [
  [-0.78, 1.0], [0.72, 0.72], [-0.62, 0.35], [0.55, -0.02], [-0.74, -0.32], [0.82, -0.62],
  [0.3, 0.98], [-0.2, -0.75], [0.62, -1.0], [-0.55, -1.12], [0.8, 1.45], [-0.4, 1.52],
] as const;
