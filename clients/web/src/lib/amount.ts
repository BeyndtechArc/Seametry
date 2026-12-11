// Amounts are integer atoms plus a scale (server/internal/amount), so every
// conversion here works on digit strings and bigint, never on a float.

function groupedInteger(value: string) {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Atoms at a scale as the interface shows them: thousands separated, every
 * digit the scale supports, and a true minus (voice.md, Formats).
 */
export function formatAmount(atoms: string | bigint, scale: number): string {
  const text = atoms.toString();
  const negative = text.startsWith("-");
  const digits = negative ? text.slice(1) : text;
  const sign = negative ? "−" : "";
  if (scale === 0) return `${sign}${groupedInteger(digits)}`;
  const padded = digits.padStart(scale + 1, "0");
  const split = padded.length - scale;
  return `${sign}${groupedInteger(padded.slice(0, split))}.${padded.slice(split)}`;
}

/** Compact an exact balance without rounding away a spendable atom. */
export function formatBalance(atoms: string | bigint, scale: number): string {
  return formatAmount(atoms, scale).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** A balance typed back into an amount field: every digit, no thousands separator, so the field accepts it as typed. */
export function typedAmount(atoms: string | bigint, scale: number): string {
  return formatBalance(atoms, scale).replace(/,/g, "");
}

/**
 * components.md, Transfer card, quick amounts: 25%, 50%, 75% and Max of a
 * read balance, each taken in atoms and rounded down, so a quick amount is
 * never more than the wallet holds.
 */
export function quickChoices(held: bigint, scale: number, type: (typed: string) => void): { label: string; pick: () => void }[] {
  return ([["25%", 25n], ["50%", 50n], ["75%", 75n], ["Max", 100n]] as const).map(([label, percent]) => ({
    label,
    pick: () => type(typedAmount(held * percent / 100n, scale)),
  }));
}

export type ParsedAmount = { atoms: bigint } | { refused: string };

/**
 * Reads what a person typed as a whole-unit amount, "250" or "250.5" or
 * "1,000", into atoms at `scale`. Refuses rather than rounds: a digit the
 * scale cannot hold is a value the person did not mean.
 */
export function parseAmount(typed: string, scale: number): ParsedAmount {
  const text = typed.trim().replace(/,/g, "");
  if (!/^\d+(\.\d*)?$/.test(text)) {
    return { refused: `"${typed}" is not an amount. Type digits, with at most one decimal point.` };
  }
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > scale) {
    return { refused: `This asset carries ${scale} decimal places; "${typed}" has ${fraction.length}.` };
  }
  return { atoms: BigInt(whole + fraction.padEnd(scale, "0")) };
}

/**
 * Splits `total` atoms into `parts` shares that sum to exactly `total`. The
 * remainder of the division goes one atom at a time to the first shares, so
 * no atom is created or lost and the result depends only on the inputs.
 */
export function splitEvenly(total: bigint, parts: number): bigint[] {
  if (parts <= 0) return [];
  const count = BigInt(parts);
  const base = total / count;
  const remainder = Number(total % count);
  return Array.from({ length: parts }, (_, i) => base + (i < remainder ? 1n : 0n));
}

/**
 * Splits total atoms by whole-number weights, exactly. Each share takes the
 * floor of its weighted portion; the atoms that flooring leaves over go one
 * each to the largest remainders, earlier shares first on a tie, so the
 * shares always sum to the total and no share moves by more than one atom.
 */
export function splitByWeights(total: bigint, weights: bigint[]): bigint[] {
  const sum = weights.reduce((acc, weight) => acc + weight, 0n);
  if (weights.length === 0 || sum <= 0n) return [];
  const shares = weights.map((weight) => (total * weight) / sum);
  const remainders = weights.map((weight, index) => ({ index, rest: (total * weight) % sum }));
  let left = total - shares.reduce((acc, share) => acc + share, 0n);
  remainders.sort((a, b) => (b.rest > a.rest ? 1 : b.rest < a.rest ? -1 : a.index - b.index));
  for (const { index } of remainders) {
    if (left === 0n) break;
    shares[index] += 1n;
    left -= 1n;
  }
  return shares;
}

/**
 * One line for a splitEvenly result, in list order. Naming every share made a
 * 23-way split a paragraph; each share's exact amount is still stated where
 * that purchase is reviewed. Exact: the remainder atoms are named, not rounded.
 */
export function describeSplit(shares: { symbol: string; atoms: bigint }[], scale: number, unit: string): string {
  if (shares.length === 0) return "";
  if (shares.length === 1) return `All ${formatAmount(shares[0].atoms, scale)} ${unit} to ${shares[0].symbol}.`;
  const base = shares[shares.length - 1].atoms;
  const larger = shares.filter((share) => share.atoms > base);
  const each = `${formatAmount(base, scale)} ${unit} to each of ${shares.length}`;
  if (larger.length === 0) return `${each}.`;
  const one = formatAmount(1n, scale);
  const who = larger.length <= 3 ? larger.map((share) => share.symbol).join(", ") : `the first ${larger.length}`;
  return `${each}; ${who} ${larger.length === 1 ? "gets" : "get"} ${one} ${unit} more, so the total is exact.`;
}
