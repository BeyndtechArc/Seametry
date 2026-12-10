// The one "Fees" line on a Fund quote: what the funding costs in total, as
// the difference between the value the holder sends and the value expected
// to arrive (docs/decisions/2026-12-10-fund-step-and-delora.md). It covers
// Delora's own fee, the bridge's costs and Seametry's funding fee together,
// because all of them come out of that difference. Everything here is
// bigint: decimal strings from Delora are read as a numerator and a power of
// ten, never as a float.

export type CostToken = { symbol: string; decimals: number };

export type FundingCost =
  | {
      /** difference: same stablecoin on both sides. usd: valued with Delora's USD prices. fee-lines: Delora's fee lines summed. */
      basis: "difference" | "usd" | "fee-lines";
      /** The cost in atoms of the settlement token, `symbol` at `scale`. */
      atoms: string;
      scale: number;
      symbol: string;
      /** The cost as hundredths of a percent of the value sent; absent when the value sent has no USD price. */
      percentHundredths: string | undefined;
    }
  | { basis: "unknown" };

type Ratio = { n: bigint; d: bigint };

const STABLECOINS = new Set(["USDC", "USDT", "USDG"]);
const DECIMAL = /^\d{1,20}(\.\d{1,30})?$/;
const ATOMS = /^\d{1,40}$/;

function decimal(value: unknown): Ratio | undefined {
  if (typeof value !== "string" || !DECIMAL.test(value)) return undefined;
  const [whole, fraction = ""] = value.split(".");
  return { n: BigInt(whole + fraction), d: 10n ** BigInt(fraction.length) };
}

/** Rounds a non-negative ratio half up to an integer. */
function roundHalfUp({ n, d }: Ratio): bigint {
  return (2n * n + d) / (2n * d);
}

const pow10 = (exponent: number) => 10n ** BigInt(exponent);

function priceUsd(quote: Record<string, unknown>, side: "originCurrency" | "destinationCurrency"): Ratio | undefined {
  const usd = quote.usd as Record<string, unknown> | undefined;
  const entry = usd?.[side] as Record<string, unknown> | undefined;
  const price = decimal(entry?.priceUSD);
  return price && price.n > 0n ? price : undefined;
}

/** The USD value of `atoms` of a token: atoms / 10^decimals * price. */
function usdValue(atoms: bigint, decimals: number, price: Ratio): Ratio {
  return { n: atoms * price.n, d: pow10(decimals) * price.d };
}

function percentOf(cost: Ratio, sent: Ratio): string {
  return roundHalfUp({ n: cost.n * sent.d * 10_000n, d: cost.d * sent.n }).toString();
}

/** Converts a USD amount into atoms of a token at `price` USD each. */
function usdToAtoms(usd: Ratio, price: Ratio, decimals: number): bigint {
  return roundHalfUp({ n: usd.n * price.d * pow10(decimals), d: usd.d * price.n });
}

/** The USD sum of the fee lines Delora counts in its total (includedInTotal is not false). */
function feeLinesUsd(quote: Record<string, unknown>): Ratio | undefined {
  const fees = quote.fees as { breakdown?: unknown } | undefined;
  const lines = Array.isArray(fees?.breakdown) ? (fees!.breakdown as Record<string, unknown>[]) : [];
  const counted = lines.filter((line) => line && line.includedInTotal !== false);
  if (counted.length === 0) return undefined;
  let sum: Ratio = { n: 0n, d: 1n };
  for (const line of counted) {
    const usd = decimal(line.amountUsd);
    if (!usd) return undefined;
    sum = { n: sum.n * usd.d + usd.n * sum.d, d: sum.d * usd.d };
  }
  return sum;
}

/**
 * `sent` is the amount the holder sends, the amount asked of Delora, which is
 * what "You send" shows. The settlement token is the destination when it is a
 * stablecoin (USDC on Solana), otherwise the stablecoin sent (a SOL funding).
 */
export function totalFundingCost({ sent, source, dest, quote }: {
  sent: string;
  source: CostToken;
  dest: CostToken;
  quote: Record<string, unknown>;
}): FundingCost {
  if (!ATOMS.test(sent) || typeof quote.outputAmount !== "string" || !ATOMS.test(quote.outputAmount)) return { basis: "unknown" };
  const sentAtoms = BigInt(sent);
  if (sentAtoms === 0n) return { basis: "unknown" };
  const outAtoms = BigInt(quote.outputAmount);
  const settle = STABLECOINS.has(dest.symbol) ? dest : source;

  if (source.symbol === dest.symbol && source.decimals === dest.decimals) {
    const cost = outAtoms < sentAtoms ? sentAtoms - outAtoms : 0n;
    return {
      basis: "difference", atoms: cost.toString(), scale: dest.decimals, symbol: dest.symbol,
      percentHundredths: roundHalfUp({ n: cost * 10_000n, d: sentAtoms }).toString(),
    };
  }

  const originPrice = priceUsd(quote, "originCurrency");
  const destPrice = priceUsd(quote, "destinationCurrency");
  const settlePrice = settle === dest ? destPrice : originPrice;
  if (originPrice && destPrice) {
    const inUsd = usdValue(sentAtoms, source.decimals, originPrice);
    const outUsd = usdValue(outAtoms, dest.decimals, destPrice);
    const negative = outUsd.n * inUsd.d > inUsd.n * outUsd.d;
    const cost: Ratio = negative ? { n: 0n, d: 1n } : { n: inUsd.n * outUsd.d - outUsd.n * inUsd.d, d: inUsd.d * outUsd.d };
    return {
      basis: "usd", atoms: usdToAtoms(cost, settlePrice!, settle.decimals).toString(), scale: settle.decimals, symbol: settle.symbol,
      percentHundredths: percentOf(cost, inUsd),
    };
  }

  const lines = feeLinesUsd(quote);
  if (!lines) return { basis: "unknown" };
  // Without the sent token's price the cost cannot be shown as a share of it.
  const atoms = settlePrice ? usdToAtoms(lines, settlePrice, settle.decimals) : roundHalfUp({ n: lines.n * pow10(settle.decimals), d: lines.d });
  const sentUsd = originPrice ? usdValue(sentAtoms, source.decimals, originPrice) : undefined;
  return {
    basis: "fee-lines", atoms: atoms.toString(), scale: settle.decimals, symbol: settle.symbol,
    percentHundredths: sentUsd ? percentOf(lines, sentUsd) : undefined,
  };
}

/** Hundredths of a percent as a percentage with two decimals: "49" is "0.49%". */
export function formatPercentHundredths(hundredths: string): string {
  const padded = hundredths.padStart(3, "0");
  return `${padded.slice(0, -2)}.${padded.slice(-2)}%`;
}
