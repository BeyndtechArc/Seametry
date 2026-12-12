import { parseAmount } from "../amount";

// What the holder typed in the standalone Fund wallet dialog, in whole
// units, turned into the sourceAtoms /api/fund/quote takes. Integer atoms
// only; parseAmount refuses more decimals than the asset carries rather
// than rounding.

export type ArrivalAsset = "USDC" | "SOL";

export function sendAmount(typed: string, token: { symbol: string; decimals: number }): { atoms: string } | { refused: string } {
  if (typed.trim() === "") return { refused: `Type how much ${token.symbol} to send.` };
  const parsed = parseAmount(typed, token.decimals);
  if ("refused" in parsed) return parsed;
  if (parsed.atoms === 0n) return { refused: "The amount to send must be more than zero." };
  return { atoms: parsed.atoms.toString() };
}
